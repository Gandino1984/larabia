// back-end/controllers/magazine_workshop/workshop_refunds.js
//
// Refunds of paid workshop places — the conditions of the workshops
// (front-end legal/legalTexts.js › talleres, ?legal=talleres; the user's
// decisions, 2026-12-20):
//   - the person can't come: no refund. They can free their place for
//     someone else from the workshop's page (payment 'released');
//   - La Rabia cancels: the whole amount goes back, by itself, to the card it
//     was paid with (Stripe: 5–10 days), and they get an e-mail:
//       'cancelled' the workshop is deleted before it starts;
//       'removed'   its managers remove or block the person;
//       'gone'      a payment arrives for a workshop that's no longer there;
//       'date'      the date changes: they choose — keep the place, or cancel
//                   it with a refund until it starts (refund_offer_at).
// Workshops that have started are never refunded from here.
// Those who booked WITHOUT paying (socios/as, free workshops, invitations)
// are told too when it's cancelled or its date changes (unpaidBookers /
// tellBookers), in their interface's language (user.lang_user).
// The e-mails go after the answer (later): each one takes a moment.
import { stripe } from "../../utils/stripeClient.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import workshop_reservation_model from "../../models/workshop_reservation_model.js";
import user_model from "../../models/user_model.js";
import { sendWorkshopPlaceEmail } from "../../services/emailService.js";
import { langOf } from "../../utils/userLang.js";

/** Runs it once the answer has gone (e-mails take a moment each). */
export function later(fn) {
    setImmediate(() => Promise.resolve().then(fn).catch((err) => console.error('[workshop-notices] e-mails:', err.message)));
}

// Dates from the database are UTC (as in magazine_workshop_controller.js).
const utcDate = (v) => (v instanceof Date ? v : v ? new Date(String(v).replace(' ', 'T') + 'Z') : null);

/** Has the workshop started (its date and time are past)? */
export function hasStarted(workshop) {
    const d = utcDate(workshop?.date_workshop);
    return !!d && !Number.isNaN(d.getTime()) && d <= new Date();
}

/** The same start (to the minute)? Both empty counts as the same. */
export function sameStart(a, b) {
    const x = utcDate(a);
    const y = utcDate(b);
    if (!x || !y) return !x && !y;
    return Math.floor(x.getTime() / 60000) === Math.floor(y.getTime() / 60000);
}

/** Their place, if they paid it: the 'paid' payment, or null. */
export function paidPlaceOf(workshopId, userId) {
    return workshop_payment_model.findOne({
        where: { workshop_id: workshopId, user_id: userId, status: 'paid' },
        order: [['paid_at', 'DESC']]
    });
}

async function intentOf(payment) {
    if (payment.stripe_payment_intent) return payment.stripe_payment_intent;
    const session = await stripe.checkout.sessions.retrieve(payment.stripe_session_id);
    const id = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id || null;
    if (id) await payment.update({ stripe_payment_intent: id });
    return id;
}

/**
 * Gives the whole amount of one paid place back. Throws if Stripe can't (the
 * payment then stays 'paid', so trying again is safe; Stripe also gets the
 * same idempotency key for the same payment).
 */
export async function refundPayment(payment, why) {
    if (payment.status === 'refunded') return payment;
    if (payment.status !== 'paid') throw new Error(`payment ${payment.id_payment} is ${payment.status}`);
    if (!stripe) throw new Error('Stripe is not configured');
    const intent = await intentOf(payment);
    if (!intent) throw new Error(`payment ${payment.id_payment} has no payment intent`);
    let refundId = null;
    try {
        const refund = await stripe.refunds.create(
            {
                payment_intent: intent,
                metadata: { kind: 'workshop', why, workshop_id: String(payment.workshop_id), user_id: String(payment.user_id) }
            },
            { idempotencyKey: `workshop-refund-${payment.id_payment}` }
        );
        refundId = refund.id;
    } catch (err) {
        // Already given back by hand in Stripe's dashboard: it's refunded.
        if (err?.code !== 'charge_already_refunded') throw err;
    }
    await payment.update({ status: 'refunded', refunded_at: new Date(), stripe_refund_id: refundId });
    console.log(`[workshop-payment] refunded payment ${payment.id_payment} (${why}) workshop ${payment.workshop_id} user ${payment.user_id} ${payment.amount_cents} ${payment.currency} → ${refundId || 'already refunded'}`);
    return payment;
}

