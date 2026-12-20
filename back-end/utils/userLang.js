// back-end/utils/userLang.js
//
// The language of a person's interface (user.lang_user, migration 048):
// the front-end sends it on every request (Accept-Language, utils/
// axiosConfig.js). Remembered at sign-in and at each session refresh, so the
// e-mails that don't answer something they just did — a workshop cancelled,
// its date changed — go out in their language. Best effort: never blocks.
import user_model from "../models/user_model.js";

const LANGS = ['es', 'en', 'eu'];

/** The language the request says, or null if it says none we have. */
export function headerLang(req) {
    const lang = String(req.headers['accept-language'] || '').slice(0, 2).toLowerCase();
    return LANGS.includes(lang) ? lang : null;
}

/** Saves it for this account (the same one again changes nothing). */
export async function rememberLang(userId, req) {
    const lang = headerLang(req);
    if (!lang || !userId) return;
    try {
        await user_model.update({ lang_user: lang }, { where: { id_user: userId }, silent: true });
    } catch (err) {
        console.error('[userLang] could not save the language:', err.message);
    }
}

/** For an e-mail: theirs, else Spanish. */
export const langOf = (user) => (LANGS.includes(user?.lang_user) ? user.lang_user : 'es');
