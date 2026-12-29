// back-end/utils/articleAuthors.js
//
// The names an article is signed with (article_authors; the first one also in
// the older author_id / author_name), written in one place:
//   - whoever signs it first and the super admins set the whole list;
//   - anyone else who signs it can only add people, after the ones there are,
//     and take their own name off (stopSigning) — what they send is read that
//     way, so an old list in an open tab doesn't undo what others changed;
//   - it's never left without a name.
// Whoever is added gets a notice in the bell (user_notifications, type
// «co-author») that opens the article in the creator; it goes if they stop
// signing it or the article is deleted.
import sequelize from "../config/sequelize.js";
import user_model from "../models/user_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import article_author_model from "../models/article_author_model.js";
import user_notification_model from "../models/user_notification_model.js";
import { articleAuthorIds } from "./ownership.js";
import { roleSnapshot } from "./authHelper.js";

/** Plain ids, once each: from ids or { id_user | user_id }. */
const idsOf = (list) => [...new Set((Array.isArray(list) ? list : [])
    .map((a) => Number(a && typeof a === 'object' ? (a.id_user ?? a.user_id) : a))
    .filter((id) => Number.isInteger(id) && id > 0))];

/**
 * Writes who signs the article. `wanted`: the list, or a function that gets
 * the current one. `manages: false`: a co-author, who only adds.
 * Returns { before, after, added, removed } (ids).
 */
export async function setArticleAuthors(articleId, wanted, { manages = true } = {}) {
    return sequelize.transaction(async (transaction) => {
        // Two people changing it at once: one after the other.
        const article = await magazine_article_model.findByPk(articleId, {
            attributes: ['id_article', 'author_id'], transaction, lock: transaction.LOCK.UPDATE
        });
        if (!article) return { before: [], after: [], added: [], removed: [] };
        const before = await articleAuthorIds(articleId, { transaction });
        const sent = idsOf(typeof wanted === 'function' ? wanted(before) : wanted);
        const list = manages ? sent : [...before, ...sent.filter((id) => !before.includes(id))];
        // Accounts deleted meanwhile, out.
        const people = await user_model.findAll({ where: { id_user: list }, attributes: ['id_user', 'name_user'], transaction });
        const names = new Map(people.map((p) => [p.id_user, p.name_user]));
        const after = list.filter((id) => names.has(id));
        if (!after.length) return { before, after: before, added: [], removed: [] };

        const rows = await article_author_model.count({ where: { article_id: articleId }, transaction });
        if (after.join() !== before.join() || rows !== after.length) {
            await article_author_model.destroy({ where: { article_id: articleId }, transaction });
            await article_author_model.bulkCreate(
                after.map((user_id, author_order) => ({ article_id: articleId, user_id, author_order })),
                { transaction }
            );
        }
        if (article.author_id !== after[0]) {
            await article.update({ author_id: after[0], author_name: names.get(after[0]) || null }, { transaction });
        }
        return {
            before, after,
            added: after.filter((id) => !before.includes(id)),
            removed: before.filter((id) => !after.includes(id))
        };
    });
}

const noticeKey = (articleId) => `co-author-${articleId}`;

/** The bell's notices that they sign it: gone (`userIds`: only theirs). */
export async function forgetAuthorNotices(articleId, userIds = null) {
    if (userIds && !userIds.length) return;
    try {
        await user_notification_model.destroy({
            where: { notif_key: noticeKey(articleId), ...(userIds ? { user_id: userIds } : {}) }
        });
    } catch (err) {
        console.warn('[co-authors] old notices:', err.message);
    }
}

/**
 * The people added (not whoever adds them) hear of it in the bell. Only those
 * who can open the creator: the magazine's team. Never fails the request.
 */
export async function tellNewAuthors(articleId, userIds, actorId) {
    try {
        const ids = userIds.filter((id) => id !== Number(actorId));
        if (!ids.length) return;
        const [article, actor, people] = await Promise.all([
            magazine_article_model.findByPk(articleId, { attributes: ['id_article', 'title_article'] }),
            user_model.findByPk(actorId, { attributes: ['id_user', 'name_user'] }),
            user_model.findAll({ where: { id_user: ids } })
        ]);
        const team = people.filter((p) => roleSnapshot(p).canCreateContent).map((p) => p.id_user);
        if (!article || !team.length) return;
        // Added, taken off and added again: told again.
        await forgetAuthorNotices(articleId, team);
        const payload = {
            title: { k: 'notifications.coAuthor.title', o: { title: String(article.title_article || '—').slice(0, 200) } },
            message: actor?.name_user
                ? { k: 'notifications.coAuthor.message', o: { name: actor.name_user } }
                : { k: 'notifications.coAuthor.messageNoName' },
            target: { kind: 'article-edit', id: article.id_article }
        };
        await user_notification_model.bulkCreate(team.map((user_id) => ({
            user_id,
            notif_key: noticeKey(articleId),
            type_notification: 'co-author',
            payload_notification: payload,
            event_at: new Date()
        })), { ignoreDuplicates: true });
    } catch (err) {
        console.warn('[co-authors] bell notices:', err.message);
    }
}
