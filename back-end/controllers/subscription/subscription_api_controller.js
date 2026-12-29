// back-end/controllers/subscription/subscription_api_controller.js
//
// Paid memberships with Stripe, in three levels (utils/membershipTiers.js:
// 3 €, 5 € or 10 € a month — 2, 5 or every workshop). Payment happens on
// Stripe's hosted Checkout page — card data never touches this server. Stripe
// reports every change (created, renewed, cancelled, payment failed) through
// the webhook, which keeps `reader_subscriptions` in sync.
//
// Configuration (.env):
//   STRIPE_SECRET_KEY       sk_test_… / sk_live_…
//   STRIPE_WEBHOOK_SECRET   whsec_… (from the webhook endpoint in Stripe)
//   STRIPE_PRICE_M3 / _M5 / _M10  price_… (the levels' recurring monthly
//                           prices; STRIPE_PRICE_MONTHLY still counts as M5)
//   STRIPE_PORTAL_CONFIGURATION  bpc_… (optional) the customer portal set up
//                           by scripts/stripe-setup.js; else Stripe's default
//   FRONTEND_URL            where Stripe sends the reader back
//   MEMBERSHIP_PUBLIC       'true' = anyone can become a member. Otherwise
//                           (default) only admins and super admins see «Hazte
//                           socio/a» and can pay — to test it before opening it.
// Until STRIPE_SECRET_KEY and at least one price are set, the feature reports
// itself as disabled and the front-end hides the subscribe button.
// Setting up a Stripe account (live or test): scripts/stripe-setup.js and
// README › Membership with Stripe.
//
// Super admins can also give a complimentary subscription (no Stripe): the
// reader is a subscriber like a paying one — same badge, workshops.
import { getRequestUser, roleSnapshot } from '../../utils/authHelper.js';
// One Stripe client for the whole back-end (utils/stripeClient.js).
import { stripe, frontendUrl, paymentsPublic, stripeLocale } from '../../utils/stripeClient.js';
import { requestLang } from '../../i18n/translateResponses.js';
import user_model from '../../models/user_model.js';
import { TIERS, PLAN_KEYS, priceIdOf, planForPrice, tierOf, workshopLimitOfRow } from '../../utils/membershipTiers.js';
import reader_subscription_model, {
    ACTIVE_STATUSES, isPaid, isLiveSubscription, liveSubscriptionWhere
} from '../../models/reader_subscription_model.js';
// The same webhook also confirms the workshop places paid by non-members.
import { finalizeWorkshopPayment, expireWorkshopPayment } from '../magazine_workshop/workshop_payment_api_controller.js';

const isEnabled = () => !!stripe && TIERS.some((t) => priceIdOf(t.plan));
const isPublic = paymentsPublic;
// Under the pay button on Stripe's page: what is being paid for.
const CHECKOUT_NOTE = {
    es: 'Cuota de socia/o de la Asociación Cultural La Rabia. Sin permanencia: puedes darte de baja cuando quieras desde tu perfil.',
    en: 'Membership fee of the Asociación Cultural La Rabia. No commitment: you can cancel whenever you like from your profile.',
    eu: 'La Rabia Kultur Elkartearen bazkide-kuota. Iraunkortasunik gabe: nahi duzunean eman dezakezu baja zure profiletik.'
};

// Price amounts are read from Stripe once and cached (they rarely change).
let pricesCache = null;
let pricesCachedAt = 0;
async function getPrices() {
    if (pricesCache && Date.now() - pricesCachedAt < 10 * 60 * 1000) return pricesCache;
    const result = {};
    for (const tier of TIERS) {
        const priceId = priceIdOf(tier.plan);
        if (!priceId) continue;
        const price = await stripe.prices.retrieve(priceId);
        result[tier.plan] = {
            amount: price.unit_amount,      // in cents
            currency: price.currency,
            interval: price.recurring?.interval || null,
            workshops: tier.workshops       // a month without paying; null = all
        };
    }
    pricesCache = result;
    pricesCachedAt = Date.now();
    return result;
}

