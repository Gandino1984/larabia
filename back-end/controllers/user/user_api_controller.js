import userController from "./user_controller.js";
import user_model from "../../models/user_model.js";
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import googleOAuthController from "./google_oauth_controller.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin } from "../../utils/authHelper.js";
import { issueCurrentSession, endAllSessions, forgetSessionVersion } from "../../utils/sessionVersion.js";
import { cancelMembershipOf } from "../subscription/subscription_api_controller.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Google is the only way in: the old password and account-linking routes
// (login, register, email verification, password reset and change, linking
// a Google account by hand, creating accounts with a password) answer this.
function googleOnly(req, res) {
    res.status(410).json({ error: 'Para entrar en la revista, usa tu cuenta de Google', code: 'google_only' });
}

// Every account with its email: super admins only.
async function getAll(req, res) {
    if (!(await requireSuperAdmin(req, res))) return;
    const { error, data } = await userController.getAll();
    res.json({ error, data });
}

// The session's refresh (front-end AuthContext): your own account — with a
// new session token, so a session in use never runs out — or anyone's for a
// super admin.
async function getById(req, res) {
    const id = Number(req.body?.id_user);
    const caller = await getRequestUser(req);
    if (!caller) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
    const own = Number(caller.id_user) === id;
    if (!own && !roleSnapshot(caller).isSuperAdmin) {
        return res.status(403).json({ error: 'Solo puedes ver los datos de tu propia cuenta', code: 'not_owner' });
    }
    const { error, data } = await userController.getById(id);
    if (error || !own) return res.json({ error, data });
    res.json({ error: null, data, token: await issueCurrentSession(caller.id_user) });
}

// «Cerrar sesión en los demás dispositivos» (the person's profile): every
// session of theirs ends (utils/sessionVersion.js), and this device gets a
// new token, so it stays signed in.
async function endOtherSessions(req, res) {
    const caller = await getRequestUser(req);
    if (!caller) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
    await endAllSessions(caller.id_user);
    res.json({ error: null, token: await issueCurrentSession(caller.id_user), message: 'Sesión cerrada en los demás dispositivos' });
}

// A super admin ends all of someone's sessions (Admin › Usuarios): a lost
// phone, a session that may have been stolen. Their roles are untouched;
// they sign in with Google again.
async function endSessionsOf(req, res) {
    if (!(await requireSuperAdmin(req, res))) return;
    const id = Number(req.params.id_user);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'El ID del usuario es obligatorio' });
    const target = await user_model.findByPk(id, { attributes: ['id_user'] });
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });
    await endAllSessions(id);
    // Their own: this device stays signed in.
    const own = Number(req.headers['x-user-id']) === id;
    res.json({ error: null, ...(own ? { token: await issueCurrentSession(id) } : {}), message: 'Sesiones cerradas' });
}

async function getByUserName(req, res) {
    if (!(await requireSuperAdmin(req, res))) return;
    const name = req.body.name_user;
    const { error, data } = await userController.getByUserName(name);
    res.json({ error, data });
}

// Changing an account's data by hand: super admins only (people change
// their photo and newsletter through their own routes; the email is the one
// Google verifies, and roles go through /user/grant-role). No passwords.
async function update(req, res) {
    if (!(await requireSuperAdmin(req, res))) return;
    const {
        id_user, name_user, email_user, location_user, image_user, age_user, receives_newsletter,
        is_editor, is_admin, is_super_admin, is_premium_reader
    } = req.body;
    const result = await userController.update(id_user, {
        name_user, email_user, location_user, image_user, age_user, receives_newsletter,
        is_editor, is_admin, is_super_admin, is_premium_reader
    });
    res.json(result);
}

async function removeById(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const id_user = req.params.id_user;
        if (!id_user) return res.status(400).json({ error: 'El ID del usuario es obligatorio' });
        // Their membership first: a deleted account must not keep being
        // charged. If Stripe can't confirm it, the account stays.
        try {
            await cancelMembershipOf(Number(id_user));
        } catch (err) {
            console.error('-> user api removeById() - Stripe:', err.message);
            return res.status(502).json({ error: 'No se pudo cancelar su cuota de socio/a en Stripe: la cuenta no se ha borrado. Inténtalo de nuevo', code: 'stripe_cancel_failed' });
        }
        const result = await userController.removeById(id_user);
        // Its sessions end with it (no account, no session).
        forgetSessionVersion(id_user);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: 'Error al eliminar el usuario', details: err.message });
    }
}

