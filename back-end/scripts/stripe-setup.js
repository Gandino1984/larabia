// back-end/scripts/stripe-setup.js
//
// Sets up the Stripe account the server's STRIPE_SECRET_KEY belongs to (live
// or test) for «Hazte socia/o», and can be run again safely:
//   - one product «Cuota de socia/o N €/mes» and its monthly price per membership
//     level (utils/membershipTiers.js: 3 €, 5 €, 10 € — 2, 5 or every
//     workshop a month; 2026-12-22). A level's amount changed there makes a
//     new price and archives the old one (socias/os on it keep paying it
//     until they change); the one 5 € price from before the levels is reused;
//   - the webhook endpoint <API>/subscription/webhook with the four events
//     the server handles;
//   - the customer portal: change card, see receipts, cancel at the end of
//     the period paid; change level (Stripe prorates the difference on the
//     next charge); with links to the conditions and the privacy policy.
//
// Run it where the API runs, so the keys never leave the server:
//   docker exec larabia_back-end node back-end/scripts/stripe-setup.js [--api https://api.larabiamag.com] [--site https://larabiamag.com] [--new-webhook-secret]
//
// stdout: only the lines for .env (STRIPE_PRICE_M3 / _M5 / _M10, STRIPE_PORTAL_CONFIGURATION
// and, when the webhook endpoint is created, STRIPE_WEBHOOK_SECRET — Stripe
// shows that secret only once). Everything else goes to stderr. Then restart
// the back-end (`docker compose up -d back-end`) so it reads them.
import Stripe from 'stripe';
import { TIERS } from '../utils/membershipTiers.js';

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
if (args.includes('--amount')) {
    say('--amount is gone: the amounts are the levels of utils/membershipTiers.js.');
    process.exit(1);
}
const site = String(arg('site', (process.env.FRONTEND_URL || 'https://larabiamag.com').split(',')[0])).trim().replace(/\/$/, '');
const api = String(arg('api', process.env.API_URL || site.replace('://', '://api.').replace('://api.www.', '://api.'))).replace(/\/$/, '');

const stripe = new Stripe(key);
const TAG = { app: 'larabia', kind: 'membership' };
// The one 5 € price from before the levels (reused for m5).
const OLD_LOOKUP = 'larabia_socia_mensual';
const lookupOf = (plan) => `larabia_socia_${plan}`;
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

// 1–2. One product per level, each with its monthly price. (Stripe's
// customer portal only lets people move between prices of DIFFERENT products
// — one product can't hold three monthly prices — 2026-12-22.) The product
// of the single 5 € fee from before the levels becomes m5's.
const products = (await listAll((p) => stripe.products.list(p), { limit: 100 })).filter(isOurs);
const activePrice = async (lookup) => (await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 1 })).data[0] || null;
const levelPrices = [];
for (const tier of TIERS) {
    const euros = (tier.amount / 100).toFixed(0);
    const benefit = tier.workshops === null ? 'todos los talleres' : `${tier.workshops} talleres al mes`;
    const productInfo = {
        name: `Cuota de socia/o ${euros} €/mes — Asociación Cultural La Rabia`,
        description: `Cuota mensual de socia/o de la Asociación Cultural La Rabia (larabiamag.com): ${benefit}.`
    };
    let product = products.find((p) => p.metadata?.plan === tier.plan && p.active)
        || (tier.legacy ? products.find((p) => !p.metadata?.plan && p.active) : null);
    if (!product) {
        product = await stripe.products.create({ ...productInfo, metadata: { ...TAG, plan: tier.plan } });
        say(`product ${tier.plan} created: ${product.id}`);
    } else if (product.name !== productInfo.name || product.metadata?.plan !== tier.plan) {
        product = await stripe.products.update(product.id, { ...productInfo, metadata: { ...TAG, plan: tier.plan } });
        say(`product ${tier.plan}: ${product.id} (updated)`);
    } else say(`product ${tier.plan}: ${product.id}`);

    const lookup = lookupOf(tier.plan);
    const nickname = `Cuota ${euros} € — ${benefit}`;
    const fits = (pr) => !!pr && pr.unit_amount === tier.amount && pr.currency === 'eur' && pr.recurring?.interval === 'month' && pr.product === product.id;
    let current = await activePrice(lookup);
    if (!current && tier.legacy) {
        const old = await activePrice(OLD_LOOKUP);
        if (fits(old)) {
            current = await stripe.prices.update(old.id, { lookup_key: lookup, transfer_lookup_key: true, nickname, metadata: { ...TAG, plan: tier.plan } });
            say(`price ${tier.plan}: ${current.id} (the 5 € one from before the levels)`);
        }
    }
    let price = current;
    if (!fits(current)) {
        price = await stripe.prices.create({
            product: product.id,
            currency: 'eur',
            unit_amount: tier.amount,
            recurring: { interval: 'month' },
            lookup_key: lookup,
            transfer_lookup_key: true,
            nickname,
            metadata: { ...TAG, plan: tier.plan }
        });
        say(`price ${tier.plan} created: ${price.id} (${euros} €/month)`);
        if (current) {
            await stripe.prices.update(current.id, { active: false });
            say(`old price ${current.id} archived (socias/os on it keep paying it until they change)`);
        }
    } else say(`price ${tier.plan}: ${price.id} (${euros} €/month)`);
    // No other active price on the level's product (the portal needs one per product).
    for await (const other of stripe.prices.list({ product: product.id, active: true, limit: 100 })) {
        if (other.id !== price.id) {
            await stripe.prices.update(other.id, { active: false });
            say(`price ${other.id} on ${product.id} archived (one price per level's product)`);
        }
    }
    levelPrices.push({ tier, product, price });
}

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
        // Moving between levels: the difference is prorated on the next charge.
        subscription_update: {
            enabled: true,
            default_allowed_updates: ['price'],
            products: levelPrices.map((l) => ({ product: l.product.id, prices: [l.price.id] })),
            proration_behavior: 'create_prorations'
        }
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
for (const { tier, price } of levelPrices) console.log(`${tier.env}=${price.id}`);
console.log(`STRIPE_PORTAL_CONFIGURATION=${portal.id}`);
if (webhookSecret) console.log(`STRIPE_WEBHOOK_SECRET=${webhookSecret}`);
say(webhookSecret ? 'Add these lines to .env (they replace the old ones).' : 'Add these lines to .env (the webhook secret stays as it is).');
say('Not done here (Stripe Dashboard): account activation (association, CIF, representative, IBAN for payouts), public details (name, statement descriptor, support e-mail, URLs), e-mail receipts.');