// Paying or complimentary.
const isActive = (row) => isLiveSubscription(row);
const serialize = (row) => {
    const paid = isPaid(row);
    const complimentary = !!row?.complimentary;
    return {
        active: isActive(row),
        paid,
        complimentary,
        status: row?.status || null,
        plan: paid ? (tierOf(row?.plan)?.plan || row?.plan || null) : null,
        // Workshops a month without paying (null = all; 0 = not a socio/a).
        workshops: isActive(row) ? workshopLimitOfRow(row) : 0,
        current_period_end: paid ? row?.current_period_end || null : null,
        cancel_at_period_end: !!row?.cancel_at_period_end,
        since: (!paid && complimentary ? row?.complimentary_at : null) || row?.created_at || null
    };
};

// ── Keeping `reader_subscriptions` in step with Stripe ──
//
// A reader has one row but can have several Stripe subscriptions (the
// customer is reused across checkouts — e.g. an abandoned first checkout left
// `incomplete`, then a second one that was paid). And Stripe's events arrive
// — and finish — in any order: a checkout sends `created` (incomplete) and
// `updated` (active) almost together. So the payload of an event is never
// written as is: for every event we read the customer's subscriptions as
// Stripe has them NOW and store the best one (the newest live one, else the
// one the event is about), one event at a time per customer.

// The subscription to store: the newest live one, else `preferredId`, else
// the newest.
function pickSubscription(subs, preferredId) {
    const newestFirst = [...subs].sort((a, b) => b.created - a.created);
    return newestFirst.find((s) => ACTIVE_STATUSES.includes(s.status))
        || newestFirst.find((s) => s.id === preferredId)
        || newestFirst[0]
        || null;
}

// Events for the same customer are handled one after another.
const customerQueues = new Map();
function inCustomerQueue(customerId, task) {
    const previous = customerQueues.get(customerId) || Promise.resolve();
    const next = previous.catch(() => {}).then(task);
    customerQueues.set(customerId, next);
    next.finally(() => { if (customerQueues.get(customerId) === next) customerQueues.delete(customerId); }).catch(() => {});
    return next;
}

// Copy the customer's current subscription (as Stripe has it now) onto the
// reader's row. `userIdHint` / `preferredId` come from the event.
async function syncCustomer(customerId, userIdHint, preferredId) {
    const list = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
    const sub = pickSubscription(list.data, preferredId);
    if (!sub) return null;
    const userId = Number(sub.metadata?.user_id || userIdHint) || null;
    let row = userId
        ? await reader_subscription_model.findOne({ where: { user_id: userId } })
        : null;
    if (!row) row = await reader_subscription_model.findOne({ where: { stripe_customer_id: customerId } });
    if (!row && !userId) {
        console.warn('[subscription] event for an unknown customer:', customerId);
        return null;
    }
    // An account that was deleted: no row for it — and nobody pays for it (a
    // payment page of theirs that was still open).
    if (!row && !(await user_model.count({ where: { id_user: userId } }))) {
        if (ACTIVE_STATUSES.includes(sub.status)) {
            await stripe.subscriptions.cancel(sub.id);
            console.warn(`[subscription] cancelled ${sub.id}: user ${userId} was deleted. Check in Stripe whether something was charged`);
        }
        return null;
    }
    const item = sub.items?.data?.[0];
    const periodEnd = sub.current_period_end ?? item?.current_period_end ?? null;
    const values = {
        stripe_customer_id: customerId,
        stripe_subscription_id: sub.id,
        status: sub.status,
        plan: planForPrice(item?.price?.id) || row?.plan || null,
        current_period_end: periodEnd ? new Date(periodEnd * 1000) : null,
        cancel_at_period_end: !!sub.cancel_at_period_end
    };
    if (row) await row.update(values);
    else row = await reader_subscription_model.create({ user_id: userId, ...values });
    subscribersCache = null;
    console.log(`[subscription] customer ${customerId} → ${sub.id} ${sub.status} (user ${row.user_id})`);
    return row;
}

// An event about `sub` (only its id, customer and metadata are used).
function syncSubscription(sub, userIdHint) {
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    if (!customerId) return Promise.resolve(null);
    const userId = Number(sub.metadata?.user_id || userIdHint) || null;
    return inCustomerQueue(customerId, () => syncCustomer(customerId, userId, sub.id));
}

// GET /subscription/config — is it on, and the plan prices.
async function getConfig(req, res) {
    if (!isEnabled()) return res.json({ error: null, data: { enabled: false, public: false } });
    try {
        res.json({ error: null, data: { enabled: true, public: isPublic(), prices: await getPrices() } });
    } catch (err) {
        console.error('[subscription] config error:', err.message);
        res.json({ error: null, data: { enabled: false, public: false } });
    }
}