// Used by ProfileUploadMiddleware after the file is on disk
async function updateProfileImage(userName) {
    try {
        const user = await user_model.findOne({ where: { name_user: userName } });
        if (!user) return { error: 'Usuario no encontrado' };

        // The convention: store the username in image_user; /user/image/:userName resolves the file on disk.
        await user.update({ image_user: userName });

        return { data: { image_user: userName }, message: 'Imagen de perfil actualizada.' };
    } catch (err) {
        console.error('Error updating profile image:', err);
        return { error: 'Error al actualizar la imagen de perfil', details: err.message };
    }
}

async function getUserImage(req, res) {
    try {
        const { userName } = req.params;
        if (!userName) return res.status(400).json({ error: 'Nombre de usuario requerido' });
        // A name is one folder under user-profiles, never a path.
        if (userName.includes('/') || userName.includes('\\') || userName === '.' || userName === '..') {
            return res.status(404).json({ error: 'No se encontró imagen de perfil' });
        }

        // Profile images live under back-end/uploads/user-profiles/{userName}/profile.{ext}
        const userImageDir = path.join(__dirname, '..', '..', 'uploads', 'user-profiles', userName);

        try {
            await fs.access(userImageDir);
        } catch {
            return res.status(404).json({ error: 'No se encontró imagen de perfil' });
        }

        const files = await fs.readdir(userImageDir);
        const profileImage = files.find(file => file.startsWith('profile.'));
        if (!profileImage) return res.status(404).json({ error: 'No se encontró imagen de perfil' });

        const imagePath = path.join(userImageDir, profileImage);
        const ext = path.extname(profileImage).toLowerCase();
        const contentTypeMap = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.webp': 'image/webp'
        };

        res.setHeader('Content-Type', contentTypeMap[ext] || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(imagePath);
    } catch (error) {
        console.error('Error serving user image:', error);
        res.status(500).json({ error: 'Error al servir la imagen', details: error.message });
    }
}

async function getByEmail(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const { email_user } = req.body;
        if (!email_user) return res.status(400).json({ error: 'El email es obligatorio' });
        const result = await userController.getByEmail(email_user);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: 'Error al buscar usuario por email', details: err.message });
    }
}

async function searchByName(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const { name_user } = req.body;
        if (!name_user) return res.status(400).json({ error: 'El nombre es obligatorio para la búsqueda' });
        const result = await userController.searchByName(name_user);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: 'Error al buscar usuarios por nombre', details: err.message });
    }
}

// Google sign-in, the only way in. The answer carries the signed session
// (data.token, utils/session.js): the front-end sends it on every request.
async function googleAuth(req, res) {
    try {
        const { idToken } = req.body || {};
        if (!idToken) return res.status(400).json({ error: 'Token de Google es requerido' });

        const result = await googleOAuthController.googleLogin(idToken);
        if (result.error) return res.status(400).json({ error: result.error });
        // `code`: what happened (signed_in / account_created…), since
        // `message` arrives in the reader's language.
        res.json({
            data: { ...result.data, token: await issueCurrentSession(result.data.id_user) },
            message: result.message,
            code: result.code
        });
    } catch (err) {
        console.error('Google OAuth error:', err);
        res.status(500).json({ error: 'Error al autenticar con Google' });
    }
}

export {
    googleOnly,
    getAll,
    getById,
    update,
    removeById,
    getByUserName,
    updateProfileImage,
    getByEmail,
    searchByName,
    getUserImage,
    googleAuth,
    endOtherSessions,
    endSessionsOf
};

export default {
    googleOnly,
    getAll,
    getById,
    update,
    removeById,
    getByUserName,
    updateProfileImage,
    getByEmail,
    searchByName,
    getUserImage,
    googleAuth,
    endOtherSessions,
    endSessionsOf
};
