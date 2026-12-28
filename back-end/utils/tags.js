// back-end/utils/tags.js
//
// An article's tags (tags_article, a JSON array): what its author says of it
// at a glance — 2 or 3 of the creator's list (front-end utils/articleFilters.js,
// ARTICLE_TAGS). The creator asks for at least two; the server only keeps them
// clean and refuses more than three. Tags just inform: where an article is
// published depends on its sections and its type (category_article).

export const TAGS_MAX = 3;
const TAG_LENGTH_MAX = 40;

/**
 * { value } — clean, without repeats (undefined = not sent) — or { error }.
 */
export function cleanTags(input) {
    if (input === undefined) return {};
    if (input === null) return { value: [] };
    if (!Array.isArray(input) || input.some((tag) => typeof tag !== 'string' || tag.length > TAG_LENGTH_MAX)) {
        return { error: 'Las etiquetas no son válidas' };
    }
    const value = [...new Set(input.map((tag) => tag.trim()).filter(Boolean))];
    if (value.length > TAGS_MAX) return { error: 'Una publicación lleva como mucho 3 etiquetas' };
    return { value };
}
