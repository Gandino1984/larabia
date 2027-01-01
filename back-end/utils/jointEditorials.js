// back-end/utils/jointEditorials.js
//
// Joint editorials (2027-01-01): whoever writes an editorial (a super admin,
// utils/editorialReview.js) decides when creating it whether it's a single
// article or a joint one — several texts under one title, like a series. The
// other super admins add theirs from the Editorial page («Añadir mi texto»).
//   - One text per super admin: whoever signs it first. Each is an editorial
//     of its own (draft, published, its cover, its blocks…) and is read as
//     soon as it's published, without waiting for the rest.
//   - Going in or out of one is decided while the text is a draft; once in
//     review or published it stays where it is.
//   - The title is changed by whoever started it — or, when their text isn't
//     in it any more, by whoever wrote the oldest one left.
//   - With no texts left, it goes.
//   - The bell: when one is started, every other super admin gets a notice,
//     that opens the Editorial page. It follows its title, and goes once they
//     add their text or the joint editorial does.
// In the API: `joint_editorial` — { id?, title?, translations?, instead_of? }
// or null. Without `id`, a new one; `instead_of`: the one the text leaves for it.
import sequelize from "../config/sequelize.js";
import joint_editorial_model from "../models/joint_editorial_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import user_model from "../models/user_model.js";
import user_notification_model from "../models/user_notification_model.js";
import { superAdmins } from "./review.js";
import { isEditorial } from "./editorialReview.js";
import { normalizeTranslations, cleanLang } from "./translations.js";

const TITLE_MAX = 150;
const TAKEN = { error: 'Ya hay un texto de esta persona en la editorial conjunta: solo puede haber uno por super admin', code: 'joint_taken' };
const LOCKED = { error: 'Pasa el texto a borrador para cambiar si va en una editorial conjunta', code: 'joint_locked' };
const GONE = { error: 'Esta editorial conjunta ya no existe', code: 'joint_gone' };

/** What was sent: { value } (undefined: nothing; null: a single article) or { error, code }. */
export function cleanJoint(sent) {
    if (sent === undefined || sent === null) return { value: sent };
    if (typeof sent !== 'object' || Array.isArray(sent)) return { value: null };
    const id = Number.isInteger(Number(sent.id)) && Number(sent.id) > 0 ? Number(sent.id) : null;
    const title = typeof sent.title === 'string' ? sent.title.trim() : undefined;
    if (title === '' || (!id && !title)) return { error: 'Ponle un título a la editorial conjunta', code: 'joint_title' };
    if (title?.length > TITLE_MAX) return { error: 'El título de la editorial conjunta no puede pasar de 150 caracteres', code: 'joint_title' };
    return { value: { id, title, translations: sent.translations, instead_of: Number(sent.instead_of) || null } };
}

/** Its texts, the oldest first (drafts too). */
const textsIn = (ids, options = {}) => magazine_article_model.findAll({
    where: { joint_editorial_id: ids, active_article: true },
    attributes: ['id_article', 'author_id', 'joint_editorial_id'],
    order: [['id_article', 'ASC']],
    ...options
});

/** Whoever may change its title. */
function starterOf(joint, texts) {
    return texts.some((a) => a.author_id === joint.created_by) ? joint.created_by : texts[0]?.author_id ?? null;
}

/** Whether `userId` already has a text in it, besides `exceptId`. */
export async function hasTextIn(jointId, userId, exceptId = null) {
    return (await textsIn(jointId)).some((a) => a.author_id === Number(userId) && a.id_article !== Number(exceptId));
}

// ─── The bell (the other super admins') ─────────────────────────────────
// None of these fails the request.

const noticeKey = (jointId) => `joint-editorial-${jointId}`;
const noticeOf = async (joint) => {
    const starter = await user_model.findByPk(joint.created_by, { attributes: ['id_user', 'name_user'] });
    return {
        title: { k: 'notifications.jointEditorial.title', o: { title: joint.title_joint } },
        message: { k: 'notifications.jointEditorial.message', o: { name: starter?.name_user || '' } },
        target: { kind: 'editorial' }
    };
};
const quietly = (work) => work().catch((err) => console.warn('[joint editorials] bell notices:', err.message));

/** It has just been started (by whoever signs its first text; `actorId` may
 *  have written it on their behalf). */
export const tellOthers = (joint, actorId = null) => quietly(async () => {
    const others = (await superAdmins()).filter(({ id_user }) => id_user !== joint.created_by && id_user !== Number(actorId));
    if (!others.length) return;
    const payload_notification = await noticeOf(joint);
    await user_notification_model.bulkCreate(others.map(({ id_user }) => ({
        user_id: id_user,
        notif_key: noticeKey(joint.id_joint),
        type_notification: 'joint-editorial',
        payload_notification,
        event_at: new Date()
    })), { ignoreDuplicates: true });
});
/** It has another title: so do the notices, read or not. */
const renameNotices = (joint) => quietly(async () => {
    await user_notification_model.update({ payload_notification: await noticeOf(joint) }, { where: { notif_key: noticeKey(joint.id_joint) } });
});
/** Gone: everybody's, or only `userId`'s. */
const forgetNotices = (jointId, userId = null) => quietly(() => user_notification_model.destroy({
    where: { notif_key: noticeKey(jointId), ...(userId && { user_id: userId }) }
}));

