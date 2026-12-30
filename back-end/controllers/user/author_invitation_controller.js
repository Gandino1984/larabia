// back-end/controllers/user/author_invitation_controller.js
//
// People a super admin invites to be authors of the magazine — from
// «Autoras/es» or from a publication (AuthorPicker.jsx) — who have no account
// yet, or are only readers. Until they answer, the super admin can already
// write their profile and credit them on publications.
//
// They answer from the e-mail itself, without an account or signing in (two
// links signed for them: byLink / respondByLink → InvitationAnswer.jsx), or
// when they sign in with that address (AuthorInvitationModal.jsx):
//   accept   → editora;
//   decline  → their author profile is hidden, their name comes off every
//              publication (signed «La Rabia» when nobody else signs it) and
//              can't be used again: inviting them once more takes an explicit
//              «again», and only sends the e-mail — they stay 'declined', so
//              nobody can credit them, until they say yes themselves.
// Either way whoever invited them hears of it in the bell (tellInviter).
//
// A new account is a Google account without a password, so the first
// Google sign-in with that email links to it (google_oauth_controller.js).
//
// user.author_invite_status: null (never invited) | 'pending' | 'accepted' | 'declined'
import user_model from "../../models/user_model.js";
import author_profile_model from "../../models/author_profile_model.js";
import { getRequestUser, roleSnapshot, requireSuperAdmin } from "../../utils/authHelper.js";
import { sanitizeUserData } from "./google_oauth_controller.js";
import { sendAuthorInvitationEmail } from "../../services/emailService.js";
import { creditedIn, passCreditsToMagazine } from "../../utils/credits.js";
import { isLinkSignature, signLink } from "../../utils/session.js";
import user_notification_model from "../../models/user_notification_model.js";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
const cleanEmail = (value) => String(value ?? '').trim().toLowerCase();
const LANGS = ['es', 'en', 'eu'];

// ─── The e-mail's links ─────────────────────────────────────────────────
// «<id>.<signature>», signed for that person and that address: a corrected
// address leaves the old one's links useless; sending it again doesn't (any
// of the e-mails they got lets them say no).
const LINK = 'author-invitation';
const linkValue = (user) => `${user.id_user}:${cleanEmail(user.email_user)}`;
const linkToken = (user) => `${user.id_user}.${signLink(LINK, linkValue(user))}`;

/** Whoever the link is for, or null: not genuine, or their account is gone. */
async function userOfLink(token) {
    const [, id, signature] = /^([1-9]\d{0,9})\.([\w-]{20,100})$/.exec(String(token ?? '')) || [];
    const user = id && await user_model.findByPk(Number(id));
    return user && user.author_invite_status && isLinkSignature(signature, LINK, linkValue(user)) ? user : null;
}

function checkEmail(email) {
    return emailRegex.test(email) && email.length <= 255;
}

// What a super admin sees of an invited author.
function invitationOf(user) {
    return {
        id_user: user.id_user,
        name_user: user.name_user,
        email_user: user.email_user,
        image_user: user.image_user,
        author_invite_status: user.author_invite_status,
        author_invited_at: user.author_invited_at,
        // When the email last went out (null: not sent, or before this was
        // recorded — «Enviar las invitaciones pendientes» in Autoras/es).
        author_invite_email_sent_at: user.author_invite_email_sent_at || null,
        // Signed in at least once: the address is theirs, it can't be corrected.
        has_signed_in: !!(user.google_id || user.pass_user),
        // Already in the team (a super admin made them editor): nothing to accept.
        in_team: roleSnapshot(user).canCreateContent
    };
}

// Sends the email and records when it went out (only if it did: before, the
// profile said «Enviada» even when the email had failed).
// `publication`: the title of what they're being asked to sign, if any.
async function sendInvitation(user, inviter, { publication = '' } = {}) {
    const sent = await sendAuthorInvitationEmail(user.email_user, user.name_user, inviter?.name_user, {
        alreadyTeam: roleSnapshot(user).canCreateContent,
        lang: LANGS.includes(user.lang_user) ? user.lang_user : null,
        token: linkToken(user),
        publication
    });
    if (sent) await user.update({ author_invite_email_sent_at: new Date() });
    return sent;
}

