// back-end/controllers/user/user_deletion_controller.js
//
// Deleting someone's account (Admin › Usuarios), super admins only. The
// user's decision, 2026-12-29:
//   - someone who pays no fee: any super admin deletes it, at once;
//   - a paying member: it ends their fee in Stripe, so every super admin has
//     to approve it — whoever asks counts as one. No exceptions, the
//     presidency included (unlike publishing: utils/review.js). The last
//     approval deletes it. Any super admin can turn it down.
// A super admin's account isn't deleted: they stop being one first.
// Whether someone pays is asked again (to Stripe too) each time something is
// decided: the fee may have started or ended since. If Stripe fails when it's
// already approved, the request stays, `ready`: anyone tries again.
//
//   GET    /user/deletions             the requests waiting (Admin › Pendientes)
//   GET    /user/deletions/:id_user    what deleting this account means
//   POST   /user/deletions/:id_user    { reason?, expect? } delete it, or ask for it
//   PATCH  /user/deletions/:id_user/approve
//   DELETE /user/deletions/:id_user    { reason? } turned down or withdrawn
import user_model from "../../models/user_model.js";
import content_approval_model from "../../models/content_approval_model.js";
import user_deletion_request_model from "../../models/user_deletion_request_model.js";
import user_notification_model from "../../models/user_notification_model.js";
import { Op } from "sequelize";
import { positiveId, requireSuperAdmin, roleSnapshot } from "../../utils/authHelper.js";
import { reviewStates, superAdmins } from "../../utils/review.js";
import { membershipNow } from "../subscription/subscription_api_controller.js";
import { AccountRemovalError, effectsOf, removeAccount } from "./account_removal.js";

const KIND = 'user';
const clean = (v) => String(v ?? '').trim().slice(0, 500) || null;
const personOf = (u) => u && { id_user: u.id_user, name_user: u.name_user, email_user: u.email_user, image_user: u.image_user };

const STRIPE_DOWN = { error: 'No se pudo consultar su cuota en Stripe: no se ha hecho ningún cambio. Inténtalo de nuevo', code: 'stripe_unavailable' };

/** Its handler: super admins only, and an account that can be deleted
 *  (`any`: or not — turning down a request about one that no longer can). */
const about = (run, { any = false } = {}) => async (req, res) => {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const id = positiveId(req.params.id_user);
        const target = id && await user_model.findByPk(id);
        if (!target) return res.status(404).json({ error: 'Usuario no encontrado', code: 'not_found' });
        if (!any && target.id_user === admin.id_user) {
            return res.status(400).json({ error: 'No puedes borrar tu propia cuenta', code: 'own_account' });
        }
        if (!any && roleSnapshot(target).isSuperAdmin) {
            return res.status(400).json({ error: 'Es super admin: antes de borrar su cuenta, quítale ese papel', code: 'super_admin' });
        }
        await run(req, res, { admin, target });
    } catch (err) {
        if (err instanceof AccountRemovalError) return res.status(err.code === 'in_progress' ? 409 : 502).json({ error: err.message, code: err.code });
        console.error('-> user_deletion_controller:', err);
        res.status(500).json({ error: 'Error al borrar el usuario' });
    }
};

/** Their fee as Stripe has it now, or null after answering that it couldn't be known. */
async function membershipOr502(res, userId) {
    try {
        return await membershipNow(userId);
    } catch (err) {
        console.error('-> user_deletion_controller - Stripe:', err.message);
        res.status(502).json(STRIPE_DOWN);
        return null;
    }
}

const noticeKey = (id) => `user-deletion-${id}-`;

/** The bell of some super admins. `what`: notifications.userDeletion.<what>. */
async function tell(ids, target, what, values) {
    if (!ids.length) return;
    const stamp = Date.now();
    await user_notification_model.bulkCreate(ids.map((user_id) => ({
        user_id,
        notif_key: `${noticeKey(target.id_user)}${stamp}`,
        type_notification: 'user-deletion',
        payload_notification: {
            title: { k: `notifications.userDeletion.${what}.title`, o: { person: target.name_user } },
            message: { k: `notifications.userDeletion.${what}.text`, o: values },
            target: { kind: 'admin', tab: what === 'asked' ? 'pending' : 'users' }
        },
        event_at: new Date(stamp)
    })), { ignoreDuplicates: true }).catch((err) => console.warn('[user-deletion] bell notices:', err.message));
}

/** The request is over: its approvals and what the bell said about it go. */
async function forgetRequest(userId) {
    await user_deletion_request_model.destroy({ where: { user_id: userId } });
    await content_approval_model.destroy({ where: { kind: KIND, item_id: userId } });
    await user_notification_model.destroy({ where: { notif_key: { [Op.like]: `${noticeKey(userId)}%` } } });
}

const allApproved = async (userId) => {
    const state = (await reviewStates(KIND, [userId])).get(userId);
    return state.total > 0 && state.count === state.total;
};

/** It goes now, and those who asked for it or approved it are told. */
async function carryOut(admin, target, { wasMember }) {
    const request = await user_deletion_request_model.findOne({ where: { user_id: target.id_user } });
    const others = request ? (await superAdmins()).map((a) => a.id_user).filter((id) => id !== admin.id_user) : [];
    await removeAccount(target);
    await forgetRequest(target.id_user);
    await tell(others, target, 'done', { name: admin.name_user });
    console.log(`[account] ${target.id_user} deleted by ${admin.id_user}${wasMember ? ' (paying member, approved by every super admin)' : ''}`);
}

