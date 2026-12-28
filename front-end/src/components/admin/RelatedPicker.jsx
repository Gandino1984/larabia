// front-end/src/components/admin/RelatedPicker.jsx
//
// The creator's last step: the articles this one has to do with (up to
// RELATED_MAX, optional), found with a search — title in any language, who
// signs it, project and tags. They link to each other at the foot of both
// pages (magazine/RelatedArticles.jsx; back-end utils/relatedArticles.js).
// Someone's own drafts can be chosen too: readers see them once published.
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Plus, Search, X } from 'lucide-react';
import { articleAuthors, articleDate, articleLabelNames } from '../../utils/articleFilters';
import { articleProjectTitle, articleTitle, parseTranslations } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import { adminImageUrl, foldText } from './permissions/AdminKit';

const RELATED_MAX = 3; // back-end utils/relatedArticles.js
const RESULTS = 6;

/** The ids kept in an article. */
export function relatedOf(article) {
  let ids = article?.related_article;
  if (typeof ids === 'string') {
    try { ids = JSON.parse(ids); } catch { ids = null; }
  }
  return Array.isArray(ids) ? ids : [];
}

const titlesOf = (a) => [a.title_article, ...Object.values(parseTranslations(a.translations_article)).map((v) => v?.title)];

/** `articles`: all the ones the person can see — the published ones and their
 *  own (`isMine(article)`) are offered; `statusLabel(status)`. */
export default function RelatedPicker({ value, onChange, articles, ownId, isMine, statusLabel }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [query, setQuery] = useState('');
  const input = useRef(null);

  const words = foldText(query).split(/\s+/).filter(Boolean);
  // What each one is found by: worked out once, not at every letter.
  const index = useMemo(() => articles.filter((a) => a.id_article !== ownId && (a.status_article === 'published' || isMine(a))).map((a) => {
    const title = foldText(titlesOf(a).filter(Boolean).join(' '));
    const rest = [...articleAuthors(a).map((p) => p.name), a.project_title, ...articleLabelNames(a, t)];
    return { a, title, all: `${title} ${foldText(rest.filter(Boolean).join(' '))}`, when: articleDate(a)?.getTime() || 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [articles, ownId, t]);
  const matches = words.length
    ? index
      .filter(({ a, all }) => !value.includes(a.id_article) && words.every((w) => all.includes(w)))
      .map((m) => ({ ...m, inTitle: words.every((w) => m.title.includes(w)) }))
      .sort((x, y) => (y.inTitle - x.inTitle) || (y.when - x.when))
    : [];
  const full = value.length >= RELATED_MAX;

  const add = (id) => {
    onChange([...value, id]);
    setQuery('');
    input.current?.focus();
  };

  const describe = (a) => {
    const when = articleDate(a);
    return [
      articleAuthors(a).map((p) => p.name).join(', '),
      a.project_title && articleProjectTitle(a, lang),
      a.status_article === 'published'
        ? when && localDate(when, { day: 'numeric', month: 'short', year: 'numeric' })
        : `${statusLabel(a.status_article)}: ${t('related.later', 'se verá cuando se publique')}`
    ].filter(Boolean).join(' · ');
  };
  const face = (a) => (
    <>
      <span className="cine-related__thumb" aria-hidden="true">
        {a?.cover_image_article ? <img src={adminImageUrl(a.cover_image_article)} alt="" loading="lazy" /> : <FileText size={18} />}
      </span>
      <span className="cine-related__text">
        <span className="cine-related__title">{a ? articleTitle(a, lang) : t('related.missing', 'Artículo no disponible')}</span>
        {a && <span className="cine-related__info">{describe(a)}</span>}
      </span>
    </>
  );

  return (
    <section className="cine-related" id="pub-related" aria-labelledby="pub-related-title">
      <h3 className="cine-related__heading" id="pub-related-title">{t('related.title', 'Artículos relacionados')}</h3>
      <p className="cine-note">
        {t('related.hint', { max: RELATED_MAX, defaultValue: 'Si tiene que ver con otros artículos de la revista, búscalos aquí: se enlazarán entre sí al pie de cada uno. Es opcional; hasta {{max}}.' })}
      </p>

      {/* Not before the articles are here: they'd look as if they were gone. */}
      {value.length > 0 && articles.length > 0 && (
        <ul className="cine-related__list">
          {value.map((id) => {
            const a = articles.find((x) => x.id_article === id);
            const title = a ? articleTitle(a, lang) : t('related.missing', 'Artículo no disponible');
            const label = t('related.remove', { title, defaultValue: 'Quitar «{{title}}»' });
            return (
              <li key={id} className="cine-related__item is-chosen">
                {face(a)}
                <button type="button" className="cine-related__remove" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={label} title={label}>
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {full ? (
        <p className="cine-note">{t('related.full', { max: RELATED_MAX, defaultValue: 'Ya tiene {{max}}, el máximo. Quita uno para poner otro.' })}</p>
      ) : (
        <>
          <label className="cine-related__search">
            <Search size={18} aria-hidden="true" />
            <input
              ref={input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
              placeholder={t('related.search', 'Busca por título o autoría')}
              aria-label={t('related.search', 'Busca por título o autoría')}
              autoComplete="off"
            />
          </label>
          <div role="status">
            {words.length > 0 && matches.length === 0 && (
              <p className="cine-note">{t('related.none', { query: query.trim(), defaultValue: 'Ningún artículo coincide con «{{query}}».' })}</p>
            )}
            {matches.length > RESULTS && (
              <p className="cine-note">{t('related.more', { shown: RESULTS, n: matches.length, defaultValue: 'Se ven {{shown}} de {{n}}: escribe algo más para acotar.' })}</p>
            )}
          </div>
          {matches.length > 0 && (
            <ul className="cine-related__list">
              {matches.slice(0, RESULTS).map(({ a }) => (
                <li key={a.id_article}>
                  <button type="button" className="cine-related__item" onClick={() => add(a.id_article)}>
                    {face(a)}
                    <Plus size={18} className="cine-related__plus" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