// Pending invitations whose email isn't recorded as sent, of people who have
// never signed in — also those a super admin already made editors: they
// still don't know (excluding them hid Sidd Joag's and Eider Intxausti's).
async function unsentInvitations() {
    const users = await user_model.findAll({
        where: { author_invite_status: 'pending', author_invite_email_sent_at: null },
        order: [['author_invited_at', 'ASC']]
    });
    return users.filter((u) => !(u.google_id || u.pass_user));
}

/**
 * POST /user/invite-author  { name, email, lang?, publication?, again? } —
 * super admins. `lang`: the e-mail's (es | en | eu; theirs, if they already
 * have an account); `publication`: the title of what they'd sign.
 * 409 + code: 'already_team' (already an editora or above), 'already_invited'
 * — both with their data, to add them —, 'name_taken' (another account has
 * that name), 'declined' (they said no: their name can't be used. `again`
 * sends them the e-mail once more, and changes nothing until they accept).
 */
async function invite(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;

        const name = cleanName(req.body?.name);
        const email = cleanEmail(req.body?.email);
        const lang = LANGS.includes(req.body?.lang) ? req.body.lang : null;
        const publication = cleanName(req.body?.publication).slice(0, 200);
        const saidNo = (person) => res.status(409).json({
            error: `${person.name_user} respondió que no quiere participar: su nombre no se puede usar en la revista`,
            code: 'declined',
            data: invitationOf(person)
        });
        if (name.length < 2 || name.length > 100) {
            return res.status(400).json({ error: 'El nombre debe tener entre 2 y 100 caracteres', code: 'invalid_name' });
        }
        if (!checkEmail(email)) {
            return res.status(400).json({ error: 'El email no es válido', code: 'invalid_email' });
        }

        let user = await user_model.findOne({ where: { email_user: email } });
        if (user) {
            if (roleSnapshot(user).canCreateContent) {
                return res.status(409).json({
                    error: `${user.name_user} ya forma parte del equipo de la revista`,
                    code: 'already_team',
                    data: invitationOf(user)
                });
            }
            if (user.author_invite_status === 'pending') {
                return res.status(409).json({
                    error: `${user.name_user} ya tiene una invitación pendiente`,
                    code: 'already_invited',
                    data: invitationOf(user)
                });
            }
            const declined = user.author_invite_status === 'declined';
            if (declined && req.body?.again !== true) return saidNo(user);
            // A reader: invite their account. Someone who declined stays so
            // until they accept.
            await user.update({
                author_invite_status: declined ? 'declined' : 'pending',
                ...(lang && !(user.google_id || user.pass_user) ? { lang_user: lang } : {}),
                author_invited_by: admin.id_user,
                author_invited_at: new Date(),
                author_invite_email_sent_at: null
            });
        } else {
            const sameName = await user_model.findOne({ where: { name_user: name } });
            if (sameName?.author_invite_status === 'declined' && !roleSnapshot(sameName).canCreateContent) return saidNo(sameName);
            if (sameName) {
                return res.status(409).json({
                    error: `Ya hay una cuenta llamada «${name}». Usa un nombre que la distinga.`,
                    code: 'name_taken'
                });
            }
            user = await user_model.create({
                name_user: name,
                email_user: email,
                pass_user: null,
                google_id: null,
                auth_provider: 'google',
                email_verified: false,
                location_user: '',
                age_user: 18,
                ...(lang ? { lang_user: lang } : {}),
                author_invite_status: 'pending',
                author_invited_by: admin.id_user,
                author_invited_at: new Date(),
                // Not theirs yet: the newsletter starts on their first sign-in.
                receives_newsletter: false
            });
        }

        const emailSent = await sendInvitation(user, admin, { publication });
        res.json({
            error: null,
            data: invitationOf(user),
            emailSent,
            success: emailSent
                ? `Invitación enviada a ${user.email_user}`
                : user.author_invite_status === 'declined'
                ? 'El email de invitación no se pudo enviar'
                : `${user.name_user} ya está en Autoras/es, pero el email de invitación no se pudo enviar`
        });
    } catch (err) {
        console.error('author_invitation_controller - invite:', err);
        res.status(500).json({ error: 'Error al dar de alta a la autora o autor', details: err.message });
    }
}

