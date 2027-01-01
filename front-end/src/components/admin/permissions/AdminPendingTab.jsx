// front-end/src/components/admin/permissions/AdminPendingTab.jsx
//
// Administración › Pendientes: everything waiting for the super admins, in
// one list — editorials, articles, projects, workshops and open calls, and
// the section changes asked for by what's already published — and the paying
// members' accounts someone asked to delete (DeleteUser.jsx). What waits for
// THIS super admin goes first (the first one open); what they've approved
// and waits for the rest, underneath. A decision opens the next one.
// Back-end: utils/review.js.
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { useMagazine } from '../../../app_context/MagazineContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { useSectionCatalog } from '../../../app_context/useSectionCatalog';
import { sectionsOf, requestedSectionsOf, sectionList } from '../../../utils/sections';
import SectionPicker from '../../common/SectionPicker';
import { articleLabelNames } from '../../../utils/articleFilters';
import { isEditorial } from '../../../utils/editorials';
import { projectTypeLabel, projectFormatLabel } from '../../../utils/projectKinds';
import { useWorkshop } from '../../../app_context/WorkshopContext';
import { formatDay, signupRange } from '../../../utils/contests';
import { userPhotoUrl } from '../../../utils/userPhoto';
import { DeletionReview } from './DeleteUser';
import { Head, Filters, Fold, Thumb, Empty, Approvals, Approvers, ReviewActions, Backdrop, adminImageUrl } from './AdminKit';

// The one being looked at: still open on coming back from its preview.
let previewed;

const ID = { article: 'id_article', project: 'id_project', contest: 'id_workshop' };

