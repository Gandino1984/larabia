// Admin → Galería (super admins): the review of the WHOLE exhibitions — each
// one is published once every super admin has approved it, or by the
// president at once («Publicar ya»); any of them sends it back with a reason
// the artist sees (back-end utils/review.js). And the artists: who's in, the
// invitations (when each email went out — resend, or send the unsent ones),
// «Invitar artista», «Crear una galería» (one prepared on the behalf of
// someone invited, theirs when they accept) and «Editar su galería» for any
// of them (MyGallery with forUser). A thumbnail opens the work large
// (WorkViewer). Server: /gallery/review*, /gallery/invitations*.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, Send, UserPlus, ExternalLink, ImagePlus, Pencil, EyeOff, Globe, Eye } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { useGallery } from '../../../app_context/GalleryContext';
import { localDate } from '../../../utils/locale';
import InviteArtistModal from '../../gallery/InviteArtistModal';
import WorkViewer from '../../gallery/WorkViewer';
import { workImageUrl, workTitle, exhibitionTitle } from '../../gallery/galleryUtils';
import './AdminGalleryTab.css';

// An exhibition waiting for review: its illustrations, who has approved it,
// and this super admin's decision.
function ExhibitionReview({ ex, onOpenWork, onDecide, onPreview, busy, isPresident }) {
  const { t } = useTranslation();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const review = ex.review_state || { count: 0, total: 0, approved_by_me: false, approvers: [] };
  const works = (ex.pieces || []).flatMap((p) => p.works || []);
  const last = review.total - review.count <= 1;
  return (
    <li className="admin-gallery__exhibition">
      <div className="admin-gallery__info">
        <strong>{exhibitionTitle(ex)}</strong>
        <span>
          {[ex.artist?.name_user,
            t('gallery.illustrationsCount', { count: works.length }),
            ex.prepared && t('admin.gallery.preparedByUs', 'Galería preparada en su nombre por la revista'),
            !ex.published && t('admin.gallery.hiddenGallery', 'Su galería está oculta: no la ve nadie más')].filter(Boolean).join(' · ')}
        </span>
        {ex.statement && <span className="admin-gallery__description">{ex.statement}</span>}
      </div>
      <ul className="admin-gallery__strip">
        {works.map((w) => (
          <li key={w.id_work}>
            <button type="button" className="admin-gallery__thumb" onClick={() => onOpenWork(works, w)} aria-label={t('gallery.viewer.open', { title: workTitle(w, t), defaultValue: 'Ver «{{title}}» en grande' })}>
              <img src={workImageUrl(w.image)} alt="" loading="lazy" />
            </button>
          </li>
        ))}
      </ul>
      <p className="admin-pending-card__note">
        {t('review.progress', { count: review.count, total: review.total, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })}
      </p>
      <ul className="admin-pending-approvers">
        {review.approvers.map((a) => (
          <li key={a.id_user} className={`admin-pending-approver ${a.approved ? 'is-approved' : ''}`}>
            <span aria-hidden="true">{a.approved ? '✓' : '·'}</span>
            {a.name_user}
            <span className="admin-pending-approver__state">{a.approved ? t('editorial.review.approved', 'ha aprobado') : t('editorial.review.waiting', 'falta')}</span>
          </li>
        ))}
      </ul>
      {rejecting ? (
        <form className="admin-gallery__reject" onSubmit={(e) => { e.preventDefault(); onDecide(ex, 'reject', reason); }}>
          <label htmlFor={`reject-${ex.id_exhibition}`}>{t('admin.gallery.reasonLabel', 'Motivo (lo verá la o el artista, opcional)')}</label>
          <textarea id={`reject-${ex.id_exhibition}`} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="admin-gallery__buttons">
            <button type="submit" className="admin-gallery__btn admin-gallery__btn--danger" disabled={busy}>{t('admin.gallery.confirmReturn', 'Devolver la exposición')}</button>
            <button type="button" className="admin-gallery__btn" onClick={() => setRejecting(false)} disabled={busy}>{t('common.buttons.cancel', 'Cancelar')}</button>
          </div>
        </form>
      ) : (
        <div className="admin-gallery__buttons">
          <button type="button" className="admin-gallery__btn" onClick={() => onPreview(ex)}>
            <Eye size={15} aria-hidden="true" /> {t('admin.gallery.previewExhibition', 'Ver la exposición')}
          </button>
          <button type="button" className="admin-gallery__btn" onClick={() => setRejecting(true)} disabled={busy}>
            <X size={15} aria-hidden="true" /> {t('admin.gallery.return', 'Devolver')}
          </button>
          {review.approved_by_me ? (
            <span className="admin-pending-card__done" role="status">{t('admin.gallery.youApproved', 'Ya la has aprobado')}</span>
          ) : (
            <button type="button" className="admin-gallery__btn admin-gallery__btn--primary" onClick={() => onDecide(ex, 'approve')} disabled={busy}>
              <Check size={15} aria-hidden="true" /> {last ? t('admin.pending.approvePublish', 'Aprobar y publicar') : t('editorial.review.approve', 'Aprobar')}
            </button>
          )}
          {isPresident && !(last && !review.approved_by_me) && (
            <button type="button" className="admin-gallery__btn admin-pending-card__btn--now" onClick={() => onDecide(ex, 'approve', '', { now: true })} disabled={busy} title={t('review.publishNowHint', 'Como presidencia: se publica sin esperar a los demás super admins')}>
              {t('review.publishNow', 'Publicar ya')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function AdminGalleryTab() {
  const { t } = useTranslation();
  const { currentUser, isPresident } = useAuth();
  const { showSuccess, showError, showInfo, navigateToGallery, navigateToMyGallery, navigateToExhibition } = useUI();
  const { refresh: refreshPending } = usePendingReview();
  const { refreshFeed } = useGallery();
  // The exhibitions waiting for review.
  const [pending, setPending] = useState(null);
  const [artists, setArtists] = useState(null);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [creating, setCreating] = useState(false);
  // The works shown large: { works, index }.
  const [viewing, setViewing] = useState(null);
  const auth = useCallback(() => ({ headers: { 'x-user-id': currentUser?.id_user } }), [currentUser?.id_user]);

  const loadPending = useCallback(() => {
    axiosInstance.get('/gallery/review', auth())
      .then((res) => setPending(res.data?.data || []))
      .catch(() => setPending([]));
  }, [auth]);
  const loadArtists = useCallback(() => {
    axiosInstance.get('/gallery/invitations', auth())
      .then((res) => setArtists(res.data?.data || []))
      .catch(() => setArtists([]));
  }, [auth]);

  useEffect(() => { loadPending(); }, [loadPending]);
  useEffect(() => { loadArtists(); }, [loadArtists]);

  // This super admin's approval, or sending it back — or the president's
  // «Publicar ya» (now).
  const decide = async (ex, decision, reason = '', { now = false } = {}) => {
    if (now && !window.confirm(t('review.publishNowConfirm', 'Se publicará ya, sin esperar a que lo aprueben los demás super admins. ¿Seguir?'))) return;
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/gallery/review/exhibitions/${ex.id_exhibition}`, { decision, reason, ...(now ? { now: true } : {}) }, auth());
      showSuccess(res.data?.success);
      loadPending();
      loadArtists();
      refreshPending();
      refreshFeed();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.gallery.reviewErrorExhibition', 'No se pudo revisar la exposición'));
    } finally {
      setBusy(false);
    }
  };

  const resend = async (person) => {
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/gallery/invitations/${person.id_user}/resend`, {}, auth());
      showSuccess(res.data?.success);
      loadArtists();
    } catch (err) {
      showError(err.response?.data?.error || t('authors.invitation.resendError', 'No se pudo reenviar la invitación'));
    } finally {
      setBusy(false);
    }
  };

  const sendUnsent = async () => {
    setBusy(true);
    try {
      const res = await axiosInstance.post('/gallery/invitations/send-unsent', {}, auth());
      if (res.data?.data?.failed?.length) showError(res.data.success);
      else showSuccess(res.data?.success);
      loadArtists();
    } catch (err) {
      showError(err.response?.data?.error || t('authors.unsent.error', 'No se pudieron enviar las invitaciones'));
    } finally {
      setBusy(false);
    }
  };

  const onInvited = (res) => {
    setInviting(false);
    if (res?.emailSent === false) showInfo(res.success);
    else showSuccess(res?.success);
    loadArtists();
  };

  // Their gallery, prepared on their behalf (created — and announced — first).
  const openGallery = (person) => navigateToMyGallery({ forUser: { id_user: person.id_user, name_user: person.name_user } });
  const onCreated = (res) => {
    setCreating(false);
    if (res?.emailSent === false) showInfo(res.success);
    else if (res?.success) showSuccess(res.success);
    if (res?.data) openGallery(res.data);
  };
  const prepare = async (person) => {
    if (person.gallery) { openGallery(person); return; }
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/gallery/for/${person.id_user}`, {}, auth());
      onCreated(res.data);
    } catch (err) {
      showError(err.response?.data?.error || t('admin.gallery.createError', 'No se pudo crear la galería'));
      loadArtists();
    } finally {
      setBusy(false);
    }
  };

  // Any gallery: visible to everyone or not (super admins decide).
  const togglePublished = async (person) => {
    const g = person.gallery;
    if (!g) return;
    const published = !g.published;
    if (published && g.prepared && !window.confirm(t('gallery.prepared.confirmPublish', { name: person.name_user, defaultValue: 'Se verá en la Galería con el nombre de {{name}}, aunque aún no la haya aceptado. ¿La publicas?' }))) return;
    if (!published && !g.prepared && !window.confirm(t('admin.gallery.confirmHide', { name: person.name_user, defaultValue: '{{name}} gestiona esta galería. ¿La ocultas? Nadie más la verá hasta que la vuelvas a publicar.' }))) return;
    setBusy(true);
    try {
      const res = await axiosInstance.post(`/gallery/exhibitions/${g.id_exhibition}/publish`, { published }, auth());
      showSuccess(res.data?.success);
      loadArtists();
    } catch (err) {
      showError(err.response?.data?.error || t('admin.gallery.publishError', 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  };

  const unsent = (artists || []).filter((a) => a.artist_invite_status === 'pending' && !a.artist_invite_email_sent_at && !a.has_signed_in);
  const day = (d) => localDate(d, { day: 'numeric', month: 'long', year: 'numeric' });

  const statusOf = (a) => {
    if (a.is_artist) return { cls: 'is-in', label: t('admin.gallery.isArtist', 'Artista') };
    if (a.artist_invite_status === 'pending') return { cls: 'is-pending', label: t('admin.gallery.invitePending', 'Invitación pendiente') };
    if (a.artist_invite_status === 'declined') return { cls: 'is-declined', label: t('admin.gallery.inviteDeclined', 'Rechazó la invitación') };
    return { cls: '', label: t('admin.gallery.notArtist', 'Ya no es artista') };
  };

  return (
    <section className="admin-gallery">
      <div className="admin-gallery__head">
        <h2>{t('admin.gallery.title', 'Galería')}</h2>
        <button type="button" className="admin-gallery__link" onClick={navigateToGallery}>
          <ExternalLink size={15} aria-hidden="true" /> {t('admin.gallery.view', 'Ver la galería')}
        </button>
      </div>

      <h3>{t('admin.gallery.reviewTitle', 'Exposiciones en revisión')}</h3>
      <p className="admin-gallery__hint">{t('admin.gallery.reviewHint', 'Una exposición se publica entera cuando la aprueban todos los super admins. Cualquier cambio en una publicada (una ilustración, un título) la devuelve aquí.')}</p>
      {pending === null ? (
        <p className="admin-gallery__empty">{t('common.states.loading', 'Cargando…')}</p>
      ) : pending.length === 0 ? (
        <p className="admin-gallery__empty">{t('admin.gallery.noPendingExhibitions', 'No hay exposiciones esperando revisión.')}</p>
      ) : (
        <ul className="admin-gallery__exhibitions">
          {pending.map((ex) => (
            <ExhibitionReview
              key={ex.id_exhibition}
              ex={ex}
              busy={busy}
              isPresident={isPresident}
              onDecide={decide}
              onPreview={(x) => navigateToExhibition(x.id_exhibition)}
              onOpenWork={(list, w) => setViewing({ works: list, index: list.indexOf(w) })}
            />
          ))}
        </ul>
      )}
      {viewing && viewing.works[viewing.index] && (
        <WorkViewer works={viewing.works} index={viewing.index} onIndex={(i) => setViewing((v) => ({ ...v, index: i }))} onClose={() => setViewing(null)} />
      )}

      <div className="admin-gallery__head admin-gallery__head--artists">
        <h3>{t('admin.gallery.artistsTitle', 'Artistas')}</h3>
        <div className="admin-gallery__buttons">
          <button type="button" className="admin-gallery__btn admin-gallery__btn--primary" onClick={() => setInviting(true)}>
            <UserPlus size={15} aria-hidden="true" /> {t('gallery.invite.button', 'Invitar artista')}
          </button>
          <button type="button" className="admin-gallery__btn" onClick={() => setCreating(true)}>
            <ImagePlus size={15} aria-hidden="true" /> {t('gallery.create.button', 'Crear una galería')}
          </button>
        </div>
      </div>
      <p className="admin-gallery__hint">
        {t('admin.gallery.createHint3', '«Crear una galería»: la montas entera en nombre de una o un artista y, cuando esté lista, la publicas (pasa por la revisión de todos los super admins) y le envías la invitación: solo tendrá que aceptarla, y desde entonces la gestiona ella o él. Si la rechaza, se borra. «Editar su galería» también sirve para la de cualquier artista.')}
      </p>
      {unsent.length > 0 && (
        <div className="admin-gallery__unsent" role="status">
          <p>{t('admin.gallery.unsent', { count: unsent.length, defaultValue: '{{count}} invitaciones no constan como enviadas.' })}</p>
          <button type="button" className="admin-gallery__btn admin-gallery__btn--primary" onClick={sendUnsent} disabled={busy}>
            <Send size={15} aria-hidden="true" /> {t('authors.unsent.send', { count: unsent.length, defaultValue: 'Enviarlas ahora' })}
          </button>
        </div>
      )}
      {artists === null ? (
        <p className="admin-gallery__empty">{t('common.states.loading', 'Cargando…')}</p>
      ) : artists.length === 0 ? (
        <p className="admin-gallery__empty">{t('admin.gallery.noArtists', 'Todavía no hay artistas. Invita a alguien con «Invitar artista».')}</p>
      ) : (
        <ul className="admin-gallery__artists">
          {artists.map((a) => {
            const st = statusOf(a);
            return (
              <li key={a.id_user} className="admin-gallery__artist">
                <div className="admin-gallery__info">
                  <strong>{a.name_user}</strong>
                  <span>{a.email_user}</span>
                  <span className={`admin-gallery__chip ${st.cls}`}>{st.label}</span>
                  {a.artist_invite_status === 'pending' && !a.is_artist && (
                    <span className="admin-gallery__sent">
                      {a.artist_invite_email_sent_at
                        ? t('admin.gallery.sentOn', { date: day(a.artist_invite_email_sent_at), defaultValue: 'Email enviado el {{date}}' })
                        : t('admin.gallery.notSent', 'El email no consta como enviado')}
                    </span>
                  )}
                  {a.gallery && (
                    <span className="admin-gallery__prepared">
                      {[
                        a.gallery.prepared
                          ? t('admin.gallery.preparedCount', { count: a.gallery.pieces_count, defaultValue: 'Galería preparada: {{count}} obras' })
                          : t('admin.gallery.ownCount', { count: a.gallery.pieces_count, defaultValue: 'Su galería: {{count}} obras' }),
                        a.gallery.published ? t('admin.gallery.published', 'publicada') : t('admin.gallery.hidden', 'oculta'),
                        a.gallery.review_status === 'pending' ? t('admin.gallery.reviewPending', 'en revisión')
                          : a.gallery.review_status === 'draft' ? t('admin.gallery.reviewDraft', 'sin enviar a revisión')
                          : a.gallery.review_status === 'rejected' ? t('admin.gallery.reviewRejected', 'devuelta') : null,
                        a.gallery.prepared && (a.gallery.offered_at
                          ? t('admin.gallery.offered', { date: day(a.gallery.offered_at), defaultValue: 'invitación enviada el {{date}}' })
                          : t('admin.gallery.notOffered', 'sin enviar todavía'))
                      ].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                <div className="admin-gallery__buttons">
                  {/* Prepare their gallery (an artist or someone invited), or edit
                      the one they have — prepared or their own (it goes through
                      the review). */}
                  {(a.is_artist || a.artist_invite_status === 'pending') && (
                    <button type="button" className="admin-gallery__btn" onClick={() => prepare(a)} disabled={busy}>
                      {a.gallery
                        ? <><Pencil size={15} aria-hidden="true" /> {t('admin.gallery.editTheirs', 'Editar su galería')}</>
                        : <><ImagePlus size={15} aria-hidden="true" /> {t('admin.gallery.createTheirs', 'Crear su galería')}</>}
                    </button>
                  )}
                  {a.gallery && (
                    <button type="button" className="admin-gallery__btn" onClick={() => togglePublished(a)} disabled={busy}>
                      {a.gallery.published
                        ? <><EyeOff size={15} aria-hidden="true" /> {t('gallery.prepared.hide', 'Ocultar')}</>
                        : <><Globe size={15} aria-hidden="true" /> {t('gallery.prepared.publish', 'Publicar')}</>}
                    </button>
                  )}
                  {a.artist_invite_status === 'pending' && !a.is_artist && !a.gallery?.prepared && (
                    <button type="button" className="admin-gallery__btn" onClick={() => resend(a)} disabled={busy}>
                      <Send size={15} aria-hidden="true" />
                      {a.artist_invite_email_sent_at ? t('authors.invitation.resend', 'Reenviar email') : t('authors.invitation.send', 'Enviar email')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {inviting && <InviteArtistModal onClose={() => setInviting(false)} onInvited={onInvited} />}
      {creating && <InviteArtistModal withGallery onClose={() => setCreating(false)} onInvited={onCreated} />}
    </section>
  );
}

export default AdminGalleryTab;