/** GET /user/invite-author/:id_user — super admins: the invitation of that author. */
async function details(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;

        const user = await user_model.findByPk(req.params.id_user);
        if (!user || !user.author_invite_status) {
            return res.status(404).json({ error: 'Esta persona no tiene invitación' });
        }
        const inviter = user.author_invited_by
            ? await user_model.findByPk(user.author_invited_by, { attributes: ['id_user', 'name_user'] })
            : null;
        res.json({ error: null, data: { ...invitationOf(user), inviter } });
    } catch (err) {
        console.error('author_invitation_controller - details:', err);
        res.status(500).json({ error: 'Error al obtener la invitación', details: err.message });
    }
}

/**
 * POST /user/invite-author/:id_user/resend  { email? } — super admins.
 * Sends the email again; `email` corrects the address of someone who hasn't
 * signed in yet.
 */
async function resend(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;

        const user = await user_model.findByPk(req.params.id_user);
        if (!user || user.author_invite_status !== 'pending') {
            return res.status(404).json({ error: 'Esta persona no tiene una invitación pendiente' });
        }

        const email = req.body?.email !== undefined ? cleanEmail(req.body.email) : null;
        if (email && email !== cleanEmail(user.email_user)) {
            if (!checkEmail(email)) {
                return res.status(400).json({ error: 'El email no es válido', code: 'invalid_email' });
            }
            if (user.google_id || user.pass_user) {
                return res.status(409).json({
                    error: 'Esta persona ya ha iniciado sesión: su email no se puede cambiar',
                    code: 'signed_in'
                });
            }
            const taken = await user_model.findOne({ where: { email_user: email } });
            if (taken) {
                return res.status(409).json({ error: `Ya hay una cuenta con el email ${email}`, code: 'email_taken' });
            }
            await user.update({ email_user: email });
        }

        await user.update({ author_invited_at: new Date() });
        const emailSent = await sendInvitation(user, admin);
        if (!emailSent) {
            return res.status(502).json({ error: 'El email de invitación no se pudo enviar', data: invitationOf(user) });
        }
        res.json({ error: null, data: invitationOf(user), emailSent, success: `Invitación enviada a ${user.email_user}` });
    } catch (err) {
        console.error('author_invitation_controller - resend:', err);
        res.status(500).json({ error: 'Error al reenviar la invitación', details: err.message });
    }
}

/**
 * GET /user/invite-author/unsent — super admins: the pending invitations whose
 * email isn't recorded as sent.
 */
async function unsent(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const users = await unsentInvitations();
        res.json({ error: null, data: users.map(invitationOf) });
    } catch (err) {
        console.error('author_invitation_controller - unsent:', err);
        res.status(500).json({ error: 'Error al obtener las invitaciones', details: err.message });
    }
}

/**
 * POST /user/invite-author/send-unsent — super admins: sends those emails.
 * data: { sent: [...], failed: [...] } (each an invitation).
 */
async function sendUnsent(req, res) {
    try {
        const admin = await requireSuperAdmin(req, res);
        if (!admin) return;
        const users = await unsentInvitations();
        const sent = [];
        const failed = [];
        for (const user of users) {
            const inviter = user.author_invited_by
                ? await user_model.findByPk(user.author_invited_by, { attributes: ['id_user', 'name_user'] })
                : admin;
            (await sendInvitation(user, inviter || admin) ? sent : failed).push(invitationOf(user));
        }
        res.json({
            error: null,
            data: { sent, failed },
            success: failed.length
                ? `Enviadas: ${sent.length}. No se pudieron enviar: ${failed.length}`
                : `Invitaciones enviadas: ${sent.length}`
        });
    } catch (err) {
        console.error('author_invitation_controller - sendUnsent:', err);
        res.status(500).json({ error: 'Error al enviar las invitaciones', details: err.message });
    }
}

