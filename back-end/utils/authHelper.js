import user_model from '../models/user_model.js';

/**
 * Resolve the calling user from a request.
 *
 * Auth model: the magazine front-end sends `x-user-id` on requests that
 * need authentication. Server-side we look that id up in the DB to get
 * the canonical role flags — never trust booleans the client sends.
 *
 * Returns null when there is no x-user-id header or the user no longer
 * exists. Returns the Sequelize user model instance otherwise.
 */
export async function getRequestUser(req) {
    const idHeader = req.headers['x-user-id'];
    if (!idHeader) return null;
    const id = parseInt(idHeader, 10);
    if (!Number.isFinite(id) || id <= 0) return null;
    try {
        return await user_model.findByPk(id);
    } catch (err) {
        console.error('[authHelper] user lookup failed:', err.message);
        return null;
    }
}

/**
 * Convenience role snapshot. Boolean fields read from a Sequelize model can
 * be either booleans or 0/1 ints depending on dialect mood, so coerce.
 */
export function roleSnapshot(user) {
    const truthy = (v) => v === true || v === 1;
    if (!user) {
        return {
            isAuthenticated: false,
            isEditor: false,
            isAdmin: false,
            isSuperAdmin: false,
            isPremiumReader: false,
            // Visual artist: hangs an exhibition in the Galería (nothing else).
            isArtist: false,
            // Convenience: can create content (editor, admin, or super admin).
            canCreateContent: false,
            // Can have a profile in Autoras/es: the magazine team and the
            // visual artists (who only hang in the Galería).
            canHaveAuthorProfile: false,
            // Convenience: can publish without approval. Super admin only —
            // everyone below must submit for super-admin review.
            canPublishDirectly: false,
            // The association's presidency (user.is_president).
            isPresident: false,
            userId: null
        };
    }
    const isEditor = truthy(user.is_editor);
    const isAdmin = truthy(user.is_admin);
    const isSuperAdmin = truthy(user.is_super_admin);
    const isArtist = truthy(user.is_artist);
    // The presidency counts only for a super admin (utils/review.js).
    const isPresident = isSuperAdmin && truthy(user.is_president);
    return {
        isAuthenticated: true,
        isEditor,
        isAdmin,
        isSuperAdmin,
        isPremiumReader: truthy(user.is_premium_reader),
        isArtist,
        canCreateContent: isEditor || isAdmin || isSuperAdmin,
        canHaveAuthorProfile: isEditor || isAdmin || isSuperAdmin || isArtist,
        isPresident,
        // Everything published needs the approval of EVERY super admin
        // (utils/review.js; the association's decision, 2026-12-25) — except
        // what the president publishes.
        canPublishDirectly: isPresident,
        userId: user.id_user
    };
}

/**
 * Reject the request unless the caller is a super admin. Sends the 403 itself;
 * returns true iff the request should proceed.
 */
export async function requireSuperAdmin(req, res) {
    const user = await getRequestUser(req);
    if (!user || !roleSnapshot(user).isSuperAdmin) {
        res.status(403).json({ error: 'Solo el super-administrador puede realizar esta acción' });
        return null;
    }
    return user;
}

/**
 * Reject the request unless the caller is an admin or a super admin. Sends the
 * 403 itself; returns the user iff the request should proceed.
 */
export async function requireAdmin(req, res) {
    const user = await getRequestUser(req);
    const role = roleSnapshot(user);
    if (!user || !(role.isAdmin || role.isSuperAdmin)) {
        res.status(403).json({ error: 'Solo los administradores pueden realizar esta acción' });
        return null;
    }
    return user;
}

/**
 * Reject the request unless the caller is a super admin or `isOwner(user)`
 * says what's being changed is theirs (their publication, their profile…).
 * Sends the 403 itself (with a `code`); returns the user iff it may proceed.
 */
export async function requireOwnerOrSuperAdmin(req, res, isOwner, error = 'Solo puedes editar tus propias publicaciones') {
    const user = await getRequestUser(req);
    if (!user) {
        res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
        return null;
    }
    if (roleSnapshot(user).isSuperAdmin || await isOwner(user)) return user;
    res.status(403).json({ error, code: 'not_owner' });
    return null;
}

/**
 * Reject the request unless the caller is on the magazine team (editor, admin
 * or super admin). Sends the 403 itself; returns the user iff it may proceed.
 */
export async function requireCreator(req, res) {
    const user = await getRequestUser(req);
    if (!user || !roleSnapshot(user).canCreateContent) {
        res.status(403).json({ error: 'Solo el equipo de la revista puede hacer esto', code: 'creator_required' });
        return null;
    }
    return user;
}

/** A plain positive whole number (an id from a header or a path), or null. */
export function positiveId(value) {
    return /^[1-9]\d{0,9}$/.test(String(value ?? '')) ? Number(value) : null;
}

/**
 * Runs a check like the ones above as a step of its own — before multer, so
 * nobody without permission gets a file received, written or renamed.
 * `check(req, res)` sends its own 4xx and returns something falsy to stop.
 */
export const before = (check) => async (req, res, next) => {
    try {
        if (await check(req, res)) next();
    } catch (err) {
        next(err);
    }
};

export default {
    getRequestUser,
    roleSnapshot,
    requireSuperAdmin,
    requireAdmin,
    requireOwnerOrSuperAdmin,
    requireCreator
};
