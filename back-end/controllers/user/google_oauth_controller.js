import { OAuth2Client } from 'google-auth-library';
import user_model from '../../models/user_model.js';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { isSuperAdminEmail } from '../../config/environment.js';
import { syncUserPhoto } from '../../utils/userPhoto.js';

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

/**
 * Idempotent super-admin auto-promotion (SUPER_ADMIN_EMAILS). Only for the
 * email Google has just verified — and only when it's the account's own: an
 * email written into an account can never make anyone a super admin.
 */
async function ensureSuperAdminPromotion(user, verifiedEmail) {
    const email = String(verifiedEmail || '').trim().toLowerCase();
    if (!user || !email || !isSuperAdminEmail(email)) return false;
    if (String(user.email_user || '').trim().toLowerCase() !== email) return false;
    if (user.is_super_admin && user.is_admin && user.is_editor) return false;
    await user.update({
        is_super_admin: true,
        is_admin: true,
        is_editor: true,
        email_verified: true
    });
    console.log(`[auth] auto-promoted ${user.email_user} to super_admin via SUPER_ADMIN_EMAILS`);
    return true;
}

/** Keeps the Google picture and brings the photo in use up to date (utils/userPhoto.js). Never blocks a sign-in. */
async function rememberGooglePicture(user, picture) {
    try {
        const fresh = picture && picture !== user.google_picture_user ? { google_picture_user: picture } : {};
        await syncUserPhoto(user, fresh);
    } catch (err) {
        console.error('[auth] could not update the Google picture:', err.message);
    }
}

function sanitizeUserData(user) {
    return {
        id_user: user.id_user,
        name_user: user.name_user,
        email_user: user.email_user,
        location_user: user.location_user,
        image_user: user.image_user,
        age_user: user.age_user,
        email_verified: user.email_verified,
        is_editor: user.is_editor,
        is_admin: user.is_admin,
        is_super_admin: user.is_super_admin,
        is_president: user.is_president,
        is_premium_reader: user.is_premium_reader,
        is_artist: user.is_artist,
        receives_newsletter: user.receives_newsletter,
        auth_provider: user.auth_provider,
        photo_choice_user: user.photo_choice_user ?? null
    };
}

async function verifyGoogleToken(idToken) {
    try {
        if (!process.env.GOOGLE_CLIENT_ID) {
            throw new Error('GOOGLE_CLIENT_ID no está configurado en el servidor');
        }
        const ticket = await client.verifyIdToken({
            idToken,
            audience: process.env.GOOGLE_CLIENT_ID
        });
        const payload = ticket.getPayload();
        if (!payload.email_verified) {
            throw new Error('Email de Google no verificado');
        }
        return payload;
    } catch (error) {
        console.error('Error verifying Google token:', error.message);
        throw new Error('Token de Google inválido: ' + error.message);
    }
}

async function generateRandomPassword() {
    const randomPassword = crypto.randomBytes(32).toString('hex');
    return bcrypt.hash(randomPassword, 5);
}

/**
 * Google sign-in — the only way in. One account per email; everything comes
 * from the ID token Google signed (verifyGoogleToken), never from the browser.
 *  - Google ID already linked to an account → signed in.
 *  - An account with that email and no Google ID yet (one a super admin
 *    prepared for an invited author or artist) → Google has verified the
 *    email is theirs: linked and signed in.
 *  - The email's account is linked to ANOTHER Google ID → refused.
 *  - Neither → a new account, signed in.
 * The answer's data carries the session token (utils/session.js) — added by
 * the API controller.
 *
 * @param {string} idToken Google ID token from the client
 */
