// back-end/scripts/stripe-setup.js
//
// Sets up the Stripe account the server's STRIPE_SECRET_KEY belongs to (live
// or test) for «Hazte socia/o», and can be run again safely:
//   - the product «Cuota de socia/o» and its monthly price (5 € by default —
//     the association's fee since going live, 2026-12-22;
//     another amount makes a new price and moves the lookup key to it);
//   - the webhook endpoint <API>/subscription/webhook with the four events
//     the server handles;
//   - the customer portal: change card, see receipts, cancel at the end of
//     the period paid; with links to the conditions and the privacy policy.
//
// Run it where the API runs, so the keys never leave the server:
//   docker exec larabia_back-end node back-end/scripts/stripe-setup.js [--amount 500] [--api https://api.larabiamag.com] [--site https://larabiamag.com] [--new-webhook-secret]
//
// stdout: only the lines for .env (STRIPE_PRICE_MONTHLY, STRIPE_PORTAL_CONFIGURATION
// and, when the webhook endpoint is created, STRIPE_WEBHOOK_SECRET — Stripe
// shows that secret only once). Everything else goes to stderr. Then restart
// the back-end (`docker compose up -d back-end`) so it reads them.
import Stripe from 'stripe';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const say = (...m) => console.error(...m);

const key = process.env.STRIPE_SECRET_KEY || '';
if (!/^(sk|rk)_(live|test)_/.test(key)) {
    say('STRIPE_SECRET_KEY is not set here: run it inside the back-end container.');
    process.exit(1);
}
const mode = key.includes('_live_') ? 'LIVE' : 'TEST';
const amount = Number(arg('amount', '500'));
if (!Number.isInteger(amount) || amount < 50) {
    say('--amount is in cents (500 = 5 €), at least 50.');
    process.exit(1);
}
const site = String(arg('site', (process.env.FRONTEND_URL || 'https://larabiamag.com').split(',')[0])).trim().replace(/\/$/, '');
const api = String(arg('api', process.env.API_URL || site.replace('://', '://api.').replace('://api.www.', '://api.'))).replace(/\/$/, '');

const stripe = new Stripe(key);
const TAG = { app: 'larabia', kind: 'membership' };
const LOOKUP = 'larabia_socia_mensual';
// checkout.session.expired: a workshop place someone didn't pay in time goes
// back at once (it also does when its 30 minutes pass, without the event).
const EVENTS = ['checkout.session.completed', 'checkout.session.expired', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];
const isOurs = (o) => o?.metadata?.app === TAG.app && o?.metadata?.kind === TAG.kind;

async function listAll(lister, params = {}) {
    const out = [];
    for await (const item of lister(params)) out.push(item);
    return out;
}

say(`Stripe ${mode} · site ${site} · API ${api}`);

// 1. Product
let product = (await listAll((p) => stripe.products.list(p), { limit: 100 })).find(isOurs);
if (!product) {
    product = await stripe.products.create({
        name: 'Cuota de socia/o — Asociación Cultural La Rabia',
        description: 'Cuota mensual de socia/o de la Asociación Cultural La Rabia (larabiamag.com).',
        metadata: TAG
    });
    say(`product created: ${product.id}`);
} else say(`product: ${product.id}`);

// 2. Monthly price
const current = (await stripe.prices.list({ lookup_keys: [LOOKUP], active: true, limit: 1 })).data[0];
let price = current;
if (!current || current.unit_amount !== amount || current.currency !== 'eur' || current.recurring?.interval !== 'month' || current.product !== product.id) {
    price = await stripe.prices.create({
        product: product.id,
        currency: 'eur',
        unit_amount: amount,
        recurring: { interval: 'month' },
        lookup_key: LOOKUP,
        transfer_lookup_key: true,
        nickname: `Cuota mensual ${(amount / 100).toFixed(2)} €`,
        metadata: TAG
    });
    say(`price created: ${price.id} (${(amount / 100).toFixed(2)} €/month)`);
    if (current) {
        await stripe.prices.update(current.id, { active: false });
        say(`old price ${current.id} archived (existing socias/os keep paying it until they change)`);
    }
} else say(`price: ${price.id} (${(amount / 100).toFixed(2)} €/month)`);

// 3. Webhook endpoint
const url = `${api}/subscription/webhook`;
const endpoints = (await listAll((p) => stripe.webhookEndpoints.list(p), { limit: 100 })).filter((e) => e.url === url);
let webhookSecret = null;
if (endpoints.length && flag('new-webhook-secret')) {
    for (const e of endpoints) await stripe.webhookEndpoints.del(e.id);
    say(`old webhook endpoint(s) deleted: ${endpoints.map((e) => e.id).join(', ')}`);
    endpoints.length = 0;
}
if (!endpoints.length) {
    const created = await stripe.webhookEndpoints.create({ url, enabled_events: EVENTS, description: 'La Rabia — cuotas de socias/os', metadata: TAG });
    webhookSecret = created.secret;
    say(`webhook endpoint created: ${created.id} → ${url}`);
} else {
    const e = endpoints[0];
    const missing = EVENTS.filter((ev) => !e.enabled_events.includes(ev) && !e.enabled_events.includes('*'));
    if (missing.length || e.status !== 'enabled') {
        await stripe.webhookEndpoints.update(e.id, { enabled_events: EVENTS, disabled: false });
        say(`webhook endpoint updated: ${e.id}`);
    } else say(`webhook endpoint: ${e.id} (its secret is the one already in .env; --new-webhook-secret makes a new one)`);
}

// 4. Customer portal
const portalParams = {
    business_profile: {
        headline: 'Tu cuota de socia/o de La Rabia',
        privacy_policy_url: `${site}/?legal=privacidad`,
        terms_of_service_url: `${site}/?legal=cuota`
    },
    default_return_url: `${site}/`,
    features: {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
        subscription_cancel: {
            enabled: true,
            mode: 'at_period_end',
            cancellation_reason: { enabled: true, options: ['too_expensive', 'unused', 'other'] }
        },
        subscription_update: { enabled: false }
    },
    metadata: TAG
};
const portals = await listAll((p) => stripe.billingPortal.configurations.list(p), { limit: 100 });
let portal = portals.find(isOurs);
if (portal) {
    const { metadata, ...update } = portalParams;
    portal = await stripe.billingPortal.configurations.update(portal.id, update);
    say(`customer portal updated: ${portal.id}`);
} else {
    portal = await stripe.billingPortal.configurations.create(portalParams);
    say(`customer portal created: ${portal.id}`);
}

// .env lines
console.log(`STRIPE_PRICE_MONTHLY=${price.id}`);
console.log(`STRIPE_PORTAL_CONFIGURATION=${portal.id}`);
if (webhookSecret) console.log(`STRIPE_WEBHOOK_SECRET=${webhookSecret}`);
say(webhookSecret ? 'Add these lines to .env (they replace the old ones).' : 'Add these lines to .env (the webhook secret stays as it is).');
say('Not done here (Stripe Dashboard): account activation (association, CIF, representative, IBAN for payouts), public details (name, statement descriptor, support e-mail, URLs), e-mail receipts.');
