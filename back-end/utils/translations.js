// back-end/utils/translations.js
//
// Content in other languages. The original text is in the usual columns: in
// the language its author chose for an article (lang_article, its blocks too)
// or a project (lang_project) — migration 053, Spanish by default — and in
// Spanish for the rest. The editor can add versions in the other languages — and so can the Galería's exhibitions,
// obras and illustrations, and the workshops and calls (2026-12-28) — stored
// as JSON:
//   { en: { title: '…', subtitle: '…', excerpt: '…' }, eu: { … } }
// Readers see the version of their language, or the original (front-end
// utils/contentLang.js).

export const CONTENT_LANGS = ['es', 'en', 'eu'];

/** The language of an original: one of the magazine's, Spanish otherwise. */
export const cleanLang = (value) => (CONTENT_LANGS.includes(value) ? value : 'es');

// Fields each kind of content can translate, with their maximum length.
export const TRANSLATABLE = {
    article: { title: 255, subtitle: 100, excerpt: 2000 },
    // audio_caption: a micro-perfil's audio caption (2026-12-27).
    block: { content: 200000, caption: 1000, alt: 500, audio_caption: 300 },
    // A joint editorial's own title (utils/jointEditorials.js).
    joint: { title: 150 },
    project: { title: 255, subtitle: 100, description: 10000 },
    // Workshops and calls: title and description (migration 052).
    workshop: { title: 255, description: 20000 },
    // The Galería (migration 052): the exhibition, an obra, an illustration.
    exhibition: { title: 120, statement: 1000 },
    piece: { title: 150 },
    work: { title: 150, description: 300 }
};

// Quill's empty paragraph ("<p><br></p>") or bare spaces count as nothing.
const hasText = (s) => typeof s === 'string'
    && s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;

/**
 * Clean translations sent by the editor (object or JSON string).
 * undefined → not sent (leave the column alone); null → nothing translated.
 * `original`: the original's language, which has no version of its own
 * (null: not known here — a block's is its article's).
 */
export function normalizeTranslations(kind, value, original = 'es') {
    if (value === undefined) return undefined;
    let v = value;
    if (v === null || v === '') return null;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        } catch {
            return null;
        }
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const fields = TRANSLATABLE[kind];
    const out = {};
    for (const lang of CONTENT_LANGS) {
        if (lang === original) continue;
        const src = v[lang];
        if (!src || typeof src !== 'object') continue;
        const entry = {};
        for (const [field, max] of Object.entries(fields)) {
            if (hasText(src[field])) entry[field] = src[field].slice(0, max);
        }
        if (Object.keys(entry).length) out[lang] = entry;
    }
    return Object.keys(out).length ? out : null;
}
