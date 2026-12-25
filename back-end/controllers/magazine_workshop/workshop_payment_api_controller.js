// back-end/controllers/magazine_workshop/workshop_payment_api_controller.js
//
// Paying a place in a workshop for socios/as without being one (user,
// 2026-12-19): the workshop's `price_workshop`, on Stripe's Checkout page —
// card data never touches this server. Socios/as (paying or complimentary)
// and super admins book without paying, as before.
//
//   POST /magazine-workshop/checkout/:id_workshop
//        → { url } of a Checkout session. While it's open (30 minutes) the
//          place is held for them (workshop_payments 'pending'), so nobody
//          takes it while they pay.
//   GET  /magazine-workshop/checkout/:id_workshop/confirm?session_id=…
//        → on their way back from Stripe: if it's paid, the booking is made
//          now (the webhook may come a moment later — it's idempotent).
//   Webhook (subscription_api_controller.handleWebhook): checkout.session.
//        completed with metadata.kind 'workshop' → finalizeWorkshopPayment;
//        checkout.session.expired → the place goes back.
//
// Until MEMBERSHIP_PUBLIC is 'true', only admins and super admins can pay
// (Stripe may still be in test mode).
import sequelize from "../../config/sequelize.js";
import { getRequestUser, roleSnapshot } from "../../utils/authHelper.js";
import { requestLang } from "../../i18n/translateResponses.js";
import { stripe, frontendUrl, stripeLocale } from "../../utils/stripeClient.js";
import magazine_workshop_model from "../../models/magazine_workshop_model.js";
import workshop_reservation_model from "../../models/workshop_reservation_model.js";
import workshop_spot_request_model from "../../models/workshop_spot_request_model.js";
import workshop_payment_model from "../../models/workshop_payment_model.js";
import workshop_invitation_model from "../../models/workshop_invitation_model.js";
import magazineWorkshopController, { isContest, priceOf } from "./magazine_workshop_controller.js";
import { paymentsOpenFor } from "./magazine_workshop_api_controller.js";
import { allowanceOf, standingOn } from "./workshop_allowance.js";
import { refundPayment, tellPlace, later } from "./workshop_refunds.js";

// Stripe keeps a Checkout session open at least 30 minutes.
const HOLD_SECONDS = 31 * 60;

// Under the pay button on Stripe's page: the key rule of the conditions of
// the workshops (?legal=talleres), as on the workshop's page.
const CHECKOUT_NOTE = {
    es: 'Plaza en un taller de la Asociación Cultural La Rabia. Si no puedes venir, el importe no se devuelve; si La Rabia cancela el taller o cambia su fecha, sí. Condiciones: larabiamag.com/?legal=talleres',
    en: 'A place in a workshop of the Asociación Cultural La Rabia. If you can\'t come, it isn\'t refunded; if La Rabia cancels the workshop or changes its date, it is. Conditions: larabiamag.com/?legal=talleres',
    eu: 'La Rabia Kultur Elkartearen tailer batean plaza. Ezin baduzu etorri, ez da itzultzen; La Rabiak tailerra bertan behera uzten badu edo data aldatzen badu, bai. Baldintzak: larabiamag.com/?legal=talleres'
};

const madridDate = (d) => (d ? new Date(d).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
}) : null);

/**
 * The booking of a paid Checkout session (idempotent: the webhook and the
 * return from Stripe may both call it). Returns the payment row, or null when
 * the session isn't a paid workshop place.
 */
