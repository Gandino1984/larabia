// back-end/utils/review.js
//
// The magazine's review (the association's decision, 2026-12-25): EVERYTHING
// published — articles of every type (editorials included), projects,
// workshops and open calls, Galería exhibitions — needs the approval of EVERY
// super admin that exists. Only the president (user.is_president, a super
// admin) skips it: what they publish goes out at once, and they can publish
// other people's pending items without waiting for the rest («Publicar ya»).
// Or they choose the review for something of theirs (`review: true`,
// 2026-12-25): then it waits for the others like anyone's — their approval
// counts as one.
// And a super admin with an EDITORIAL they sign (2027-01-01): published at
// once, changed without leaving the page — or reviewed, if they ask for it
// (publishesAlone). Editorials of the rest of the team are reviewed like
// everything else (utils/editorialReview.js).
//   - Sending something to review clears its approvals; a super admin who
//     sends it approves it by doing so (with a single super admin, it's
//     published).
//   - Any super admin can return it (with a reason): draft / returned again,
//     approvals cleared.
//   - Editing something in review or published sends it (back) to review:
//     hidden until every super admin approves the new version — the editor's
//     approval counts if they're a super admin. The president's edits of
//     something published keep it published. A draft is edited freely.
//   - The super admins needed are those that exist when it's decided: one
//     more → the pending items wait for them too; one less → the pending
//     items they were holding are settled (settleAllPending).
// Approvals: content_approvals (kind, item_id, user_id).
// The bell: when something goes into review (sent, or published and changed),
// every other super admin gets a notice (user_notifications) — tellSuperAdmins.
import user_model from "../models/user_model.js";
import content_approval_model from "../models/content_approval_model.js";
import user_notification_model from "../models/user_notification_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import magazine_project_model from "../models/magazine_project_model.js";
import magazine_workshop_model from "../models/magazine_workshop_model.js";
import { roleSnapshot } from "./authHelper.js";
import { sectionsOnApproval } from "./sections.js";
import { isEditorial, isAnyEditorial } from "./editorialReview.js";
import { isArticleAuthor } from "./ownership.js";

// How each kind keeps its review: its status column and values ('returned'
// = sent back / not in review: edited freely), what publishing and returning
// write, and how to tell an active one.
const KINDS = {
    article: {
        model: magazine_article_model, id: 'id_article', active: 'active_article',
        status: 'status_article', PENDING: 'pending_approval', PUBLISHED: 'published', RETURNED: 'draft',
        reason: 'rejection_reason',
        // The sections its author asked for come with it (utils/sections.js;
        // an approver's choice, when given, goes in `extra`).
        onPublish: (item) => ({ date_published: item.date_published || new Date(), ...sectionsOnApproval('article', item) }),
        titleOf: (item) => item.title_article,
        labelOf: (item) => (isAnyEditorial(item) ? 'editorial' : 'article'),
        // What a super admin publishes without the others (publishesAlone).
        ownOf: async (item, userId) => isEditorial(item) && isArticleAuthor(item.id_article, userId)
    },
    project: {
        model: magazine_project_model, id: 'id_project', active: 'active_project',
        status: 'status_project', PENDING: 'pending_approval', PUBLISHED: 'published', RETURNED: 'draft',
        reason: 'rejection_reason',
        onPublish: (item) => ({ date_published: item.date_published || new Date(), ...sectionsOnApproval('project', item) }),
        titleOf: (item) => item.title_project,
        labelOf: () => 'project'
    },
    // Workshops and open calls (magazine_workshops; review_seen_workshop: its
    // creator hears of the decision in the bell).
    workshop: {
        model: magazine_workshop_model, id: 'id_workshop', active: 'active_workshop',
        status: 'review_status_workshop', PENDING: 'pending', PUBLISHED: 'approved', RETURNED: 'rejected',
        reason: 'rejection_reason_workshop',
        onPublish: () => ({ review_seen_workshop: false }),
        onReturn: () => ({ review_seen_workshop: false }),
        titleOf: (item) => item.title_workshop,
        labelOf: (item) => (item.kind_workshop === 'contest' ? 'contest' : 'workshop')
    }
};

/** Register another kind (the Galería's exhibitions). */
export function registerKind(kind, spec) {
    KINDS[kind] = spec;
}

const specOf = (kind) => {
    const spec = KINDS[kind];
    if (!spec) throw new Error(`review: unknown kind ${kind}`);
    return spec;
};
export const isPending = (kind, item) => item?.[specOf(kind).status] === specOf(kind).PENDING;
export const isPublished = (kind, item) => item?.[specOf(kind).status] === specOf(kind).PUBLISHED;

