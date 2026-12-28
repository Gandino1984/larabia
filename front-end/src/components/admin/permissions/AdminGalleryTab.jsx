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
import { ChevronDown, Send, UserPlus, ExternalLink, ImagePlus } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { useGallery } from '../../../app_context/GalleryContext';
import { localDate } from '../../../utils/locale';
import InviteArtistModal from '../../gallery/InviteArtistModal';
import WorkViewer from '../../gallery/WorkViewer';
import { workImageUrl, workTitle, exhibitionTitle } from '../../gallery/galleryUtils';
import { Head, Fold, Empty, Thumb, Approvals, Approvers, ReviewActions } from './AdminKit';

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
  // undefined = nobody has chosen: the first one waiting for me; null = none.
  const [openId, setOpenId] = useState(undefined);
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
    if (a.is_artist) return { label: t('admin.gallery.isArtist', 'Artista') };
    if (a.artist_invite_status === 'pending') return { waiting: true, label: t('admin.gallery.invitePending', 'Invitación pendiente') };
    if (a.artist_invite_status === 'declined') return { label: t('admin.gallery.inviteDeclined', 'Rechazó la invitación') };
    return { label: t('admin.gallery.notArtist', 'Ya no es artista') };
  };

  const reviewed = (ex) => !!ex.review_state?.approved_by_me;
  const queue = [...(pending || []).filter((ex) => !reviewed(ex)), ...(pending || []).filter(reviewed)];
  const current = openId === null || queue.some((ex) => ex.id_exhibition === openId)
    ? openId
    : queue.find((ex) => !reviewed(ex))?.id_exhibition;

  // An exhibition waiting for review: its illustrations, who has approved it,
  // and this super admin's decision.
  const exhibition = (ex, i) => {
    const works = (ex.pieces || []).flatMap((p) => p.works || []);
    const open = current === ex.id_exhibition;
    return (
      <Fold
        key={ex.id_exhibition}
        i={i}
        open={open}
        onToggle={() => setOpenId(open ? null : ex.id_exhibition)}
        summary={(
          <>
            <Thumb src={works[0] && workImageUrl(works[0].image)} of={exhibitionTitle(ex)} />
            <span className="adm-item__text">
              <span className="adm-item__over">{[ex.artist?.name_user, t('gallery.illustrationsCount', { count: works.length })].filter(Boolean).join(' · ')}</span>
              <span className="adm-item__title">{exhibitionTitle(ex)}</span>
            </span>
            <span className="adm-item__side"><Approvals review={ex.review_state} /></span>
          </>
        )}
      >
        {ex.statement && <p className="adm-text">{ex.statement}</p>}
        {(ex.prepared || !ex.published) && (
          <p className="adm-meta">
            {[ex.prepared && t('admin.gallery.preparedByUs', 'Galería preparada en su nombre por la revista'),
              !ex.published && t('admin.gallery.hiddenGallery', 'Su galería está oculta: no la ve nadie más')].filter(Boolean).join(' · ')}
          </p>
        )}
        <ul className="adm-strip">
          {works.map((w, n) => (
            <li key={w.id_work}>
              <button type="button" onClick={() => setViewing({ works, index: n })} aria-label={t('gallery.viewer.open', { title: workTitle(w, t), defaultValue: 'Ver «{{title}}» en grande' })}>
                <img src={workImageUrl(w.image)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
        <Approvers review={ex.review_state} />
        <ReviewActions
          review={ex.review_state || { count: 0, total: 0, approved_by_me: false, approvers: [] }}
          busy={busy}
          isPresident={isPresident}
          previewLabel={t('admin.gallery.previewExhibition', 'Ver la exposición')}
          returnLabel={t('admin.gallery.return', 'Devolver')}
          confirmLabel={t('admin.gallery.confirmReturn', 'Devolver la exposición')}
          reasonLabel={t('admin.gallery.reasonLabel', 'Motivo (lo verá la o el artista, opcional)')}
          reasonPlaceholder=" "
          approvedLabel={t('admin.gallery.youApproved', 'Ya la has aprobado')}
          onPreview={() => navigateToExhibition(ex.id_exhibition)}
          onApprove={(opts) => decide(ex, 'approve', '', opts)}
          onReturn={(reason) => decide(ex, 'reject', reason)}
        />
      </Fold>
    );
  };

  // Their gallery, in a line.
  const galleryFacts = (a) => (a.gallery ? [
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
  ].filter(Boolean).join(' · ') : null);

  const artist = (a, i) => {
    const st = statusOf(a);
    const invited = a.artist_invite_status === 'pending' && !a.is_artist;
    return (
      <li key={a.id_user} className="adm-row adm-row--person adm-in" style={{ '--i': Math.min(i, 7) + 2 }}>
        <span className="adm-item__text">
          <span className="adm-item__title adm-item__title--name">{a.name_user}</span>
          <span className="adm-item__over">{a.email_user}{!a.is_artist && <> · <strong>{st.label}</strong></>}</span>
          {invited && (
            <span className="adm-item__over">
              {a.artist_invite_email_sent_at
                ? t('admin.gallery.sentOn', { date: day(a.artist_invite_email_sent_at), defaultValue: 'Email enviado el {{date}}' })
                : t('admin.gallery.notSent', 'El email no consta como enviado')}
            </span>
          )}
          {a.gallery && <span className="adm-item__over">{galleryFacts(a)}</span>}
        </span>
        <span className="adm-row__actions">
          {/* Prepare their gallery (an artist or someone invited), or edit
              the one they have — prepared or their own (it goes through
              the review). */}
          {(a.is_artist || a.artist_invite_status === 'pending') && (
            <button type="button" className="adm-btn adm-btn--line" onClick={() => prepare(a)} disabled={busy}>
              {a.gallery ? t('admin.gallery.editTheirs', 'Editar su galería') : t('admin.gallery.createTheirs', 'Crear su galería')}
            </button>
          )}
          {a.gallery && (
            <button type="button" className="adm-btn" onClick={() => togglePublished(a)} disabled={busy}>
              {a.gallery.published ? t('gallery.prepared.hide', 'Ocultar') : t('gallery.prepared.publish', 'Publicar')}
            </button>
          )}
          {invited && !a.gallery?.prepared && (
            <button type="button" className="adm-btn" onClick={() => resend(a)} disabled={busy}>
              {a.artist_invite_email_sent_at ? t('authors.invitation.resend', 'Reenviar email') : t('authors.invitation.send', 'Enviar email')}
            </button>
          )}
        </span>
      </li>
    );
  };

  return (
    <section className="adm-section">
      <Head title={t('admin.gallery.title', 'Galería')}>
        <button type="button" className="adm-btn" onClick={navigateToGallery}>
          <ExternalLink size={16} aria-hidden="true" /> {t('admin.gallery.view', 'Ver la galería')}
        </button>
      </Head>

      {pending?.length > 0 && (
        <>
          <h2 className="adm-sub adm-in" style={{ '--i': 1 }}>{t('admin.gallery.reviewTitle', 'Exposiciones en revisión')}</h2>
          <p className="adm-note adm-in" style={{ '--i': 1 }}>{t('admin.gallery.reviewHint', 'Una exposición se publica entera cuando la aprueban todos los super admins. Cualquier cambio en una publicada (una ilustración, un título) la devuelve aquí.')}</p>
          <ul className="adm-list">{queue.map(exhibition)}</ul>
        </>
      )}
      {viewing && viewing.works[viewing.index] && (
        <WorkViewer works={viewing.works} index={viewing.index} onIndex={(i) => setViewing((v) => ({ ...v, index: i }))} onClose={() => setViewing(null)} />
      )}

      <div className="adm-head__line adm-head__line--sub adm-in" style={{ '--i': 1 }}>
        <h2 className="adm-sub">{t('admin.gallery.artistsTitle', 'Artistas')}</h2>
        <div className="adm-head__actions">
          <button type="button" className="adm-btn adm-btn--main" onClick={() => setInviting(true)}>
            <UserPlus size={16} aria-hidden="true" /> {t('gallery.invite.button', 'Invitar artista')}
          </button>
          <button type="button" className="adm-btn adm-btn--line" onClick={() => setCreating(true)}>
            <ImagePlus size={16} aria-hidden="true" /> {t('gallery.create.button', 'Crear una galería')}
          </button>
        </div>
      </div>
      <details className="adm-help adm-in" style={{ '--i': 1 }}>
        <summary><ChevronDown size={16} aria-hidden="true" /> {t('admin.page.howItWorks', 'Cómo funciona')}</summary>
        <p>{t('admin.gallery.createHint3', '«Crear una galería»: la montas entera en nombre de una o un artista y, cuando esté lista, la publicas (pasa por la revisión de todos los super admins) y le envías la invitación: solo tendrá que aceptarla, y desde entonces la gestiona ella o él. Si la rechaza, se borra. «Editar su galería» también sirve para la de cualquier artista.')}</p>
      </details>
      {unsent.length > 0 && (
        <div className="adm-notice" role="status">
          <p>{t('admin.gallery.unsent', { count: unsent.length, defaultValue: '{{count}} invitaciones no constan como enviadas.' })}</p>
          <button type="button" className="adm-btn adm-btn--line" onClick={sendUnsent} disabled={busy}>
            <Send size={16} aria-hidden="true" /> {t('authors.unsent.send', { count: unsent.length, defaultValue: 'Enviarlas ahora' })}
          </button>
        </div>
      )}
      {artists === null ? (
        <Empty>{t('common.states.loading', 'Cargando…')}</Empty>
      ) : artists.length === 0 ? (
        <Empty>{t('admin.gallery.noArtists', 'Todavía no hay artistas. Invita a alguien con «Invitar artista».')}</Empty>
      ) : (
        <ul className="adm-list">{artists.map(artist)}</ul>
      )}

      {inviting && <InviteArtistModal onClose={() => setInviting(false)} onInvited={onInvited} />}
      {creating && <InviteArtistModal withGallery onClose={() => setCreating(false)} onInvited={onCreated} />}
    </section>
  );
}

export default AdminGalleryTab;