// GET /subscription/me — the caller's subscription. When it isn't live but
// the reader has been through Checkout, ask Stripe again (at most every 15 s
// per reader): a missed or late event can't leave a paying reader without
// their subscription.
const lastSelfCheck = new Map();
async function getMine(req, res) {
    const user = await getRequestUser(req);
    if (!user) return res.status(403).json({ error: 'Autenticación requerida', code: 'login_required' });
    let row = await reader_subscription_model.findOne({ where: { user_id: user.id_user } });
    if (stripe && row?.stripe_customer_id && !isActive(row)
        && Date.now() - (lastSelfCheck.get(user.id_user) || 0) > 15 * 1000) {
        lastSelfCheck.set(user.id_user, Date.now());
        try {
            const customerId = row.stripe_customer_id;
            row = (await inCustomerQueue(customerId, () => syncCustomer(customerId, user.id_user, row.stripe_subscription_id))) || row;
        } catch (err) {
            console.warn('[subscription] self-check failed:', err.message);
        }
    }
    res.json({ error: null, data: serialize(row) });
}

// GET /subscription/status/:userId — public: is this user a subscriber (badge).
async function getStatus(req, res) {
    const userId = parseInt(req.params.userId, 10);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Usuario no válido' });
    const row = await reader_subscription_model.findOne({ where: { user_id: userId } });
    res.json({ error: null, data: { active: isActive(row) } });
}

// GET /subscription/subscribers — public: ids of the users with an active
// subscription (to mark their profile photos). Briefly cached.
let subscribersCache = null;
let subscribersCachedAt = 0;
async function getSubscribers(req, res) {
    try {
        if (!subscribersCache || Date.now() - subscribersCachedAt > 60 * 1000) {
            const rows = await reader_subscription_model.findAll({
                where: liveSubscriptionWhere(),
                attributes: ['user_id']
            });
            subscribersCache = rows.map((r) => r.user_id);
            subscribersCachedAt = Date.now();
        }
        res.json({ error: null, data: subscribersCache });
    } catch (err) {
        console.error('[subscription] subscribers error:', err.message);
        res.json({ error: null, data: [] });
    }
}

// Whether a stored Stripe customer exists in the account the key belongs to.
// One made in test mode doesn't exist in live mode (and the other way round),
// and a customer deleted in the Dashboard is gone too.
async function usableCustomer(customerId) {
    if (!customerId) return false;
    try {
        const customer = await stripe.customers.retrieve(customerId);
        return !customer.deleted;
    } catch (err) {
        if (err?.code === 'resource_missing' || err?.statusCode === 404) return false;
        throw err;
    }
}
const NO_STRIPE = {
    stripe_customer_id: null, stripe_subscription_id: null, status: null, plan: null,
    current_period_end: null, cancel_at_period_end: false
};

// POST /subscription/checkout { plan } — start Stripe Checkout; returns its URL.
async function createCheckout(req, res) {
    if (!isEnabled()) return res.status(503).json({ error: 'Todavía no es posible hacerse socio/a' });
    const user = await getRequestUser(req);
    if (!user) return res.status(403).json({ error: 'Inicia sesión para hacerte socio/a', code: 'login_required' });
    const role = roleSnapshot(user);
    if (!isPublic() && !role.isAdmin && !role.isSuperAdmin) {
        return res.status(403).json({ error: 'Hacerse socio/a todavía no está abierto', code: 'not_open' });
    }
    const plan = req.body?.plan;
    const priceId = PLAN_KEYS.includes(plan) ? priceIdOf(plan) : '';
    if (!priceId) return res.status(400).json({ error: 'Plan no válido' });

    try {
        let row = await reader_subscription_model.findOne({ where: { user_id: user.id_user } });
        // Stripe data from another account or mode (test → live): forgotten,
        // so it neither blocks joining nor breaks the payment (complimentary
        // memberships stay).
        if (row?.stripe_customer_id && !(await usableCustomer(row.stripe_customer_id))) {
            console.log(`[subscription] forgetting customer ${row.stripe_customer_id} of user ${user.id_user}: not in this Stripe account`);
            await row.update(NO_STRIPE);
            subscribersCache = null;
        }
        if (isActive(row)) return res.status(409).json({ error: 'Ya eres socio/a' });

        // One Stripe customer per user, reused across checkouts.
        let customerId = row?.stripe_customer_id;
        if (!customerId) {
            const customer = await stripe.customers.create({
                email: user.email_user || undefined,
                name: user.name_user || undefined,
                metadata: { user_id: String(user.id_user) }
            });
            customerId = customer.id;
            if (row) await row.update({ stripe_customer_id: customerId });
            else row = await reader_subscription_model.create({ user_id: user.id_user, stripe_customer_id: customerId });
        }

        const session = await stripe.checkout.sessions.create({
            mode: 'subscription',
            customer: customerId,
            client_reference_id: String(user.id_user),
            line_items: [{ price: priceId, quantity: 1 }],
            subscription_data: { metadata: { user_id: String(user.id_user), plan } },
            locale: stripeLocale(req),
            custom_text: { submit: { message: CHECKOUT_NOTE[requestLang(req)] || CHECKOUT_NOTE.es } },
            success_url: `${frontendUrl()}/?subscription=success`,
            cancel_url: `${frontendUrl()}/?subscription=cancel`
        });
        res.json({ error: null, data: { url: session.url } });
    } catch (err) {
        console.error('[subscription] checkout error:', err.message);
        res.status(500).json({ error: 'No se pudo iniciar el pago. Inténtalo de nuevo.' });
    }
}