async function googleLogin(idToken) {
    try {
        const googleUser = await verifyGoogleToken(idToken);

        // Already linked to this Google ID?
        const linked = await user_model.findOne({ where: { google_id: googleUser.sub } });
        if (linked) {
            await ensureSuperAdminPromotion(linked, googleUser.email);
            // Their Google picture as it is now (one of the photos they can use).
            await rememberGooglePicture(linked, googleUser.picture);
            return {
                data: sanitizeUserData(linked),
                message: 'Login exitoso con Google', code: 'signed_in'
            };
        }

        // An account with this email that isn't linked to Google yet: Google
        // has just verified the email is theirs, so it's linked now.
        const existingByEmail = await user_model.findOne({ where: { email_user: googleUser.email } });
        if (existingByEmail) {
            if (existingByEmail.google_id && existingByEmail.google_id !== googleUser.sub) {
                return { error: 'Esta cuenta ya está vinculada a otra cuenta de Google.' };
            }
            // Never signed in before (an account a super admin prepared for
            // an invited author or artist): this is when they make it theirs
            // — and, like every new account, get the newsletter.
            const firstSignIn = !existingByEmail.google_id;
            await existingByEmail.update({
                google_id: googleUser.sub,
                auth_provider: 'google',
                email_verified: true,
                ...(firstSignIn ? { receives_newsletter: true } : {})
            });
            await ensureSuperAdminPromotion(existingByEmail, googleUser.email);
            // A prepared account (invited author / artist) had no photo of
            // its own: from now on it has their Google picture too.
            await rememberGooglePicture(existingByEmail, googleUser.picture);
            return {
                data: sanitizeUserData(existingByEmail),
                message: firstSignIn ? 'Cuenta creada exitosamente con Google' : 'Login exitoso con Google',
                code: firstSignIn ? 'account_created' : 'signed_in'
            };
        }

        // No account exists. Magazine has no user types to choose between, so
        // first-time Google sign-in creates the account and logs in immediately
        // — no separate registration round-trip needed (which the magazine-front
        // doesn't know how to handle anyway).
        return completeGoogleRegistration(
            googleUser.sub,
            googleUser.email,
            googleUser.name,
            googleUser.picture
        );
    } catch (error) {
        console.error('googleLogin error:', error.message);
        return { error: error.message || 'Error al autenticar con Google' };
    }
}

async function completeGoogleRegistration(googleId, email, name, picture) {
    try {
        const existing = await user_model.findOne({ where: { email_user: email } });
        if (existing) {
            return { error: 'Ya existe una cuenta con este email' };
        }

        let username = name || email.split('@')[0];
        const existingUsername = await user_model.findOne({ where: { name_user: username } });
        if (existingUsername) {
            const randomSuffix = Math.floor(Math.random() * 10000);
            username = `${username}${randomSuffix}`;
        }

        const hashedPassword = await generateRandomPassword();

        // Bootstrap super admin on first registration if the email is on the allowlist.
        // Super admins are implicitly admins + editors, so set all three flags together.
        const promoteToSuperAdmin = isSuperAdminEmail(email);

        const newUser = await user_model.create({
            name_user: username,
            email_user: email,
            pass_user: hashedPassword,
            google_id: googleId,
            auth_provider: 'google',
            email_verified: true,
            location_user: '',
            image_user: picture || null,
            google_picture_user: picture || null,
            age_user: 18,
            is_editor: promoteToSuperAdmin,
            is_admin: promoteToSuperAdmin,
            is_super_admin: promoteToSuperAdmin,
            // New accounts get the recommendations (the newsletter): the
            // sign-in page says so, and every email has a one-click link to
            // stop them (routers/user_api_router.js).
            receives_newsletter: true
        });

        if (promoteToSuperAdmin) {
            console.log(`[auth] auto-promoted ${email} to super_admin on Google registration`);
        }

        return {
            data: sanitizeUserData(newUser),
            message: 'Cuenta creada exitosamente con Google',
            code: 'account_created'
        };
    } catch (error) {
        console.error('completeGoogleRegistration error:', error.message);
        return { error: error.message || 'Error al completar el registro con Google' };
    }
}

export {
    sanitizeUserData,
    verifyGoogleToken,
    googleLogin,
    completeGoogleRegistration
};

export default {
    verifyGoogleToken,
    googleLogin,
    completeGoogleRegistration
};
