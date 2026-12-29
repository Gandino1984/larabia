// back-end/controllers/user/account_removal.js
//
// Deleting an account and everything that hangs from it. The only way an
// account goes: user_deletion_controller.js decides whether it can (and who
// has to approve it) and calls removeAccount.
//
// In this order, so that nothing is lost if Stripe doesn't answer (it throws
// an AccountRemovalError and the account stays; trying again goes on from
// where it was):
//   1. the workshop places they paid that haven't taken place yet: the money
//      goes back (La Rabia cancels the place — workshop_refunds.js), and the
//      place is free;
//   2. their fee: cancelled in Stripe at once, open payment pages closed;
//   3. what they sign stays: with its other authors, or signed by the
//      magazine if nobody else does (utils/credits.js);
//   4. their exhibition, with its images, and the account. The rest goes with
//      it (foreign keys: author profile, comments, likes, chats, proposals…).
// Kept: the record of their payments (workshop_payments has no foreign key).
// Deleting isn't banning: with the same Google account they can start again.
import fs from "fs/promises";
import path from "path";
import { Op } from "sequelize";
import { UPLOADS_DIR, removeOwnPhotos } from "../../utils/userPhotoFiles.js";
import { stripe } from "../../utils/stripeClient.js";
import { creditsOf, passCreditsToMagazine } from "../../utils/credits.js";
import { forgetSessionVersion } from "../../utils/sessionVersion.js";
import article_author_invitation_model from "../../models/article_author_invitation_model.js";
import author_profile_model from "../../models/author_profile_model.js";
import magazine_workshop_model from "../../models/magazine_workshop_model.js";
import workshop_block_model from "../../models/workshop_block_model.js";
import workshop_invitation_model from "../../models/workshop_invitation_model.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import workshop_reservation_model from "../../models/workshop_reservation_model.js";
import workshop_spot_request_model from "../../models/workshop_spot_request_model.js";
import { gallery_exhibition_model, gallery_piece_model } from "../../models/gallery_models.js";
import { cancelMembershipOf } from "../subscription/subscription_api_controller.js";
import { removeExhibition } from "../gallery/gallery_api_controller.js";
import { hasStarted, paidPlaceOf, refundPlaceOf, tellPlace } from "../magazine_workshop/workshop_refunds.js";
import { removeFilesOfUser as removeProposalFilesOf } from "../open_space/proposal_store.js";
import { removeEntryFilesOfUser } from "../magazine_workshop/contest_entry_store.js";

/** It couldn't be deleted; the account is still there. `code`, `message`: for the answer. */
export class AccountRemovalError extends Error {
    constructor(message, code) {
        super(message);
        this.code = code;
    }
}

/** Their places in workshops that haven't started: [{ workshop, payment }]
 *  (`payment`: what they paid for it, or null). */
async function placesOf(userId) {
    const booked = await workshop_reservation_model.findAll({ where: { user_id: userId }, attributes: ['workshop_id'] });
    const workshops = await magazine_workshop_model.findAll({ where: { id_workshop: booked.map((r) => r.workshop_id) } });
    const coming = workshops.filter((w) => !hasStarted(w));
    return Promise.all(coming.map(async (workshop) => ({ workshop, payment: await paidPlaceOf(workshop.id_workshop, userId) })));
}

/** What deleting this account means, for whoever is about to decide it. */
export async function effectsOf(userId) {
    const [credits, places, exhibition] = await Promise.all([
        creditsOf(userId),
        placesOf(userId),
        gallery_exhibition_model.findOne({ where: { user_id: userId }, attributes: ['id_exhibition'] })
    ]);
    return {
        credits,
        places: places.map(({ workshop, payment }) => ({
            id_workshop: workshop.id_workshop,
            title: workshop.title_workshop,
            date: workshop.date_workshop,
            paid_cents: payment?.amount_cents || 0
        })),
        exhibition: exhibition
            ? { pieces: await gallery_piece_model.count({ where: { exhibition_id: exhibition.id_exhibition } }) }
            : null
    };
}

// Payment pages of a workshop's place left open: nobody can pay on them now.
async function closeOpenPayments(userId) {
    const open = await workshop_payment_model.findAll({ where: { user_id: userId, status: 'pending' } });
    for (const payment of open) {
        // Refused when it's already closed: the same for us.
        if (stripe) await stripe.checkout.sessions.expire(payment.stripe_session_id).catch(() => {});
        await payment.update({ status: 'expired' });
    }
}

const removing = new Set();

/** Deletes `user` (a user_model instance). Throws AccountRemovalError. */
export async function removeAccount(user) {
    const id = user.id_user;
    if (removing.has(id)) throw new AccountRemovalError('Esta cuenta ya se está borrando', 'in_progress');
    removing.add(id);
    try {
        await closeOpenPayments(id);
        for (const { workshop } of await placesOf(id)) {
            const refund = await refundPlaceOf(workshop, id, 'account');
            if (refund.error) {
                throw new AccountRemovalError('No se pudo devolver en Stripe el dinero de su plaza en un taller: la cuenta no se ha borrado. Inténtalo de nuevo', 'refund_failed');
            }
            await workshop_reservation_model.destroy({ where: { workshop_id: workshop.id_workshop, user_id: id } });
            // While there's still someone to write to.
            if (refund.payment) await tellPlace(refund.payment, 'removed', workshop, { date: workshop.date_workshop || null });
        }
        try {
            await cancelMembershipOf(id);
        } catch (err) {
            console.error(`[account] ${id}: the membership couldn't be cancelled:`, err.message);
            throw new AccountRemovalError('No se pudo cancelar su cuota de socio/a en Stripe: la cuenta no se ha borrado. Inténtalo de nuevo', 'stripe_cancel_failed');
        }

        await passCreditsToMagazine(user);
        const exhibition = await gallery_exhibition_model.findOne({ where: { user_id: id } });
        if (exhibition) await removeExhibition(exhibition);

        // Tables with no foreign key to the account.
        await Promise.all([
            workshop_reservation_model.destroy({ where: { user_id: id } }),
            workshop_spot_request_model.destroy({ where: { user_id: id } }),
            workshop_block_model.destroy({ where: { user_id: id } }),
            workshop_invitation_model.destroy({ where: { [Op.or]: [{ inviter_user_id: id }, { invitee_user_id: id }] } }),
            article_author_invitation_model.destroy({ where: { [Op.or]: [{ inviter_user_id: id }, { invitee_user_id: id }] } })
        ]);

        // Their files: found through rows that go with the account.
        const quietly = (what) => (err) => console.error(`[account] ${id}: ${what}:`, err.message);
        await removeProposalFilesOf(id).catch(quietly('proposal files'));
        await removeEntryFilesOfUser(id).catch(quietly('contest entry files'));
        const profile = await author_profile_model.findOne({ where: { user_id: id }, attributes: ['profile_image'] });

        await user.destroy();

        await removeOwnPhotos(user);
        if (profile?.profile_image) {
            await fs.rm(path.join(UPLOADS_DIR, 'author-profiles', path.basename(profile.profile_image)), { force: true }).catch(quietly('author photo'));
        }
        // No account, no session.
        forgetSessionVersion(id);
    } finally {
        removing.delete(id);
    }
}