// Where a text ends up: an id, a NEW one or none. (A new one sent again — the
// answer was lost — is the one it got.)
const NEW = 'new';
const targetOf = (value, was) => (value === null ? null : value.id || (was !== value.instead_of && was) || NEW);

/**
 * What setJoint would refuse, before writing anything: { error, code } or null.
 * `signer`: who signs the text first; `current`: the article as it's stored
 * (null: a new one).
 */
export async function jointRefusal(value, signer, current = null) {
    const was = current?.joint_editorial_id || null;
    const wanted = value === undefined ? was : targetOf(value, was);
    if (current && current.status_article !== 'draft' && wanted !== was) return LOCKED;
    if (!wanted || wanted === NEW) return null;
    // Gone, but its title comes with it: it starts again (setJoint).
    if (!(await joint_editorial_model.findByPk(wanted, { attributes: ['id_joint'] }))) return value?.title ? null : GONE;
    return (await hasTextIn(wanted, signer, current?.id_article)) ? TAKEN : null;
}

/** The ones with no texts left go. */
export async function forgetEmptyJoint(jointId) {
    if (!jointId) return;
    try {
        const gone = await sequelize.transaction(async (transaction) => {
            const joint = await joint_editorial_model.findByPk(jointId, { transaction, lock: transaction.LOCK.UPDATE });
            if (joint && !(await magazine_article_model.count({ where: { joint_editorial_id: jointId }, transaction }))) {
                await joint.destroy({ transaction });
                return true;
            }
            return !joint;
        });
        if (gone) await forgetNotices(jointId);
    } catch (err) {
        console.warn('[joint editorials] clean-up:', err.message);
    }
}

/**
 * Leaves `article` (as stored, its authors already written) in the joint
 * editorial asked for: a new one, one that exists, or none. `userId`: who
 * asks (only whoever started it changes its title). `movable`: it's (or was,
 * until this request) a draft. Returns { error, code } if it can't.
 */
export async function setJoint(article, wanted, userId, { movable = true } = {}) {
    const was = article.joint_editorial_id || null;
    // Only the editorials of the Editorial section are texts of one.
    const value = isEditorial(article) ? wanted : null;
    if (value === undefined) return {};
    // Out, or from one to another: only a draft moves.
    if (!movable && targetOf(value, was) !== was) return LOCKED;
    if (value === null) {
        if (!was) return {};
        await article.update({ joint_editorial_id: null });
        await forgetEmptyJoint(was);
        return {};
    }
    const fields = {
        ...(value.title !== undefined && { title_joint: value.title, lang_joint: cleanLang(article.lang_article) }),
        ...(value.translations !== undefined && { translations_joint: normalizeTranslations('joint', value.translations, cleanLang(article.lang_article)) })
    };
    const id = targetOf(value, was);
    const result = await sequelize.transaction(async (transaction) => {
        // Two people (or two tabs) adding theirs at once: one after the other.
        const joint = id === NEW ? null : await joint_editorial_model.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
        // A new one — or whoever started it took the only text out and has
        // now put it back.
        if (!joint) {
            if (!value.title) return GONE;
            const started = await joint_editorial_model.create({ ...fields, created_by: article.author_id }, { transaction });
            await article.update({ joint_editorial_id: started.id_joint }, { transaction });
            return { started };
        }
        const texts = await textsIn(id, { transaction });
        if (id !== was) {
            if (texts.some((a) => a.author_id === article.author_id && a.id_article !== article.id_article)) return TAKEN;
            await article.update({ joint_editorial_id: id }, { transaction });
        }
        const title = joint.title_joint;
        if (Object.keys(fields).length && starterOf(joint, texts) === Number(userId)) await joint.update(fields, { transaction });
        return { joined: id !== was, renamed: joint.title_joint !== title && joint };
    });
    if (result.error) return result;
    if (was && was !== article.joint_editorial_id) await forgetEmptyJoint(was);
    if (result.started) await tellOthers(result.started, userId);
    if (result.joined) await forgetNotices(id, article.author_id);
    if (result.renamed) await renameNotices(result.renamed);
    return {};
}

/** What the texts carry of theirs: Map id → { id, title, lang, translations, starter }. */
export async function jointsOf(articles) {
    const ids = [...new Set((articles || []).map((a) => a?.joint_editorial_id).filter(Boolean))];
    const map = new Map();
    if (!ids.length) return map;
    const [joints, texts] = await Promise.all([joint_editorial_model.findAll({ where: { id_joint: ids } }), textsIn(ids)]);
    for (const j of joints) {
        map.set(j.id_joint, {
            id: j.id_joint,
            title: j.title_joint,
            lang: j.lang_joint,
            translations: j.translations_joint,
            starter: starterOf(j, texts.filter((a) => a.joint_editorial_id === j.id_joint))
        });
    }
    return map;
}
