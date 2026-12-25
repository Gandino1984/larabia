// front-end/src/components/editorial/EditorialPage.jsx
//
// «Editorial» (Más › Editorial), for everyone — with or without an account,
// member or not: the magazine's editorials, newest first. The latest one
// opens the page, large (cover, date, title, subtitle, excerpt, who signs it,
// «Leer la editorial»); the earlier ones follow as cards. An editorial is an
// article with category 'editorial' (back-end utils/editorialReview.js),
// published only once every super admin has approved it; it opens in the
// article reader, whose «Volver» comes back here.
// The magazine team («Escribir una editorial») starts one in the creator.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PenLine, Calendar, ArrowRight } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useMagazine } from '../../app_context/MagazineContext';
import ArticleCard from '../magazine/ArticleCard';
import { articleTitle, articleSubtitle, articleExcerpt } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import './EditorialPage.css';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const coverUrl = (cover) => {
  if (!cover) return null;
  if (cover.startsWith('http://') || cover.startsWith('https://')) return cover;
  return `${apiUrl}${cover.startsWith('/') ? cover : '/' + cover}`;
};
const newestFirst = (a, b) => new Date(b.date_published || 0) - new Date(a.date_published || 0);

function EditorialPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { currentUser, canCreateContent } = useAuth();
  const { navigateToArticle, navigateToEditorialEditor } = useUI();
  const { setSelectedArticle } = useMagazine();
  const [editorials, setEditorials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [coverBroken, setCoverBroken] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    let alive = true;
    const headers = currentUser?.id_user ? { 'x-user-id': currentUser.id_user } : {};
    axiosInstance.get('/magazine-article/', { params: { category: 'editorial' }, headers })
      .then((res) => { if (alive) setEditorials(res.data?.data || []); })
      .catch(() => { if (alive) setEditorials([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [currentUser?.id_user]);

  // Only the published ones (its authors' drafts are in «Mis publicaciones»).
  const published = useMemo(
    () => editorials.filter((e) => e.status_article === 'published').sort(newestFirst),
    [editorials]
  );
  const [lead, ...earlier] = published;

  const open = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };

  const signers = (a) => (a?.authors?.length ? a.authors.map((u) => u.name_user).join(', ') : a?.author_name) || '';
  const leadCover = coverUrl(lead?.cover_image_article);

  return (
    <div className="editorial-page">
      <div className="editorial-container">
        <header className="editorial-header">
          <div className="editorial-header__text">
            <h1>{t('editorial.title', 'Editorial')}</h1>
            <p className="editorial-header__subtitle">{t('editorial.subtitle', 'La voz de La Rabia.')}</p>
          </div>
          {canCreateContent && (
            <button type="button" className="editorial-write-btn" onClick={navigateToEditorialEditor}>
              <PenLine size={18} aria-hidden="true" />
              <span>{t('editorial.write', 'Escribir una editorial')}</span>
            </button>
          )}
        </header>

        {loading ? (
          <div className="editorial-state" role="status">
            <div className="editorial-spinner" aria-hidden="true" />
            <p>{t('editorial.loading', 'Cargando editoriales…')}</p>
          </div>
        ) : !lead ? (
          <div className="editorial-state">
            <p>{t('editorial.empty', 'Todavía no hay editoriales.')}</p>
            {canCreateContent && (
              <p className="editorial-state__hint">{t('editorial.emptyTeam', 'Escribe la primera: se publica cuando la aprueban todos los super admins.')}</p>
            )}
          </div>
        ) : (
          <>
            {/* The latest editorial, large. */}
            <article className={`editorial-lead ${leadCover && !coverBroken ? 'has-cover' : ''}`}>
              {leadCover && !coverBroken && (
                <button type="button" className="editorial-lead__cover" onClick={() => open(lead)} tabIndex={-1} aria-hidden="true">
                  <img src={leadCover} alt="" onError={() => setCoverBroken(true)} />
                </button>
              )}
              <div className="editorial-lead__body">
                <p className="editorial-lead__kicker">
                  <span>{t('editorial.latest', 'Última editorial')}</span>
                  {lead.date_published && (
                    <span className="editorial-lead__date">
                      <Calendar size={14} aria-hidden="true" />
                      {localDate(lead.date_published, { day: 'numeric', month: 'long', year: 'numeric' })}
                    </span>
                  )}
                </p>
                <h2 className="editorial-lead__title">{articleTitle(lead, lang)}</h2>
                {articleSubtitle(lead, lang) && <p className="editorial-lead__subtitle">{articleSubtitle(lead, lang)}</p>}
                {articleExcerpt(lead, lang) && <p className="editorial-lead__excerpt">{articleExcerpt(lead, lang)}</p>}
                {signers(lead) && (
                  <p className="editorial-lead__by">{t('article.detail.by', 'Por')} {signers(lead)}</p>
                )}
                <button type="button" className="editorial-read-btn" onClick={() => open(lead)}>
                  <span>{t('editorial.read', 'Leer la editorial')}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </article>

            {earlier.length > 0 && (
              <section className="editorial-earlier" aria-labelledby="editorial-earlier-title">
                <h2 id="editorial-earlier-title" className="editorial-earlier__title">{t('editorial.earlier', 'Editoriales anteriores')}</h2>
                <div className="editorial-grid">
                  {earlier.map((a) => <ArticleCard key={a.id_article} article={a} />)}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default EditorialPage;