export async function finalizeWorkshopPayment(session) {
    if (session?.metadata?.kind !== 'workshop' || session.payment_status !== 'paid') return null;
    const workshopId = Number(session.metadata.workshop_id);
    const userId = Number(session.metadata.user_id);
    if (!workshopId || !userId) return null;
    let gone = false;
    const done = await sequelize.transaction(async (transaction) => {
        let payment = await workshop_payment_model.findOne({
            where: { stripe_session_id: session.id }, transaction, lock: transaction.LOCK.UPDATE
        });
        // Already settled (paid, or since refunded / released): as it is.
        if (payment && ['paid', 'refunded', 'released'].includes(payment.status)) return payment;
        const intent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id || null;
        const values = {
            status: 'paid',
            paid_at: new Date(),
            stripe_payment_intent: intent,
            amount_cents: session.amount_total ?? payment?.amount_cents ?? 0,
            currency: session.currency || payment?.currency || 'eur'
        };
        if (payment) await payment.update(values, { transaction });
        else payment = await workshop_payment_model.create({ workshop_id: workshopId, user_id: userId, stripe_session_id: session.id, ...values }, { transaction });

        const workshop = await magazine_workshop_model.findByPk(workshopId, { transaction });
        if (!workshop || !workshop.active_workshop) {
            // Paid, but the workshop is gone (cancelled meanwhile): refunded below.
            gone = true;
            return payment;
        }
        const booked = await workshop_reservation_model.findOne({ where: { workshop_id: workshopId, user_id: userId }, transaction });
        if (!booked) await workshop_reservation_model.create({ workshop_id: workshopId, user_id: userId }, { transaction });
        // An extra place opened for them: now it's theirs; a pending request is moot.
        await workshop_spot_request_model.update({ awaiting_payment: false }, { where: { workshop_id: workshopId, user_id: userId, status: 'accepted' }, transaction });
        await workshop_spot_request_model.update({ status: 'withdrawn' }, { where: { workshop_id: workshopId, user_id: userId, status: 'pending' }, transaction });
        // Invited (not a socio/a, a workshop for socios/as): paying the place
        // is their answer — the invitation is accepted, and the inviter told.
        await workshop_invitation_model.update(
            { status: 'accepted', responded_at: new Date(), inviter_seen: false },
            { where: { workshop_id: workshopId, invitee_user_id: userId, status: 'pending' }, transaction }
        );
        console.log(`[workshop-payment] paid ${session.id} workshop ${workshopId} user ${userId} ${values.amount_cents} ${values.currency}`);
        return payment;
    });
    if (gone && done?.status === 'paid') {
        try {
            await refundPayment(done, 'gone');
            later(() => tellPlace(done, 'gone', null));
        } catch (err) {
            console.error(`[workshop-payment] PAID session ${session.id} for missing workshop ${workshopId} (user ${userId}) — refund it by hand in Stripe: ${err.message}`);
        }
    }
    return done;
}

/** A Checkout session that expired unpaid: the held place goes back. */
export async function expireWorkshopPayment(session) {
    if (session?.metadata?.kind !== 'workshop') return;
    await workshop_payment_model.update({ status: 'expired' }, { where: { stripe_session_id: session.id, status: 'pending' } });
}

