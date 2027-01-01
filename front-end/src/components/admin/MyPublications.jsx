// front-end/src/components/admin/MyPublications.jsx
//
// «Mis publicaciones»: the author's own list, inside the creator
// (ArticleEditorBlocks.jsx, view 'mine'). Made of the same pieces as
// Administración (permissions/AdminKit.jsx): what was being written first,
// then one line per publication — opening it goes on editing it, and what
// takes it off the page (back to draft, delete) is behind «Más opciones». One
// signed with others: any of them can stop signing it; deleting it is for
// whoever signs it first and the super admins.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ExternalLink, Eye, MoreHorizontal, Plus, Search, Trash2, Undo2, UserMinus } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import ArticleFilters from '../common/ArticleFilters';
import { EMPTY_ARTICLE_FILTERS, applyArticleFilters, articleAuthors, articleDate, articleLabelNames } from '../../utils/articleFilters';
import { jointTitle } from '../../utils/editorials';
import { localDate } from '../../utils/locale';
import { Approvals, Empty, Filters, Head, Thumb, adminImageUrl, foldText } from './permissions/AdminKit';
import './permissions/AdminCine.css';
import './MyPublications.css';

// With only a few, searching and filtering are in the way.
const FEW = 5;
/** How the list is being looked at. The creator keeps it, so it's still there
 *  after opening a publication and coming back. */
export const SEE_ALL = { status: 'all', text: '', filters: EMPTY_ARTICLE_FILTERS };

/** Where a publication is: draft, sent back, in review (and how it's going),
 *  published. Also in its project's editor (ProjectEditor.jsx). */
export function PublicationState({ of: a }) {
  const { t } = useTranslation();
  if (a.status_article === 'published') return <span className="pub-state pub-state--on">{t('editor.status.published', 'Publicado')}</span>;
  if (a.status_article === 'pending_approval') {
    return (
      <>
        <span className="pub-state">{t('editor.review.statusShort', 'En revisión')}</span>
        <Approvals review={a.review_state} />
      </>
    );
  }
  return a.rejection_reason
    ? <span className="pub-state pub-state--back">{t('editor.mine.returned', 'Devuelto')}</span>
    : <span className="pub-state">{t('editor.status.draft', 'Borrador')}</span>;
}

/** `current`: what's open in the creator ({ title }) or null.
 *  `loaded`: the list has been asked for (an empty one is really empty). */
