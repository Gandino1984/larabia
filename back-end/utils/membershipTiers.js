// back-end/utils/membershipTiers.js
//
// The membership levels (the association's decision, 2026-12-22): the
// monthly fee sets how many workshops a socio/a books without paying each
// month —
//   m3   3 €/month   2 workshops a month
//   m5   5 €/month   5 workshops a month
//   m10 10 €/month   every workshop
// Each level is a recurring price in Stripe (its id in .env; made by
// scripts/stripe-setup.js). reader_subscriptions.plan keeps the level of a
// paid membership, read from the price of its Stripe subscription — so
// changing level in Stripe's customer portal changes it here too.
// Complimentary socios/as and super admins have no limit. How the limit is
// applied: controllers/magazine_workshop/workshop_allowance.js.

export const TIERS = [
    { plan: 'm3', amount: 300, workshops: 2, env: 'STRIPE_PRICE_M3' },
    // Before the levels there was one 5 € price, «monthly» (STRIPE_PRICE_MONTHLY).
    { plan: 'm5', amount: 500, workshops: 5, env: 'STRIPE_PRICE_M5', legacy: { plan: 'monthly', env: 'STRIPE_PRICE_MONTHLY' } },
    { plan: 'm10', amount: 1000, workshops: null, env: 'STRIPE_PRICE_M10' }
];

export const PLAN_KEYS = TIERS.map((t) => t.plan);

/** The Stripe price id of a level ('' when it isn't set up). */
export function priceIdOf(plan) {
    const tier = TIERS.find((t) => t.plan === plan);
    if (!tier) return '';
    return process.env[tier.env] || (tier.legacy ? process.env[tier.legacy.env] || '' : '');
}

/** The level of a Stripe price id, or null. */
export function planForPrice(priceId) {
    if (!priceId) return null;
    return TIERS.find((t) => priceIdOf(t.plan) === priceId)?.plan || null;
}

/** A level by its key (also the old «monthly» = m5), or null. */
export function tierOf(plan) {
    return TIERS.find((t) => t.plan === plan || t.legacy?.plan === plan) || null;
}

/**
 * Workshops a month without paying for this membership row: a number, or
 * null for no limit. Complimentary: no limit. A paid one of an unknown level
 * (a price set up by hand): no limit either — a paying socio/a is never
 * locked out by a configuration slip.
 */
export function workshopLimitOfRow(row) {
    if (!row) return 0;
    if (row.complimentary === true || row.complimentary === 1) return null;
    const tier = tierOf(row.plan);
    return tier ? tier.workshops : null;
}