/**
 * GET /user/author-invitation — the signed-in user's pending invitation, or
 * data: null (also when signed out: never a 401, the front-end would log out).
 */
async function mine(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user || user.author_invite_status !== 'pending') {
            return res.json({ error: null, data: null });
        }
        // Made editor by a super admin before answering: they're in — the
        // invitation is done (it used to stay «pending» for good).
        if (roleSnapshot(user).canCreateContent) {
            await user.update({ author_invite_status: 'accepted', email_verified: true });
            await tellInviter(user, true, []);
            return res.json({ error: null, data: null });
        }
        const inviter = user.author_invited_by
            ? await user_model.findByPk(user.author_invited_by, { attributes: ['id_user', 'name_user'] })
            : null;
        res.json({
            error: null,
            data: { status: 'pending', invited_at: user.author_invited_at, inviter }
        });
    } catch (err) {
        console.error('author_invitation_controller - mine:', err);
        res.status(500).json({ error: 'Error al obtener la invitación', details: err.message });
    }
}

/**
 * POST /user/author-invitation/respond  { response: 'accept' | 'decline' }
 * Returns the session user (with the new role when accepting).
 */
async function respond(req, res) {
    try {
        const user = await getRequestUser(req);
        if (!user) {
            return res.status(403).json({ error: 'Inicia sesión para responder', code: 'login_required' });
        }
        const response = req.body?.response;
        if (response !== 'accept' && response !== 'decline') {
            return res.status(400).json({ error: "La respuesta debe ser 'accept' o 'decline'" });
        }
        if (user.author_invite_status !== 'pending') {
            return res.status(409).json({ error: 'No tienes ninguna invitación pendiente', code: 'no_invitation' });
        }

        const settled = await settle(user, response === 'accept');
        if (!settled) return res.status(409).json({ error: 'No tienes ninguna invitación pendiente', code: 'no_invitation' });
        res.json({
            error: null,
            data: sanitizeUserData(user),
            success: response === 'accept' ? 'Invitación aceptada: ya puedes publicar en la revista' : 'Has rechazado la invitación'
        });
    } catch (err) {
        console.error('author_invitation_controller - respond:', err);
        res.status(500).json({ error: 'Error al responder la invitación', details: err.message });
    }
}

/**
 * Their answer, wherever it comes from. false: it isn't waiting for one any
 * more (answered meanwhile, in another tab or with the other link).
 */
async function settle(user, accept) {
    const from = user.author_invite_status;
    const signedIn = !!(user.google_id || user.pass_user);
    const change = accept
        ? { is_editor: true, email_verified: true, author_invite_status: 'accepted' }
        // Made editora before ever coming in: they aren't.
        : { author_invite_status: 'declined', ...(signedIn ? {} : { is_editor: false, is_admin: false }) };
    const [claimed] = await user_model.update(change, { where: { id_user: user.id_user, author_invite_status: from } });
    if (!claimed) return false;
    await user.reload();
    let signed = [];
    if (!accept) {
        signed = await creditedIn(user.id_user);
        // Their profile leaves «Autoras/es»; their publications pass to the magazine.
        await author_profile_model.update({ status_profile: 'draft' }, { where: { user_id: user.id_user } });
        await passCreditsToMagazine(user);
    }
    await tellInviter(user, accept, signed);
    return true;
}

/**
 * The bell of whoever invited them (gone: the super admins') hears the
 * answer. A «no» says their name can't be used, and what it has come off.
 * Never fails the request.
 */
