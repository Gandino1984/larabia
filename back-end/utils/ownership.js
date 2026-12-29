// back-end/utils/ownership.js
//
// Whose is a publication: for requireOwnerOrSuperAdmin (utils/authHelper.js).
// Outside super admins, people change only their own articles and projects —
// "own" = one of its authors (the authors table, or the older author_id).
//
// An article signed by several: all of them see it (also as a draft), edit it
// and can stop signing it. Taking someone else's name off, changing the order,
// deleting it: only whoever signs FIRST, and the super admins
// (utils/articleAuthors.js, magazine_article_api_controller.js).
import article_author_model from "../models/article_author_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import project_author_model from "../models/project_author_model.js";
import magazine_project_model from "../models/magazine_project_model.js";

const sameId = (a, b) => a != null && b != null && Number(a) === Number(b);

/** Who signs an article, in order. The older author_id counts only when
 *  nobody is in the authors table: whoever stopped signing it is out. */
export async function articleAuthorIds(articleId, { transaction } = {}) {
    if (!articleId) return [];
    const rows = await article_author_model.findAll({
        where: { article_id: articleId },
        attributes: ['user_id'],
        order: [['author_order', 'ASC'], ['id_article_author', 'ASC']],
        transaction
    });
    if (rows.length) return rows.map((r) => r.user_id);
    const article = await magazine_article_model.findByPk(articleId, { attributes: ['author_id'], transaction });
    return article?.author_id ? [article.author_id] : [];
}

export async function isArticleAuthor(articleId, userId) {
    if (!articleId || !userId) return false;
    return (await articleAuthorIds(articleId)).some((id) => sameId(id, userId));
}

/** Whether `userId` is the one who signs it first. */
export async function signsArticleFirst(articleId, userId) {
    if (!articleId || !userId) return false;
    return sameId((await articleAuthorIds(articleId))[0], userId);
}

export async function isProjectAuthor(projectId, userId) {
    if (!projectId || !userId) return false;
    if (await project_author_model.findOne({ where: { project_id: projectId, user_id: userId } })) return true;
    const project = await magazine_project_model.findByPk(projectId, { attributes: ['author_id'] });
    return !!project && sameId(project.author_id, userId);
}

/**
 * Whether `userId` is among the authors a new publication is created with
 * (`authors`: ids, or { id_user | user_id }; else the single `author_id`).
 */
export function signsIt({ authors, author_id }, userId) {
    const ids = Array.isArray(authors) && authors.length
        ? authors.map((a) => (a && typeof a === 'object' ? (a.id_user ?? a.user_id) : a))
        : [author_id];
    return ids.some((id) => sameId(id, userId));
}