/**
 * Whether what this person (roleSnapshot) publishes or changes here waits for
 * nobody: the president, always; a super admin, with an editorial they sign.
 */
export async function publishesAlone(kind, item, role) {
    if (role?.isPresident) return true;
    const { ownOf } = specOf(kind);
    return !!role?.isSuperAdmin && !!ownOf && await ownOf(item, role.userId);
}

/** The super admins that exist now (they all have to approve). */
export async function superAdmins() {
    return user_model.findAll({
        where: { is_super_admin: true },
        attributes: ['id_user', 'name_user', 'image_user', 'is_president'],
        order: [['id_user', 'ASC']]
    });
}

/**
 * Where the review of some items stands, for `viewerId`: a Map id → { total,
 * count, approved_by_me, approvers: [{ id_user, name_user, image_user,
 * approved, president }] } — the super admins of now, in a fixed order.
 */
export async function reviewStates(kind, ids, viewerId = null) {
    const list = [...new Set((ids || []).map(Number).filter(Boolean))];
    const states = new Map();
    if (!list.length) return states;
    const [admins, rows] = await Promise.all([
        superAdmins(),
        content_approval_model.findAll({ where: { kind, item_id: list }, attributes: ['item_id', 'user_id'] })
    ]);
    const byItem = new Map();
    for (const r of rows) {
        if (!byItem.has(r.item_id)) byItem.set(r.item_id, new Set());
        byItem.get(r.item_id).add(r.user_id);
    }
    for (const id of list) {
        const approved = byItem.get(id) || new Set();
        const approvers = admins.map((a) => ({
            id_user: a.id_user,
            name_user: a.name_user,
            image_user: a.image_user,
            approved: approved.has(a.id_user),
            president: a.is_president === true || a.is_president === 1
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

/** Each pending item of `list` (plain objects) with its `review_state`. */
export async function withReviewStates(kind, list, viewerId = null) {
    const spec = specOf(kind);
    const pending = (list || []).filter((x) => x?.[spec.status] === spec.PENDING);
    if (!pending.length) return list;
    const states = await reviewStates(kind, pending.map((x) => x[spec.id]), viewerId);
    return list.map((x) => (states.has(Number(x[spec.id])) ? { ...x, review_state: states.get(Number(x[spec.id])) } : x));
}

const clearApprovals = (kind, id) => content_approval_model.destroy({ where: { kind, item_id: id } });

/**
 * The bell: `item` went into review (how: 'sent' — sent to review; 'changed'
 * — it was published and someone changed it). Every super admin but `actor`
 * gets a notice, kept until they delete it, that opens Admin › Pendientes
 * (Admin › Galería for an exhibition). Never fails the request.
 */
async function tellSuperAdmins(kind, item, actor, how) {
    try {
        const spec = specOf(kind);
        const admins = (await superAdmins()).filter((a) => a.id_user !== actor?.id_user);
        if (!admins.length) return;
        const title = String((spec.titleOf ? await spec.titleOf(item) : '') || '—').slice(0, 200);
        const label = spec.labelOf ? spec.labelOf(item) : kind;
        const stamp = Date.now();
        const payload = {
            title: { k: 'notifications.reviewPending.title', o: { title } },
            message: { k: `notifications.reviewPending.${how}.${label}`, o: { name: actor?.name_user || '' } },
            target: { kind: 'admin', tab: spec.adminTab || 'pending' }
        };
        await user_notification_model.bulkCreate(admins.map((a) => ({
            user_id: a.id_user,
            notif_key: `review-${kind}-${item[spec.id]}-${stamp}`,
            type_notification: 'review-pending',
            payload_notification: payload,
            event_at: new Date(stamp)
        })), { ignoreDuplicates: true });
    } catch (err) {
        console.warn('[review] bell notices:', err.message);
    }
}
const approveAs = async (kind, id, user) => {
    if (!user || !roleSnapshot(user).isSuperAdmin) return;
    await content_approval_model.findOrCreate({ where: { kind, item_id: id, user_id: user.id_user } });
};

/** Published now, whoever approved it (`extra`: more columns to write). */
export async function publish(kind, item, extra = {}) {
    const spec = specOf(kind);
    await item.update({
        [spec.status]: spec.PUBLISHED,
        [spec.reason]: null,
        ...(spec.onPublish ? spec.onPublish(item) : {}),
        ...extra
    });
    await clearApprovals(kind, item[spec.id]);
    // What else publishing it means (the exhibition: its illustrations).
    if (spec.afterPublish) await spec.afterPublish(item);
}

/**
 * A pending item every super admin has approved: published. Returns true
 * when it was published now. `extra(item)`: more columns to write then.
 */
export async function settle(kind, item, extra = null) {
    const spec = specOf(kind);
    if (!item || item[spec.status] !== spec.PENDING) return false;
    const admins = await superAdmins();
    if (!admins.length) return false;
    const approved = new Set((await content_approval_model.findAll({
        where: { kind, item_id: item[spec.id] }, attributes: ['user_id']
    })).map((r) => r.user_id));
    if (!admins.every((a) => approved.has(a.id_user))) return false;
    await publish(kind, item, extra ? extra(item) : {});
    return true;
}

/**
 * Sent to review by its author or a super admin. The president (or a super
 * admin their own editorial) publishes it at once — unless they ask for the
 * review (`review: true`). Returns { published }.
 */
export async function submit(kind, item, user, extra = null, { review = false } = {}) {
    const spec = specOf(kind);
    if (!review && await publishesAlone(kind, item, roleSnapshot(user))) {
        await publish(kind, item, extra ? extra(item) : {});
        return { published: true };
    }
    await clearApprovals(kind, item[spec.id]);
    await item.update({ [spec.status]: spec.PENDING, [spec.reason]: null });
    await approveAs(kind, item[spec.id], user);
    const published = await settle(kind, item, extra);
    if (!published) await tellSuperAdmins(kind, item, user, 'sent');
    return { published };
}

/**
 * A super admin approves it; published once they all have — or at once with
 * `now` (the president only: «Publicar ya»). Returns { published }.
 */
export async function approve(kind, item, user, { now = false, extra = null } = {}) {
    if (now) {
        if (!roleSnapshot(user).isPresident) return { error: 'president_only' };
        await publish(kind, item, extra ? extra(item) : {});
        return { published: true };
    }
    await approveAs(kind, item[specOf(kind).id], user);
    return { published: await settle(kind, item, extra) };
}

/** A super admin returns it (reason optional): out of review, approvals cleared. */
export async function returnItem(kind, item, reason = null, extra = {}) {
    const spec = specOf(kind);
    await clearApprovals(kind, item[spec.id]);
    await item.update({
        [spec.status]: spec.RETURNED,
        [spec.reason]: reason,
        ...(spec.onReturn ? spec.onReturn(item) : {}),
        ...extra
    });
}

/** Taken out of review / published by its authors (to draft): approvals go. */
export async function forgetApprovals(kind, id) {
    await clearApprovals(kind, id);
}

/**
 * Something of an item changed (its fields, a block, its cover…) by `user`:
 * in review or published, it goes (back) to review — every super admin
 * approves the new version. The president's changes (and a super admin's to
 * their own editorial) keep it published — unless they ask for the review of
 * the change (`review: true`).
 * Returns { reopened, published } (null: no such item).
 */
export async function reopenAfterEdit(kind, id, user, { review = false } = {}) {
    const spec = specOf(kind);
    const item = await spec.model.findByPk(id);
    if (!item) return null;
    const status = item[spec.status];
    if (status !== spec.PENDING && status !== spec.PUBLISHED) return { reopened: false, published: false };
    if (status === spec.PUBLISHED && !review && await publishesAlone(kind, item, roleSnapshot(user))) return { reopened: false, published: true };
    await clearApprovals(kind, id);
    if (status !== spec.PENDING) await item.update({ [spec.status]: spec.PENDING, [spec.reason]: null });
    await approveAs(kind, id, user);
    const published = await settle(kind, item);
    // Published and changed: it needs everyone again (a pending one edited
    // again doesn't send more notices — block by block, it would flood).
    if (!published && status === spec.PUBLISHED) await tellSuperAdmins(kind, item, user, 'changed');
    return { reopened: true, published };
}

/** After the super admins changed (one less): settle every pending item. */
export async function settleAllPending() {
    let published = 0;
    for (const [kind, spec] of Object.entries(KINDS)) {
        const rows = await spec.model.findAll({ where: { [spec.status]: spec.PENDING, ...(spec.active ? { [spec.active]: true } : {}) } });
        for (const item of rows) {
            if (await settle(kind, item)) published += 1;
        }
    }
    return published;
}