const DELETED = {
    member: 'Cuenta borrada y cuota cancelada en Stripe',
    plain: 'Cuenta borrada'
};
const deleted = (res, member) => res.json({ error: null, data: { deleted: true }, success: member ? DELETED.member : DELETED.plain });

/** `admin` approves; with everyone's, it goes. */
async function approveAndSettle(res, admin, target) {
    await content_approval_model.findOrCreate({ where: { kind: KIND, item_id: target.id_user, user_id: admin.id_user } });
    if (await allApproved(target.id_user)) {
        await carryOut(admin, target, { wasMember: true });
        deleted(res, true);
        return true;
    }
    return false;
}

const preview = about(async (req, res, { target }) => {
    const member = await membershipOr502(res, target.id_user);
    if (!member) return;
    const waiting = await user_deletion_request_model.count({ where: { user_id: target.id_user } });
    res.json({ error: null, data: { user: personOf(target), member, needs_approval: member.paid, requested: waiting > 0, effects: await effectsOf(target.id_user) } });
});

const remove = about(async (req, res, { admin, target }) => {
    const member = await membershipOr502(res, target.id_user);
    if (!member) return;
    // What they were told would happen isn't what would happen now: they decide again.
    const { expect } = req.body || {};
    if (expect && expect !== (member.paid ? 'approval' : 'delete')) {
        return res.status(409).json({ error: 'Su situación como socio/a ha cambiado: revísala antes de decidir', code: 'changed' });
    }
    if (!member.paid) {
        await carryOut(admin, target, { wasMember: false });
        return deleted(res, false);
    }
    const [, created] = await user_deletion_request_model.findOrCreate({
        where: { user_id: target.id_user },
        defaults: { requested_by: admin.id_user, reason_request: clean(req.body?.reason) }
    });
    if (created) await content_approval_model.destroy({ where: { kind: KIND, item_id: target.id_user } });
    if (await approveAndSettle(res, admin, target)) return;
    if (created) {
        const others = (await superAdmins()).map((a) => a.id_user).filter((id) => id !== admin.id_user);
        await tell(others, target, 'asked', { name: admin.name_user });
    }
    res.json({ error: null, data: { deleted: false }, success: 'Petición enviada: su cuenta se borrará cuando lo aprueben todos los super admins' });
});

const approve = about(async (req, res, { admin, target }) => {
    const request = await user_deletion_request_model.findOne({ where: { user_id: target.id_user } });
    if (!request) return res.status(404).json({ error: 'Esta petición ya no está pendiente', code: 'not_pending' });
    const member = await membershipOr502(res, target.id_user);
    if (!member) return;
    // They've stopped paying meanwhile: nobody else has to approve it.
    if (!member.paid) {
        await carryOut(admin, target, { wasMember: false });
        return deleted(res, false);
    }
    if (await approveAndSettle(res, admin, target)) return;
    res.json({ error: null, data: { deleted: false }, success: 'Aprobado: falta que lo aprueben los demás super admins' });
});

const turnDown = about(async (req, res, { admin, target }) => {
    const request = await user_deletion_request_model.findOne({ where: { user_id: target.id_user } });
    if (!request) return res.status(404).json({ error: 'Esta petición ya no está pendiente', code: 'not_pending' });
    const withdrawn = request.requested_by === admin.id_user;
    const reason = clean(req.body?.reason);
    await forgetRequest(target.id_user);
    if (!withdrawn) await tell([request.requested_by], target, reason ? 'refusedWhy' : 'refused', { name: admin.name_user, reason });
    res.json({ error: null, success: withdrawn ? 'Petición retirada: la cuenta sigue como estaba' : 'Petición rechazada: la cuenta sigue como estaba' });
}, { any: true });

async function pending(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const requests = await user_deletion_request_model.findAll({ include: [{ model: user_model, as: 'user' }], order: [['created_at', 'ASC']] });
        const states = await reviewStates(KIND, requests.map((r) => r.user_id), admin.id_user);
        const names = new Map((await superAdmins()).map((a) => [a.id_user, a.name_user]));
        const data = await Promise.all(requests.filter((r) => r.user).map(async (r) => {
            const review_state = states.get(r.user_id);
            // As it was last known (asked again when it's decided).
            const member = await membershipNow(r.user_id, { ask: false });
            return {
                ...personOf(r.user),
                requested_by: { id_user: r.requested_by, name_user: names.get(r.requested_by) || null },
                reason: r.reason_request,
                created_at: r.created_at,
                member,
                effects: await effectsOf(r.user_id),
                review_state,
                // Only the deed is missing: everyone has approved it (Stripe
                // failed then, or a super admin less), or they pay no more.
                ready: !member.paid || review_state.count === review_state.total
            };
        }));
        res.json({ error: null, data });
    } catch (err) {
        console.error('-> user_deletion_controller - pending():', err);
        res.status(500).json({ error: 'Error al obtener las peticiones' });
    }
}

export default { pending, preview, remove, approve, turnDown };
