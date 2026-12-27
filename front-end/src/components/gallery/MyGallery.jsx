// magazine-front/src/components/gallery/MyGallery.jsx
//
// «Mi galería», for visual artists: their exhibition — its title (none: their
// name) and short text — organised in obras (up to 5; "pieces" in the API),
// each with its title and up to 10 illustrations ("works"): an image (kept
// as WebP), a title (none: «Sin título»), a description (up to 300
// characters) and its size in pixels, read from the file. Super admins have
// no limits (pieces_max / piece_works_max come back null).
// Top to bottom: the texts, «Nueva obra», the obras (each with its
// illustrations and its own upload box), «Guardar la exposición» (the texts
// and any title or description left unsaved) and the count.
// Its review (ReviewPanel; back-end utils/review.js): the WHOLE exhibition is
// approved by every super admin before it's seen — «Enviar a revisión» — and
// any change to it once in review or published sends it back to review
// (the president's go out at once). «Mis charlas»: the magazine's chat.
// With galleryView.forUser, a super admin works on someone's gallery on
// their behalf (/gallery/for/:id), with no limits: one the magazine prepares
// (PreparedPanel: publish or hide it — publishing sends it to the review —
// and, when it's ready, send it to the artist to accept; until then the
// artist sees «Te han preparado una galería»), or any artist's own.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUp, ArrowDown, Trash2, Upload, Save, Eye, EyeOff, Globe, Send, MessagesSquare, ImagePlus, RefreshCw, FolderPlus, User, Mail } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useGallery } from '../../app_context/GalleryContext';
import { useChat } from '../../app_context/ChatContext';
import { workImageUrl, workTitle, workSize, pieceTitle } from './galleryUtils';
import { localDate } from '../../utils/locale';
import TranslateBar from '../common/TranslateBar';
import GalleryTranslations, { galleryLangsFilled, translateGalleryIntoSpanish } from './GalleryTranslations';
import { LANG_NAMES } from '../../utils/contentLang';
import './Gallery.css';

const TITLE_MAX = 120;
const STATEMENT_MAX = 1000;
const WORK_TITLE_MAX = 150;
const DESCRIPTION_MAX = 300;
const IMAGE_MAX_MB = 20;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/tiff'];

