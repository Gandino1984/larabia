// back-end/utils/editorialReview.js
//
// «Editorial» (2026-12-25, the association's decisions): an editorial is an
// article with category 'editorial', written in the publication creator with
// text, image and multimedia (iframe) blocks only — no project, no sections.
// The whole team writes them (canCreateContent), but NOBODY publishes one
// directly: it's published when EVERY super admin that exists has approved it
// (editorial_approvals, one row each).
//   - Sending it to review clears the approvals; a super admin who sends it
//     approves it by doing so (with a single super admin, it's published).
//   - Any super admin can return it to its authors (with a reason): back to
//     draft, approvals cleared.
//   - Editing it — the article, its blocks, its cover — while in review or
//     published sends it (back) to review: it stops being shown until every
//     super admin approves the new version. The editor's approval counts if
//     she's a super admin. A draft is edited freely.
//   - The super admins needed are those that exist when it's decided: if one
//     is added, the pending ones wait for her too; if one goes, the pending
//     ones she was holding are settled (settleAllPending).
import { Op } from "sequelize";
import user_model from "../models/user_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import editorial_approval_model from "../models/editorial_approval_model.js";
import { roleSnapshot } from "./authHelper.js";

export const EDITORIAL = 'editorial';
// The blocks an editorial may have: text, image, multimedia.
export const EDITORIAL_BLOCKS = ['text', 'image', 'iframe'];

/** True for an editorial — an article (or a category) 'editorial'. */
export function isEditorial(articleOrCategory) {
    const category = typeof articleOrCategory === 'string' ? articleOrCategory : articleOrCategory?.category_article;
    return String(category || '').trim().toLowerCase() === EDITORIAL;
}

/** The super admins that exist now (they all have to approve). */
export async function superAdmins() {
    return user_model.findAll({
        where: { is_super_admin: true },
        attributes: ['id_user', 'name_user', 'image_user'],
        order: [['id_user', 'ASC']]
    });
}

/**
 * Where the review of some editorials stands, for `viewerId`: a Map
 * article id → { total, count, approved_by_me, approvers: [{ id_user,
 * name_user, image_user, approved }] } — approvers are the super admins of
 * now, in a fixed order.
 */
export async function reviewStates(articleIds, viewerId = null) {
    const ids = [...new Set((articleIds || []).map(Number).filter(Boolean))];
    const states = new Map();
    if (!ids.length) return states;
    const [admins, rows] = await Promise.all([
        superAdmins(),
        editorial_approval_model.findAll({ where: { article_id: ids }, attributes: ['article_id', 'user_id'] })
    ]);
    const byArticle = new Map();
    for (const r of rows) {
        if (!byArticle.has(r.article_id)) byArticle.set(r.article_id, new Set());
        byArticle.get(r.article_id).add(r.user_id);
    }
    for (const id of ids) {
        const approved = byArticle.get(id) || new Set();
        const approvers = admins.map((a) => ({
            id_user: a.id_user,
            name_user: a.name_user,
            image_user: a.image_user,
            approved: approved.has(a.id_user)
        }));
        states.set(id, {
            total: approvers.length,
            count: approvers.filter((a) => a.approved).length,
            approved_by_me: !!viewerId && approved.has(Number(viewerId)),
            approvers
        });
    }
    return states;
}

/** Each editorial of `list` (plain objects) with its `editorial_review`. */
export async function withReviewStates(list, viewerId = null) {
    const editorials = (list || []).filter((a) => isEditorial(a) && a.status_article !== 'draft');
    if (!editorials.length) return list;
    const states = await reviewStates(editorials.map((a) => a.id_article), viewerId);
    return list.map((a) => (states.has(Number(a.id_article)) ? { ...a, editorial_review: states.get(Number(a.id_article)) } : a));
}

/**
 * A pending editorial every super admin has approved: published (its first
 * publication date kept when it was published before). Returns true when it
 * was published now.
 */
export async function settle(article) {
    if (!article || !isEditorial(article) || article.status_article !== 'pending_approval') return false;
    const admins = await superAdmins();
    if (!admins.length) return false;
    const approved = new Set((await editorial_approval_model.findAll({
        where: { article_id: article.id_article }, attributes: ['user_id']
    })).map((r) => r.user_id));
    if (!admins.every((a) => approved.has(a.id_user))) return false;
    await article.update({
        status_article: 'published',
        date_published: article.date_published || new Date(),
        rejection_reason: null
    });
    return true;
}

const approveAs = async (articleId, user) => {
    if (!user || !roleSnapshot(user).isSuperAdmin) return;
    await editorial_approval_model.findOrCreate({ where: { article_id: articleId, user_id: user.id_user } });
};
const clearApprovals = (articleId) => editorial_approval_model.destroy({ where: { article_id: articleId } });

/** Sent to review (from draft) by its author or a super admin. */
export async function submitEditorial(article, user) {
    await clearApprovals(article.id_article);
    await article.update({ status_article: 'pending_approval', rejection_reason: null });
    await approveAs(article.id_article, user);
    return { published: await settle(article) };
}

/** A super admin approves it; published once they all have. */
export async function approveEditorial(article, user) {
    await approveAs(article.id_article, user);
    return { published: await settle(article) };
}

/** A super admin returns it to its authors (reason optional): draft again. */
export async function rejectEditorial(article, reason = null) {
    await clearApprovals(article.id_article);
    await article.update({ status_article: 'draft', rejection_reason: reason });
}

/** Taken back to draft by its authors: the approvals go. */
export async function forgetApprovals(articleId) {
    await clearApprovals(articleId);
}

/**
 * Something of an editorial changed (the article, a block, its cover) by
 * `user`: in review or published, it goes (back) to review — every super
 * admin approves the new version. A draft stays a draft. Returns
 * { reopened, published } or null when it isn't an editorial.
 */
export async function reopenAfterEdit(articleId, user) {
    const article = await magazine_article_model.findByPk(articleId);
    if (!article || !isEditorial(article)) return null;
    if (article.status_article === 'draft') return { reopened: false, published: false };
    await clearApprovals(article.id_article);
    await article.update({ status_article: 'pending_approval', rejection_reason: null });
    await approveAs(article.id_article, user);
    return { reopened: true, published: await settle(article) };
}

/** After the super admins changed (one more, one less): settle the pending ones. */
export async function settleAllPending() {
    const pending = await magazine_article_model.findAll({
        where: { status_article: 'pending_approval', category_article: EDITORIAL, active_article: true }
    });
    let published = 0;
    for (const article of pending) {
        if (await settle(article)) published += 1;
    }
    return published;
}

/** Where clause: no editorials (the article lists, profiles…). */
export const notEditorial = { [Op.or]: [{ category_article: { [Op.ne]: EDITORIAL } }, { category_article: null }] };
