// back-end/middleware/rateLimit.js
//
// A small in-memory limit on how often one person (their account when signed
// in, else their IP address) can hit a sensitive route: signing in, starting
// a payment, the contact form, comments… (security review, 2026-12-19).
// Past the limit: 429 { error, code: 'rate_limited' } and Retry-After. One
// back-end process, so memory is enough; the counts reset on a restart.
// The client's IP comes from nginx-proxy (app.set('trust proxy') in index.js).
const buckets = [];

export function rateLimit({ windowMs, max, methods = ['POST', 'PUT', 'PATCH', 'DELETE'] }) {
    const hits = new Map(); // key → { count, reset }
    buckets.push(hits);
    return (req, res, next) => {
        if (!methods.includes(req.method)) return next();
        const key = req.sessionUserId ? `u${req.sessionUserId}` : `ip${req.ip}`;
        const now = Date.now();
        let entry = hits.get(key);
        if (!entry || entry.reset <= now) {
            entry = { count: 0, reset: now + windowMs };
            hits.set(key, entry);
        }
        entry.count += 1;
        if (entry.count > max) {
            res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
            return res.status(429).json({
                error: 'Demasiadas peticiones seguidas: espera un poco y vuelve a intentarlo',
                code: 'rate_limited'
            });
        }
        return next();
    };
}

// Forget the windows that are over (every 10 minutes).
setInterval(() => {
    const now = Date.now();
    for (const hits of buckets) {
        for (const [key, entry] of hits) if (entry.reset <= now) hits.delete(key);
    }
}, 10 * 60 * 1000).unref();

const MIN = 60 * 1000;
// The limits, by route (index.js mounts them before the API routes).
export const LIMITS = [
    // Signing in with Google.
    ['/user/google-auth', rateLimit({ windowMs: 15 * MIN, max: 30 })],
    // Starting a payment or the Stripe portal (each creates objects in Stripe).
    ['/subscription/checkout', rateLimit({ windowMs: 15 * MIN, max: 10 })],
    ['/subscription/portal', rateLimit({ windowMs: 15 * MIN, max: 20 })],
    ['/magazine-workshop/checkout', rateLimit({ windowMs: 15 * MIN, max: 10 })],
    // Forms that send e-mails or reach the team.
    ['/contact/send', rateLimit({ windowMs: 60 * MIN, max: 5 })],
    ['/activity-proposals', rateLimit({ windowMs: 60 * MIN, max: 10, methods: ['POST'] })],
    ['/user/toggle-newsletter', rateLimit({ windowMs: 15 * MIN, max: 20 })],
    ['/user/newsletter/unsubscribe', rateLimit({ windowMs: 15 * MIN, max: 20 })],
    ['/user/author-invitation/link', rateLimit({ windowMs: 15 * MIN, max: 30 })],
    ['/user/invite-author', rateLimit({ windowMs: 60 * MIN, max: 60 })],
    // Comments on articles (the Galería's have their own limit).
    ['/engagement/comments', rateLimit({ windowMs: 10 * MIN, max: 20, methods: ['POST'] })],
    // The translator (a few paragraphs a request: a long article is ~20).
    ['/translate', rateLimit({ windowMs: 15 * MIN, max: 300, methods: ['POST'] })]
];