function AdminPendingTab() {
  const { t } = useTranslation();
  const { currentUser, isPresident } = useAuth();
  const { showSuccess, showError, navigateToProjectDetail, navigateToArticle, navigateToWorkshopDetail } = useUI();
  const { fetchArticleById, setSelectedProject } = useMagazine?.() || {};
  const { setSelectedWorkshop } = useWorkshop();
  const { pendingArticles, pendingEditorials, pendingProjects, pendingContests, pendingDeletions, sectionRequestArticles, sectionRequestProjects, loading, refresh } = usePendingReview();
  const [actingKey, setActingKey] = useState(null);
  const [filter, setFilter] = useState('all');
  // undefined = nobody has chosen: the first one waiting for me; null = none.
  const [openKey, setOpenKey] = useState(previewed);
  // Magazine sections (utils/sections.js): what the approver settles on for
  // each publication — by default what its author asked for.
  const catalog = useSectionCatalog();
  const [chosen, setChosen] = useState({});
  const chosenKey = (kind, item) => `${kind}-${item[ID[kind]]}`;
  const sectionsFor = (kind, item) => chosen[chosenKey(kind, item)] ?? requestedSectionsOf(item) ?? sectionsOf(item);
  const choose = (kind, item, value) => setChosen((prev) => ({ ...prev, [chosenKey(kind, item)]: value }));

  const buildAuthHeader = useCallback(() => ({
    headers: { 'x-user-id': currentUser?.id_user }
  }), [currentUser?.id_user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const resourcePath = (kind) => (kind === 'article' ? 'magazine-article' : 'magazine-project');
  // Workshops and open calls are reviewed at /magazine-workshop/review/:id/…
  const reviewUrl = (kind, id, decision) => (kind === 'contest'
    ? `/magazine-workshop/review/${id}/${decision}`
    : `/${resourcePath(kind)}/${decision}/${id}`);

  // Decided: the next one waiting opens.
  const settled = async () => {
    previewed = undefined;
    setOpenKey(undefined);
    await refresh();
  };

  // This super admin's approval — or, the president's «Publicar ya» (`now`):
  // published without waiting for the rest.
  const handleApprove = async ({ key, kind, item }, { now = false } = {}) => {
    if (now && !window.confirm(t('review.publishNowConfirm', 'Se publicará ya, sin esperar a que lo aprueben los demás super admins. ¿Seguir?'))) return;
    setActingKey(key);
    try {
      const res = await axiosInstance.patch(
        reviewUrl(kind, item[ID[kind]], 'approve'),
        { ...(kind === 'contest' ? {} : { sections: sectionsFor(kind, item) }), ...(now ? { now: true } : {}) },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(res.data.success || t('admin.pending.approved', 'Contenido aprobado'));
        await settled();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.approveError', 'Error al aprobar el contenido'));
    } finally {
      setActingKey(null);
    }
  };

  // A published publication whose author asked for other sections: set the
  // approved ones (`keep` = leave them as they are, i.e. reject the change).
  const settleSections = async ({ key, kind, item }, keep) => {
    setActingKey(key);
    try {
      const res = await axiosInstance.patch(
        `/${resourcePath(kind)}/sections/${item[ID[kind]]}`,
        { sections: keep ? sectionsOf(item) : sectionsFor(kind, item) },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(keep ? t('admin.pending.sectionChangeRejected', 'Cambio de sección rechazado') : t('admin.pending.sectionsUpdated', 'Secciones actualizadas'));
        await settled();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.sectionsError', 'Error al actualizar las secciones'));
    } finally {
      setActingKey(null);
    }
  };

  const handleReturn = async ({ key, kind, item }, reason) => {
    setActingKey(key);
    try {
      const res = await axiosInstance.patch(
        reviewUrl(kind, item[ID[kind]], 'reject'),
        { reason: reason || null },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        showSuccess(res.data.success || t('admin.pending.returned', 'Contenido devuelto al autor'));
        await settled();
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.pending.returnError', 'Error al rechazar el contenido'));
    } finally {
      setActingKey(null);
    }
  };

  const handlePreview = async ({ key, kind, item }) => {
    previewed = key;
    if (kind === 'contest') {
      setSelectedWorkshop(item);
      navigateToWorkshopDetail();
    } else if (kind === 'project') {
      if (!setSelectedProject || !navigateToProjectDetail) return;
      setSelectedProject(item);
      navigateToProjectDetail();
    } else {
      if (!fetchArticleById || !navigateToArticle) return;
      const result = await fetchArticleById(item.id_article);
      if (result?.success) navigateToArticle();
    }
  };

  const authorsOf = (item) =>
    item.authors?.length
      ? item.authors.map((a) => a.name_user).join(', ')
      : (item.author_name || t('admin.pending.unknownAuthor', 'Autor desconocido'));

  // Everything in one list: { key, group, kind, item, title, cover, what }.
  const entries = useMemo(() => {
    const kindArticle = t('admin.pending.kindArticle', 'Artículo');
    const kindProject = t('admin.pending.kindProject', 'Proyecto');
    const article = (group, what) => (item) => ({
      key: `${group}-a${item.id_article}`, group, kind: 'article', item, what,
      title: item.title_article, cover: adminImageUrl(item.cover_image_article), text: item.excerpt_article
    });
    const project = (group) => (item) => ({
      key: `${group}-p${item.id_project}`, group, kind: 'project', item, what: kindProject,
      title: item.title_project, cover: adminImageUrl(item.cover_image_project), text: item.description_project
    });
    return [
      // The team's go to Espacio abierto (utils/editorials.js).
      ...pendingEditorials.map((item) => article('editorials', isEditorial(item)
        ? t('editorial.title', 'Editorial')
        : t('editorial.review.openSpace', 'Editorial · Espacio abierto'))(item)),
      ...pendingArticles.map(article('articles', kindArticle)),
      ...pendingProjects.map(project('projects')),
      ...pendingContests.map((item) => ({
        key: `workshops-w${item.id_workshop}`, group: 'workshops', kind: 'contest', item,
        what: item.kind_workshop === 'contest' ? t('contests.kind', 'Convocatoria') : t('sectionPreviews.workshop', 'Taller'),
        title: item.title_workshop, cover: adminImageUrl(item.cover_image_workshop), text: item.description_workshop
      })),
      ...pendingDeletions.map((item) => ({
        key: `accounts-u${item.id_user}`, group: 'accounts', kind: 'user', item,
        what: t('admin.userDelete.kind', 'Borrar cuenta'), who: item.requested_by?.name_user,
        title: item.name_user, photo: userPhotoUrl(item.image_user)
      })),
      ...sectionRequestArticles.map(article('sections', kindArticle)),
      ...sectionRequestProjects.map(project('sections'))
    ];
  }, [pendingEditorials, pendingArticles, pendingProjects, pendingContests, pendingDeletions, sectionRequestArticles, sectionRequestProjects, t]);

  const groups = [
    { key: 'editorials', label: t('editorial.review.title', 'Editoriales') },
    { key: 'articles', label: t('admin.pending.articles', 'Artículos') },
    { key: 'projects', label: t('admin.pending.projects', 'Proyectos') },
    { key: 'workshops', label: t('admin.pending.workshopsAndCalls', 'Talleres y convocatorias') },
    { key: 'accounts', label: t('admin.pending.accounts', 'Cuentas') },
    { key: 'sections', label: t('admin.pending.sectionChanges', 'Cambios de sección') }
  ].map((g) => ({ ...g, count: entries.filter((e) => e.group === g.key).length })).filter((g) => g.count > 0);
  const active = groups.some((g) => g.key === filter) ? filter : 'all';
  const shown = active === 'all' ? entries : entries.filter((e) => e.group === active);
  const waitsForMe = (e) => e.item.ready || !e.item.review_state?.approved_by_me;
  const mine = shown.filter(waitsForMe);
  const others = shown.filter((e) => !waitsForMe(e));
  const current = openKey === null || shown.some((e) => e.key === openKey) ? openKey : mine[0]?.key;
  const openEntry = shown.find((e) => e.key === current);

  const toggle = (key) => {
    previewed = undefined;
    setOpenKey(current === key ? null : key);
  };

  // What it is, in a line: its labels, its type, its dates.
  const factsOf = ({ kind, item }) => {
    if (kind === 'article') {
      return [
        `${t('tags.label', 'Etiquetas')}: ${articleLabelNames(item, t).join(', ') || t('admin.pending.noCategory', 'sin etiquetas')}`,
        item.is_premium ? 'Premium' : null
      ];
    }
    if (kind === 'project') {
      return [
        item.type_project ? `${t('admin.pending.type', 'Tipo')}: ${projectTypeLabel(item.type_project, t)}` : t('admin.pending.noType', 'Sin tipo'),
        item.format_project ? projectFormatLabel(item.format_project, t) : null
      ];
    }
    if (item.kind_workshop === 'contest') {
      return [
        t('contests.signups', { ...signupRange(item.registration_start_workshop, item.registration_end_workshop), defaultValue: 'Inscripciones: del {{from}} al {{to}}' }),
        t('contests.juryOn', { day: formatDay(item.resolution_date_workshop), defaultValue: 'Fallo del jurado: {{day}}' })
      ];
    }
    return [item.date_workshop ? formatDay(item.date_workshop) : null, item.location_workshop || null];
  };

  const picker = (entry) => (
    <SectionPicker
      catalog={catalog}
      value={sectionsFor(entry.kind, entry.item)}
      onChange={(value) => choose(entry.kind, entry.item, value)}
      idPrefix={`pending-${entry.key}`}
    />
  );

  const body = (entry) => {
    const { group, kind, item, text } = entry;
    if (group === 'accounts') return <DeletionReview item={item} onDecided={settled} />;
    const busy = actingKey === entry.key;
    if (group === 'sections') {
      return (
        <>
          <dl className="adm-facts">
            <dt>{t('admin.pending.nowIn', 'Ahora aparece en')}</dt>
            <dd>{sectionList(sectionsOf(item), catalog, t('admin.pending.noSection', 'ninguna sección'))}</dd>
            <dt>{t('admin.pending.asks', 'Pide')}</dt>
            <dd>{sectionList(requestedSectionsOf(item) || [], catalog, t('admin.pending.removeAll', 'quitarla de todas'))}</dd>
          </dl>
          <p className="adm-label">{t('admin.pending.sectionsWillBe', 'Secciones que quedarán (puedes cambiarlas):')}</p>
          {picker(entry)}
          <div className="adm-actions">
            <button type="button" className="adm-btn adm-btn--main" disabled={busy} onClick={() => settleSections(entry, false)}>
              {t('admin.pending.approveSections', 'Aprobar secciones')}
            </button>
            <button type="button" className="adm-btn" disabled={busy} onClick={() => settleSections(entry, true)}>
              {t('admin.pending.rejectChange', 'Rechazar cambio')}
            </button>
          </div>
        </>
      );
    }
    const facts = factsOf(entry).filter(Boolean).join(' · ');
    return (
      <>
        {text && <p className="adm-text adm-text--clamp">{text}</p>}
        {facts && group !== 'editorials' && <p className="adm-meta">{facts}</p>}
        <Approvers review={item.review_state} />
        {group !== 'editorials' && kind !== 'contest' && (
          <details className="adm-help adm-help--sections">
            <summary>
              {t('admin.pending.sections', 'Secciones')}: <strong>{sectionList(sectionsFor(kind, item), catalog, t('admin.pending.noSection', 'ninguna sección'))}</strong>
              <span className="adm-link">{t('admin.pending.change', 'Cambiar')}</span>
            </summary>
            {picker(entry)}
          </details>
        )}
        <ReviewActions
          review={item.review_state}
          busy={busy}
          isPresident={isPresident}
          onPreview={() => handlePreview(entry)}
          onApprove={(opts) => handleApprove(entry, opts)}
          onReturn={(reason) => handleReturn(entry, reason)}
          returnLabel={group === 'editorials' ? t('editorial.review.return', 'Devolver a sus autoras/es') : t('admin.pending.return', 'Devolver al autor')}
        />
      </>
    );
  };

  const row = (entry, i) => (
    <Fold
      key={entry.key}
      i={i}
      open={current === entry.key}
      onToggle={() => toggle(entry.key)}
      summary={(
        <>
          <Thumb round={entry.kind === 'user'} src={entry.cover || entry.photo} of={entry.title} />
          <span className="adm-item__text">
            <span className="adm-item__over">
              {entry.what} · {entry.who || authorsOf(entry.item)}
              {/* Asked to sign it: their name goes on it when they accept. */}
              {entry.item?.invited_authors?.length > 0 && (
                <> · {t('editor.author.waiting', { names: entry.item.invited_authors.map((p) => p.name_user).join(', '), defaultValue: 'sin firmar todavía: {{names}}' })}</>
              )}
            </span>
            <span className="adm-item__title">{entry.title}</span>
          </span>
          <span className="adm-item__side">
            {entry.group === 'sections' ? t('admin.pending.asksSection', 'Pide otra sección') : <Approvals review={entry.item.review_state} />}
          </span>
        </>
      )}
    >
      {body(entry)}
    </Fold>
  );

  return (
    <section className="adm-section">
      <Backdrop src={openEntry?.cover} />
      <Head
        title={t('admin.tabs.pending', 'Pendientes')}
        note={t('admin.pending.note', 'Cada publicación sale cuando la aprueban todos los super admins.')}
      />
      {groups.length > 1 && (
        <Filters
          label={t('admin.page.filter', 'Filtrar')}
          value={active}
          onChange={(key) => { setFilter(key); setOpenKey(undefined); }}
          options={[{ key: 'all', label: t('admin.pending.all', 'Todo'), count: entries.length }, ...groups]}
        />
      )}
      {entries.length === 0 ? (
        <Empty>{loading ? t('common.states.loading', 'Cargando…') : t('admin.pending.emptyAll', 'No hay contenido pendiente de revisión.')}</Empty>
      ) : (
        <>
          {mine.length > 0 && <ul className="adm-list">{mine.map(row)}</ul>}
          {others.length > 0 && (
            <>
              <h2 className="adm-sub adm-in" style={{ '--i': Math.min(mine.length, 7) + 2 }}>{t('admin.pending.waitingOthers', 'Aprobado por ti, falta el resto')}</h2>
              <ul className="adm-list adm-list--quiet">{others.map((e, i) => row(e, mine.length + i))}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

export default AdminPendingTab;