function MyPublications({
  articles, loaded, current, everyone, userId, seeing, onSee,
  onContinue, onNew, onEdit, onView, onPreview, onRevert, onDelete, onLeave
}) {
  const { t, i18n } = useTranslation();
  const { isArticleAuthor, canDeleteArticle } = useAuth();
  const { status, text, filters } = seeing;
  const see = (change) => onSee({ ...seeing, ...change });
  const [moreId, setMoreId] = useState(null);

  // It comes in place of the creator's step: reading goes on from its title.
  useEffect(() => { document.getElementById('adm-title')?.focus({ preventScroll: true }); }, []);

  const found = useMemo(() => {
    const words = foldText(text).split(/\s+/).filter(Boolean);
    const list = applyArticleFilters(articles, filters, 'newest');
    if (!words.length) return list;
    return list.filter((a) => {
      const where = foldText([a.title_article, a.project_title, ...articleAuthors(a).map((au) => au.name)].join(' '));
      return words.every((w) => where.includes(w));
    });
  }, [articles, filters, text]);
  const by = (s) => found.filter((a) => a.status_article === s);
  const shown = status === 'all' ? found : by(status);

  const me = String(userId);
  const onlyMine = filters.author === me;

  const over = (a) => [
    ...articleLabelNames(a, t),
    articleAuthors(a).map((au) => au.name).join(', ') || t('editor.author.unknownAuthor'),
    articleDate(a) && localDate(articleDate(a), { day: 'numeric', month: 'short', year: 'numeric' })
  ].filter(Boolean).join(' · ');

  const line = (a, i) => {
    const published = a.status_article === 'published';
    const more = moreId === a.id_article;
    return (
      <li key={a.id_article} className="adm-row adm-in" style={{ '--i': Math.min(i, 7) + 3 }}>
        <Thumb src={adminImageUrl(a.cover_image_article)} of={a.title_article} />
        <span className="adm-item__text">
          <span className="adm-item__over">{over(a)}</span>
          <button type="button" className="adm-item__title adm-row__open" onClick={() => onEdit(a)} title={t('common.buttons.edit', 'Editar')}>
            {a.title_article}
          </button>
          <span className="adm-item__over pub-states">
            <PublicationState of={a} />
            {a.project_title && <span>{t('filters.project', 'Proyecto')}: {a.project_title}</span>}
            {a.joint_editorial && <span>{t('editorial.joint.label', { title: jointTitle(a.joint_editorial, i18n.language), defaultValue: 'Editorial conjunta: {{title}}' })}</span>}
          </span>
        </span>
        <span className="adm-row__actions">
          <button type="button" className="adm-btn adm-btn--line" onClick={() => onEdit(a)}>{t('common.buttons.edit', 'Editar')}</button>
          {published ? (
            <button type="button" className="adm-btn" onClick={() => onView(a)} title={t('editor.viewArticleHint', 'Abre el artículo publicado, tal como lo ven los lectores')}>
              <ExternalLink size={16} aria-hidden="true" /> {t('editor.mine.view', 'Ver')}
            </button>
          ) : (
            <button type="button" className="adm-btn" onClick={() => onPreview(a)} title={t('editor.mine.previewHint', 'Se abre en una pestaña nueva, como se leerá')}>
              <Eye size={16} aria-hidden="true" /> {t('editor.mine.view', 'Ver')}
            </button>
          )}
          <button
            type="button"
            className={`adm-icon ${more ? 'is-on' : ''}`}
            onClick={() => setMoreId(more ? null : a.id_article)}
            aria-expanded={more}
            aria-label={t('editor.mine.more', { title: a.title_article, defaultValue: 'Más opciones de «{{title}}»' })}
            title={t('editor.mine.moreShort', 'Más opciones')}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        </span>
        {!published && a.rejection_reason && a.status_article === 'draft' && (
          <p className="pub-reason"><strong>{t('editor.mine.reason', 'Qué hay que corregir:')}</strong> {a.rejection_reason}</p>
        )}
        {more && (
          <div className="pub-more">
            {(published || a.status_article === 'pending_approval') && (
              <button type="button" className="adm-btn" onClick={() => onRevert(a)}>
                <Undo2 size={16} aria-hidden="true" />
                {published ? t('editor.mine.revert', 'Pasar a borrador') : t('editor.mine.withdraw', 'Retirar de revisión')}
              </button>
            )}
            {a.authors?.length > 1 && isArticleAuthor(a) && (
              <button type="button" className="adm-btn" onClick={() => onLeave(a)}>
                <UserMinus size={16} aria-hidden="true" /> {t('editor.leave.button', 'Dejar de firmar')}
              </button>
            )}
            {canDeleteArticle(a) && (
              <button type="button" className="adm-btn adm-btn--danger" onClick={() => onDelete(a.id_article)}>
                <Trash2 size={16} aria-hidden="true" /> {t('common.buttons.delete', 'Eliminar')}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <main className="adm pub-mine" aria-labelledby="adm-title">
      <Head title={t('editor.mine.title', 'Mis publicaciones')}>
        <button type="button" className="adm-btn adm-btn--main" onClick={onNew}>
          <Plus size={16} aria-hidden="true" /> {t('editor.mine.new', 'Nueva publicación')}
        </button>
      </Head>

      {everyone && (
        <p className="adm-note adm-in" style={{ '--i': 1 }}>
          {onlyMine ? t('editor.mine.seeingMine', 'Solo las que llevan tu firma.') : t('editor.mine.seeingAll', 'Como super admin, ves las de todo el equipo.')}{' '}
          <button type="button" className="adm-link" onClick={() => see({ filters: { ...filters, author: onlyMine ? '' : me } })}>
            {onlyMine ? t('editor.mine.showAll', 'Ver las de todo el equipo') : t('editor.mine.showMine', 'Ver solo las mías')}
          </button>
        </p>
      )}

      {current && (
        <button type="button" className="pub-now adm-in" style={{ '--i': 1 }} onClick={onContinue}>
          <span className="adm-item__text">
            <span className="adm-item__over">{t('editor.mine.writing', 'Estabas escribiendo')}</span>
            <span className="pub-now__title">{current.title || t('gallery.untitled', 'Sin título')}</span>
          </span>
          <span className="pub-now__go">{t('editor.mine.continue', 'Seguir')} <ArrowRight size={22} aria-hidden="true" /></span>
        </button>
      )}

      {articles.length === 0 ? (
        <Empty>{loaded ? t('editor.mine.empty', 'Aún no has escrito nada. Empieza con «Nueva publicación».') : `${t('common.states.loading', 'Cargando')}…`}</Empty>
      ) : (
        <>
          <Filters
            label={t('editor.status.label', 'Estado')}
            value={status}
            onChange={(key) => see({ status: key })}
            options={[
              { key: 'all', label: t('editor.mine.all', 'Todas'), count: found.length },
              { key: 'draft', label: t('editor.mine.drafts', 'Borradores'), count: by('draft').length },
              { key: 'pending_approval', label: t('editor.review.statusShort', 'En revisión'), count: by('pending_approval').length },
              { key: 'published', label: t('editor.mine.published', 'Publicadas'), count: by('published').length }
            ]}
          />
          {articles.length > FEW && (
            <div className="pub-find adm-in" style={{ '--i': 2 }}>
              <label className="adm-search">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  className="adm-input"
                  value={text}
                  onChange={(e) => see({ text: e.target.value })}
                  placeholder={t('header.search.placeholder', 'Buscar...')}
                  aria-label={t('editor.mine.search', 'Buscar por título, autor/a o proyecto')}
                />
              </label>
              <ArticleFilters articles={articles} filters={filters} onChange={(next) => see({ filters: next })} defaultSort="newest" tone="cine" />
            </div>
          )}
          {shown.length === 0
            ? <Empty>{t('filters.noResults', 'Ninguna publicación coincide con los filtros.')}</Empty>
            : <ul className="adm-list" key={status}>{shown.map(line)}</ul>}
        </>
      )}
    </main>
  );
}

export default MyPublications;
