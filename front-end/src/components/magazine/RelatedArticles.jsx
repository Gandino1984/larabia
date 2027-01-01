// front-end/src/components/magazine/RelatedArticles.jsx
//
// At the foot of an article: the ones related to it — chosen by its author in
// the creator (admin/RelatedPicker.jsx) or that chose it themselves. Only
// published ones; nothing at all if there are none.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { articleAuthors, articleLabelNames } from '../../utils/articleFilters';
import { articleTitle } from '../../utils/contentLang';
import { adminImageUrl } from '../admin/permissions/AdminKit';
import './RelatedArticles.css';

/** `preview`: to look at only. */
export default function RelatedArticles({ articleId, preview = false }) {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const [related, setRelated] = useState({ of: null, list: [] });

  useEffect(() => {
    if (!articleId) return undefined;
    let here = true;
    axiosInstance.get(`/magazine-article/related/${articleId}`, { headers: { 'x-user-id': currentUser?.id_user } })
      .then(({ data }) => { if (here) setRelated({ of: articleId, list: data.data || [] }); })
      .catch(() => { /* the article reads the same without them */ });
    return () => { here = false; };
  }, [articleId, currentUser?.id_user]);

  return (
    <FootArticles
      id="related-title"
      title={t('related.title', 'Artículos relacionados')}
      list={related.of === articleId ? related.list : []}
      preview={preview}
    />
  );
}

/** Some articles at the foot of another, under a title (`id`: the title's).
 *  Also the other texts of a joint editorial (editorial/JointTexts.jsx). */
export function FootArticles({ id, title, list, preview = false }) {
  // Their titles in the header's language, as on every card.
  const { t, i18n } = useTranslation();
  const { setSelectedArticle } = useMagazine();
  const { navigateToArticle } = useUI();
  const [seen, setSeen] = useState(false);
  const ref = useRef(null);

  // They come in when the reader gets there.
  useEffect(() => {
    setSeen(false);
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      watch.disconnect();
    }, { threshold: 0.15 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [list.map((a) => a.id_article).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!list.length) return null;

  const open = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };

  return (
    <section ref={ref} className={`related ${seen ? 'is-seen' : ''}`} aria-labelledby={id}>
      <h2 className="related__heading" id={id}>{title}</h2>
      <ul className="related__list">
        {list.map((article, i) => (
          <li key={article.id_article} style={{ '--i': i }}>
            <button type="button" className="related__card" onClick={() => open(article)} disabled={preview}>
              <span className="related__cover">
                <img
                  src={adminImageUrl(article.cover_image_article) || '/logoFondoNegro.jpg'}
                  alt=""
                  loading="lazy"
                  onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/logoFondoNegro.jpg'; }}
                />
              </span>
              <span className="related__label">{articleLabelNames(article, t)[0]}</span>
              <span className="related__title">{articleTitle(article, i18n.language)}</span>
              <span className="related__by">{articleAuthors(article).map((a) => a.name).join(', ')}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
