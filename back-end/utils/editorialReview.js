// back-end/utils/editorialReview.js
//
// «Editorial» (2026-12-25, the association's decisions): an editorial is an
// article with category 'editorial', written in the publication creator with
// text, image and multimedia (iframe) blocks only — no project, no sections.
// The whole team writes them (canCreateContent). Like everything else in the
// magazine, it's published once EVERY super admin has approved it — or by
// the president (utils/review.js).
// Editorials aren't articles of the lists (Artículos, sections, profiles):
// they show in the Editorial section, the home Barrio row and the hero.
import { Op } from "sequelize";

export const EDITORIAL = 'editorial';
// The blocks an editorial may have: text, image, multimedia.
export const EDITORIAL_BLOCKS = ['text', 'image', 'iframe'];

/** True for an editorial — an article (or a category) 'editorial'. */
export function isEditorial(articleOrCategory) {
    const category = typeof articleOrCategory === 'string' ? articleOrCategory : articleOrCategory?.category_article;
    return String(category || '').trim().toLowerCase() === EDITORIAL;
}

/** Where clause: no editorials (the article lists, profiles…). */
export const notEditorial = { [Op.or]: [{ category_article: { [Op.ne]: EDITORIAL } }, { category_article: null }] };
