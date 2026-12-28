// magazine-front/src/components/admin/permissions/AdminProposalsTab.jsx
//
// Administración › Propuestas: the literary proposals sent from «Espacio
// abierto» (OpenSpaceProposalModal). Opening a new one marks it read; the
// super admin sets it accepted / declined (the sender sees that), downloads
// the file, replies by email or deletes it. And, next to them, the workshops
// and open calls people propose (ActivityProposalsReview).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip, Mail, Trash2 } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { localDate, serverDate } from '../../../utils/locale';
import { proposalKindLabel, proposalAdminStatusLabel, downloadProposalFile } from '../../../utils/proposals';
import ActivityProposalsReview from '../../activityProposals/ActivityProposalsReview';
import { Head, Filters, Fold, Empty } from './AdminKit';

const STATUSES = ['new', 'read', 'accepted', 'declined'];

function AdminProposalsTab() {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const { showSuccess, showError } = useUI();
  const { refresh: refreshPending, newProposals, newActivityProposals } = usePendingReview();
  const [proposals, setProposals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  // 'texts' | 'activities' — the one with something new first.
  const [kind, setKind] = useState(newActivityProposals > 0 && !newProposals ? 'activities' : 'texts');
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const userId = currentUser?.id_user;
  const auth = useMemo(() => ({ headers: { 'x-user-id': userId } }), [userId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axiosInstance.get('/open-space/proposals', auth);
      setProposals(res.data.data || []);
    } catch (err) {
      showError(err.response?.data?.error || t('admin.proposals.loadError', 'No se pudieron cargar las propuestas'));
    } finally {
      setLoading(false);
    }
  }, [auth, showError, t]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = { all: proposals.length };
    STATUSES.forEach((s) => { c[s] = proposals.filter((p) => p.status_proposal === s).length; });
    return c;
  }, [proposals]);
  const shown = filter === 'all' ? proposals : proposals.filter((p) => p.status_proposal === filter);

  const setStatus = async (p, status, { quiet = false } = {}) => {
    setBusyId(p.id_proposal);
    try {
      await axiosInstance.patch(`/open-space/proposals/${p.id_proposal}`, { status }, auth);
      setProposals((list) => list.map((x) => (x.id_proposal === p.id_proposal ? { ...x, status_proposal: status } : x)));
      if (!quiet) showSuccess(t('admin.proposals.statusSaved', { status: proposalAdminStatusLabel(status, t), defaultValue: 'Propuesta marcada como «{{status}}»' }));
      refreshPending();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.proposals.statusError', 'No se pudo cambiar el estado'));
    } finally {
      setBusyId(null);
    }
  };

  const toggle = (p) => {
    const opening = openId !== p.id_proposal;
    setOpenId(opening ? p.id_proposal : null);
    // Opening a new one = it's been read.
    if (opening && p.status_proposal === 'new') setStatus(p, 'read', { quiet: true });
  };

  const remove = async (p) => {
    if (!window.confirm(t('admin.proposals.confirmDelete', { title: p.title_proposal, defaultValue: '¿Eliminar «{{title}}»? Se borrará con su archivo y quien la envió dejará de verla.' }))) return;
    setBusyId(p.id_proposal);
    try {
      const res = await axiosInstance.delete(`/open-space/proposals/${p.id_proposal}`, auth);
      setProposals((list) => list.filter((x) => x.id_proposal !== p.id_proposal));
      showSuccess(res.data?.success || t('admin.proposals.deleted', 'Propuesta eliminada'));
      refreshPending();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.proposals.deleteError', 'No se pudo eliminar la propuesta'));
    } finally {
      setBusyId(null);
    }
  };

  const download = async (p) => {
    try {
      await downloadProposalFile(p, userId);
    } catch {
      showError(t('openspace.mine.downloadError', 'No se pudo descargar el archivo'));
    }
  };

  const mailto = (p) => {
    const subject = t('admin.proposals.replySubject', { title: p.title_proposal, defaultValue: 'Tu propuesta «{{title}}» para Espacio abierto' });
    return `mailto:${p.user?.email_user}?subject=${encodeURIComponent(subject)}`;
  };

  const FILTERS = [
    { key: 'all', label: t('admin.proposals.filter.all', 'Todas') },
    ...STATUSES.map((s) => ({ key: s, label: t(`admin.proposals.filter.${s}`, proposalAdminStatusLabel(s, t)) }))
  ];

  const row = (p, i) => {
    const sentAt = serverDate(p.created_at);
    const busy = busyId === p.id_proposal;
    return (
      <Fold
        key={p.id_proposal}
        i={i}
        open={openId === p.id_proposal}
        onToggle={() => toggle(p)}
        summary={(
          <>
            <span className="adm-item__text">
              <span className="adm-item__over">
                {[proposalKindLabel(p.kind_proposal, t), p.user?.name_user || t('admin.proposals.deletedUser', 'Cuenta eliminada'), sentAt && localDate(sentAt, { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}
                {p.file_name_proposal && <Paperclip size={13} aria-label={t('admin.proposals.hasFile', 'Con archivo')} />}
              </span>
              <span className="adm-item__title">{p.title_proposal}</span>
            </span>
            <span className={`adm-item__side ${p.status_proposal === 'new' ? 'is-new' : ''}`}>{proposalAdminStatusLabel(p.status_proposal, t)}</span>
          </>
        )}
      >
        <p className="adm-text">{p.summary_proposal}</p>
        {p.text_proposal && (
          <>
            <p className="adm-label">{t('admin.proposals.text', 'Texto')}</p>
            <div className="adm-paper" tabIndex={0}>{p.text_proposal}</div>
          </>
        )}
        {p.file_name_proposal && (
          <button type="button" className="adm-link adm-link--icon" onClick={() => download(p)}>
            <Paperclip size={16} aria-hidden="true" /> {p.file_name_proposal}
          </button>
        )}
        {p.user && (
          <p className="adm-meta">
            {t('admin.proposals.from', 'De')}: {p.user.name_user}
            {' · '}<a href={`mailto:${p.user.email_user}`}>{p.user.email_user}</a>
          </p>
        )}
        <div className="adm-actions">
          <label className="adm-pick">
            <span>{t('admin.proposals.statusLabel', 'Estado')}</span>
            <select className="adm-input" value={p.status_proposal} disabled={busy} onChange={(e) => setStatus(p, e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{proposalAdminStatusLabel(s, t)}</option>)}
            </select>
          </label>
          {p.user?.email_user && (
            <a className="adm-btn adm-btn--line" href={mailto(p)}>
              <Mail size={16} aria-hidden="true" /> {t('admin.proposals.reply', 'Responder')}
            </a>
          )}
          <button type="button" className="adm-btn adm-btn--danger adm-btn--end" onClick={() => remove(p)} disabled={busy}>
            <Trash2 size={16} aria-hidden="true" /> {t('admin.proposals.delete', 'Eliminar')}
          </button>
        </div>
      </Fold>
    );
  };

  return (
    <section className="adm-section">
      <Head
        title={t('admin.tabs.proposals', 'Propuestas')}
        help={kind === 'texts'
          ? t('admin.proposals.intro', 'Las envían desde Espacio abierto las personas con cuenta en la revista. Al abrir una nueva, queda marcada como leída. Quien la envió ve si está recibida, leída, aceptada o no seleccionada.')
          : t('activityProposals.review.hint', 'Las ven las y los admins. Al aprobar una, le escribimos a su correo para decirle que la hemos recibido y la estamos considerando.')}
      />
      <Filters
        big
        label={t('admin.page.filter', 'Filtrar')}
        value={kind}
        onChange={setKind}
        options={[
          { key: 'texts', label: t('admin.proposals.texts', 'Textos'), ...(newProposals > 0 ? { count: newProposals } : {}) },
          { key: 'activities', label: t('admin.proposals.activities', 'Actividades'), ...(newActivityProposals > 0 ? { count: newActivityProposals } : {}) }
        ]}
      />
      {kind === 'activities' ? (
        <div className="adm-in" style={{ '--i': 2 }}><ActivityProposalsReview /></div>
      ) : loading ? (
        <Empty>{t('common.states.loading', 'Cargando…')}</Empty>
      ) : proposals.length === 0 ? (
        <Empty>{t('admin.proposals.emptyAll', 'Aún no ha llegado ninguna propuesta.')}</Empty>
      ) : (
        <>
          <Filters label={t('admin.proposals.filterLabel', 'Filtrar por estado')} value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ ...f, count: counts[f.key] }))} />
          {shown.length === 0
            ? <Empty>{t('admin.proposals.empty', 'No hay propuestas con este estado.')}</Empty>
            : <ul className="adm-list">{shown.map(row)}</ul>}
        </>
      )}
    </section>
  );
}

export default AdminProposalsTab;
