import { Router } from "express";
import userApiController from "../controllers/user/user_api_controller.js";
import { handleProfileImageUpload } from "../middleware/ProfileUploadMiddleware.js";
import { requireSuperAdmin, requireAdmin, getRequestUser, roleSnapshot } from "../utils/authHelper.js";
import config, { isSuperAdminEmail } from "../config/environment.js";
import user_model from '../models/user_model.js';
import magazine_article_model from '../models/magazine_article_model.js';
import { sendNewsletterEmail } from '../services/emailService.js';
import authorInvitation from '../controllers/user/author_invitation_controller.js';
import userDeletion from '../controllers/user/user_deletion_controller.js';
import { Op } from 'sequelize';
import { PHOTO_CHOICES, photoOptions, syncUserPhoto } from '../utils/userPhoto.js';
import { saveOwnPhoto } from '../utils/userPhotoFiles.js';
import crypto from 'node:crypto';
import { settleAllPending } from '../utils/review.js';
import dotenv from 'dotenv';

dotenv.config();

const router = Router();

// ============================================================
// Reads
// ============================================================
router.get("/", userApiController.getAll);

// Creator directory — used by magazine-front for co-author selection + the author list.
// Returns anyone with editor, admin, or super_admin role. Endpoint still called /editors
// for back-compat with magazine-front (UI labels say "editores" generically).
// Super admins also get the authors they invited who haven't answered yet,
// and the Galería artists (they can have a profile in Autoras/es too).
router.get('/editors', async (req, res) => {
    try {
        const caller = roleSnapshot(await getRequestUser(req));
        const editors = await user_model.findAll({
            where: {
                [Op.or]: [
                    { is_editor: true },
                    { is_admin: true },
                    { is_super_admin: true },
                    ...(caller.isSuperAdmin ? [{ author_invite_status: 'pending' }, { is_artist: true }] : [])
                ]
            },
            attributes: [
                'id_user', 'name_user', 'image_user',
                ...(caller.isSuperAdmin ? ['is_editor', 'is_admin', 'is_super_admin', 'is_artist', 'author_invite_status'] : [])
            ],
            order: [['name_user', 'ASC']]
        });
        res.json({ error: null, data: editors });
    } catch (err) {
        console.error('Error fetching editors:', err);
        res.status(500).json({ error: 'Error al obtener los editores', details: err.message });
    }
});

// ============================================================
// Authors signed up by a super admin before they had an account
// (controllers/user/author_invitation_controller.js)
// ============================================================
router.post('/invite-author', authorInvitation.invite);
// Before /:id_user (they'd be taken for one).
router.get('/invite-author/unsent', authorInvitation.unsent);
router.post('/invite-author/send-unsent', authorInvitation.sendUnsent);
router.get('/invite-author/:id_user', authorInvitation.details);
router.post('/invite-author/:id_user/resend', authorInvitation.resend);
router.get('/author-invitation', authorInvitation.mine);
router.post('/author-invitation/respond', authorInvitation.respond);
// From the e-mail's links: no account needed, the link says who they are.
router.get('/author-invitation/link/:token', authorInvitation.byLink);
router.post('/author-invitation/link/:token', authorInvitation.respondByLink);

// ============================================================
// Admin: user list + role management (super-admin only)
// ============================================================

// List all users with their role flags. Optionally filter by search term.
// q=<text> matches name_user OR email_user (case-insensitive LIKE).
router.get('/list', async (req, res) => {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;

        const q = (req.query.q || '').trim();
        const where = q
            ? {
                [Op.or]: [
                    { name_user: { [Op.like]: `%${q}%` } },
                    { email_user: { [Op.like]: `%${q}%` } }
                ]
            }
            : {};

        const users = await user_model.findAll({
            where,
            attributes: [
                'id_user', 'name_user', 'email_user', 'image_user',
                'is_editor', 'is_admin', 'is_super_admin', 'is_president', 'is_premium_reader', 'is_artist',
                'receives_newsletter', 'email_verified', 'auth_provider'
            ],
            order: [['id_user', 'ASC']],
            limit: 500
        });

        res.json({ error: null, data: users });
    } catch (err) {
        console.error('Error fetching user list:', err);
        res.status(500).json({ error: 'Error al obtener la lista de usuarios', details: err.message });
    }
});

