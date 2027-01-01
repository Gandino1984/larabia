// back-end/utils/articleAuthors.js
//
// The names an article is signed with (article_authors; the first one also in
// the older author_id / author_name), written in one place:
//   - nobody signs without saying yes (2026-12-29): adding someone sends them
//     an INVITATION (article_author_invitations). It waits in their bell and
//     opens the article, which they can read — not edit — and sign or not.
//     Signing puts them last on the list; whoever invited them hears the
//     answer in the bell. Not being asked: oneself, and the authors a super
//     admin signed up who haven't accepted that yet (credited provisionally:
//     they answer that invitation, AuthorInvitationContext);
//   - whoever signs it first and the super admins set the rest of the list;
//   - anyone else who signs it can only invite people and take their own name
//     off (stopSigning) — what they send is read that way, so an old list in
//     an open tab doesn't undo what others changed. Nor does the first one's:
//     `were` is the list they had in front;
//   - it's never left without a name.
// Inviting is an edit like any other (back to review, utils/review.js);
// signing isn't: the reviewers saw who was invited.
// Someone credited without being asked gets a notice (user_notifications, type
// «co-author») that opens the article in the creator; it goes if they stop
// signing it or the article is deleted.
import { Op } from "sequelize";
import sequelize from "../config/sequelize.js";
import user_model from "../models/user_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import article_author_model from "../models/article_author_model.js";
import article_author_invitation_model from "../models/article_author_invitation_model.js";
import user_notification_model from "../models/user_notification_model.js";
import { articleAuthorIds } from "./ownership.js";
import { roleSnapshot } from "./authHelper.js";

/** Plain ids, once each: from ids or { id_user | user_id }. */
const idsOf = (list) => [...new Set((Array.isArray(list) ? list : [])
    .map((a) => Number(a && typeof a === 'object' ? (a.id_user ?? a.user_id) : a))
    .filter((id) => Number.isInteger(id) && id > 0))];

/**
 * Writes who signs the article. `wanted`: the list somebody asks for, or a
 * function that gets the current one (and decides: nobody is invited).
 *   actor    who asks: their role snapshot ({ userId, isSuperAdmin })
 *   manages  false: a co-author, who only adds
 *   were     the list they had in front (whoever has signed since, stays)
 *   fresh    it has just been created: nobody signs it yet
 * Returns { before, after, added, removed, invite } (ids; `invite`: those to
 * be asked — inviteToSign).
 */
export async function setArticleAuthors(articleId, wanted, { actor = null, manages = true, were = null, fresh = false } = {}) {
    return sequelize.transaction(async (transaction) => {
        // Two people changing it at once: one after the other.
        const article = await magazine_article_model.findByPk(articleId, {
            attributes: ['id_article', 'author_id'], transaction, lock: transaction.LOCK.UPDATE
        });
        if (!article) return { before: [], after: [], added: [], removed: [], invite: [] };
        const before = fresh ? [] : await articleAuthorIds(articleId, { transaction });
        const decided = typeof wanted === 'function';
        const sent = idsOf(decided ? wanted(before) : wanted);
        const list = !manages ? [...before, ...sent.filter((id) => !before.includes(id))]
            : were ? [...sent, ...before.filter((id) => !sent.includes(id) && !idsOf(were).includes(id))]
            : sent;
        // Accounts deleted meanwhile, out.
        const people = await user_model.findAll({ where: { id_user: [...list, actor?.userId].filter(Boolean) }, transaction });
        const byId = new Map(people.map((p) => [p.id_user, p]));
        const signs = (id) => byId.has(id) && (decided || before.includes(id) || id === actor?.userId
            || (!!actor?.isSuperAdmin && byId.get(id).author_invite_status === 'pending'));
        const invite = list.filter((id) => byId.has(id) && !signs(id) && roleSnapshot(byId.get(id)).canCreateContent);
        let after = list.filter(signs);
        // A new one that only names people to be asked: meanwhile, whoever makes it.
        if (!after.length && fresh && byId.has(actor?.userId)) after = [actor.userId];
        if (!after.length) return { before, after: before, added: [], removed: [], invite };

        const rows = await article_author_model.count({ where: { article_id: articleId }, transaction });
        if (after.join() !== before.join() || rows !== after.length) {
            // Deleting nothing would still lock the table's end: two articles
            // created at once blocked each other.
            if (rows) await article_author_model.destroy({ where: { article_id: articleId }, transaction });
            await article_author_model.bulkCreate(
                after.map((user_id, author_order) => ({ article_id: articleId, user_id, author_order })),
                { transaction }
            );
        }
        if (article.author_id !== after[0]) {
            await article.update({ author_id: after[0], author_name: byId.get(after[0]).name_user || null }, { transaction });
        }
        // Asked before, and it's settled another way.
        await article_author_invitation_model.update({ status: 'accepted' }, {
            where: { article_id: articleId, invitee_user_id: after, status: 'pending' }, transaction
        });
        return {
            before, after, invite,
            added: after.filter((id) => !before.includes(id)),
            removed: before.filter((id) => !after.includes(id))
        };
    });
}

