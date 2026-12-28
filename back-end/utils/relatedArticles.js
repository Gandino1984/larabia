// back-end/utils/relatedArticles.js
//
// The articles related to another one (related_article, a JSON array of ids):
// its author chooses them on the creator's last step. The relation is one, so
// it shows on both sides: at the foot of the article, the ones chosen for it
// and the ones that chose it — whoever reads only gets what's published and
// they may read (GET /magazine-article/related/:id_article).
import { Op, literal } from 'sequelize';
import magazine_article_model from '../models/magazine_article_model.js';
import { positiveId } from './authHelper.js';

export const RELATED_MAX = 3; // chosen by the author
export const RELATED_SHOWN = 6; // at the foot, both ways

/** The ids kept in an article (older MariaDB copies give JSON as text). */
export function relatedIds(article) {
    let ids = article?.related_article;
    if (typeof ids === 'string') {
        try { ids = JSON.parse(ids); } catch { ids = null; }
    }
    return Array.isArray(ids) ? ids.map(positiveId).filter(Boolean) : [];
}

/**
 * What the creator sent, clean: { value } — ids without repeats, without the
 * article itself and without the ones no longer in the magazine; null = none;
 * undefined = not sent — or { error }.
 */
export async function cleanRelated(input, ownId = null) {
    if (input === undefined) return {};
    if (input === null) return { value: null };
    if (!Array.isArray(input) || input.length > 50 || input.some((id) => !positiveId(id))) {
        return { error: 'Los artículos relacionados no son válidos' };
    }
    const ids = [...new Set(input.map(positiveId))].filter((id) => id !== positiveId(ownId));
    if (!ids.length) return { value: null };
    const found = await magazine_article_model.findAll({
        where: { id_article: ids, active_article: true }, attributes: ['id_article'], raw: true
    });
    const there = new Set(found.map((a) => a.id_article));
    const value = ids.filter((id) => there.has(id));
    if (value.length > RELATED_MAX) return { error: 'Una publicación lleva como mucho 3 artículos relacionados' };
    return { value: value.length ? value : null };
}

/**
 * The related articles of one, both ways, among those of `where` (what the
 * reader may read): first its own, in their order; then the ones that chose
 * it, the newest first.
 */
export async function findRelated(article, where) {
    const own = relatedIds(article);
    const id = positiveId(article.id_article);
    const rows = await magazine_article_model.findAll({
        where: {
            [Op.and]: [
                where,
                { id_article: { [Op.ne]: id } },
                { [Op.or]: [
                    ...(own.length ? [{ id_article: own }] : []),
                    literal(`JSON_CONTAINS(related_article, '${id}')`)
                ] }
            ]
        },
        order: [['date_published', 'DESC']]
    });
    const place = (a) => {
        const i = own.indexOf(a.id_article);
        return i === -1 ? own.length : i;
    };
    return rows.sort((a, b) => place(a) - place(b)).slice(0, RELATED_SHOWN);
}
