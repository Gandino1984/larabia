// front-end/src/components/admin/permissions/AdminHomeTab.jsx
//
// Administración › Resumen: how many things wait for this super admin's
// decision, and where — each line opens its section. With nothing waiting,
// it says so.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { Backdrop, adminImageUrl, useAdminFrame } from './AdminKit';

const SHOWN = 3;
const short = (s, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function AdminHomeTab() {
  const { t } = useTranslation();
  const { go } = useAdminFrame();
  const {
    pendingArticles, pendingEditorials, pendingProjects, pendingContests, pendingDeletions, sectionRequestArticles, sectionRequestProjects,
    totalPending, newProposals, newActivityProposals, latestActivityProposals, galleryPending, newReports, latestReports,
    totalAttention, refresh, refreshReports, refreshActivityProposals
  } = usePendingReview();
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    let on = true;
    Promise.allSettled([refresh(), refreshReports(), refreshActivityProposals()]).then(() => { if (on) setAsked(true); });
    return () => { on = false; };
  }, [refresh, refreshReports, refreshActivityProposals]);

  const all = [...pendingEditorials, ...pendingArticles, ...pendingProjects, ...pendingContests, ...pendingDeletions];
  const mine = all.filter((x) => x.ready || !x.review_state?.approved_by_me);
  const others = all.length - mine.length;
  const titleOf = (x) => x.title_article || x.title_project || x.title_workshop || x.name_user || '';

  const lines = [
    { key: 'pending', label: t('admin.tabs.pending', 'Pendientes'), n: totalPending, what: [...mine, ...sectionRequestArticles, ...sectionRequestProjects].map(titleOf) },
    { key: 'proposals', label: t('admin.tabs.proposals', 'Propuestas'), n: newProposals + newActivityProposals, what: latestActivityProposals.map((p) => p.title_proposal) },
    { key: 'gallery', label: t('admin.tabs.gallery', 'Galería'), n: galleryPending, note: t('admin.gallery.reviewTitle', 'Exposiciones en revisión') },
    { key: 'reports', label: t('admin.tabs.reports', 'Errores'), n: newReports, what: latestReports.map((r) => r.description_report) }
  ].filter((l) => l.n > 0).map(({ what = [], ...l }) => {
    const names = what.filter(Boolean).slice(0, SHOWN);
    return { ...l, note: l.note || (names.map((w) => `«${short(w)}»`).join(', ') + (names.length && l.n > names.length ? '…' : '')) };
  });

  const coverOf = (x) => x.cover_image_article || x.cover_image_project || x.cover_image_workshop;
  const cover = adminImageUrl(mine.map(coverOf).find(Boolean));

  if (!asked && totalAttention === 0) return <p className="adm-empty">{t('common.states.loading', 'Cargando')}…</p>;

  return (
    <section className="adm-home">
      <Backdrop src={cover} />
      <p className="adm-kicker adm-in">{t('header.admin.title', 'Administración')}</p>
      <h1 className="adm-title adm-title--home adm-in" id="adm-title" tabIndex={-1} style={{ '--i': 1 }}>
        {totalAttention > 0
          ? t('admin.home.waiting', { count: totalAttention, defaultValue: '{{count}} cosas esperan tu decisión' })
          : t('admin.home.clear', 'Todo al día')}
      </h1>
      {lines.length === 0 && (
        <p className="adm-note adm-in" style={{ '--i': 2 }}>{t('admin.home.clearNote', 'No hay nada esperando tu decisión.')}</p>
      )}
      {lines.length > 0 && (
        <ul className="adm-queue">
          {lines.map((l, i) => (
            <li key={l.key} className="adm-in" style={{ '--i': i + 2 }}>
              <button type="button" className="adm-queue__line" onClick={() => go(l.key)}>
                <span className="adm-queue__n">{l.n}</span>
                <span className="adm-queue__text">
                  <span className="adm-queue__label">{l.label}</span>
                  {l.note && <span className="adm-queue__what">{l.note}</span>}
                </span>
                <ArrowRight size={22} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {others > 0 && (
        <p className="adm-note adm-in" style={{ '--i': lines.length + 2 }}>
          <button type="button" className="adm-link" onClick={() => go('pending')}>
            {t('admin.home.others', { count: others, defaultValue: '{{count}} ya aprobadas por ti esperan a los demás super admins' })}
          </button>
        </p>
      )}
    </section>
  );
}

export default AdminHomeTab;