// One illustration: its texts (saved with «Guardar» or the bottom button),
// order within the obra, image, obra it belongs to, removal.
function WorkRow({ work, index, total, pieces, busy, onBehalf, onSave, onDraft, onReplace, onOrder, onMoveTo, onDelete, progress }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(work.title_work || '');
  const [description, setDescription] = useState(work.description_work || '');
  useEffect(() => { setTitle(work.title_work || ''); }, [work.title_work]);
  useEffect(() => { setDescription(work.description_work || ''); }, [work.description_work]);
  const fileRef = useRef(null);
  const changed = title.trim() !== (work.title_work || '') || description.trim() !== (work.description_work || '');
  const draft = (next) => onDraft(work.id_work, { title, description, ...next });
  const others = pieces.filter((p) => p.id_piece !== work.piece_id);

  return (
    <li className="my-work">
      <div className="my-work__image">
        <img src={workImageUrl(work.image)} alt={workTitle(work, t, 'es')} />
        {progress != null && (
          <div className="my-work__progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <span>{progress < 100 ? `${progress}%` : t('hscroll.editor.processingImage', 'Procesando…')}</span>
          </div>
        )}
      </div>
      <div className="my-work__body">
        {workSize(work, t) && (
          <div className="my-work__top">
            <span className="my-work__size">{workSize(work, t)}</span>
          </div>
        )}
        <form className="my-work__texts" onSubmit={(e) => { e.preventDefault(); if (changed) onSave(work, { title, description }); }}>
          <label htmlFor={`work-title-${work.id_work}`}>{t('gallery.mine.workTitle', 'Título')}</label>
          <input
            id={`work-title-${work.id_work}`}
            type="text"
            value={title}
            maxLength={WORK_TITLE_MAX}
            placeholder={t('gallery.untitled', 'Sin título')}
            onChange={(e) => { setTitle(e.target.value); draft({ title: e.target.value }); }}
          />
          <label htmlFor={`work-description-${work.id_work}`}>{t('gallery.mine.workDescription', 'Descripción')}</label>
          <textarea
            id={`work-description-${work.id_work}`}
            rows={3}
            value={description}
            maxLength={DESCRIPTION_MAX}
            onChange={(e) => { setDescription(e.target.value); draft({ description: e.target.value }); }}
          />
          <div className="my-work__texts-foot">
            <span className="gallery-form__hint">{description.length}/{DESCRIPTION_MAX}</span>
            <button type="submit" className="gallery-btn gallery-btn--small" disabled={!changed || busy}>
              <Save size={15} aria-hidden="true" /> {t('common.buttons.save', 'Guardar')}
            </button>
          </div>
        </form>
        <div className="my-work__actions">
          <button type="button" className="gallery-icon-btn" onClick={() => onOrder(index, -1)} disabled={index === 0 || busy} aria-label={t('gallery.mine.moveUp', 'Subir')} title={t('gallery.mine.moveUp', 'Subir')}><ArrowUp size={16} /></button>
          <button type="button" className="gallery-icon-btn" onClick={() => onOrder(index, 1)} disabled={index === total - 1 || busy} aria-label={t('gallery.mine.moveDown', 'Bajar')} title={t('gallery.mine.moveDown', 'Bajar')}><ArrowDown size={16} /></button>
          <button type="button" className="gallery-btn gallery-btn--small" onClick={() => fileRef.current?.click()} disabled={busy}>
            <RefreshCw size={15} aria-hidden="true" /> {t('gallery.mine.replace', 'Cambiar imagen')}
          </button>
          <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} className="gallery-sr" tabIndex={-1}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onReplace(work, f); }} />
          {others.length > 0 && (
            <label className="my-work__move">
              <span className="gallery-sr">{t('gallery.mine.moveTo', 'Mover a otra obra')}</span>
              <select value="" disabled={busy} onChange={(e) => { if (e.target.value) onMoveTo(work, Number(e.target.value)); }}>
                <option value="">{t('gallery.mine.moveTo', 'Mover a otra obra')}…</option>
                {others.map((p) => <option key={p.id_piece} value={p.id_piece}>{pieceTitle(p, t, 'es')}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="gallery-btn gallery-btn--small gallery-btn--danger" onClick={() => onDelete(work)} disabled={busy}>
            <Trash2 size={15} aria-hidden="true" /> {t('gallery.mine.delete', 'Quitar')}
          </button>
        </div>
      </div>
    </li>
  );
}

// An obra's upload box: a title and a description (optional), then the image.
function NewWorkBox({ piece, busy, progress, onBehalf, onUpload }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const fileRef = useRef(null);
  const id = `new-work-${piece.id_piece}`;
  const pick = async (file) => {
    if (await onUpload(piece, file, { title: title.trim(), description: description.trim() })) {
      setTitle('');
      setDescription('');
    }
  };
  return (
    <div className="my-work-new">
      <div className="gallery-form__field">
        <label htmlFor={`${id}-title`}>{t('gallery.mine.newTitle', 'Título de la nueva ilustración (opcional)')}</label>
        <input id={`${id}-title`} type="text" value={title} maxLength={WORK_TITLE_MAX}
          placeholder={t('gallery.untitled', 'Sin título')} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="gallery-form__field">
        <label htmlFor={`${id}-description`}>{t('gallery.mine.newDescription', 'Descripción (opcional)')}</label>
        <textarea id={`${id}-description`} rows={2} value={description} maxLength={DESCRIPTION_MAX}
          onChange={(e) => setDescription(e.target.value)} />
        <p className="gallery-form__hint">{description.length}/{DESCRIPTION_MAX}</p>
      </div>
      <button type="button" className="gallery-btn gallery-btn--primary" onClick={() => fileRef.current?.click()} disabled={busy}>
        {progress != null
          ? <><Upload size={16} aria-hidden="true" /> {progress < 100 ? `${progress}%` : t('hscroll.editor.processingImage', 'Procesando…')}</>
          : <><ImagePlus size={16} aria-hidden="true" /> {t('gallery.mine.add', 'Subir una ilustración')}</>}
      </button>
      <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} className="gallery-sr" tabIndex={-1}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f); }} />
      <p className="gallery-form__hint">{t('gallery.mine.fileHint', { max: IMAGE_MAX_MB, defaultValue: 'JPG, PNG, WebP, AVIF, GIF o TIFF, hasta {{max}} MB. Se guarda optimizada en formato WebP (hasta 4096 px de lado: se ve nítida a pantalla completa).' })}</p>
      <p className="gallery-form__hint">
        {t('gallery.mine.reviewNote2', 'La exposición entera pasa por la revisión de todos los super admins antes de verse en la galería.')}
      </p>
    </div>
  );
}

