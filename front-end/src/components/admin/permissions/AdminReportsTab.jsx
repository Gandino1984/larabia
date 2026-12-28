// magazine-front/src/components/admin/permissions/AdminReportsTab.jsx
//
// Administración › Errores: what people reported with «Reportar un error»
// (ReportProblemModal) — what happened, who, where they were (the address,
// the view, what was open) and their device. Opening a new one marks it seen;
// the super admin marks it fixed, replies by email or deletes it. The new
// ones are counted in the Admin badge and listed in the bell
// (PendingReviewContext).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Trash2, Check, RotateCcw } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { localDate, serverDate } from '../../../utils/locale';
import { Head, Filters, Fold, Empty } from './AdminKit';

const STATUSES = ['new', 'seen', 'fixed'];
const EXCERPT = 90;

function AdminReportsTab() {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const { showSuccess, showError } = useUI();
  const { refreshReports } = usePendingReview();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const userId = currentUser?.id_user;
  const auth = useMemo(() => ({ headers: { 'x-user-id': userId } }), [userId]);
  const statusLabel = (s) => ({
    new: t('admin.reports.status.new', 'Nuevo'),
    seen: t('admin.reports.status.seen', 'Visto'),
    fixed: t('admin.reports.status.fixed', 'Arreglado')
  }[s] || s);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axiosInstance.get('/bug-reports', auth);
      setReports(res.data.data || []);
    } catch (err) {
      showError(err.response?.data?.error || t('admin.reports.loadError', 'No se pudieron cargar los errores reportados'));
    } finally {
      setLoading(false);
    }
  }, [auth, showError, t]);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = { all: reports.length };
    STATUSES.forEach((s) => { c[s] = reports.filter((r) => r.status_report === s).length; });
    return c;
  }, [reports]);
  // The fixed ones last.
  const shown = filter === 'all'
    ? [...reports].sort((a, b) => (a.status_report === 'fixed') - (b.status_report === 'fixed'))
    : reports.filter((r) => r.status_report === filter);

  const setStatus = async (r, status, { quiet = false } = {}) => {
    setBusyId(r.id_report);
    try {
      await axiosInstance.patch(`/bug-reports/${r.id_report}`, { status }, auth);
      setReports((list) => list.map((x) => (x.id_report === r.id_report ? { ...x, status_report: status } : x)));
      if (!quiet) showSuccess(t('admin.reports.statusSaved', { status: statusLabel(status), defaultValue: 'Marcado como «{{status}}»' }));
      refreshReports();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.reports.statusError', 'No se pudo cambiar el estado'));
    } finally {
      setBusyId(null);
    }
  };

  const toggle = (r) => {
    const opening = openId !== r.id_report;
    setOpenId(opening ? r.id_report : null);
    // Opening a new one = it's been seen.
    if (opening && r.status_report === 'new') setStatus(r, 'seen', { quiet: true });
  };

  const remove = async (r) => {
    if (!window.confirm(t('admin.reports.confirmDelete', '¿Eliminar este aviso? No se puede deshacer.'))) return;
    setBusyId(r.id_report);
    try {
      const res = await axiosInstance.delete(`/bug-reports/${r.id_report}`, auth);
      setReports((list) => list.filter((x) => x.id_report !== r.id_report));
      showSuccess(res.data?.message || t('admin.reports.deleted', 'Aviso eliminado'));
      refreshReports();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.reports.deleteError', 'No se pudo eliminar el aviso'));
    } finally {
      setBusyId(null);
    }
  };

  const mailto = (r) => {
    const subject = t('admin.reports.replySubject', 'El error que nos contaste en La Rabia');
    return `mailto:${r.user?.email_user}?subject=${encodeURIComponent(subject)}`;
  };

  const FILTERS = [
    { key: 'all', label: t('admin.reports.filter.all', 'Todos') },
    ...STATUSES.map((s) => ({ key: s, label: t(`admin.reports.filter.${s}`, statusLabel(s)) }))
  ];

  const row = (r, i) => {
    const sentAt = serverDate(r.created_at);
    const busy = busyId === r.id_report;
    const ctx = r.context_report || {};
    const open = openId === r.id_report;
    const facts = [
      [t('admin.reports.page', 'Dirección'), r.page_report && <a href={r.page_report} target="_blank" rel="noopener noreferrer">{r.page_report}</a>],
      [t('admin.reports.view', 'Vista'), r.view_report],
      [t('admin.reports.open', 'Abierto'), ctx.open],
      [t('admin.reports.language', 'Idioma'), ctx.language],
      [t('admin.reports.screen', 'Pantalla'), ctx.screen],
      [t('admin.reports.browser', 'Navegador'), ctx.browser]
    ].filter(([, v]) => v);
    return (
      <Fold
        key={r.id_report}
        i={i}
        className={r.status_report === 'fixed' ? 'is-done' : ''}
        open={open}
        onToggle={() => toggle(r)}
        summary={(
          <>
            <span className="adm-item__text">
              <span className="adm-item__over">
                {[r.user?.name_user || t('admin.proposals.deletedUser', 'Cuenta eliminada'), sentAt && localDate(sentAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}
              </span>
              <span className="adm-item__title adm-item__title--text">
                {!open && r.description_report.length > EXCERPT ? `${r.description_report.slice(0, EXCERPT - 1).trimEnd()}…` : r.description_report}
              </span>
            </span>
            <span className={`adm-item__side ${r.status_report === 'new' ? 'is-new' : ''}`}>{statusLabel(r.status_report)}</span>
          </>
        )}
      >
        <dl className="adm-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {r.user && (
          <p className="adm-meta">
            {t('admin.proposals.from', 'De')}: {r.user.name_user}
            {' · '}<a href={`mailto:${r.user.email_user}`}>{r.user.email_user}</a>
          </p>
        )}
        <div className="adm-actions">
          {r.status_report !== 'fixed' ? (
            <button type="button" className="adm-btn adm-btn--main" onClick={() => setStatus(r, 'fixed')} disabled={busy}>
              <Check size={16} aria-hidden="true" /> {t('admin.reports.markFixed', 'Marcar como arreglado')}
            </button>
          ) : (
            <button type="button" className="adm-btn adm-btn--line" onClick={() => setStatus(r, 'seen')} disabled={busy}>
              <RotateCcw size={16} aria-hidden="true" /> {t('admin.reports.reopen', 'Volver a abrir')}
            </button>
          )}
          {r.user?.email_user && (
            <a className="adm-btn adm-btn--line" href={mailto(r)}>
              <Mail size={16} aria-hidden="true" /> {t('admin.proposals.reply', 'Responder')}
            </a>
          )}
          <button type="button" className="adm-btn adm-btn--danger adm-btn--end" onClick={() => remove(r)} disabled={busy}>
            <Trash2 size={16} aria-hidden="true" /> {t('admin.proposals.delete', 'Eliminar')}
          </button>
        </div>
      </Fold>
    );
  };

  return (
    <section className="adm-section">
      <Head
        title={t('admin.reports.title', 'Errores reportados')}
        help={t('admin.reports.intro', 'Los envía con «Reportar un error» (en el menú y bajo el botón de idioma) cualquier persona con cuenta. Al abrir uno nuevo queda marcado como visto; márcalo como arreglado cuando esté resuelto.')}
      />
      {loading ? (
        <Empty>{t('common.states.loading', 'Cargando…')}</Empty>
      ) : reports.length === 0 ? (
        <Empty>{t('admin.reports.emptyAll', 'Nadie ha reportado ningún error.')}</Empty>
      ) : (
        <>
          <Filters label={t('admin.proposals.filterLabel', 'Filtrar por estado')} value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ ...f, count: counts[f.key] }))} />
          {shown.length === 0
            ? <Empty>{t('admin.reports.empty', 'No hay avisos con este estado.')}</Empty>
            : <ul className="adm-list">{shown.map(row)}</ul>}
        </>
      )}
    </section>
  );
}

export default AdminReportsTab;
