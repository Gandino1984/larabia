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
// - A token from before the person's sessions were ended (its version is
//   older than theirs, or the account is gone — utils/sessionVersion.js)
//   counts as no session: refused with code `session_revoked`.
// - Requests without `x-user-id` go on as a visitor's (public reads); an
//   invalid token on them is simply ignored.
import { bearerToken, readSession } from '../utils/session.js';
import { currentSessionVersion } from '../utils/sessionVersion.js';

const MESSAGES = {
    session_mismatch: 'Esta sesión no es de la persona que dice ser',
    session_revoked: 'Se ha cerrado tu sesión en este dispositivo: vuelve a entrar con Google'
};
const refuse = (res, code) => res.status(401).json({
    error: MESSAGES[code] || 'Tu sesión ha caducado: vuelve a entrar con Google',
    code
});

export async function sessionAuth(req, res, next) {
    const token = bearerToken(req);
    let session = token ? readSession(token) : null;
    let revoked = false;
    if (session) {
        try {
            const current = await currentSessionVersion(session.uid);
            if (current === null || current !== session.v) {
                revoked = true;
                session = null;
            }
        } catch (err) {
            // The database didn't answer: a write can't go on unchecked.
            if (req.headers['x-user-id'] !== undefined) return next(err);
            session = null;
        }
    }
    req.sessionUserId = session ? session.uid : null;

    const claimed = req.headers['x-user-id'];
    const claimsProfile = req.headers['x-profile-user-id'] !== undefined;
    if (claimed === undefined) {
        if (claimsProfile) return refuse(res, 'session_required');
        return next();
    }
    if (!session) return refuse(res, revoked ? 'session_revoked' : token ? 'session_expired' : 'session_required');
    if (String(claimed).trim() !== String(session.uid)) return refuse(res, 'session_mismatch');
    return next();
}

export default sessionAuth;
