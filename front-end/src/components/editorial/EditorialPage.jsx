// front-end/src/components/editorial/EditorialPage.jsx
//
// «Editorial» (Más › Editorial), for everyone — with or without an account,
// member or not: the magazine's editorials, newest first. The latest one
// opens the page, large (cover, date, title, subtitle, excerpt, who signs it,
// «Leer la editorial»); the earlier ones follow as cards. An editorial is an
// article with category 'editorial', written by a super admin, who publishes
// it at once (back-end utils/editorialReview.js); it opens in the article
// reader, whose «Volver» comes back here. The rest of the team's go to
// Espacio abierto.
// A JOINT one (utils/editorials.js) is its title and, under it, its texts:
// one per super admin, as they're published.
// Super admins: «Escribir una editorial» starts one in the creator; in a joint
// one where they have no text, «Añadir mi texto»; and they also see the joint
// ones with nothing published yet, in preparation.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PenLine, Calendar, ArrowRight } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useMagazine } from '../../app_context/MagazineContext';
import ArticleCard from '../magazine/ArticleCard';
import { articleTitle, articleSubtitle, articleExcerpt } from '../../utils/contentLang';
import { editorialEntries, jointSigners, jointTitle } from '../../utils/editorials';
import { localDate } from '../../utils/locale';
import './EditorialPage.css';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const coverUrl = (cover) => {
  if (!cover) return null;
  if (cover.startsWith('http://') || cover.startsWith('https://')) return cover;
  return `${apiUrl}${cover.startsWith('/') ? cover : '/' + cover}`;
};
function EditorialPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { currentUser, isSuperAdmin } = useAuth();
  const { navigateToArticle, navigateToEditorialEditor, navigateToEditorForEdit } = useUI();
  const { setSelectedArticle, fetchArticleById } = useMagazine();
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

  const entries = useMemo(() => editorialEntries(editorials), [editorials]);
  // Joint ones with nothing published yet: only the super admins get them.
  const coming = isSuperAdmin ? entries.filter((e) => !e.texts.length) : [];
  const [latest, ...earlier] = entries.filter((e) => e.texts.length);
  const lead = latest && !latest.joint ? latest.texts[0] : null;

  const open = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };

  const signers = (a) => (a?.authors?.length ? a.authors.map((u) => u.name_user).join(', ') : a?.author_name) || '';
  const leadCover = coverUrl(lead?.cover_image_article);

  // This super admin's text in a joint editorial: to write, or to go on with.
  const myTextButton = ({ joint, texts, waiting }) => {
    const signsFirst = (a) => (a.authors?.[0]?.id_user ?? a.author_id) === currentUser?.id_user;
    if (!isSuperAdmin || texts.some(signsFirst)) return null;
    const mine = waiting.find(signsFirst);
    const go = async () => {
      if (!mine) navigateToEditorialEditor(joint);
      else if ((await fetchArticleById(mine.id_article))?.success) navigateToEditorForEdit('editorial');
    };
    return (
      <button type="button" className="editorial-write-btn" onClick={go}>
        <PenLine size={18} aria-hidden="true" />
        <span>{mine ? t('editorial.joint.continue', 'Seguir con mi texto') : t('editorial.joint.add', 'Añadir mi texto')}</span>
      </button>
    );
  };
  // Who is writing theirs (super admins only).
  const waitingLine = (waiting) => isSuperAdmin && waiting.length > 0 && (
    <p className="editorial-joint__waiting">
      {t('editorial.joint.writing', { names: jointSigners(waiting, lang), defaultValue: 'Aún sin publicar: {{names}}' })}
    </p>
  );
  const jointSection = (entry, isLatest = false) => {
    const Title = isLatest ? 'h2' : 'h3';
    return (
      <section key={entry.key} className={`editorial-joint ${isLatest ? 'is-latest' : ''}`} aria-labelledby={`editorial-${entry.key}`}>
        <p className="editorial-lead__kicker">
          {isLatest && <span>{t('editorial.latest', 'Última editorial')}</span>}
          <span>{t('editorial.joint.name', 'Editorial conjunta')}</span>
          {entry.date && (
            <span className="editorial-lead__date">
              <Calendar size={14} aria-hidden="true" />
              {localDate(entry.date, { day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          )}
        </p>
        <Title id={`editorial-${entry.key}`} className="editorial-lead__title">{jointTitle(entry.joint, lang)}</Title>
        {entry.texts.length > 0 && (
          <p className="editorial-lead__by">{t('editorial.joint.by', { count: entry.texts.length, names: jointSigners(entry.texts, lang), defaultValue: 'Textos de {{names}}' })}</p>
        )}
        {entry.texts.length > 0 && (
          <div className="editorial-grid">
            {entry.texts.map((a) => <ArticleCard key={a.id_article} article={a} />)}
          </div>
        )}
        {waitingLine(entry.waiting)}
        {myTextButton(entry)}
      </section>
    );
  };
  // The earlier ones: single ones in a grid, each joint one across.
  const rows = [];
  for (const entry of earlier) {
    if (entry.joint) rows.push(entry);
    else if (Array.isArray(rows.at(-1))) rows.at(-1).push(entry);
    else rows.push([entry]);
  }

  return (
    <div className="editorial-page">
      <div className="editorial-container">
        <header className="editorial-header">
          <div className="editorial-header__text">
            <h1>{t('editorial.title', 'Editorial')}</h1>
            <p className="editorial-header__subtitle">{t('editorial.subtitle', 'La voz de La Rabia.')}</p>
          </div>
          {isSuperAdmin && (
            <button type="button" className="editorial-write-btn" onClick={() => navigateToEditorialEditor()}>
              <PenLine size={18} aria-hidden="true" />
              <span>{t('editorial.write', 'Escribir una editorial')}</span>
            </button>
          )}
        </header>

        {coming.length > 0 && (
          <section className="editorial-coming" aria-labelledby="editorial-coming-title">
            <h2 id="editorial-coming-title" className="editorial-coming__title">{t('editorial.joint.coming', 'En preparación')}</h2>
            <p className="editorial-coming__note">{t('editorial.joint.comingNote', 'Solo la ven los super admins, hasta que se publique el primer texto.')}</p>
            {coming.map((entry) => jointSection(entry))}
          </section>
        )}

        {loading ? (
          <div className="editorial-state" role="status">
            <div className="editorial-spinner" aria-hidden="true" />
            <p>{t('editorial.loading', 'Cargando editoriales…')}</p>
          </div>
        ) : !latest ? (
          <div className="editorial-state">
            <p>{t('editorial.empty', 'Todavía no hay editoriales.')}</p>
            {isSuperAdmin && (
              <p className="editorial-state__hint">{t('editorial.emptySuper', 'Escribe la primera: se publica directamente.')}</p>
            )}
          </div>
        ) : (
          <>
            {/* The latest editorial, large. */}
            {!lead ? jointSection(latest, true) : (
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
            )}

            {earlier.length > 0 && (
              <section className="editorial-earlier" aria-labelledby="editorial-earlier-title">
                <h2 id="editorial-earlier-title" className="editorial-earlier__title">{t('editorial.earlier', 'Editoriales anteriores')}</h2>
                {rows.map((row) => (Array.isArray(row) ? (
                  <div key={row[0].key} className="editorial-grid">
                    {row.map(({ key, texts }) => <ArticleCard key={key} article={texts[0]} />)}
                  </div>
                ) : jointSection(row)))}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default EditorialPage;