// POST /checkout/:id_workshop
async function createCheckout(req, res) {
    try {
        if (!stripe) return res.status(503).json({ error: 'Los pagos online todavía no están disponibles', code: 'payments_off' });
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para reservar plaza', code: 'login_required' });
        if (!paymentsOpenFor(user)) {
            return res.status(403).json({ error: 'El pago online de los talleres todavía no está abierto', code: 'not_open' });
        }
        const id = Number(req.params.id_workshop);
        const workshop = await magazine_workshop_model.findByPk(id);
        if (!workshop || !workshop.active_workshop || isContest(workshop)) return res.status(404).json({ error: 'Taller no encontrado' });
        // Not published (in review, or sent back): no new places (utils/review.js).
        if (workshop.review_status_workshop !== 'approved') return res.status(409).json({ error: 'Este taller está en revisión: todavía no se puede reservar', code: 'in_review' });
        if (magazineWorkshopController.isPastWorkshop(workshop)) return res.status(409).json({ error: 'Este taller ya ha terminado', code: 'finished' });
        const price = priceOf(workshop);
        if (workshop.free_workshop) return res.status(409).json({ error: 'Este taller es gratuito: reserva tu plaza sin pagar', code: 'free' });
        if (!price) return res.status(409).json({ error: 'Este taller no tiene precio para quien no es socio/a', code: 'no_price' });
        // A socio/a with workshops left that month books it without paying;
        // past them (workshop_allowance.js), they can pay like anyone else.
        // A super admin can pay it anyway, to try the payments for real
        // («Probar el pago», body { test: true } — 2026-12-22).
        const testPayment = req.body?.test === true && roleSnapshot(user).isSuperAdmin;
        if (!testPayment && standingOn(await allowanceOf(user), workshop).free) return res.status(409).json({ error: 'Eres socio/a: reserva tu plaza sin pagar', code: 'member' });
        if (await magazineWorkshopController.isBlocked(id, user.id_user)) return res.status(403).json({ error: 'No puedes reservar plaza en este taller', code: 'blocked' });
        if (await workshop_reservation_model.findOne({ where: { workshop_id: id, user_id: user.id_user } })) {
            return res.status(409).json({ error: 'Ya tienes una reserva en este taller', code: 'reserved' });
        }

        // Already paying it (an open session): the same page.
        const open = await workshop_payment_model.findOne({
            where: { workshop_id: id, user_id: user.id_user, status: 'pending' },
            order: [['created_at', 'DESC']]
        });
        if (open && open.expires_at > new Date()) {
            const session = await stripe.checkout.sessions.retrieve(open.stripe_session_id);
            if (session.status === 'open' && session.url) return res.json({ error: null, data: { url: session.url } });
            if (session.payment_status === 'paid') {
                await finalizeWorkshopPayment(session);
                return res.json({ error: null, data: { status: 'paid' }, success: 'Pago recibido: tu plaza está reservada' });
            }
            await open.update({ status: 'expired' });
        }

        // A place for them: free, or an extra one opened for them to pay.
        const capacity = workshop.capacity_workshop;
        if (capacity != null && !(await magazineWorkshopController.holdsPayingPlace(id, user.id_user))) {
            const booked = await workshop_reservation_model.count({ where: { workshop_id: id } });
            const held = await magazineWorkshopController.countHeldPlaces(id, user.id_user);
            if (booked + held >= capacity) return res.status(409).json({ error: 'El taller está completo', code: 'full' });
        }

        const lang = requestLang(req);
        const when = madridDate(workshop.date_workshop);
        const expiresAt = Math.floor(Date.now() / 1000) + HOLD_SECONDS;
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            customer_email: user.email_user || undefined,
            client_reference_id: String(user.id_user),
            line_items: [{
                quantity: 1,
                price_data: {
                    currency: 'eur',
                    unit_amount: Math.round(price * 100),
                    product_data: {
                        name: workshop.title_workshop,
                        ...(when || workshop.location_workshop
                            ? { description: [when, workshop.location_workshop].filter(Boolean).join(' · ') }
                            : {})
                    }
                }
            }],
            metadata: { kind: 'workshop', workshop_id: String(id), user_id: String(user.id_user), ...(testPayment ? { test: 'true' } : {}) },
            payment_intent_data: {
                description: `${testPayment ? 'PRUEBA · ' : ''}Taller ${id}: ${workshop.title_workshop}`.slice(0, 1000),
                metadata: { kind: 'workshop', workshop_id: String(id), user_id: String(user.id_user), ...(testPayment ? { test: 'true' } : {}) }
            },
            expires_at: expiresAt,
            locale: stripeLocale(req),
            custom_text: { submit: { message: CHECKOUT_NOTE[lang] || CHECKOUT_NOTE.es } },
            success_url: `${frontendUrl()}/?workshop=${id}&payment=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${frontendUrl()}/?workshop=${id}&payment=cancel`
        });
        await workshop_payment_model.create({
            workshop_id: id,
            user_id: user.id_user,
            workshop_title: String(workshop.title_workshop || '').slice(0, 255),
            amount_cents: Math.round(price * 100),
            currency: 'eur',
            status: 'pending',
            stripe_session_id: session.id,
            expires_at: new Date(expiresAt * 1000),
            lang_payment: ['es', 'en', 'eu'].includes(lang) ? lang : 'es'
        });
        console.log(`[workshop-payment] checkout ${session.id} workshop ${id} user ${user.id_user}${testPayment ? ' (super admin test)' : ''}`);
        res.json({ error: null, data: { url: session.url } });
    } catch (err) {
        console.error('[workshop-payment] checkout error:', err.message);
        res.status(500).json({ error: 'No se pudo iniciar el pago. Inténtalo de nuevo.' });
    }
}

// GET /checkout/:id_workshop/confirm?session_id=…
async function confirmCheckout(req, res) {
    try {
        if (!stripe) return res.status(503).json({ error: 'Los pagos online todavía no están disponibles', code: 'payments_off' });
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión', code: 'login_required' });
        const sessionId = String(req.query.session_id || '');
        if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return res.status(400).json({ error: 'Pago no encontrado' });
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (session?.metadata?.kind !== 'workshop'
            || Number(session.metadata.user_id) !== Number(user.id_user)
            || Number(session.metadata.workshop_id) !== Number(req.params.id_workshop)) {
            return res.status(404).json({ error: 'Pago no encontrado' });
        }
        if (session.payment_status === 'paid') {
            await finalizeWorkshopPayment(session);
            return res.json({ error: null, data: { status: 'paid' }, success: 'Pago recibido: tu plaza está reservada' });
        }
        res.json({ error: null, data: { status: session.status } });
    } catch (err) {
        console.error('[workshop-payment] confirm error:', err.message);
        res.status(500).json({ error: 'No se pudo comprobar el pago' });
    }
}

export default { createCheckout, confirmCheckout };
