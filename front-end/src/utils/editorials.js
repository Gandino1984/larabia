// front-end/src/utils/editorials.js
//
// Editorials (back-end utils/editorialReview.js). Who writes one decides
// where it goes: a super admin's, to Editorial (category 'editorial'); the
// rest of the team's, to Espacio abierto ('editorial abierta').
// A joint one (back-end utils/jointEditorials.js) is several texts under one
// title, one per super admin; each carries `joint_editorial`:
// { id, title, lang, translations, starter }.
import { baseLang, localized, parseTranslations } from './contentLang';

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** One of the Editorial section (an article, or its category). */
export const isEditorial = (x) => norm(typeof x === 'string' ? x : x?.category_article) === 'editorial';
/** Of the editorial type, wherever it goes. */
export const isAnyEditorial = (x) => isEditorial(x) || norm(typeof x === 'string' ? x : x?.category_article) === 'editorial abierta';

/** A joint editorial's title, in the reader's language. */
export const jointTitle = (joint, lang) => localized(joint?.title, joint?.translations, 'title', lang);

/** What the creator keeps of an article's joint editorial (null: none). */
export const jointForm = (article) => (article?.joint_editorial
  ? { ...article.joint_editorial, translations: parseTranslations(article.joint_editorial.translations), lang: baseLang(article.joint_editorial.lang) }
  : null);

const when = (a) => new Date(a.date_published || 0).getTime();
const isOut = (a) => a.status_article === 'published';

/**
 * The editorials as they're read, newest first: single ones and joint ones,
 * each joint one once, where its latest text puts it — { key, joint, texts
 * (published, in the order they came out), waiting (not published yet: only a
 * super admin's list brings them), date }. A single one: one text, no joint.
 */
export function editorialEntries(list) {
  const entries = new Map();
  for (const a of (list || []).filter(isEditorial)) {
    const joint = a.joint_editorial || null;
    if (!joint && !isOut(a)) continue;
    const key = joint ? `joint-${joint.id}` : `article-${a.id_article}`;
    const entry = entries.get(key) || { key, joint, texts: [], waiting: [] };
    (isOut(a) ? entry.texts : entry.waiting).push(a);
    entries.set(key, entry);
  }
  return [...entries.values()].map((entry) => {
    const texts = entry.texts.sort((a, b) => (when(a) - when(b)) || (a.id_article - b.id_article));
    return { ...entry, texts, date: texts.length ? texts[texts.length - 1].date_published : null };
  }).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

/** «Ane, Jon y Miren» — who signs the texts, each once. */
export function jointSigners(texts, lang) {
  const names = [...new Set(texts.flatMap((a) => (a.authors?.length ? a.authors.map((u) => u.name_user) : [a.author_name])).filter(Boolean))];
  try {
    return new Intl.ListFormat(baseLang(lang), { type: 'conjunction' }).format(names);
  } catch {
    return names.join(', ');
  }
}
