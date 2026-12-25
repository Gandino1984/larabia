import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { useMagazine } from '../../../app_context/MagazineContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { useSectionCatalog } from '../../../app_context/useSectionCatalog';
import { sectionsOf, requestedSectionsOf, sectionList } from '../../../utils/sections';
import SectionPicker from '../../common/SectionPicker';
import { categoryLabel } from '../../../utils/articleFilters';
import { projectTypeLabel, projectFormatLabel } from '../../../utils/projectKinds';
import { useWorkshop } from '../../../app_context/WorkshopContext';
import { formatDay, signupRange } from '../../../utils/contests';
import './AdminPendingTab.css';

function AdminPendingTab() {
  const { t } = useTranslation();
  const { currentUser, isPresident } = useAuth();
  const { showSuccess, showError, navigateToProjectDetail, navigateToArticle, navigateToWorkshopDetail } = useUI();
  const { fetchArticleById, setSelectedProject } = useMagazine?.() || {};
  const { setSelectedWorkshop } = useWorkshop();
  const { pendingArticles, pendingEditorials, pendingProjects, pendingContests, sectionRequestArticles, sectionRequestProjects, loading, refresh } = usePendingReview();
  const [actingId, setActingId] = useState(null);
  // Magazine sections (utils/sections.js): what the approver settles on for
  // each publication — by default what its author asked for.
  const catalog = useSectionCatalog();
  const [chosen, setChosen] = useState({});
  const chosenKey = (kind, item) => `${kind}-${kind === 'article' ? item.id_article : item.id_project}`;
  const sectionsFor = (kind, item) => chosen[chosenKey(kind, item)] ?? requestedSectionsOf(item) ?? sectionsOf(item);
  const choose = (kind, item, value) => setChosen((prev) => ({ ...prev, [chosenKey(kind, item)]: value }));
  // Reject-with-reason modal: { kind: 'article'|'project'|'contest', id, title } | null
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const buildAuthHeader = useCallback(() => ({
    headers: { 'x-user-id': currentUser?.id_user }
  }), [currentUser]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const resourcePath = (kind) => (kind === 'article' ? 'magazine-article' : 'magazine-project');
  const idOf = (kind, item) => (kind === 'article' ? item.id_article : kind === 'contest' ? item.id_workshop : item.id_project);
  // Contests (Talleres) are reviewed at /magazine-workshop/review/:id/…
  const reviewUrl = (kind, id, decision) => (kind === 'contest'
    ? `/magazine-workshop/review/${id}/${decision}`
    : `/${resourcePath(kind)}/${decision}/${id}`);

  // This super admin's approval (back-end utils/review.js) — or, the
  // president's «Publicar ya» (`now`): published without waiting for the rest.
  const handleApprove = async (kind, item, { now = false } = {}) => {
    const id = idOf(kind, item);
    if (now && !window.confirm(t('review.publishNowConfirm', 'Se publicará ya, sin esperar a que lo aprueben los demás super admins. ¿Seguir?'))) return;
    setActingId(id);
    try {
      const res = await axiosInstance.patch(
        reviewUrl(kind, id, 'approve'),
        { ...(kind === 'contest' ? {} : { sections: sectionsFor(kind, item) }), ...(now ? { now: true } : {}) },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(res.data.success || t('admin.pending.approved', 'Contenido aprobado'));
        await refresh();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.approveError', 'Error al aprobar el contenido'));
    } finally {
      setActingId(null);
    }
  };

  // A published publication whose author asked for other sections: set the
  // approved ones (`keep` = leave them as they are, i.e. reject the change).
  const settleSections = async (kind, item, keep) => {
    const id = idOf(kind, item);
    setActingId(`s-${kind}-${id}`);
    try {
      const res = await axiosInstance.patch(
        `/${resourcePath(kind)}/sections/${id}`,
        { sections: keep ? sectionsOf(item) : sectionsFor(kind, item) },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(keep ? t('admin.pending.sectionChangeRejected', 'Cambio de sección rechazado') : t('admin.pending.sectionsUpdated', 'Secciones actualizadas'));
        await refresh();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.sectionsError', 'Error al actualizar las secciones'));
    } finally {
      setActingId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    const { kind, id } = rejectTarget;
    setActingId(id);
    try {
      const res = await axiosInstance.patch(
        reviewUrl(kind, id, 'reject'),
        { reason: rejectReason.trim() || null },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(res.data.success || t('admin.pending.returned', 'Contenido devuelto al autor'));
        await refresh();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.returnError', 'Error al rechazar el contenido'));
    } finally {
      setActingId(null);
      setRejectTarget(null);
      setRejectReason('');
    }
  };

  const handlePreview = async (article) => {
    if (!fetchArticleById || !navigateToArticle) return;
    const result = await fetchArticleById(article.id_article);
    if (result?.success) navigateToArticle();
  };

  const handlePreviewContest = (contest) => {
    setSelectedWorkshop(contest);
    navigateToWorkshopDetail();
  };

  const handlePreviewProject = (project) => {
    if (!setSelectedProject || !navigateToProjectDetail) return;
    setSelectedProject(project);
    navigateToProjectDetail();
  };

  const authorLabelOf = (item) =>
    item.authors?.length
      ? item.authors.map((a) => a.name_user).join(', ')
      : (item.author_name || t('admin.pending.unknownAuthor', 'Autor desconocido'));

  const total = pendingArticles.length + pendingEditorials.length + pendingProjects.length + pendingContests.length
    + sectionRequestArticles.length + sectionRequestProjects.length;

  // Everything waiting for review needs EVERY super admin (back-end
  // utils/review.js): who has approved it and who hasn't.
  const reviewProgress = (item) => {
    const review = item.review_state;
    if (!review) return null;
    return (
      <>
        <p className="admin-pending-card__note">
          {t('review.progress', { count: review.count, total: review.total, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })}
        </p>
        <ul className="admin-pending-approvers" aria-label={t('editorial.review.approversLabel', 'Super admins')}>
          {review.approvers.map((a) => (
            <li key={a.id_user} className={`admin-pending-approver ${a.approved ? 'is-approved' : ''}`}>
              <span aria-hidden="true">{a.approved ? '✓' : '·'}</span>
              {a.name_user}
              <span className="admin-pending-approver__state">
                {a.approved ? t('editorial.review.approved', 'ha aprobado') : t('editorial.review.waiting', 'falta')}
              </span>
            </li>
          ))}
        </ul>
      </>
    );
  };
  // Mine: «Aprobar» (the last one needed: «Aprobar y publicar») or «Ya lo has
  // aprobado»; the president also «Publicar ya».
  const approveActions = (kind, item, isActing) => {
    const review = item.review_state;
    const last = !review || review.total - review.count <= 1;
    return (
      <>
        {review?.approved_by_me ? (
          <span className="admin-pending-card__done" role="status">{t('review.youApproved', 'Ya lo has aprobado')}</span>
        ) : (
          <button
            className="admin-pending-card__btn admin-pending-card__btn--approve"
            disabled={isActing}
            onClick={() => handleApprove(kind, item)}
          >
            {last ? t('admin.pending.approvePublish', 'Aprobar y publicar') : t('editorial.review.approve', 'Aprobar')}
          </button>
        )}
        {isPresident && review && !(last && !review.approved_by_me) && (
          <button
            className="admin-pending-card__btn admin-pending-card__btn--now"
            disabled={isActing}
            onClick={() => handleApprove(kind, item, { now: true })}
            title={t('review.publishNowHint', 'Como presidencia: se publica sin esperar a los demás super admins')}
          >
            {t('review.publishNow', 'Publicar ya')}
          </button>
        )}
      </>
    );
  };

  // An editorial waiting for review (every super admin approves it).
  const editorialCard = (article) => {
    const isActing = actingId === article.id_article;
    return (
      <li key={`e-${article.id_article}`} className="admin-pending-card admin-pending-card--editorial">
        <div className="admin-pending-card__body">
          <h3 className="admin-pending-card__title">{article.title_article}</h3>
          <p className="admin-pending-card__author">{t('article.detail.by', 'Por')} {authorLabelOf(article)}</p>
          {article.excerpt_article && (
            <p className="admin-pending-card__excerpt">{article.excerpt_article}</p>
          )}
          {reviewProgress(article)}
        </div>
        <div className="admin-pending-card__actions">
          <button
            className="admin-pending-card__btn admin-pending-card__btn--preview"
            onClick={() => handlePreview(article)}
          >
            {t('admin.pending.preview', 'Vista previa')}
          </button>
          <button
            className="admin-pending-card__btn admin-pending-card__btn--reject"
            disabled={isActing}
            onClick={() => setRejectTarget({ kind: 'article', id: article.id_article, title: article.title_article })}
          >
            {t('editorial.review.return', 'Devolver a sus autoras/es')}
          </button>
          {approveActions('article', article, isActing)}
        </div>
      </li>
    );
  };

  // The sections block of a pending card.
  const sectionsBlock = (kind, item) => (
    <div className="admin-pending-card__sections">
      <p className="admin-pending-card__note">
        {kind === 'article'
          ? t('admin.pending.sectionsNoteArticle', 'Secciones de la revista (además de «Artículos») — puedes cambiarlas antes de aprobar:')
          : t('admin.pending.sectionsNoteProject', 'Secciones de la revista (además de «Proyectos») — puedes cambiarlas antes de aprobar:')}
      </p>
      <SectionPicker
        catalog={catalog}
        value={sectionsFor(kind, item)}
        onChange={(value) => choose(kind, item, value)}
        idPrefix={`pending-${chosenKey(kind, item)}`}
      />
    </div>
  );

  const sectionRequestCard = (kind, item) => {
    const id = idOf(kind, item);
    const isActing = actingId === `s-${kind}-${id}`;
    const title = kind === 'article' ? item.title_article : item.title_project;
    return (
      <li key={`s-${kind}-${id}`} className="admin-pending-card">
        <div className="admin-pending-card__body">
          <h3 className="admin-pending-card__title">{title}</h3>
          <p className="admin-pending-card__author">
            {kind === 'article' ? t('admin.pending.kindArticle', 'Artículo') : t('admin.pending.kindProject', 'Proyecto')} · {t('article.detail.by', 'Por')} {authorLabelOf(item)}
          </p>
          <p className="admin-pending-card__note">
            {t('admin.pending.nowIn', 'Ahora aparece en')}: <strong>{sectionList(sectionsOf(item), catalog, t('admin.pending.noSection', 'ninguna sección'))}</strong>
            {' · '}{t('admin.pending.asks', 'Pide')}: <strong>{sectionList(requestedSectionsOf(item) || [], catalog, t('admin.pending.removeAll', 'quitarla de todas'))}</strong>
          </p>
          <div className="admin-pending-card__sections">
            <p className="admin-pending-card__note">{t('admin.pending.sectionsWillBe', 'Secciones que quedarán (puedes cambiarlas):')}</p>
            <SectionPicker
              catalog={catalog}
              value={sectionsFor(kind, item)}
              onChange={(value) => choose(kind, item, value)}
              idPrefix={`request-${chosenKey(kind, item)}`}
            />
          </div>
        </div>
        <div className="admin-pending-card__actions">
          <button
            className="admin-pending-card__btn admin-pending-card__btn--reject"
            disabled={isActing}
            onClick={() => settleSections(kind, item, true)}
          >
            {t('admin.pending.rejectChange', 'Rechazar cambio')}
          </button>
          <button
            className="admin-pending-card__btn admin-pending-card__btn--approve"
            disabled={isActing}
            onClick={() => settleSections(kind, item, false)}
          >
            {t('admin.pending.approveSections', 'Aprobar secciones')}
          </button>
        </div>
      </li>
    );
  };

  return (
    <section className="admin-pending">
      <div className="admin-pending__header">
        <h2>{t('admin.pending.title', 'Pendientes de aprobación')}</h2>
        <button className="admin-pending__refresh" onClick={refresh}>{t('admin.pending.refresh', 'Actualizar')}</button>
      </div>

      {loading ? (
        <p className="admin-pending__loading">{t('common.states.loading', 'Cargando…')}</p>
      ) : total === 0 ? (
        <p className="admin-pending__empty">{t('admin.pending.emptyAll', 'No hay contenido pendiente de revisión.')}</p>
      ) : (
        <>
          {/* Editorials: only while there's some (every super admin approves them). */}
          {pendingEditorials.length > 0 && (
            <>
              <h3 className="admin-pending__section-title">
                {t('editorial.review.title', 'Editoriales')} <span className="admin-pending__count">{pendingEditorials.length}</span>
              </h3>
              <p className="admin-pending__hint">{t('editorial.review.hint', 'Una editorial se publica cuando la aprueban todos los super admins.')}</p>
              <ul className="admin-pending__list">
                {pendingEditorials.map(editorialCard)}
              </ul>
            </>
          )}

          <h3 className="admin-pending__section-title">
            {t('admin.pending.articles', 'Artículos')} <span className="admin-pending__count">{pendingArticles.length}</span>
          </h3>
          {pendingArticles.length === 0 ? (
            <p className="admin-pending__empty">{t('admin.pending.noArticles', 'No hay artículos pendientes.')}</p>
          ) : (
            <ul className="admin-pending__list">
              {pendingArticles.map((article) => {
                const isActing = actingId === article.id_article;
                return (
                  <li key={`a-${article.id_article}`} className="admin-pending-card">
                    <div className="admin-pending-card__body">
                      <h3 className="admin-pending-card__title">{article.title_article}</h3>
                      <p className="admin-pending-card__author">{t('article.detail.by', 'Por')} {authorLabelOf(article)}</p>
                      {article.excerpt_article && (
                        <p className="admin-pending-card__excerpt">{article.excerpt_article}</p>
                      )}
                      <p className="admin-pending-card__meta">
                        {t('editor.category.label', 'Categoría')}: <strong>{article.category_article ? categoryLabel(article.category_article, t) : t('admin.pending.noCategory', 'sin categoría')}</strong>
                        {article.is_premium ? ' · Premium' : ''}
                      </p>
                      {reviewProgress(article)}
                      {sectionsBlock('article', article)}
                    </div>
                    <div className="admin-pending-card__actions">
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--preview"
                        onClick={() => handlePreview(article)}
                      >
                        {t('admin.pending.preview', 'Vista previa')}
                      </button>
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--reject"
                        disabled={isActing}
                        onClick={() => setRejectTarget({ kind: 'article', id: article.id_article, title: article.title_article })}
                      >
                        {t('admin.pending.return', 'Devolver al autor')}
                      </button>
                      {approveActions('article', article, isActing)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <h3 className="admin-pending__section-title">
            {t('admin.pending.projects', 'Proyectos')} <span className="admin-pending__count">{pendingProjects.length}</span>
          </h3>
          {pendingProjects.length === 0 ? (
            <p className="admin-pending__empty">{t('admin.pending.noProjects', 'No hay proyectos pendientes.')}</p>
          ) : (
            <ul className="admin-pending__list">
              {pendingProjects.map((project) => {
                const isActing = actingId === project.id_project;
                return (
                  <li key={`p-${project.id_project}`} className="admin-pending-card">
                    <div className="admin-pending-card__body">
                      <h3 className="admin-pending-card__title">{project.title_project}</h3>
                      <p className="admin-pending-card__author">{t('article.detail.by', 'Por')} {authorLabelOf(project)}</p>
                      {project.description_project && (
                        <p className="admin-pending-card__excerpt">{project.description_project}</p>
                      )}
                      <p className="admin-pending-card__meta">
                        {project.type_project ? <>{t('admin.pending.type', 'Tipo')}: <strong>{projectTypeLabel(project.type_project, t)}</strong></> : t('admin.pending.noType', 'Sin tipo')}
                        {project.format_project ? ` · ${projectFormatLabel(project.format_project, t)}` : ''}
                      </p>
                      {reviewProgress(project)}
                      {sectionsBlock('project', project)}
                    </div>
                    <div className="admin-pending-card__actions">
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--preview"
                        onClick={() => handlePreviewProject(project)}
                      >
                        {t('admin.pending.preview', 'Vista previa')}
                      </button>
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--reject"
                        disabled={isActing}
                        onClick={() => setRejectTarget({ kind: 'project', id: project.id_project, title: project.title_project })}
                      >
                        {t('admin.pending.return', 'Devolver al autor')}
                      </button>
                      {approveActions('project', project, isActing)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <h3 className="admin-pending__section-title">
            {t('admin.pending.workshopsAndCalls', 'Talleres y convocatorias')} <span className="admin-pending__count">{pendingContests.length}</span>
          </h3>
          {pendingContests.length === 0 ? (
            <p className="admin-pending__empty">{t('admin.pending.noWorkshopsAndCalls', 'No hay talleres ni convocatorias pendientes.')}</p>
          ) : (
            <ul className="admin-pending__list">
              {pendingContests.map((contest) => {
                const isActing = actingId === contest.id_workshop;
                return (
                  <li key={`c-${contest.id_workshop}`} className="admin-pending-card">
                    <div className="admin-pending-card__body">
                      <h3 className="admin-pending-card__title">{contest.title_workshop}</h3>
                      <p className="admin-pending-card__author">
                        {contest.kind_workshop === 'contest' ? t('contests.kind', 'Convocatoria') : t('sectionPreviews.workshop', 'Taller')} · {t('article.detail.by', 'Por')} {authorLabelOf(contest)}
                      </p>
                      {contest.description_workshop && (
                        <p className="admin-pending-card__excerpt">{contest.description_workshop}</p>
                      )}
                      {contest.kind_workshop === 'contest' ? (
                        <p className="admin-pending-card__meta">
                          {t('contests.signups', { ...signupRange(contest.registration_start_workshop, contest.registration_end_workshop), defaultValue: 'Inscripciones: del {{from}} al {{to}}' })}
                          {' · '}
                          {t('contests.juryOn', { day: formatDay(contest.resolution_date_workshop), defaultValue: 'Fallo del jurado: {{day}}' })}
                        </p>
                      ) : contest.date_workshop && (
                        <p className="admin-pending-card__meta">{formatDay(contest.date_workshop)}{contest.location_workshop ? ` · ${contest.location_workshop}` : ''}</p>
                      )}
                      {reviewProgress(contest)}
                    </div>
                    <div className="admin-pending-card__actions">
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--preview"
                        onClick={() => handlePreviewContest(contest)}
                      >
                        {t('admin.pending.preview', 'Vista previa')}
                      </button>
                      <button
                        className="admin-pending-card__btn admin-pending-card__btn--reject"
                        disabled={isActing}
                        onClick={() => setRejectTarget({ kind: 'contest', id: contest.id_workshop, title: contest.title_workshop })}
                      >
                        {t('admin.pending.return', 'Devolver al autor')}
                      </button>
                      {approveActions('contest', contest, isActing)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <h3 className="admin-pending__section-title">
            {t('admin.pending.sectionChanges', 'Cambios de sección')}{' '}
            <span className="admin-pending__count">{sectionRequestArticles.length + sectionRequestProjects.length}</span>
          </h3>
          {sectionRequestArticles.length + sectionRequestProjects.length === 0 ? (
            <p className="admin-pending__empty">{t('admin.pending.noSectionChanges', 'Nadie ha pedido cambiar las secciones de lo ya publicado.')}</p>
          ) : (
            <ul className="admin-pending__list">
              {sectionRequestArticles.map((article) => sectionRequestCard('article', article))}
              {sectionRequestProjects.map((project) => sectionRequestCard('project', project))}
            </ul>
          )}
        </>
      )}

      {rejectTarget && (
        <div className="admin-pending__modal-overlay" onClick={() => setRejectTarget(null)}>
          <div className="admin-pending__modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="admin-pending__modal-title">{t('admin.pending.return', 'Devolver al autor')}</h3>
            <p className="admin-pending__modal-subtitle">«{rejectTarget.title}»</p>
            <label className="admin-pending__modal-label" htmlFor="reject-reason">
              {t('admin.pending.reasonLabel', 'Motivo (opcional, lo verá el autor):')}
            </label>
            <textarea
              id="reject-reason"
              className="admin-pending__modal-textarea"
              rows={4}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('admin.pending.reasonPlaceholder', 'Explica qué debe corregir el autor antes de reenviarlo…')}
            />
            <div className="admin-pending__modal-actions">
              <button
                className="admin-pending-card__btn"
                onClick={() => { setRejectTarget(null); setRejectReason(''); }}
              >
                {t('common.buttons.cancel', 'Cancelar')}
              </button>
              <button
                className="admin-pending-card__btn admin-pending-card__btn--reject"
                onClick={confirmReject}
              >
                {t('admin.pending.return', 'Devolver al autor')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminPendingTab;