// Its review (back-end utils/review.js): not sent yet, in review (who has
// approved it), published, or sent back (why) — and «Enviar a revisión».
function ReviewPanel({ data, busy, president, onSubmit }) {
  const { t } = useTranslation();
  const status = data.review_status || 'approved';
  const hasWorks = (data.pieces || []).some((p) => p.works.length > 0);
  const state = data.review_state;
  return (
    <section className={`review-panel review-panel--${status}`} aria-label={t('gallery.review.label', 'Revisión de la exposición')}>
      <div className="review-panel__text">
        <strong>
          {status === 'draft' ? t('gallery.review.draft', 'Sin enviar a revisión')
            : status === 'pending' ? t('gallery.review.pending', 'En revisión')
            : status === 'rejected' ? t('gallery.review.rejected', 'Devuelta')
            : t('gallery.review.approved', 'Publicada')}
        </strong>
        <p>
          {status === 'draft' ? t('gallery.review.draftHint', 'Cuando esté lista, envíala a revisión: se verá en la Galería cuando la aprueben todos los super admins.')
            : status === 'pending' ? t('review.progress', { count: state?.count || 0, total: state?.total || 0, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })
            : status === 'rejected' ? t('gallery.review.rejectedHint', { reason: data.rejection_reason || t('contests.review.noReason', 'sin motivo'), defaultValue: 'Motivo: {{reason}}. Cámbiala y envíala de nuevo a revisión.' })
            : president ? t('gallery.review.approvedPresident2', 'Como presidencia, tus cambios se publican directamente; si quieres que los vean antes los demás super admins, pide su revisión.')
            : t('gallery.review.approvedHint', 'Si cambias algo (una ilustración, un título, el orden), vuelve a revisión y deja de verse hasta que la aprueben de nuevo todos los super admins.')}
        </p>
        {status === 'pending' && (
          <p>{t('gallery.review.pendingHint', 'Si cambias algo, se borran las aprobaciones que ya tiene: tendrán que aprobarla de nuevo.')}</p>
        )}
      </div>
      <div className="review-panel__actions">
        {/* The president chooses: publish it, or have the other super admins
            review it first — also a published one, to have changes checked. */}
        {president && status !== 'pending' && (
          <button
            type="button"
            className="gallery-btn"
            onClick={() => onSubmit({ askReview: true })}
            disabled={busy || !hasWorks}
            title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}
          >
            <Send size={16} aria-hidden="true" />
            {status === 'approved' ? t('gallery.review.askReview', 'Pedir la revisión de los demás') : t('gallery.review.submit', 'Enviar a revisión')}
          </button>
        )}
        {(status === 'draft' || status === 'rejected') && (
          <button
            type="button"
            className="gallery-btn gallery-btn--primary"
            onClick={() => onSubmit()}
            disabled={busy || !hasWorks}
            title={hasWorks ? undefined : t('gallery.prepared.needWorks', 'Sube al menos una ilustración antes de enviarla')}
          >
            <Send size={16} aria-hidden="true" />
            {president ? t('gallery.review.publish', 'Publicarla')
              : status === 'rejected' ? t('gallery.review.resubmit', 'Enviar de nuevo a revisión')
              : t('gallery.review.submit', 'Enviar a revisión')}
          </button>
        )}
      </div>
    </section>
  );
}

