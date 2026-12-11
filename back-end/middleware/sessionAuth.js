// back-end/middleware/sessionAuth.js
//
// Who is calling (utils/session.js). Runs before every API route.
//
// - A valid `Authorization: Bearer <token>` sets req.sessionUserId.
// - `x-user-id` (who is acting: the controllers read it through
//   utils/authHelper.js) is only accepted together with a valid token of
//   that same person. Without one — no token, an expired or forged one, or
//   someone else's — the request is refused with 401 and a `code`, and the
//   front-end signs the person out and asks them to sign in again.
// - `x-profile-user-id` (whose author photo a super admin uploads) means
//   nothing without `x-user-id`: refused the same way.
// - Requests without `x-user-id` go on as a visitor's (public reads); an
//   invalid token on them is simply ignored.
import { bearerToken, readSession } from '../utils/session.js';

const refuse = (res, code) => res.status(401).json({
    error: code === 'session_mismatch'
        ? 'Esta sesión no es de la persona que dice ser'
        : 'Tu sesión ha caducado: vuelve a entrar con Google',
    code
});

export function sessionAuth(req, res, next) {
    const token = bearerToken(req);
    const session = token ? readSession(token) : null;
    req.sessionUserId = session ? session.uid : null;

    const claimed = req.headers['x-user-id'];
    const claimsProfile = req.headers['x-profile-user-id'] !== undefined;
    if (claimed === undefined) {
        if (claimsProfile) return refuse(res, 'session_required');
        return next();
    }
    if (!session) return refuse(res, token ? 'session_expired' : 'session_required');
    if (String(claimed).trim() !== String(session.uid)) return refuse(res, 'session_mismatch');
    return next();
}

export default sessionAuth;