// Grant or revoke a role on a user. Body: { id_user, role, value }
// role ∈ { 'is_editor', 'is_admin', 'is_super_admin', 'is_premium_reader', 'is_artist', 'is_president' }
// Safety rules:
//   - Cannot modify your own super_admin status (no self-demotion footgun)
//   - Cannot revoke is_super_admin from any account whose email is in SUPER_ADMIN_EMAILS
//     (it'd be re-granted on next login anyway, but we error early so the UI is honest)
//   - The presidency (is_president, utils/review.js) is one person's: only
//     whoever holds it passes it on, to another super admin (and loses it);
//     the president doesn't stop being a super admin without passing it on.
router.patch('/grant-role', async (req, res) => {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;

        const { id_user, role, value } = req.body || {};
        const ALLOWED_ROLES = ['is_editor', 'is_admin', 'is_super_admin', 'is_premium_reader', 'is_artist', 'is_president'];

        if (!id_user || !role || typeof value === 'undefined') {
            return res.status(400).json({ error: 'Faltan campos: id_user, role, value' });
        }
        if (!ALLOWED_ROLES.includes(role)) {
            return res.status(400).json({ error: `role debe ser uno de: ${ALLOWED_ROLES.join(', ')}` });
        }

        const target = await user_model.findByPk(id_user);
        if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });

        if (role === 'is_president') {
            if (!roleSnapshot(admin).isPresident) {
                return res.status(403).json({ error: 'Solo la presidencia puede pasar la presidencia a otra persona', code: 'president_only' });
            }
            if (!value || parseInt(target.id_user) === parseInt(admin.id_user)) {
                return res.status(400).json({ error: 'La presidencia no se quita: pásala a otra persona', code: 'president_transfer' });
            }
            if (!roleSnapshot(target).isSuperAdmin) {
                return res.status(400).json({ error: 'La presidencia solo puede tenerla un super admin', code: 'president_super_admin' });
            }
            // One person: whoever passes it on stops holding it.
            await user_model.update({ is_president: false }, { where: { is_president: true } });
            await target.update({ is_president: true });
            return res.json({
                error: null,
                success: `${target.name_user} tiene ahora la presidencia`,
                data: { id_user: target.id_user, name_user: target.name_user, is_president: true }
            });
        }

        if (role === 'is_super_admin') {
            if (!value && (target.is_president === true || target.is_president === 1)) {
                return res.status(400).json({ error: 'Es la presidencia: antes de quitarle super admin, tiene que pasar la presidencia a otra persona', code: 'president_keeps_super_admin' });
            }
            if (parseInt(target.id_user) === parseInt(admin.id_user)) {
                return res.status(400).json({ error: 'No puedes modificar tu propio estado de super-admin' });
            }
            if (!value && isSuperAdminEmail(target.email_user)) {
                return res.status(400).json({
                    error: `El email ${target.email_user} está en SUPER_ADMIN_EMAILS y será re-promovido en su próximo inicio de sesión. Quítalo de la variable de entorno primero.`
                });
            }
        }

        await target.update({ [role]: !!value });
        // One super admin less: what they were holding may be approved by all
        // now (one more: everything pending waits for them too — utils/review.js).
        if (role === 'is_super_admin' && !value) await settleAllPending();

        res.json({
            error: null,
            success: `${role}=${!!value} aplicado a ${target.name_user}`,
            data: {
                id_user: target.id_user,
                name_user: target.name_user,
                email_user: target.email_user,
                is_editor: target.is_editor,
                is_admin: target.is_admin,
                is_super_admin: target.is_super_admin,
                is_president: target.is_president,
                is_premium_reader: target.is_premium_reader,
                is_artist: target.is_artist
            }
        });
    } catch (err) {
        console.error('Error in grant-role:', err);
        res.status(500).json({ error: 'Error al modificar el rol', details: err.message });
    }
});

// ============================================================
// Auth
// ============================================================
router.post("/byId", userApiController.getById);                 // the session's refresh: your own account (+ a new token); super admins, anyone's
router.post("/by-email", userApiController.getByEmail);           // super admins
router.post("/search-by-name", userApiController.searchByName);   // super admins
router.post("/details", userApiController.getByUserName);         // super admins
router.patch("/update", userApiController.update);                // super admins

// Deleting an account (Admin › Usuarios): at once if they pay no fee; a
// paying member's, once every super admin approves it. Super admins only.
router.get("/deletions", userDeletion.pending);
router.get("/deletions/:id_user", userDeletion.preview);
router.post("/deletions/:id_user", userDeletion.remove);
router.patch("/deletions/:id_user/approve", userDeletion.approve);
router.delete("/deletions/:id_user", userDeletion.turnDown);