// A gallery the magazine prepares (on behalf): whether everyone sees it, and
// whether its artist has been asked to accept it.
function PreparedPanel({ data, name, busy, onPublish, onOffer, onPreview }) {
  const { t } = useTranslation();
  const inv = data.invitation || {};
  const hasWorks = (data.pieces || []).some((p) => p.works.length > 0);
  const offeredAt = data.offered_at ? localDate(data.offered_at, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <section className="prepared-panel" aria-label={t('gallery.prepared.label', 'Estado de la galería')}>
      <div className={`prepared-panel__row ${data.published ? 'is-published' : 'is-hidden'}`}>
        <div className="prepared-panel__text">
          <strong>
            {data.published ? <Globe size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
            {data.published ? t('gallery.prepared.published', 'Publicada: la ve todo el mundo') : t('gallery.prepared.hidden', 'Oculta: solo la veis las super admins')}
          </strong>
          <p>
            {!data.published
              ? t('gallery.prepared.hiddenHint', 'Publícala cuando quieras, antes o después de que la acepte.')
              : hasWorks
                ? t('gallery.prepared.publishedHint', { name, defaultValue: 'Aparece en la Galería con el nombre de {{name}}, aunque aún no la haya aceptado.' })
                : t('gallery.prepared.publishedEmpty', 'Aparecerá en la Galería en cuanto tenga al menos una ilustración.')}
          </p>
        </div>
        <button type="button" className="gallery-btn" onClick={() => onPublish(!data.published)} disabled={busy}>
          {data.published
            ? <><EyeOff size={16} aria-hidden="true" /> {t('gallery.prepared.hide', 'Ocultar')}</>
            : <><Globe size={16} aria-hidden="true" /> {t('gallery.prepared.publish', 'Publicar')}</>}
        </button>
      </div>
      <div className={`prepared-panel__row ${offeredAt ? 'is-offered' : ''}`}>
        <div className="prepared-panel__text">
          <strong>
            <Mail size={16} aria-hidden="true" />
            {offeredAt
              ? t('gallery.prepared.offered', { date: offeredAt, defaultValue: 'Invitación enviada: {{date}}' })
              : t('gallery.prepared.notOffered', { name, defaultValue: '{{name}} aún no ha recibido la invitación' })}
          </strong>
          <p>
            {!offeredAt
              ? t('gallery.prepared.notOfferedHint', { email: inv.email_user, defaultValue: 'Cuando esté lista, envíale la invitación a {{email}}: solo tendrá que aceptarla.' })
              : inv.email_sent_at
                ? t('gallery.prepared.offeredHint', { email: inv.email_user, defaultValue: 'Le escribimos a {{email}}. La verá al entrar en la revista con ese email; cuando la acepte, pasará a gestionarla. Si la rechaza, se borrará con sus obras.' })
                : t('gallery.prepared.emailFailed', { email: inv.email_user, defaultValue: 'El email a {{email}} no se pudo enviar: la verá igualmente al entrar en la revista con ese email.' })}
          </p>
        </div>
        <button
          type="button"
          className="gallery-btn gallery-btn--primary"
          onClick={onOffer}
          disabled={busy || !hasWorks}
          title={hasWorks ? undefined : t('gallery.prepared.needWorks', 'Sube al menos una ilustración antes de enviarla')}
        >
          <Send size={16} aria-hidden="true" />
          {offeredAt ? t('gallery.prepared.resend', 'Reenviar la invitación') : t('gallery.prepared.offer', 'Enviar la invitación')}
        </button>
      </div>
      {hasWorks && (
        <button type="button" className="gallery-btn prepared-panel__preview" onClick={onPreview}>
          <Eye size={16} aria-hidden="true" /> {t('gallery.prepared.preview', 'Ver cómo queda')}
        </button>
      )}
    </section>
  );
}

function MyGallery() {
  const { t } = useTranslation();
  const { galleryView, navigateToGallery, navigateToExhibition, navigateToAdmin, navigateToAuthorEditor, showSuccess, showError, showInfo } = useUI();
  const { currentUser, isSuperAdmin, isPresident } = useAuth();
  const { isArtist, feed, markReviewsSeen, openInviteModal } = useGallery();
  const chat = useChat();
  // A super admin preparing the gallery of someone invited (on their behalf).
  const forUser = galleryView.forUser || null;
  const base = forUser ? `/gallery/for/${forUser.id_user}` : '/gallery/mine';
  const allowed = forUser ? isSuperAdmin : isArtist;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  // The artist's gallery is being prepared by the magazine ('gallery_preparing')
  // or was sent to them to accept ('gallery_offered').
  const [blockedCode, setBlockedCode] = useState(null);
  const [title, setTitle] = useState('');
  const [statement, setStatement] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState({}); // { [id_work | 'new-<id_piece>']: 0–100 }
  const [newPieceTitle, setNewPieceTitle] = useState('');
  // The language its texts are written in: ES = this editor; EN / EU = their
  // versions (GalleryTranslations, 2026-12-28).
  const [editLang, setEditLang] = useState('es');
  // Titles / descriptions typed but not saved: { [id]: … }.
  const pieceDrafts = useRef({});
  const workDrafts = useRef({});
  const auth = useCallback(() => ({ headers: { 'x-user-id': currentUser?.id_user } }), [currentUser?.id_user]);

  // texts: also take the exhibition's title and text (on loading and saving
  // them) — not after an obra or an illustration changes, which would drop
  // what's being typed.
  const apply = useCallback((d, { texts = false } = {}) => {
    setData(d);
    if (texts) {
      setTitle(d?.title || '');
      setStatement(d?.statement || '');
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!allowed) return;
    setLoadError(null);
    setBlockedCode(null);
    axiosInstance.get(base, auth())
      .then((res) => apply(res.data?.data, { texts: true }))
      .catch((err) => {
        // e.g. on behalf: «… ya gestiona su galería» (they accepted it); the
        // artist: their gallery is still the magazine's.
        const code = err.response?.data?.code;
        if (code === 'gallery_offered' || code === 'gallery_preparing') setBlockedCode(code);
        setLoadError(err.response?.data?.error || t('gallery.mine.loadError', 'No se pudo cargar tu exposición'));
      });
  }, [allowed, base, auth, apply, t]);

  // Opening «Mi galería» = having seen the reviews.
  useEffect(() => { if (!forUser && feed.reviews.length) markReviewsSeen(); }, [forUser, feed.reviews.length, markReviewsSeen]);

  const run = async (request, { quiet = false } = {}) => {
    setBusy(true);
    try {
      const res = await request();
      apply(res.data?.data);
      if (!quiet && res.data?.success) showSuccess(res.data.success);
      return true;
    } catch (err) {
      showError(err.response?.data?.error || t('gallery.mine.error', 'No se pudo guardar'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pieces = data?.pieces || [];
  const works = pieces.flatMap((p) => p.works);

  // «Guardar la exposición»: the texts, and the obra titles and illustration
  // titles / descriptions typed but not saved.
  const saveAll = async (e) => {
    e.preventDefault();
    const piecesToSave = pieces.filter((p) => {
      const d = pieceDrafts.current[p.id_piece];
      return d != null && d.trim() !== (p.title_piece || '');
    });
    const worksToSave = works.filter((w) => {
      const d = workDrafts.current[w.id_work];
      return d && (d.title.trim() !== (w.title_work || '') || d.description.trim() !== (w.description_work || ''));
    });
    setBusy(true);
    try {
      let res = await axiosInstance.patch(base, { title, statement }, auth());
      apply(res.data?.data, { texts: true });
      for (const p of piecesToSave) {
        res = await axiosInstance.patch(`${base}/pieces/${p.id_piece}`, { title: pieceDrafts.current[p.id_piece] }, auth());
        apply(res.data?.data);
      }
      for (const w of worksToSave) {
        res = await axiosInstance.patch(`${base}/works/${w.id_work}`, workDrafts.current[w.id_work], auth());
        apply(res.data?.data);
      }
      if (res.data?.success) showSuccess(res.data.success);
    } catch (err) {
      showError(err.response?.data?.error || t('gallery.mine.error', 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  };

  const checkFile = (file) => {
    if (!IMAGE_TYPES.includes(file.type)) {
      showError(t('gallery.mine.badType', 'Formato de imagen no admitido: usa JPG, PNG, WebP, AVIF, GIF o TIFF'));
      return false;
    }
    if (file.size > IMAGE_MAX_MB * 1024 * 1024) {
      showError(t('gallery.mine.tooBig', { max: IMAGE_MAX_MB, defaultValue: 'La imagen es demasiado grande (máximo {{max}} MB)' }));
      return false;
    }
    return true;
  };

  const sendImage = async (key, url, method, file, fields) => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    form.append('image', file);
    setUploads((u) => ({ ...u, [key]: 0 }));
    const ok = await run(() => axiosInstance({
      url, method, data: form,
      headers: { ...auth().headers, 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => { if (e.total) setUploads((u) => ({ ...u, [key]: Math.round((e.loaded / e.total) * 100) })); }
    }));
    setUploads((u) => { const n = { ...u }; delete n[key]; return n; });
    return ok;
  };

  // --- obras ---
  const addPiece = async () => {
    if (await run(() => axiosInstance.post(`${base}/pieces`, { title: newPieceTitle.trim() }, auth()))) setNewPieceTitle('');
  };
  const savePieceTitle = (piece, value) => run(() => axiosInstance.patch(`${base}/pieces/${piece.id_piece}`, { title: value }, auth()));
  const removePiece = (piece) => {
    if (!window.confirm(t('gallery.mine.confirmDeletePiece', { title: pieceTitle(piece, t, 'es'), count: piece.works.length, defaultValue: '¿Quitar la obra «{{title}}» y sus {{count}} ilustraciones? No se puede deshacer.' }))) return;
    run(() => axiosInstance.delete(`${base}/pieces/${piece.id_piece}`, auth()));
  };
  const orderPieces = (index, d) => {
    const ids = pieces.map((p) => p.id_piece);
    [ids[index], ids[index + d]] = [ids[index + d], ids[index]];
    run(() => axiosInstance.patch(`${base}/pieces/order`, { ids }, auth()), { quiet: true });
  };

  // --- illustrations ---
  const addWork = async (piece, file, fields) => {
    if (!checkFile(file)) return false;
    return sendImage(`new-${piece.id_piece}`, `${base}/works`, 'post', file, { piece_id: piece.id_piece, ...fields });
  };
  const replace = (work, file) => { if (checkFile(file)) sendImage(work.id_work, `${base}/works/${work.id_work}`, 'patch', file, {}); };
  const saveWork = (work, texts) => run(() => axiosInstance.patch(`${base}/works/${work.id_work}`, texts, auth()));
  const moveTo = (work, pieceId) => run(() => axiosInstance.patch(`${base}/works/${work.id_work}`, { piece_id: pieceId }, auth()));
  const removeWork = (work) => {
    if (!window.confirm(t('gallery.mine.confirmDelete', { title: workTitle(work, t, 'es'), defaultValue: '¿Quitar «{{title}}» de tu exposición? No se puede deshacer.' }))) return;
    run(() => axiosInstance.delete(`${base}/works/${work.id_work}`, auth()));
  };
  const orderWorks = (piece, index, d) => {
    const ids = piece.works.map((w) => w.id_work);
    [ids[index], ids[index + d]] = [ids[index + d], ids[index]];
    run(() => axiosInstance.patch(`${base}/pieces/${piece.id_piece}/order`, { ids }, auth()), { quiet: true });
  };

  // ES tab: «Traducir al castellano desde …» fills the empty originals from
  // that version and saves them.
  const translateIntoSpanish = async (source, _target, onProgress) => {
    try {
      const d = await translateGalleryIntoSpanish({ data, source, base, auth, onProgress });
      if (!d) {
        showInfo(t('mt.nothing', { lang: LANG_NAMES.es, defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
        return;
      }
      apply(d, { texts: true });
      showSuccess(t('gallery.tr.intoSpanishDone', 'Traducción al castellano guardada: léela y corrígela si hace falta.'));
    } catch (err) {
      showError(err.response?.data?.error || err.message || t('mt.error', 'No se pudo traducir'));
    }
  };

  // Seen by everyone: approved by every super admin and not hidden.
  const hasPublished = !forUser && data?.review_status === 'approved' && data?.published;
  // To the review: every super admin approves the whole exhibition (the
  // president publishes it).
  // askReview: the president has the other super admins review it first.
  const submitReview = ({ askReview = false } = {}) => run(() => axiosInstance.post(`${base}/submit`, askReview ? { review: true } : {}, auth()));

  // On behalf: show or hide it, and send it to the artist when it's ready.
  const publish = (published) => {
    if (published && !window.confirm(t('gallery.prepared.confirmPublish', { name: forUser?.name_user, defaultValue: 'Se verá en la Galería con el nombre de {{name}}, aunque aún no la haya aceptado. ¿La publicas?' }))) return;
    run(() => axiosInstance.post(`${base}/publish`, { published }, auth()));
  };
  const sendOffer = () => {
    const email = data?.invitation?.email_user || '';
    if (!window.confirm(t('gallery.prepared.confirmOffer', { name: forUser?.name_user, email, defaultValue: 'Enviaremos a {{name}} ({{email}}) la invitación para que acepte su galería. ¿La envías?' }))) return;
    run(() => axiosInstance.post(`${base}/offer`, {}, auth()));
  };
  const artistName = forUser?.name_user || data?.artist?.name_user || '';
  // null: no limit (super admins).
  const piecesMax = data?.pieces_max ?? null;
  const worksMax = data?.piece_works_max ?? null;
  const unlimited = piecesMax === null;

  if (!allowed) {
    return (
      <div className="gallery-page">
        <button type="button" className="gallery-back" onClick={navigateToGallery}><ArrowLeft size={18} /> {t('gallery.back', 'Volver a la galería')}</button>
        <p className="gallery-page__empty">{t('gallery.mine.notArtist', 'Esta parte es para las y los artistas de la galería.')}</p>
      </div>
    );
  }

  return (
    <div className="gallery-page my-gallery">
      {forUser ? (
        <button type="button" className="gallery-back" onClick={() => navigateToAdmin('gallery')}>
          <ArrowLeft size={18} aria-hidden="true" /> {t('gallery.forUser.back', 'Volver a Admin › Galería')}
        </button>
      ) : (
        <button type="button" className="gallery-back" onClick={navigateToGallery}>
          <ArrowLeft size={18} aria-hidden="true" /> {t('gallery.back', 'Volver a la galería')}
        </button>
      )}
      <header className="gallery-page__header">
        <div>
          <h1>{forUser ? t('gallery.forUser.title', { name: artistName, defaultValue: 'Galería de {{name}}' }) : t('gallery.mine.title', 'Mi galería')}</h1>
          <p className="gallery-page__subtitle">
            {forUser
              ? t('gallery.forUser.subtitle2', 'La editas en su nombre: un título, un texto breve y sus obras, cada una con sus ilustraciones. Sin límites; pasa por la revisión de todos los super admins.')
              : unlimited && data
                ? t('gallery.mine.subtitleUnlimited', 'Tu exposición en la Galería: un título, un texto breve y tus obras, cada una con sus ilustraciones. Como super admin, sin límite de obras ni de ilustraciones.')
                : t('gallery.mine.subtitle', 'Tu exposición en la Galería: un título, un texto breve y hasta cinco obras, cada una con hasta diez ilustraciones.')}
          </p>
        </div>
        {!forUser && (
          <div className="gallery-page__actions">
            {hasPublished && (
              <button type="button" className="gallery-btn" onClick={() => navigateToExhibition(data.id_exhibition)}>
                <Eye size={18} aria-hidden="true" /> {t('gallery.mine.view', 'Ver mi exposición')}
              </button>
            )}
            <button type="button" className="gallery-btn" onClick={() => chat?.openChats()}>
              <MessagesSquare size={18} aria-hidden="true" /> {t('chat.title', 'Mis charlas')}
              {chat?.unreadTotal > 0 && <span className="gallery-badge">{chat.unreadTotal}</span>}
            </button>
            {/* Their profile in Autoras/es (artists can have one too); back here when done. */}
            <button type="button" className="gallery-btn" onClick={() => navigateToAuthorEditor({ from: 'myGallery' })}>
              <User size={18} aria-hidden="true" /> {t('gallery.mine.profile', 'Mi perfil de autor/a')}
            </button>
          </div>
        )}
      </header>

      {forUser && data && (
        <p className="my-gallery__behalf" role="note">
          {data.prepared
            ? t('gallery.forUser.notice2', { name: artistName, defaultValue: 'La gestionáis las super admins hasta que {{name}} la acepte: entonces pasa a gestionarla. Si la rechaza, se borra con sus obras.' })
            : t('gallery.forUser.noticeOwn', { name: artistName, defaultValue: 'Es la galería de {{name}}: la editas en su nombre, como un artículo. Tus cambios pasan por la revisión de todos los super admins.' })}
        </p>
      )}
      {data && <ReviewPanel data={data} busy={busy} president={isPresident} onSubmit={submitReview} />}
      {forUser && data?.prepared && (
        <PreparedPanel
          data={data}
          name={artistName}
          busy={busy}
          onPublish={publish}
          onOffer={sendOffer}
          onPreview={() => navigateToExhibition(data.id_exhibition)}
        />
      )}

      {!data ? (
        <div className="gallery-page__empty">
          <p>{loadError || t('common.states.loading', 'Cargando…')}</p>
          {blockedCode === 'gallery_offered' && (
            <button type="button" className="gallery-btn gallery-btn--primary" onClick={openInviteModal}>
              <Mail size={16} aria-hidden="true" /> {t('gallery.mine.seeInvitation', 'Ver la invitación')}
            </button>
          )}
        </div>
      ) : editLang !== 'es' ? (
        <GalleryTranslations data={data} lang={editLang} onLangChange={setEditLang} base={base} auth={auth}
          onApply={(d) => apply(d, { texts: true })} />
      ) : (
        <>
          <TranslateBar value="es" onChange={setEditLang} filled={galleryLangsFilled(data)} onTranslate={translateIntoSpanish} idPrefix="gallery-tr" />
          <form id="exhibition-form" className="gallery-form" onSubmit={saveAll}>
            <div className="gallery-form__field">
              <label htmlFor="exhibition-title">{t('gallery.mine.exhibitionTitle', 'Título de la exposición')}</label>
              <input id="exhibition-title" type="text" value={title} maxLength={TITLE_MAX}
                placeholder={forUser ? artistName : currentUser?.name_user} onChange={(e) => setTitle(e.target.value)} />
              <p className="gallery-form__hint">
                {forUser
                  ? t('gallery.forUser.titleHint', { name: artistName, defaultValue: 'Si lo dejas vacío, se llamará como la o el artista: {{name}}.' })
                  : t('gallery.mine.exhibitionTitleHint', 'Si lo dejas vacío, se llamará como tú.')}
              </p>
            </div>
            <div className="gallery-form__field">
              <label htmlFor="exhibition-statement">{t('gallery.mine.statement', 'Texto de presentación')}</label>
              <textarea id="exhibition-statement" rows={5} value={statement} maxLength={STATEMENT_MAX}
                onChange={(e) => setStatement(e.target.value)} />
              <p className="gallery-form__hint">{statement.length}/{STATEMENT_MAX}</p>
            </div>
          </form>

          {unlimited || pieces.length < piecesMax ? (
            <div className="my-piece-new">
              <div className="gallery-form__field">
                <label htmlFor="new-piece-title">{t('gallery.mine.newPieceTitle', 'Título de la nueva obra (opcional)')}</label>
                <input id="new-piece-title" type="text" value={newPieceTitle} maxLength={WORK_TITLE_MAX}
                  placeholder={t('gallery.untitled', 'Sin título')} onChange={(e) => setNewPieceTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPiece(); } }} />
              </div>
              <button type="button" className="gallery-btn gallery-btn--primary" onClick={addPiece} disabled={busy}>
                <FolderPlus size={16} aria-hidden="true" /> {t('gallery.mine.addPiece', 'Crear la obra')}
              </button>
              <p className="gallery-form__hint">
                {unlimited
                  ? t('gallery.mine.pieceHintUnlimited', 'Cada obra reúne sus ilustraciones: un título y una descripción cada una.')
                  : t('gallery.mine.pieceHint', { max: worksMax, defaultValue: 'Cada obra reúne hasta {{max}} ilustraciones, con un título y una descripción cada una.' })}
              </p>
            </div>
          ) : (
            <p className="my-piece-new my-piece-new--full">{t('gallery.mine.full', { max: piecesMax, defaultValue: 'Tu exposición ya tiene {{max}} obras: quita una para crear otra.' })}</p>
          )}

          <section className="my-works">
            {pieces.length > 0 && <h2>{t('gallery.mine.works', 'Obras')}</h2>}
            <ol className="my-pieces">
              {pieces.map((piece, pi) => (
                <PieceCard
                  key={piece.id_piece}
                  piece={piece}
                  index={pi}
                  total={pieces.length}
                  pieces={pieces}
                  busy={busy}
                  onBehalf={!!forUser}
                  worksMax={worksMax}
                  uploads={uploads}
                  onSaveTitle={savePieceTitle}
                  onDraftTitle={(id, value) => { pieceDrafts.current[id] = value; }}
                  onOrder={orderPieces}
                  onRemove={removePiece}
                  workHandlers={{
                    onSave: saveWork,
                    onDraft: (id, texts) => { workDrafts.current[id] = texts; },
                    onReplace: replace,
                    onOrder: (index, d) => orderWorks(piece, index, d),
                    onMoveTo: moveTo,
                    onDelete: removeWork
                  }}
                  onUpload={addWork}
                />
              ))}
            </ol>
            <button type="submit" form="exhibition-form" className="gallery-btn gallery-btn--primary my-works__save" disabled={busy}>
              <Save size={16} aria-hidden="true" /> {t('gallery.mine.saveText', 'Guardar la exposición')}
            </button>
            <p className="my-works__count">
              {unlimited
                ? t('gallery.mine.countUnlimited', { pieces: pieces.length, works: works.length, defaultValue: 'Obras: {{pieces}} · Ilustraciones: {{works}}' })
                : t('gallery.mine.count', { pieces: pieces.length, max: piecesMax, works: works.length, defaultValue: 'Obras: {{pieces}} de {{max}} · Ilustraciones: {{works}}' })}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

// An obra: its title, its place, its illustrations and their upload box.
function PieceCard({ piece, index, total, pieces, busy, onBehalf, worksMax, uploads, onSaveTitle, onDraftTitle, onOrder, onRemove, workHandlers, onUpload }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(piece.title_piece || '');
  useEffect(() => { setTitle(piece.title_piece || ''); }, [piece.title_piece]);
  const changed = title.trim() !== (piece.title_piece || '');
  const full = worksMax !== null && piece.works.length >= worksMax;

  return (
    <li className="my-piece">
      <div className="my-piece__head">
        <span className="my-piece__number">{t('gallery.mine.pieceNumber', { n: index + 1, defaultValue: 'Obra {{n}}' })}</span>
        <div className="my-piece__head-actions">
          <button type="button" className="gallery-icon-btn" onClick={() => onOrder(index, -1)} disabled={index === 0 || busy} aria-label={t('gallery.mine.pieceUp', 'Subir la obra')} title={t('gallery.mine.pieceUp', 'Subir la obra')}><ArrowUp size={16} /></button>
          <button type="button" className="gallery-icon-btn" onClick={() => onOrder(index, 1)} disabled={index === total - 1 || busy} aria-label={t('gallery.mine.pieceDown', 'Bajar la obra')} title={t('gallery.mine.pieceDown', 'Bajar la obra')}><ArrowDown size={16} /></button>
          <button type="button" className="gallery-btn gallery-btn--small gallery-btn--danger" onClick={() => onRemove(piece)} disabled={busy}>
            <Trash2 size={15} aria-hidden="true" /> {t('gallery.mine.deletePiece', 'Quitar la obra')}
          </button>
        </div>
      </div>
      <form className="my-piece__title" onSubmit={(e) => { e.preventDefault(); if (changed) onSaveTitle(piece, title); }}>
        <label htmlFor={`piece-title-${piece.id_piece}`}>{t('gallery.mine.pieceTitle', 'Título de la obra')}</label>
        <div className="my-work__title-row">
          <input
            id={`piece-title-${piece.id_piece}`}
            type="text"
            value={title}
            maxLength={WORK_TITLE_MAX}
            placeholder={t('gallery.untitled', 'Sin título')}
            onChange={(e) => { setTitle(e.target.value); onDraftTitle(piece.id_piece, e.target.value); }}
          />
          <button type="submit" className="gallery-btn gallery-btn--small" disabled={!changed || busy}>
            <Save size={15} aria-hidden="true" /> {t('common.buttons.save', 'Guardar')}
          </button>
        </div>
      </form>

      {piece.works.length > 0 && (
        <ul className="my-works__list">
          {piece.works.map((w, i) => (
            <WorkRow key={w.id_work} work={w} index={i} total={piece.works.length} pieces={pieces} busy={busy}
              onBehalf={onBehalf} progress={uploads[w.id_work]} {...workHandlers} />
          ))}
        </ul>
      )}

      {full
        ? <p className="my-work-new--full">{t('gallery.mine.pieceFull', { max: worksMax, defaultValue: 'Esta obra ya tiene {{max}} ilustraciones: quita una para subir otra.' })}</p>
        : <NewWorkBox piece={piece} busy={busy} progress={uploads[`new-${piece.id_piece}`]} onBehalf={onBehalf} onUpload={onUpload} />}

      <p className="my-piece__count">
        {worksMax === null
          ? t('gallery.mine.pieceCountUnlimited', { count: piece.works.length, defaultValue: 'Ilustraciones: {{count}}' })
          : t('gallery.mine.pieceCount', { count: piece.works.length, max: worksMax, defaultValue: 'Ilustraciones: {{count}} de {{max}}' })}
      </p>
    </li>
  );
}

export default MyGallery;
