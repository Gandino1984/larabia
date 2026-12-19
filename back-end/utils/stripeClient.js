// back-end/utils/stripeClient.js
//
// The Stripe client for the workshop payments (the membership controller
// keeps its own, same key), and what both share: where Stripe sends people
// back, its page language, and whether payments are open to everyone.
//   STRIPE_SECRET_KEY   sk_test_… / sk_live_… — unset: no online payments.
//   MEMBERSHIP_PUBLIC   'true' = anyone can pay. Otherwise only admins and
//                       super admins (to test it before opening it).
//   STRIPE_API_HOST / STRIPE_API_PORT  local tests only: a stripe-mock server.
import Stripe from 'stripe';
import { requestLang } from '../i18n/translateResponses.js';

const key = process.env.STRIPE_SECRET_KEY;
const mock = process.env.STRIPE_API_HOST
    ? { host: process.env.STRIPE_API_HOST, port: Number(process.env.STRIPE_API_PORT) || 12111, protocol: 'http' }
    : undefined;

export const stripe = key ? new Stripe(key, mock) : null;

export const frontendUrl = () => (process.env.FRONTEND_URL || 'https://larabiamag.com').split(',')[0].trim().replace(/\/$/, '');

export const paymentsPublic = () => process.env.MEMBERSHIP_PUBLIC === 'true';

// Stripe's pages in the reader's language (Stripe has no Basque: Spanish).
export const stripeLocale = (req) => (requestLang(req) === 'en' ? 'en' : 'es');
