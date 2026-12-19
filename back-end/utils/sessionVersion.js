// back-end/utils/sessionVersion.js
//
// Ending a person's sessions (security review, 2026-12-19). Every session
// token carries the person's session version when it was given (`v`,
// utils/session.js); middleware/sessionAuth.js only accepts it while it still
// matches user.session_version_user. Raising that number ends every session
// handed out before — on every device — at once:
// - «Cerrar sesión en los demás dispositivos» (the person, from their
//   profile): the device they're on gets a new token and stays signed in;
// - a super admin in Admin › Usuarios (a lost phone, a session that may have
//   been stolen);
// - deleting an account: the row is gone, so its sessions are too.
//
// The version is read from the database and kept a few seconds per person,
// so a page's many requests don't each ask for it; raising it here forgets
// that copy, so it applies at once.
import user_model from '../models/user_model.js';
import { issueSession } from './session.js';

const KEEP_MS = 20 * 1000;
const MAX_KEPT = 5000;
const kept = new Map(); // id_user → { version (null: no such account), at }

/** The person's current session version; null when the account doesn't exist. */
export async function currentSessionVersion(userId) {
    const uid = Number(userId);
    const hit = kept.get(uid);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.version;
    const user = await user_model.findByPk(uid, { attributes: ['id_user', 'session_version_user'] });
    const version = user ? Number(user.session_version_user) || 0 : null;
    if (kept.size >= MAX_KEPT) kept.clear();
    kept.set(uid, { version, at: Date.now() });
    return version;
}

/** Forget the kept copy (after the version changes or the account goes). */
export function forgetSessionVersion(userId) {
    kept.delete(Number(userId));
}

/** Ends every session of this person; returns the new version. */
export async function endAllSessions(userId) {
    const uid = Number(userId);
    await user_model.increment('session_version_user', { by: 1, where: { id_user: uid } });
    forgetSessionVersion(uid);
    return currentSessionVersion(uid);
}

/** A new session token for this person, with their current version. */
export async function issueCurrentSession(userId) {
    const version = await currentSessionVersion(userId);
    if (version === null) throw new Error('issueCurrentSession: no such account');
    return issueSession(userId, Date.now(), undefined, version);
}

export default { currentSessionVersion, forgetSessionVersion, endAllSessions, issueCurrentSession };