async function tellInviter(user, accepted, signed) {
    try {
        const inviter = user.author_invited_by && await user_model.findByPk(user.author_invited_by, { attributes: ['id_user'] });
        const to = (inviter ? [inviter] : await user_model.findAll({ where: { is_super_admin: true }, attributes: ['id_user'] }))
            .map((u) => u.id_user).filter((id) => id !== user.id_user);
        const notif_key = `author-answer-${user.id_user}`;
        await user_notification_model.destroy({ where: { notif_key } });
        const titles = signed.map((p) => `«${String(p.title || '—').slice(0, 120)}»`);
        const said = accepted ? 'authorAccepted' : 'authorDeclined';
        const o = {
            name: user.name_user,
            ...(titles.length ? { titles: titles.slice(0, 5).join(', ') + (titles.length > 5 ? '…' : '') } : {})
        };
        await user_notification_model.bulkCreate(to.map((user_id) => ({
            user_id,
            notif_key,
            type_notification: 'author-answer',
            payload_notification: {
                title: { k: `notifications.${said}.title`, o },
                message: { k: `notifications.${said}.${titles.length ? 'messageTitles' : 'message'}`, o },
                target: { kind: 'authors' }
            },
            event_at: new Date()
        })), { ignoreDuplicates: true });
    } catch (err) {
        console.warn('[author invitations] bell notices:', err.message);
    }
}

// ─── From the e-mail, without signing in ────────────────────────────────

/**
 * GET /user/author-invitation/link/:token — what the page the e-mail opens
 * says: whose invitation it is, from whom, where it stands and what they sign.
 */
async function byLink(req, res) {
    try {
        res.set('Cache-Control', 'no-store');
        const user = await userOfLink(req.params.token);
        if (!user) return res.status(404).json({ error: 'Este enlace no es válido', code: 'invalid_link' });
        const inviter = user.author_invited_by
            ? await user_model.findByPk(user.author_invited_by, { attributes: ['name_user'] })
            : null;
        res.json({
            error: null,
            data: {
                name: user.name_user,
                email: user.email_user,
                status: user.author_invite_status,
                has_signed_in: !!(user.google_id || user.pass_user),
                inviter: inviter?.name_user || null,
                signs: (await creditedIn(user.id_user)).map(({ title, published }) => ({ title, published }))
            }
        });
    } catch (err) {
        console.error('author_invitation_controller - byLink:', err);
        res.status(500).json({ error: 'Error al obtener la invitación', details: err.message });
    }
}

/**
 * POST /user/author-invitation/link/:token  { response: 'accept' | 'decline' }
 * They can change their mind with the same links: a «no» into a «yes»
 * whenever they want; a «yes» into a «no» until they've signed in (from then
 * on they're in the team, with work of their own: 409 'in_team').
 * The page asks first — some mail programs open every link by themselves.
 */
async function respondByLink(req, res) {
    try {
        const user = await userOfLink(req.params.token);
        if (!user) return res.status(404).json({ error: 'Este enlace no es válido', code: 'invalid_link' });
        const response = req.body?.response;
        if (response !== 'accept' && response !== 'decline') {
            return res.status(400).json({ error: "La respuesta debe ser 'accept' o 'decline'" });
        }
        const accept = response === 'accept';
        const answered = accept ? 'accepted' : 'declined';
        if (user.author_invite_status !== answered) {
            if (!accept && user.author_invite_status === 'accepted' && (user.google_id || user.pass_user)) {
                return res.status(409).json({ error: 'Ya formas parte del equipo de la revista. Si quieres dejarlo, escríbenos.', code: 'in_team' });
            }
            if (!await settle(user, accept)) await user.reload();
        }
        res.json({ error: null, data: { status: user.author_invite_status } });
    } catch (err) {
        console.error('author_invitation_controller - respondByLink:', err);
        res.status(500).json({ error: 'Error al responder la invitación', details: err.message });
    }
}

export { invite, details, resend, unsent, sendUnsent, mine, respond, byLink, respondByLink };

export default { invite, details, resend, unsent, sendUnsent, mine, respond, byLink, respondByLink };
