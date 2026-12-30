// back-end/utils/session.js
//
// Signed sessions: a JWT (HS256). Signing in with Google (the only way in)
// gives the browser a token signed with SESSION_SECRET; every request sends
// it as `Authorization: Bearer <token>`. The `x-user-id` header the front-end
// sends to say who is acting is only believed when a valid token of that same
// person comes with it (middleware/sessionAuth.js) — so nobody can act as
// someone else, or as a super admin, by writing a header.
//
// Token: a standard JWT — header {"alg":"HS256","typ":"JWT"}, payload
// { sub: "<user id>", v: <session version>, iat, exp } in seconds. Only that
// exact header is accepted (no "alg: none", no other algorithm). Roles are NOT
// in it: they're read from the database on every request, so taking a role
// away applies at once. `v` is the person's session version when it was
// given (user.session_version_user, utils/sessionVersion.js): raising it ends
// every session handed out before — one person's. Changing SESSION_SECRET
// closes everyone's at once. Tokens from before `v` existed count as 0.
//
// To try the API by hand on a server: scripts/session-token.js prints a
// short-lived token for an account (README › Security).
import crypto from 'crypto';

// 30 days; every session refresh (POST /user/byId) hands out a new one.
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function loadSecret() {
    const fromEnv = String(process.env.SESSION_SECRET || '');
    if (fromEnv.length >= 32) return fromEnv;
    // Without a secret every restart signs everyone out: fine on a laptop,
    // never in production.
    console.error(fromEnv
        ? '[session] SESSION_SECRET is too short (32+ characters): using a temporary one — every restart will sign everyone out'
        : '[session] SESSION_SECRET is not set: using a temporary one — every restart will sign everyone out');
    return crypto.randomBytes(48).toString('hex');
}
// Read on first use: index.js loads .env (dotenv) after the imports run.
let SECRET = null;
const secret = () => (SECRET ??= loadSecret());

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest();

/**
 * A new session token (JWT) for this user id and session version (use
 * utils/sessionVersion.js › issueCurrentSession, which reads it);
 * `ttlSeconds` only for test tokens.
 */
export function issueSession(userId, now = Date.now(), ttlSeconds = SESSION_TTL_SECONDS, version = 0) {
    const uid = Number(userId);
    if (!Number.isInteger(uid) || uid <= 0) throw new Error('issueSession: invalid user id');
    const v = Number(version);
    if (!Number.isInteger(v) || v < 0) throw new Error('issueSession: invalid session version');
    const iat = Math.floor(now / 1000);
    const payload = b64url(JSON.stringify({ sub: String(uid), v, iat, exp: iat + ttlSeconds }));
    const head = `${HEADER}.${payload}`;
    return `${head}.${b64url(sign(head))}`;
}

/** { uid, v, iat, exp } when the token is genuine and not expired; null otherwise. */
export function readSession(token, now = Date.now()) {
    if (typeof token !== 'string' || token.length > 1024) return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== HEADER) return null;
    const head = `${parts[0]}.${parts[1]}`;
    const given = Buffer.from(parts[2], 'base64url');
    const expected = sign(head);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    let payload;
    try {
        payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
        return null;
    }
    const uid = Number(payload?.sub);
    if (!Number.isInteger(uid) || uid <= 0 || String(uid) !== String(payload.sub)) return null;
    if (!Number.isFinite(payload.exp) || payload.exp * 1000 <= now) return null;
    const v = payload.v === undefined ? 0 : Number(payload.v);
    if (!Number.isInteger(v) || v < 0) return null;
    return { uid, v, iat: payload.iat, exp: payload.exp };
}

/**
 * Links that go out in an e-mail and work without signing in: a signature of
 * what they're for, with the same secret (`purpose:value` can't be mistaken
 * for a session: those are signed as «base64url.base64url»).
 */
export const signLink = (purpose, value) => b64url(sign(`${purpose}:${value}`));

export function isLinkSignature(signature, purpose, value) {
    const given = Buffer.from(String(signature ?? ''), 'base64url');
    const expected = sign(`${purpose}:${value}`);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** The bearer token of a request, or null. */
export function bearerToken(req) {
    const h = req.headers?.authorization;
    if (typeof h !== 'string') return null;
    const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
    return m ? m[1] : null;
}

export default { issueSession, readSession, bearerToken, SESSION_TTL_SECONDS };