/** Tells the person what happened to their paid place (best effort). */
export async function tellPlace(payment, kind, workshop, extra = {}) {
    try {
        const user = await user_model.findByPk(payment.user_id, { attributes: ['email_user', 'name_user', 'lang_user'] });
        if (!user?.email_user) return false;
        return await sendWorkshopPlaceEmail({
            kind,
            userEmail: user.email_user,
            userName: user.name_user,
            title: workshop?.title_workshop || payment.workshop_title || '',
            amountCents: payment.amount_cents,
            currency: payment.currency,
            lang: payment.lang_payment || langOf(user),
            workshopId: workshop?.id_workshop || null,
            ...extra
        });
    } catch (err) {
        console.error(`[workshop-payment] e-mail (${kind}) to user ${payment.user_id} failed:`, err.message);
        return false;
    }
}

const REFUND_FAILED = 'No se pudo devolver el dinero en Stripe: no se ha hecho ningún cambio. Inténtalo de nuevo';

/**
 * La Rabia cancels one person's place (its managers remove or block them):
 * refund it BEFORE the place goes. { payment } (null if they hadn't paid, or
 * it has started), or { error, code } and nothing should change.
 */
export async function refundPlaceOf(workshop, userId, why = 'removed') {
    const payment = await paidPlaceOf(workshop.id_workshop, userId);
    if (!payment || hasStarted(workshop)) return { payment: null };
    try {
        await refundPayment(payment, why);
        return { payment };
    } catch (err) {
        console.error(`[workshop-payment] refund of payment ${payment.id_payment} failed:`, err.message);
        return { error: REFUND_FAILED, code: 'refund_failed' };
    }
}

/**
 * The workshop is cancelled (deleted before it starts): every paid place
 * back. { refunded: [payments], failed: [payments] } — with any failure the
 * workshop must stay (trying again refunds the rest).
 */
export async function refundWorkshop(workshop) {
    const out = { refunded: [], failed: [] };
    if (hasStarted(workshop)) return out;
    const payments = await workshop_payment_model.findAll({ where: { workshop_id: workshop.id_workshop, status: 'paid' } });
    for (const payment of payments) {
        try {
            await refundPayment(payment, 'cancelled');
            out.refunded.push(payment);
        } catch (err) {
            console.error(`[workshop-payment] refund of payment ${payment.id_payment} failed:`, err.message);
            out.failed.push(payment);
        }
    }
    return out;
}

/**
 * The date changed: everyone holding a paid place may now cancel it with a
 * refund until it starts, and is told by e-mail. How many were told.
 */
export async function offerRefunds(workshop, oldDate) {
    if (hasStarted(workshop)) return 0;
    const payments = await workshop_payment_model.findAll({ where: { workshop_id: workshop.id_workshop, status: 'paid' } });
    const offered = [];
    for (const payment of payments) {
        const booked = await workshop_reservation_model.findOne({ where: { workshop_id: workshop.id_workshop, user_id: payment.user_id } });
        if (!booked) continue;
        if (!payment.refund_offer_at) await payment.update({ refund_offer_at: new Date() });
        offered.push(payment);
    }
    later(async () => {
        for (const payment of offered) await tellPlace(payment, 'date', workshop, { oldDate, newDate: workshop.date_workshop });
    });
    return offered.length;
}

/**
 * Who booked without paying — socios/as, free workshops, invitations: their
 * accounts (with an e-mail). Read it BEFORE refunding or deleting anything.
 */
export async function unpaidBookers(workshopId) {
    const reservations = await workshop_reservation_model.findAll({ where: { workshop_id: workshopId }, attributes: ['user_id'] });
    const paid = new Set((await workshop_payment_model.findAll({ where: { workshop_id: workshopId, status: 'paid' }, attributes: ['user_id'] })).map((p) => p.user_id));
    const ids = [...new Set(reservations.map((r) => r.user_id))].filter((id) => !paid.has(id));
    if (!ids.length) return [];
    const people = await user_model.findAll({ where: { id_user: ids }, attributes: ['id_user', 'email_user', 'name_user', 'lang_user'] });
    return people.filter((p) => p.email_user);
}

/** E-mails them one after another ('cancelled_booking' | 'date_booking'). */
export async function tellBookers(people, kind, workshop, extra = {}) {
    let sent = 0;
    for (const person of people) {
        const ok = await sendWorkshopPlaceEmail({
            kind,
            userEmail: person.email_user,
            userName: person.name_user,
            title: workshop.title_workshop || '',
            lang: langOf(person),
            workshopId: workshop.id_workshop,
            ...extra
        });
        if (ok) sent++;
    }
    console.log(`[workshop-notices] ${kind} workshop ${workshop.id_workshop}: ${sent}/${people.length} e-mails sent`);
    return sent;
}

export { REFUND_FAILED };
