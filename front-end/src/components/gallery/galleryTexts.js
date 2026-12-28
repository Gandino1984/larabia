// front-end/src/components/gallery/galleryTexts.js
//
// The texts written in «Mi galería», in the three languages: the exhibition's
// title and statement, each obra's title, each illustration's title and
// description. What's typed is kept apart from what the server has (`typed`)
// until it's saved — and after, so nothing moves under the cursor: what's
// still to be saved is what differs (changesOf), one PATCH for each thing.
import { CONTENT_LANGS, ORIGINAL_LANG, hasText, parseTranslations, withTranslation } from '../../utils/contentLang';

// The most each text can hold (back-end utils/translations.js, TRANSLATABLE).
export const LIMITS = {
  exhibition: { title: 120, statement: 1000 },
  piece: { title: 150 },
  work: { title: 150, description: 300 }
};

export const EXHIBITION = 'exhibition';
export const pieceKey = (piece) => `piece-${piece.id_piece}`;
export const workKey = (work) => `work-${work.id_work}`;

/** Everything that has texts. `path`: where it's saved. */
export function textsOf(data) {
  if (!data) return [];
  const out = [{
    key: EXHIBITION, kind: 'exhibition', path: '',
    original: { title: data.title, statement: data.statement }, translations: data.translations_exhibition
  }];
  for (const p of data.pieces || []) {
    out.push({ key: pieceKey(p), kind: 'piece', path: `/pieces/${p.id_piece}`, original: { title: p.title_piece }, translations: p.translations_piece });
    for (const w of p.works) {
      out.push({
        key: workKey(w), kind: 'work', path: `/works/${w.id_work}`,
        original: { title: w.title_work, description: w.description_work }, translations: w.translations_work
      });
    }
  }
  return out;
}

const storedText = (thing, lang, field) => (lang === ORIGINAL_LANG
  ? thing.original[field]
  : parseTranslations(thing.translations)[lang]?.[field]) || '';

/** `field` of `thing` in `lang`, as it's being written. */
export const textIn = (typed, thing, lang, field) => typed[thing.key]?.[lang]?.[field] ?? storedText(thing, lang, field);

/** `typed` with one text more. */
export const withText = (typed, key, lang, field, text) => ({
  ...typed,
  [key]: { ...typed[key], [lang]: { ...typed[key]?.[lang], [field]: text } }
});

// As the server keeps it: a title is a single line.
const clean = (field, text) => (field === 'title' ? text.replace(/\s+/g, ' ') : text.replace(/\r\n/g, '\n')).trim();

/** What's typed and not saved: [{ path, body }]. */
export function changesOf(data, typed) {
  const out = [];
  for (const thing of textsOf(data)) {
    const body = {};
    for (const [lang, fields] of Object.entries(typed[thing.key] || {})) {
      for (const [field, text] of Object.entries(fields)) {
        const value = clean(field, text);
        if (value === clean(field, storedText(thing, lang, field))) continue;
        if (lang === ORIGINAL_LANG) body[field] = value;
        else body.translations = withTranslation(body.translations || thing.translations, lang, field, value);
      }
    }
    if (Object.keys(body).length) out.push({ path: thing.path, body });
  }
  return out;
}

/** The languages there's something written in. */
export const langsFilled = (data, typed) => {
  const things = textsOf(data);
  return CONTENT_LANGS.filter((lang) => things.some((thing) => Object.keys(thing.original).some((field) => hasText(textIn(typed, thing, lang, field)))));
};

/** The texts `source` has and `target` hasn't: what the translator fills. */
export const missingTexts = (data, typed, source, target) => textsOf(data).flatMap((thing) => Object.keys(thing.original)
  .filter((field) => hasText(textIn(typed, thing, source, field)) && !hasText(textIn(typed, thing, target, field)))
  .map((field) => ({ key: thing.key, field, text: textIn(typed, thing, source, field), max: LIMITS[thing.kind][field] })));