// Google sign-in: the only way in (answers with the signed session).
router.post('/google-auth', userApiController.googleAuth);

// Ending sessions (utils/sessionVersion.js): your own on every other device
// (this one gets a new token), or — super admins — all of someone's.
router.post('/sessions/end-others', userApiController.endOtherSessions);
router.post('/sessions/end/:id_user', userApiController.endSessionsOf);

// Gone: passwords, email verification, account linking by hand and accounts
// made with a password. Everything Google verifies goes through /google-auth.
for (const gone of [
    '/login', '/register', '/create', '/verify-email', '/resend-verification',
    '/request-password-reset', '/reset-password', '/change-password',
    '/link-google', '/select-google-account', '/complete-google-registration'
]) router.post(gone, userApiController.googleOnly);

// ============================================================
// Profile image upload + serve
// ============================================================
// Whose photo it is — checked BEFORE the upload: the signed-in person's
// (a super admin may name someone else with x-user-name; older front-ends
// send their own name there too).
const ownAccountPhotoOnly = async (req, res, next) => {
    try {
        const caller = await getRequestUser(req);
        if (!caller) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
        const named = String(req.headers['x-user-name'] || '');
        let owner = caller;
        if (named && named !== caller.name_user) {
            if (!roleSnapshot(caller).isSuperAdmin) {
                return res.status(403).json({ error: 'Solo puedes editar tu propio perfil', code: 'not_owner' });
            }
            owner = await user_model.findOne({ where: { name_user: named } });
            if (!owner) return res.status(404).json({ error: 'Usuario no encontrado' });
        }
        req.photoOwner = owner;
        next();
    } catch (err) {
        next(err);
    }
};

// Stores it as a WebP in the account's id folder (utils/userPhotoFiles.js)
// and makes it the photo they use (utils/userPhoto.js).
const handleUpload = async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'Faltan campos requeridos' });
        const owner = req.photoOwner;
        let saved;
        try {
            saved = await saveOwnPhoto(owner.id_user, req.file.buffer, { legacyName: owner.name_user });
        } catch (err) {
            if (err.badPhoto) return res.status(400).json({ error: err.message });
            throw err;
        }
        const synced = await syncUserPhoto(owner.id_user, { photo_choice_user: 'own' });
        return res.json({
            error: null,
            message: 'Imagen de perfil actualizada.',
            data: { image_user: synced?.image_user ?? saved, photo_choice_user: 'own' }
        });
    } catch (error) {
        console.error('Error handling upload:', error);
        return res.status(500).json({ error: 'Error en la carga de la imagen de perfil' });
    }
};

router.post('/upload-image', ownAccountPhotoOnly, handleProfileImageUpload, handleUpload);
router.post('/upload-profile-image', ownAccountPhotoOnly, handleProfileImageUpload, handleUpload);
// Photos uploaded before 2026-12 and not moved yet (image_user = the name).
router.get('/image/:userName', userApiController.getUserImage);

// The photo used everywhere (utils/userPhoto.js): the photos this person has
// — Google, their author profile's, one uploaded on their card — and which
// one they use. Only their own.
router.get('/photo', async (req, res) => {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para cambiar tu foto', code: 'login_required' });
        res.json({ error: null, data: { choice: user.photo_choice_user || null, image_user: user.image_user, options: await photoOptions(user) } });
    } catch (err) {
        console.error('-> user photo GET - Error =', err);
        res.status(500).json({ error: 'Error al cargar tus fotos' });
    }
});
router.put('/photo', async (req, res) => {
    try {
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para cambiar tu foto', code: 'login_required' });
        const choice = req.body?.choice;
        if (!PHOTO_CHOICES.includes(choice)) return res.status(400).json({ error: 'Elige una de tus fotos' });
        const options = await photoOptions(user);
        if (!options[choice]) return res.status(400).json({ error: 'No tienes esa foto' });
        await syncUserPhoto(user, { photo_choice_user: choice });
        res.json({ error: null, success: 'Foto actualizada', data: { choice, image_user: user.image_user, options } });
    } catch (err) {
        console.error('-> user photo PUT - Error =', err);
        res.status(500).json({ error: 'Error al cambiar tu foto' });
    }
});

// ============================================================
// Newsletter (kept under /user/* for back-compat with magazine-front)
// ============================================================