// POST /subscription/portal — Stripe's customer portal (change card, cancel).
async function createPortal(req, res) {
    if (!stripe) return res.status(503).json({ error: 'Todavía no es posible hacerse socio/a' });
    const user = await getRequestUser(req);
    if (!user) return res.status(403).json({ error: 'Autenticación requerida', code: 'login_required' });
    const row = await reader_subscription_model.findOne({ where: { user_id: user.id_user } });
    if (!row?.stripe_customer_id) return res.status(404).json({ error: 'No eres socio/a' });
    try {
        const portal = await stripe.billingPortal.sessions.create({
            customer: row.stripe_customer_id,
            return_url: `${frontendUrl()}/`,
            locale: stripeLocale(req),
            ...(process.env.STRIPE_PORTAL_CONFIGURATION ? { configuration: process.env.STRIPE_PORTAL_CONFIGURATION } : {})
        });
        res.json({ error: null, data: { url: portal.url } });
    } catch (err) {
        console.error('[subscription] portal error:', err.message);
        res.status(500).json({ error: 'No se pudo abrir la gestión de tu cuota de socio/a' });
    }
}

// ── Deleting an account (controllers/user/account_removal.js) ──

/**
 * This person's membership: { paid, plan, current_period_end,
 * cancel_at_period_end, complimentary }. One who has been to Stripe but
 * doesn't count as paying is asked about there (an event may be on its way):
 * throws if Stripe can't be reached. `ask: false`: only what's stored.
 */
export async function membershipNow(userId, { ask = true } = {}) {
    let row = await reader_subscription_model.findOne({ where: { user_id: userId } });
    if (ask && stripe && row?.stripe_customer_id && !isPaid(row)) {
        const customerId = row.stripe_customer_id;
        try {
            row = (await inCustomerQueue(customerId, () => syncCustomer(customerId, userId, row.stripe_subscription_id))) || row;
        } catch (err) {
            if (!isGone(err)) throw err;
        }
    }
    const { paid, plan, current_period_end, cancel_at_period_end, complimentary } = serialize(row);
    return { paid, plan, current_period_end, cancel_at_period_end, complimentary };
}

// A customer from another Stripe account / mode (test → live) has nothing here.
const isGone = (err) => err?.code === 'resource_missing' || err?.statusCode === 404;

/**
 * Cancels, at once, every live Stripe subscription of this user's customer
 * (otherwise Stripe would keep charging a deleted account — security review,
 * 2026-12-19), closes the payment pages they left open and forgets the row.
 * Throws if Stripe can't be reached, so the caller doesn't delete the
 * account. What's already paid isn't given back. Returns how many were
 * cancelled.
 */
