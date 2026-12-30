// back-end/utils/credits.js
//
// Where someone is credited — the authors table of each kind of publication,
// plus its legacy primary author (author_id / author_name) — and what happens
// when they leave: someone who declines the invitation to be an author
// (author_invitation_controller.js) or whose account is deleted
// (controllers/user/account_removal.js).
import user_model from "../models/user_model.js";
import magazine_article_model from "../models/magazine_article_model.js";
import magazine_project_model from "../models/magazine_project_model.js";
import magazine_workshop_model from "../models/magazine_workshop_model.js";
import magazine_metadata_model from "../models/magazine_metadata_model.js";
import article_author_model from "../models/article_author_model.js";
import project_author_model from "../models/project_author_model.js";
import workshop_author_model from "../models/workshop_author_model.js";

const CREDITS = [
    { kind: 'articles', junction: article_author_model, fk: 'article_id', model: magazine_article_model, pk: 'id_article' },
    { kind: 'projects', junction: project_author_model, fk: 'project_id', model: magazine_project_model, pk: 'id_project' },
    { kind: 'workshops', junction: workshop_author_model, fk: 'workshop_id', model: magazine_workshop_model, pk: 'id_workshop' }
];

async function creditedIds({ junction, fk, model, pk }, userId) {
    const credited = await junction.findAll({ where: { user_id: userId }, attributes: [fk] });
    const primary = await model.findAll({ where: { author_id: userId }, attributes: [pk] });
    return [...new Set([...credited.map((r) => r[fk]), ...primary.map((r) => r[pk])])];
}

/** What they sign: { articles, projects, workshops, total, alone } — `alone`:
 *  how many of them nobody else signs. */
export async function creditsOf(userId) {
    const out = { total: 0, alone: 0 };
    for (const credit of CREDITS) {
        const { kind, junction, fk, model, pk } = credit;
        // Only what still exists (a credit can outlive what it signed).
        const ids = (await model.findAll({ where: { [pk]: await creditedIds(credit, userId) }, attributes: [pk] })).map((r) => r[pk]);
        const rows = ids.length ? await junction.findAll({ where: { [fk]: ids }, attributes: [fk, 'user_id'] }) : [];
        const shared = new Set(rows.filter((r) => r.user_id !== userId).map((r) => r[fk]));
        out[kind] = ids.length;
        out.total += ids.length;
        out.alone += ids.filter((id) => !shared.has(id)).length;
    }
    return out;
}

// The title and state of each kind of publication, as plain fields.
const plainOf = ({ kind, pk }, record) => {
    const one = kind.slice(0, -1); // article | project | workshop
    const published = one === 'workshop' ? record.review_status_workshop === 'approved' : record[`status_${one}`] === 'published';
    return { kind: one, id: record[pk], title: record[`title_${one}`] || '', published };
};

/** What they sign, one by one: [{ kind, id, title, published }] — what still
 *  exists and hasn't been taken out of the magazine. */
export async function creditedIn(userId) {
    const out = [];
    for (const credit of CREDITS) {
        const { kind, model, pk } = credit;
        const active = `active_${kind.slice(0, -1)}`;
        const records = await model.findAll({ where: { [pk]: await creditedIds(credit, userId) } });
        out.push(...records.filter((r) => r[active] === undefined || r[active]).map((r) => plainOf(credit, r)));
    }
    return out;
}

/**
 * Their credits go away. A publication still signed by others keeps those;
 * one nobody else signs is signed by the magazine.
 */
export async function passCreditsToMagazine(user) {
    const meta = await magazine_metadata_model.findByPk(1).catch(() => null);
    const brand = meta?.name || 'La Rabia';
    for (const credit of CREDITS) {
        const { junction, fk, model, pk } = credit;
        const ids = await creditedIds(credit, user.id_user);
        if (ids.length === 0) continue;
        await junction.destroy({ where: { user_id: user.id_user } });
        for (const id of ids) {
            const record = await model.findByPk(id, { attributes: [pk, 'author_id'] });
            if (!record) continue;
            const next = await junction.findOne({ where: { [fk]: id }, order: [['author_order', 'ASC']] });
            if (!next) {
                await record.update({ author_id: null, author_name: brand });
            } else if (record.author_id === user.id_user || record.author_id === null) {
                const nextUser = await user_model.findByPk(next.user_id, { attributes: ['id_user', 'name_user'] });
                await record.update({ author_id: next.user_id, author_name: nextUser?.name_user || null });
            }
        }
    }
}