// ─── Invitations to sign it ─────────────────────────────────────────────

/** Someone asked to sign it who hasn't answered yet: they can read it. */
export async function isInvitedToSign(articleId, userId) {
    if (!articleId || !userId) return false;
    return !!(await article_author_invitation_model.findOne({
        where: { article_id: articleId, invitee_user_id: userId, status: 'pending' }, attributes: ['id']
    }));
}

/** Who has been asked and hasn't answered: article id → [{ id_user,
 *  name_user, image_user, inviter_user_id }]. */
export async function invitedSigners(articleIds) {
    const map = new Map();
    if (!articleIds?.length) return map;
    const rows = await article_author_invitation_model.findAll({
        where: { article_id: articleIds, status: 'pending' },
        include: [{ model: user_model, as: 'invitee', attributes: ['id_user', 'name_user', 'image_user'], required: true }],
        order: [['updated_at', 'ASC'], ['id', 'ASC']]
    });
    for (const { article_id, inviter_user_id, invitee } of rows) {
        map.set(article_id, [...(map.get(article_id) || []), { ...invitee.toJSON(), inviter_user_id }]);
    }
    return map;
}

/** Asks them to sign it (from setArticleAuthors: the magazine's team, not
 *  signing it already). One waiting for an answer isn't asked twice; one who
 *  said no before, or stopped signing it, is asked again. */
export async function inviteToSign(articleId, userIds, actorId) {
    for (const invitee_user_id of userIds) {
        const [invitation, isNew] = await article_author_invitation_model.findOrCreate({
            where: { article_id: articleId, invitee_user_id },
            defaults: { inviter_user_id: actorId, status: 'pending' }
        });
        if (!isNew && invitation.status !== 'pending') {
            await invitation.update({ status: 'pending', inviter_user_id: actorId });
        }
        await forgetAnswer(articleId, invitee_user_id);
    }
}

/** The invitation is taken back; false: there wasn't one waiting. */
export async function cancelInvitation(articleId, userId) {
    return (await article_author_invitation_model.destroy({
        where: { article_id: articleId, invitee_user_id: userId, status: 'pending' }
    })) > 0;
}

/**
 * Their answer. false: it had been answered or taken back meanwhile. Signing
 * puts them last; the answer is told to whoever invited them and whoever
 * signs it first.
 */
export async function answerInvitation(invitation, accept) {
    const { id, article_id, invitee_user_id, inviter_user_id } = invitation;
    const [claimed] = await article_author_invitation_model.update(
        { status: accept ? 'accepted' : 'rejected' }, { where: { id, status: 'pending' } }
    );
    if (!claimed) return false;
    if (accept) {
        try {
            await setArticleAuthors(article_id, (signing) => (signing.includes(invitee_user_id) ? signing : [...signing, invitee_user_id]));
        } catch (err) {
            await article_author_invitation_model.update({ status: 'pending' }, { where: { id } });
            throw err;
        }
    }
    await tellAnswer(article_id, invitee_user_id, inviter_user_id, accept);
    return true;
}

const answerKey = (articleId, userId) => `sign-answer-${articleId}-${userId}`;
const forgetAnswer = (articleId, userId) => user_notification_model.destroy({ where: { notif_key: answerKey(articleId, userId) } });

/** Never fails the request. */
async function tellAnswer(articleId, userId, inviterId, accepted) {
    try {
        const [article, person, signing] = await Promise.all([
            magazine_article_model.findByPk(articleId, { attributes: ['id_article', 'title_article'] }),
            user_model.findByPk(userId, { attributes: ['id_user', 'name_user'] }),
            articleAuthorIds(articleId)
        ]);
        const to = [...new Set([inviterId, signing[0]])].filter((id) => id && id !== userId);
        if (!article || !person || !to.length) return;
        await forgetAnswer(articleId, userId);
        const said = accepted ? 'signAccepted' : 'signDeclined';
        const o = { name: person.name_user, title: String(article.title_article || '—').slice(0, 200) };
        await user_notification_model.bulkCreate(to.map((user_id) => ({
            user_id,
            notif_key: answerKey(articleId, userId),
            type_notification: 'sign-answer',
            payload_notification: {
                title: { k: `notifications.${said}.title`, o },
                message: { k: `notifications.${said}.message`, o },
                target: { kind: 'article-edit', id: article.id_article }
            },
            event_at: new Date()
        })), { ignoreDuplicates: true });
    } catch (err) {
        console.warn('[sign invitations] bell notices:', err.message);
    }
}

// ─── Credited without being asked ───────────────────────────────────────

const noticeKey = (articleId) => `co-author-${articleId}`;

/** The bell's notices that they sign it: gone (`userIds`: only theirs; all:
 *  the answers to its invitations too — it's being deleted). */
export async function forgetAuthorNotices(articleId, userIds = null) {
    if (userIds && !userIds.length) return;
    try {
        await user_notification_model.destroy({
            where: userIds
                ? { notif_key: noticeKey(articleId), user_id: userIds }
                : { notif_key: { [Op.or]: [noticeKey(articleId), { [Op.like]: `sign-answer-${Number(articleId)}-%` }] } }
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