export async function cancelMembershipOf(userId) {
    const row = await reader_subscription_model.findOne({ where: { user_id: userId } });
    if (!row) return 0;
    let cancelled = 0;
    if (isPaid(row) && !stripe) throw new Error('Stripe is not configured');
    if (row.stripe_customer_id && stripe) {
        const customer = row.stripe_customer_id;
        let subs = [];
        try {
            for (const session of (await stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 })).data) {
                await stripe.checkout.sessions.expire(session.id);
            }
            subs = (await stripe.subscriptions.list({ customer, status: 'all', limit: 100 })).data;
        } catch (err) {
            if (!isGone(err)) throw err;
        }
        for (const sub of subs) {
            if (['canceled', 'incomplete_expired'].includes(sub.status)) continue;
            await stripe.subscriptions.cancel(sub.id);
            cancelled += 1;
            console.log(`[subscription] cancelled ${sub.id} (${sub.status}) of deleted user ${userId}`);
        }
    }
    await row.destroy();
    subscribersCache = null;
    return cancelled;
}

// ── Complimentary subscriptions (super admins) ──

/** The super admin making the request, or null after answering 403. */
async function requireSuperAdmin(req, res) {
    const user = await getRequestUser(req);
    if (user && roleSnapshot(user).isSuperAdmin) return user;
    res.status(403).json({ error: 'Solo el super-administrador puede gestionar los socios/as de cortesía', code: 'forbidden' });
    return null;
}

// GET /subscription/admin — every reader with a subscription row: paying
// and/or complimentary (Admin › Usuarios).
async function getAdminList(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const rows = await reader_subscription_model.findAll();
        res.json({
            error: null,
            data: rows.map((r) => ({
                user_id: r.user_id,
                paid: isPaid(r),
                complimentary: !!r.complimentary,
                plan: isPaid(r) ? (tierOf(r.plan)?.plan || r.plan || null) : null
            }))
        });
    } catch (err) {
        console.error('[subscription] admin list error:', err.message);
        res.status(500).json({ error: 'Error al cargar los socios/as' });
    }
}

// PATCH /subscription/complimentary/:userId { complimentary } — give or take
// back a complimentary subscription. A Stripe subscription isn't touched.
async function setComplimentary(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const userId = parseInt(req.params.userId, 10);
        const target = Number.isFinite(userId) ? await user_model.findByPk(userId) : null;
        if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });
        const on = req.body?.complimentary === true;
        let row = await reader_subscription_model.findOne({ where: { user_id: userId } });
        const values = { complimentary: on, complimentary_at: on ? new Date() : null };
        if (row) await row.update(values);
        else if (on) row = await reader_subscription_model.create({ user_id: userId, ...values });
        subscribersCache = null;
        console.log(`[subscription] complimentary ${on ? 'on' : 'off'} for user ${userId}`);
        res.json({
            error: null,
            data: { user_id: userId, paid: isPaid(row), complimentary: on },
            success: on ? 'Ahora es socio/a de cortesía' : 'Ya no es socio/a de cortesía'
        });
    } catch (err) {
        console.error('[subscription] complimentary error:', err.message);
        res.status(500).json({ error: 'No se pudo guardar el cambio' });
    }
}

// POST /subscription/webhook — Stripe events (raw body, signature-checked).
async function handleWebhook(req, res) {
    if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).end();
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        console.warn('[subscription] webhook signature failed:', err.message);
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
        const obj = event.data?.object || {};
        console.log(`[subscription] webhook ${event.type} ${obj.id || ''} ${obj.status || ''}`.trim());
        switch (event.type) {
            case 'checkout.session.completed': {
                const session = event.data.object;
                if (session.mode === 'subscription' && session.subscription && session.customer) {
                    await syncSubscription(
                        { id: session.subscription, customer: session.customer, metadata: {} },
                        session.client_reference_id
                    );
                } else if (session.mode === 'payment' && session.metadata?.kind === 'workshop') {
                    // A place in a workshop for socios/as, paid by someone who isn't one.
                    // Read back from Stripe, not taken from the event: only what
                    // Stripe itself says is paid books a place (2026-12-22).
                    await finalizeWorkshopPayment(await stripe.checkout.sessions.retrieve(session.id));
                }
                break;
            }
            case 'checkout.session.expired':
                await expireWorkshopPayment(event.data.object);
                break;
            case 'customer.subscription.created':
            case 'customer.subscription.updated':
            case 'customer.subscription.deleted':
                await syncSubscription(event.data.object);
                break;
            default:
                break;
        }
        res.json({ received: true });
    } catch (err) {
        console.error('[subscription] webhook handling error:', err);
        res.status(500).end();
    }
}

export default { getConfig, getMine, getStatus, getSubscribers, createCheckout, createPortal, handleWebhook, getAdminList, setComplimentary };