// Subscribe / unsubscribe. `receives_newsletter` says which (a plain toggle
// flipped the wrong way when the page's copy of the user was stale — e.g.
// after unsubscribing from an email); without it, it toggles.
router.post('/toggle-newsletter', async (req, res) => {
    try {
        const { id_user } = req.body;
        if (!id_user) return res.status(400).json({ error: 'id_user is required' });
        // Only your own subscription.
        const user = await getRequestUser(req);
        if (!user) return res.status(403).json({ error: 'Inicia sesión para continuar', code: 'login_required' });
        if (Number(user.id_user) !== Number(id_user)) {
            return res.status(403).json({ error: 'Solo puedes cambiar tu propia suscripción', code: 'not_owner' });
        }

        const wanted = req.body.receives_newsletter;
        const newValue = typeof wanted === 'boolean' ? wanted : !user.receives_newsletter;
        await user.update({ receives_newsletter: newValue });

        res.json({ error: null, data: { receives_newsletter: newValue } });
    } catch (error) {
        console.error('Error toggling newsletter:', error);
        res.status(500).json({ error: 'Failed to toggle newsletter subscription', details: error.message });
    }
});

// One-click unsubscribe, no sign-in: the «Darme de baja» link of every
// newsletter (the front-end page posts here) and mail clients' own button
// (List-Unsubscribe-Post, RFC 8058). The token is the person's own, random.
router.post('/newsletter/unsubscribe/:token', async (req, res) => {
    try {
        const token = String(req.params.token || '');
        const user = /^[a-f0-9]{32}$/.test(token)
            ? await user_model.findOne({ where: { newsletter_token: token }, attributes: ['id_user', 'receives_newsletter'] })
            : null;
        if (!user) return res.status(404).json({ error: 'Este enlace para darse de baja no es válido', code: 'invalid_token' });
        if (user.receives_newsletter) await user.update({ receives_newsletter: false });
        res.json({ error: null, data: { unsubscribed: true, id_user: user.id_user } });
    } catch (error) {
        console.error('Error unsubscribing from the newsletter:', error);
        res.status(500).json({ error: 'No se pudo cancelar la suscripción', details: error.message });
    }
});

// Subscriber count (admins + super admins — no PII returned)
router.get('/newsletter-subscribers', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return; // 403 already sent
    try {
        const count = await user_model.count({ where: { receives_newsletter: true } });
        res.json({ error: null, data: { count } });
    } catch (error) {
        console.error('Error fetching newsletter subscribers:', error);
        res.status(500).json({ error: 'Failed to fetch subscriber count', details: error.message });
    }
});

// Send newsletter (recommendations) to all subscribers — admins + super admins
router.post('/send-newsletter', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return; // 403 already sent
    try {
        const { articleIds, introText } = req.body;
        if (!articleIds || !Array.isArray(articleIds) || articleIds.length === 0) {
            return res.status(400).json({ error: 'articleIds array is required and must not be empty' });
        }

        const subscribers = await user_model.findAll({
            where: { receives_newsletter: true },
            attributes: ['id_user', 'email_user', 'name_user', 'newsletter_token']
        });

        if (subscribers.length === 0) {
            return res.json({ error: null, data: { sent: 0, message: 'No subscribers to send to' } });
        }

        const articles = await magazine_article_model.findAll({
            where: {
                id_article: { [Op.in]: articleIds },
                status_article: 'published',
                active_article: true
            }
        });

        if (articles.length === 0) {
            return res.status(400).json({ error: 'No published articles found for the given IDs' });
        }

        let sent = 0;
        let failed = 0;
        for (const subscriber of subscribers) {
            // Their one-click «Darme de baja» link.
            if (!subscriber.newsletter_token) {
                await subscriber.update({ newsletter_token: crypto.randomBytes(16).toString('hex') });
            }
            const token = subscriber.newsletter_token;
            const result = await sendNewsletterEmail(
                subscriber.email_user,
                subscriber.name_user,
                articles,
                introText || '',
                {
                    unsubscribeUrl: `${config.urls.frontend.replace(/\/$/, '')}/?newsletter_unsubscribe=${token}`,
                    oneClickUrl: `${config.urls.api.replace(/\/$/, '')}/user/newsletter/unsubscribe/${token}`
                }
            );
            if (result.success) sent++;
            else failed++;
        }

        res.json({ error: null, data: { sent, failed, total: subscribers.length } });
    } catch (error) {
        console.error('Error sending newsletter:', error);
        res.status(500).json({ error: 'Failed to send newsletter', details: error.message });
    }
});

export default router;
