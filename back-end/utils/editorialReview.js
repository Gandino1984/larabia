// back-end/utils/editorialReview.js
//
// «Editorial»: an article written in the publication creator with text, image
// and multimedia (iframe) blocks only — no project, no tags, no sections. The
// whole team writes them (canCreateContent); WHO writes one decides where it
// goes (the association's decision, 2027-01-01):
//   - a super admin: category 'editorial', the Editorial section, and it's
//     published at once, without anyone's approval (utils/review.js). It may
//     be one of the texts of a joint editorial (utils/jointEditorials.js);
//   - the rest of the team: category 'editorial abierta', Espacio abierto
//     (front-end utils/sections.js), after the usual review of every super
//     admin. It's an article of the lists like any other.
// «Writes»: signs it first. It's decided while it's a draft (placeEditorial);
// once in review or published it stays where it is.
// The ones of the Editorial section aren't articles of the lists (Artículos,
// sections, profiles): they show there, in the home «Distrito 02» row and in
// the hero, if a super admin puts them there.
import { Op } from "sequelize";

export const EDITORIAL = 'editorial';
export const OPEN_EDITORIAL = 'editorial abierta';
// The blocks an editorial may have: text, image, multimedia.
export const EDITORIAL_BLOCKS = ['text', 'image', 'iframe'];

const categoryOf = (articleOrCategory) => String(
    (typeof articleOrCategory === 'string' ? articleOrCategory : articleOrCategory?.category_article) || ''
).trim().toLowerCase();

/** One of the Editorial section — an article, or a category. */
export const isEditorial = (articleOrCategory) => categoryOf(articleOrCategory) === EDITORIAL;
/** Of the editorial type, wherever it goes. */
export const isAnyEditorial = (articleOrCategory) => [EDITORIAL, OPEN_EDITORIAL].includes(categoryOf(articleOrCategory));

/** Where clause: none of the Editorial section (the article lists, profiles…). */
export const notEditorial = { [Op.or]: [{ category_article: { [Op.ne]: EDITORIAL } }, { category_article: null }] };
