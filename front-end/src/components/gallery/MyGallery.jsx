// front-end/src/components/gallery/MyGallery.jsx
//
// «Mi galería», for visual artists: their exhibition as a dark wall, made of
// the creator's pieces (CineKit.jsx, CreatorCine.css). Its title (none: their
// name) and statement are written in place, and so are the texts of its obras
// (up to 5; "pieces" in the API) and their illustrations (up to 10 in each;
// "works") — GalleryPiece.jsx. Super admins have no limits (pieces_max /
// piece_works_max come back null). ES is the original; EN / EU, its versions,
// are written over the same wall (galleryTexts.js).
// Its review (back-end utils/review.js): the WHOLE exhibition is approved by
// every super admin before it's seen, and any change to it once in review or
// published sends it back to review (the president's go out at once). So:
//   - a draft, or one sent back, saves its texts by itself;
//   - one in review or published saves them with the button — and the first
//     change to its images asks first (they're saved as they're made).
// With galleryView.forUser, a super admin works on someone's gallery on their
// behalf (/gallery/for/:id): one the magazine prepares (who sees it, and the
// invitation to its artist to accept it), or any artist's own.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Eye, EyeOff, Globe, Mail, MessagesSquare, Plus, Save, Send, User, UserCheck, X } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useGallery } from '../../app_context/GalleryContext';
import { useChat } from '../../app_context/ChatContext';
import { LANG_NAMES, ORIGINAL_LANG } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import { textJob, translateJobs } from '../../utils/machineTranslate';
import { Fold, useCurtain } from '../admin/CineKit';
import { Approvals } from '../admin/permissions/AdminKit';
import TranslateBar from '../common/TranslateBar';
import GalleryPiece, { AddWorks, IMAGE_TYPES, PlacedText } from './GalleryPiece';
import { EXHIBITION, changesOf, langsFilled, missingTexts, textIn, textsOf, withText } from './galleryTexts';
import { pieceTitle, workImageUrl, workTitle } from './galleryUtils';
import useBackGuard from '../../hooks/useBackGuard';
import '../admin/ArticleEditorBlocks.css';
import '../admin/CreatorCine.css';
import '../admin/permissions/AdminCine.css';
import '../admin/MyPublications.css';
import './MyGallery.css';

const IMAGE_MAX_MB = 20;
const PAUSE = 1500; // after the last change, a draft's texts are saved
const RETRY = 15000; // …and after a save that failed

const movedTo = (list, from, to) => {
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
};

export default function MyGallery() {
  const { t } = useTranslation();
  const { galleryView, closeTo, navigateToGallery, navigateToExhibition, navigateToAdmin, navigateToAuthorEditor, showSuccess, showError, showInfo } = useUI();
  const { currentUser, isSuperAdmin, isPresident } = useAuth();
  const { isArtist, feed, markReviewsSeen, openInviteModal } = useGallery();
  const chat = useChat();
  const { curtain, lower, raise } = useCurtain();
  const forUser = galleryView.forUser || null;
  const base = forUser ? `/gallery/for/${forUser.id_user}` : '/gallery/mine';
  const allowed = forUser ? isSuperAdmin : isArtist;
  const userId = currentUser?.id_user;

  const [data, setData] = useState(null); // as the server has it
  const [loadError, setLoadError] = useState(null);
  // The artist's gallery is being prepared by the magazine ('gallery_preparing')
  // or was sent to them to accept ('gallery_offered').
  const [blockedCode, setBlockedCode] = useState(null);
  const [typed, setTyped] = useState({}); // galleryTexts.js
  const [lang, setLang] = useState(ORIGINAL_LANG); // the one being written
  const [mtMade, setMtMade] = useState({});
  const [uploads, setUploads] = useState([]); // images on their way up
  const [more, setMore] = useState(null); // the illustration whose «⋯» is open
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // What requests that wait their turn read when it comes.
  const now = useRef({ data: null, typed: {} });
  now.current.typed = typed;
  const take = useCallback((d) => { now.current.data = d; setData(d); }, []);

  const heading = useRef(null);
  const hero = useRef(null);
  const [heroSeen, setHeroSeen] = useState(true);

  const status = data?.review_status || 'approved';
  const savesItself = status === 'draft' || status === 'rejected';
  const pieces = data?.pieces || [];
  const works = pieces.flatMap((p) => p.works);
  const changes = changesOf(data, typed);
  const dirty = changes.length > 0;

  // ---- Loading ----
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!allowed) return;
    axiosInstance.get(base, { headers: { 'x-user-id': userId } })
      .then((res) => {
        take(res.data?.data);
        heading.current?.focus({ preventScroll: true });
      })
      .catch((err) => {
        const code = err.response?.data?.code;
        if (code === 'gallery_offered' || code === 'gallery_preparing') setBlockedCode(code);
        setLoadError(err.response?.data?.error || t('gallery.mine.loadError', 'No se pudo cargar tu exposición'));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, base, userId, take]);
  // Opening «Mi galería» = having seen the reviews.
  useEffect(() => { if (!forUser && feed.reviews.length) markReviewsSeen(); }, [forUser, feed.reviews.length, markReviewsSeen]);
  // Its first illustration is bright behind the title, a trace behind the rest.
  const loaded = !!data;
  useEffect(() => {
    if (!hero.current) return undefined;
    const seen = new IntersectionObserver(([entry]) => setHeroSeen(entry.isIntersecting), { rootMargin: '-25% 0px 0px' });
    seen.observe(hero.current);
    return () => seen.disconnect();
  }, [loaded]);

  // ---- Requests ----
  // One at a time, and images apart, so the rest doesn't wait for them. Each
  // answers with the whole exhibition; while an order is being saved, the one
  // on screen is ahead of the server's. Changes say the state they were made
  // in (`seen`): the server refuses them once the exhibition has been sent or
  // published from somewhere else ('moved_on').
  const lanes = useRef({});
  const ordering = useRef(0);
  const agreed = useRef(false); // see mayTouch
  const movedOn = (err) => err.response?.data?.code === 'moved_on';
  const ask = (lane, request, { order = false, seen = now.current.data.review_status } = {}) => {
    if (order) ordering.current += 1;
    const turn = (lanes.current[lane] || Promise.resolve()).then(async () => {
      try {
        const res = await axiosInstance({ ...request, url: `${base}${request.url || ''}`, params: request.method === 'get' ? undefined : { seen }, headers: { ...request.headers, 'x-user-id': userId } });
        if (order) ordering.current -= 1;
        if (ordering.current === 0) take(res.data.data);
        return res.data;
      } catch (err) {
        if (order) ordering.current -= 1;
        if (movedOn(err)) agreed.current = false;
        throw err;
      }
    });
    lanes.current[lane] = turn.catch(() => {});
    return turn;
  };
  // Something else changed it meanwhile: as it really is.
  const again = () => ask('rest', { method: 'get' }).catch(() => {});
  const sayError = (err) => showError(err.response?.data?.error || t('gallery.mine.error', 'No se pudo guardar'));

  // The first change to an exhibition in review or published is asked: it
  // costs its approvals.
  const mayTouch = () => {
    if (agreed.current) return true;
    const cost = status === 'approved' && !isPresident
      ? t('gallery.review.approvedHint', 'Si cambias algo (una ilustración, un título, el orden), vuelve a revisión y deja de verse hasta que la aprueben de nuevo todos los super admins.')
      : status === 'pending' && data.review_state?.count > 0
        ? t('gallery.review.pendingHint', 'Si cambias algo, se borran las aprobaciones que ya tiene: tendrán que aprobarla de nuevo.')
        : null;
    if (cost && !window.confirm(`${cost}\n\n${t('gallery.mine.goOn', '¿Quieres seguir?')}`)) return false;
    agreed.current = !!cost;
    return true;
  };
  const sayIfBack = (before) => {
    if (before === 'approved' && now.current.data.review_status === 'pending') {
      showInfo(t('review.editor.backInReview', 'Guardado. Vuelve a revisión: se publicará cuando lo aprueben todos los super admins.'));
    }
  };
  // Obras and illustrations: saved as they're changed.
  const touch = async (request, options) => {
    try {
      const answer = await ask('rest', request, options);
      sayIfBack(status);
      return answer;
    } catch (err) {
      sayError(err);
      await again();
      return null;
    }
  };

  // ---- Texts ----
  const saveTexts = async () => {
    setSaving(true);
    const seen = now.current.data.review_status;
    try {
      for (const change of changesOf(now.current.data, now.current.typed)) {
        await ask('rest', { method: 'patch', url: change.path, data: change.body }, { seen });
      }
      setFailed(false);
      return true;
    } catch (err) {
      if (!failed || movedOn(err)) sayError(err);
      if (movedOn(err)) await again();
      setFailed(true);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const saveLatest = useRef(null);
  saveLatest.current = () => { if (dirty && savesItself && !saving) saveTexts(); };
  useEffect(() => {
    if (!dirty || !savesItself || saving) return undefined;
    const timer = setTimeout(() => saveLatest.current(), failed ? RETRY : PAUSE);
    return () => clearTimeout(timer);
  }, [typed, dirty, savesItself, saving, failed]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') saveLatest.current(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  const things = new Map(textsOf(data).map((thing) => [thing.key, thing]));
  const translating = lang !== ORIGINAL_LANG;
  const texts = {
    lang,
    suffix: translating ? ` (${LANG_NAMES[lang]})` : '',
    get: (key, field) => textIn(typed, things.get(key), lang, field),
    original: (key, field) => (translating ? textIn(typed, things.get(key), ORIGINAL_LANG, field) : ''),
    write: (key, field, text) => setTyped((all) => withText(all, key, lang, field, text))
  };
  const filled = langsFilled(data, typed);
  // The translator fills the EMPTY texts: offered while there's one.
  const toTranslate = mtMade[lang] || filled.some((l) => l !== lang && (translating ? l === ORIGINAL_LANG : true) && missingTexts(data, typed, l, lang).length > 0);
  const translate = async (source, target, onProgress) => {
    const missing = missingTexts(data, typed, source, target);
    if (!missing.length) {
      showInfo(t('mt.nothing', { lang: LANG_NAMES[target], defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
      return;
    }
    try {
      const out = await translateJobs(missing.map(({ text }) => textJob(text)), source, target, onProgress);
      setTyped((all) => missing.reduce((next, { key, field, max }, i) => withText(next, key, target, field, out[i].slice(0, max)), all));
      setMtMade((made) => ({ ...made, [target]: true }));
      showSuccess(t('mt.done', { lang: LANG_NAMES[target], defaultValue: 'Traducción hecha ({{lang}}): léela y corrígela antes de publicar.' }));
    } catch (err) {
      showError(err.message || t('mt.error', 'No se pudo traducir'));
    }
  };

  // ---- Obras and illustrations ----
  // Where the focus goes once the page shows the change.
  const focusOn = useRef(null);
  useEffect(() => {
    const ids = focusOn.current;
    if (!ids) return;
    const el = ids.map((id) => document.getElementById(id)).find((x) => x && !x.disabled);
    if (!el) return;
    focusOn.current = null;
    el.focus();
  }, [data]);

  const saveOrder = (next, request, focus) => {
    if (focus) focusOn.current = [focus, focus.replace(/earlier$/, 'later').replace(/up$/, 'down'), focus.replace(/later$/, 'earlier').replace(/down$/, 'up')];
    take(next);
    touch(request, { order: true });
  };
  const orderPieces = (piece, to, focus) => {
    if (!mayTouch()) return;
    const order = movedTo(pieces, pieces.indexOf(piece), to);
    saveOrder({ ...data, pieces: order }, { method: 'patch', url: '/pieces/order', data: { ids: order.map((p) => p.id_piece) } }, focus);
  };
  const orderWorks = (work, to, focus) => {
    if (!mayTouch()) return;
    const piece = pieces.find((p) => p.id_piece === work.piece_id);
    const order = movedTo(piece.works, piece.works.indexOf(work), to);
    saveOrder(
      { ...data, pieces: pieces.map((p) => (p === piece ? { ...p, works: order } : p)) },
      { method: 'patch', url: `/pieces/${piece.id_piece}/order`, data: { ids: order.map((w) => w.id_work) } },
      focus
    );
  };
  const addPiece = async () => {
    if (!mayTouch()) return null;
    const known = new Set(pieces.map((p) => p.id_piece));
    const answer = await touch({ method: 'post', url: '/pieces', data: { title: '' } });
    return answer?.data.pieces.find((p) => !known.has(p.id_piece)) || null;
  };
  // Made, and ready to be named once it's on the page.
  const [justMade, setJustMade] = useState(null);
  const newPiece = async () => setJustMade((await addPiece())?.id_piece || null);
  useEffect(() => {
    const field = justMade && document.getElementById(`piece-${justMade}-title`);
    if (!field) return;
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
    field.focus({ preventScroll: true });
    setJustMade(null);
  }, [justMade, data]);
  const removePiece = (piece) => {
    if (!window.confirm(t('gallery.mine.confirmDeletePiece', { title: pieceTitle(piece, t, 'es'), count: piece.works.length, defaultValue: '¿Quitar la obra «{{title}}» y sus {{count}} ilustraciones? No se puede deshacer.' }))) return;
    if (!mayTouch()) return;
    heading.current?.focus({ preventScroll: true });
    touch({ method: 'delete', url: `/pieces/${piece.id_piece}` });
  };
  const removeWork = (work) => {
    if (!window.confirm(t('gallery.mine.confirmDelete', { title: workTitle(work, t, 'es'), defaultValue: '¿Quitar «{{title}}» de tu exposición? No se puede deshacer.' }))) return;
    if (!mayTouch()) return;
    setMore(null);
    focusOn.current = [`piece-${work.piece_id}-add`];
    touch({ method: 'delete', url: `/works/${work.id_work}` });
  };
  const moveWork = (work, pieceId) => {
    if (!mayTouch()) return;
    setMore(null);
    touch({ method: 'patch', url: `/works/${work.id_work}`, data: { piece_id: pieceId } });
  };

  // Images, one after another.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; };
  }, []);
  const lastUpload = useRef(0);
  const send = async (items, request) => {
    setUploads((all) => [...all, ...items]);
    const before = status;
    let stopped = false;
    for (const item of items) {
      try {
        if (!gone.current && !stopped) {
          const form = new FormData();
          if (item.pieceId) form.append('piece_id', item.pieceId);
          form.append('image', item.file);
          await ask('images', {
            ...request(item), data: form, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000,
            onUploadProgress: (e) => {
              if (!e.total) return;
              const pct = Math.round((e.loaded / e.total) * 100);
              setUploads((all) => all.map((u) => (u.key === item.key ? { ...u, pct } : u)));
            }
          }, { seen: before });
        }
      } catch (err) {
        sayError(err);
        if (movedOn(err)) {
          stopped = true;
          await again();
        }
      }
      setUploads((all) => all.filter((u) => u.key !== item.key));
      URL.revokeObjectURL(item.preview);
    }
    if (!gone.current && !stopped) sayIfBack(before);
  };
  const toUpload = (file, to) => {
    lastUpload.current += 1;
    return { key: `up-${lastUpload.current}`, file, preview: URL.createObjectURL(file), pct: 0, ...to };
  };
  // Those that can be uploaded; the rest is said once.
  const usable = (files) => {
    const good = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= IMAGE_MAX_MB * 1024 * 1024);
    if (files.some((f) => !IMAGE_TYPES.includes(f.type))) {
      showError(t('gallery.mine.badType', 'Formato de imagen no admitido: usa JPG, PNG, WebP, AVIF, GIF o TIFF'));
    } else if (good.length < files.length) {
      showError(t('gallery.mine.tooBig', { max: IMAGE_MAX_MB, defaultValue: 'La imagen es demasiado grande (máximo {{max}} MB)' }));
    }
    return good;
  };
  // With no obra yet, theirs is made with them.
  const addWorks = async (into, files) => {
    let good = usable(files);
    if (!good.length) return;
    const piece = into || await addPiece();
    if (!piece || !mayTouch()) return;
    const room = data.piece_works_max === null ? Infinity
      : data.piece_works_max - piece.works.length - uploads.filter((u) => u.pieceId === piece.id_piece).length;
    if (good.length > room) {
      showInfo(t('gallery.mine.onlyRoom', { count: room, max: data.piece_works_max, defaultValue: 'En cada obra caben {{max}} ilustraciones: de las que has elegido se suben {{count}}.' }));
      good = good.slice(0, room);
    }
    send(good.map((file) => toUpload(file, { pieceId: piece.id_piece })), () => ({ method: 'post', url: '/works' }));
  };
  const replaceImage = (work, file) => {
    const [good] = usable([file]);
    if (!good || !mayTouch()) return;
    setMore(null);
    send([toUpload(good, { workId: work.id_work })], () => ({ method: 'patch', url: `/works/${work.id_work}` }));
  };

  // ---- Its review, and who sees it ----
  const stateName = (d) => (d.review_status === 'draft' ? t('editor.status.draft', 'Borrador')
    : d.review_status === 'pending' ? t('gallery.review.pending', 'En revisión')
    : d.review_status === 'rejected' ? t('gallery.review.rejected', 'Devuelta')
    : d.published ? t('gallery.review.approved', 'Publicada')
    : t('gallery.mine.hidden', 'Oculta'));
  // Texts first, then what's asked — the other way round when the president
  // wants the changes to something published looked at before they're seen.
  const act = async (request) => {
    if (saving) return;
    const before = stateName(data);
    const reviewFirst = request?.data?.review && status === 'approved';
    if (!reviewFirst && !(await saveTexts())) return;
    if (request) {
      setSaving(true);
      try {
        await ask('rest', { method: 'post', ...request });
      } catch (err) {
        sayError(err);
        await again();
        return;
      } finally {
        setSaving(false);
      }
    }
    if (reviewFirst && !(await saveTexts())) return;
    const after = stateName(now.current.data);
    if (after === before) {
      showSuccess(t('project.editor.saved', 'Cambios guardados'));
      return;
    }
    if (after === t('gallery.mine.hidden', 'Oculta')) {
      showSuccess(t('gallery.prepared.hidden', 'Oculta: solo la veis las super admins'));
      return;
    }
    // Moved on: said over black, and seen from the top.
    const said = await lower(after);
    if (!said) showSuccess(after);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    if (said) raise();
  };
  const artistName = forUser?.name_user || data?.artist?.name_user || '';
  const submit = (review) => act({ url: '/submit', data: review ? { review: true } : {} });
  const show = (published) => {
    if (published && !window.confirm(t('gallery.prepared.confirmPublish', { name: artistName, defaultValue: 'Se verá en la Galería con el nombre de {{name}}, aunque aún no la haya aceptado. ¿La publicas?' }))) return;
    act({ url: '/publish', data: { published } });
  };
  const sendOffer = async () => {
    if (!window.confirm(t('gallery.prepared.confirmOffer', { name: artistName, email: data.invitation?.email_user || '', defaultValue: 'Enviaremos a {{name}} ({{email}}) la invitación para que acepte su galería. ¿La envías?' }))) return;
    if (!(await saveTexts())) return;
    const answer = await touch({ method: 'post', url: '/offer', data: {} });
    if (answer?.success) showSuccess(answer.success);
  };

  // ---- Leaving ----
  const mayLeave = async () => {
    if (uploads.length && !window.confirm(t('gallery.mine.confirmLeaveUploads', 'Aún se están subiendo ilustraciones. ¿Salir igualmente?'))) return false;
    const lost = dirty && !(savesItself && await saveTexts());
    if (lost && !window.confirm(t('gallery.mine.confirmLeave', 'Tienes textos sin guardar en tu galería. ¿Salir igualmente?'))) return false;
    return true;
  };
  const leave = async (go) => { if (await mayLeave()) go(); };
  useBackGuard(() => (uploads.length || dirty ? mayLeave : null));
  const back = () => (forUser ? closeTo('admin', () => navigateToAdmin('gallery')) : closeTo('gallery', navigateToGallery));
  const close = (
    <button type="button" className="pub-editor-close" onClick={() => leave(back)} title={t('common.buttons.close')} aria-label={t('common.buttons.close')}>
      <X size={24} aria-hidden="true" />
    </button>
  );

  const pageTitle = forUser ? t('gallery.forUser.title', { name: artistName, defaultValue: 'Galería de {{name}}' }) : t('gallery.mine.title', 'Mi galería');
  if (!allowed || !data) {
    return (
      <div className="article-editor-blocks is-cine my-gallery">
        <div className="editor-container pub-editor">
          <header className="pub-editor-header">
            <div className="cine-name"><h1>{pageTitle}</h1></div>
            <div className="pub-editor-toolbar">{close}</div>
          </header>
          <main className="my-gallery__wait" role="status">
            <p className="cine-note">
              {!allowed ? t('gallery.mine.notArtist', 'Esta parte es para las y los artistas de la galería.')
                : loadError || `${t('common.states.loading', 'Cargando')}…`}
            </p>
            {blockedCode === 'gallery_offered' && (
              <button type="button" className="adm-btn adm-btn--main" onClick={openInviteModal}>
                <Mail size={16} aria-hidden="true" /> {t('gallery.mine.seeInvitation', 'Ver la invitación')}
              </button>
            )}
          </main>
        </div>
      </div>
    );
  }

  const { pieces_max: piecesMax, piece_works_max: worksMax, prepared, invitation } = data;
  const seen = status === 'approved' && data.published;
  const backdrop = workImageUrl(works[0]?.image);
  const offeredAt = data.offered_at ? localDate(data.offered_at, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const busy = saving || uploads.length > 0;
  const needsWorks = works.length ? undefined : t('gallery.prepared.needWorks', 'Sube al menos una ilustración antes de enviarla');

  const publishLabel = t('gallery.prepared.publish', 'Publicar');
  const reviewLabel = status === 'rejected' ? t('gallery.review.resubmit', 'Enviar de nuevo a revisión') : t('gallery.review.submit', 'Enviar a revisión');
  const preview = {
    label: seen ? (forUser ? t('gallery.prepared.seeIt', 'Ver la exposición') : t('gallery.mine.view', 'Ver mi exposición')) : t('gallery.prepared.preview', 'Ver cómo queda'),
    Icon: Eye,
    go: () => leave(() => navigateToExhibition(data.id_exhibition))
  };
  // What comes next. A prepared one is published by making it visible (it goes
  // through the review too).
  const next = savesItself
    ? { label: isPresident ? publishLabel : reviewLabel, Icon: Send, go: () => (prepared ? show(true) : submit()), off: !works.length }
    : dirty
      ? { label: status === 'approved' && !isPresident ? t('editorial.editor.saveAndReview', 'Guardar y volver a revisión') : t('editor.wizard.saveChanges', 'Guardar cambios'), Icon: Save, go: () => act() }
      : prepared && status === 'approved' && !data.published
        ? { label: publishLabel, Icon: Globe, go: () => show(true) }
        : seen ? { ...preview, quiet: true } : null;
  const askReview = isPresident && status !== 'pending' && works.length > 0;
  const canPreview = isSuperAdmin && works.length > 0 && !next?.quiet;

  return (
    <div className="article-editor-blocks is-cine my-gallery">
      <div className={`cine-backdrop ${backdrop && heroSeen ? 'is-strong' : ''}`} aria-hidden="true">
        {backdrop && <div key={backdrop} className="cine-backdrop__img" style={{ backgroundImage: `url("${backdrop}")` }} />}
      </div>
      <div className="editor-container pub-editor">
        <header className="pub-editor-header">
          <div className="cine-name">
            <h1 ref={heading} tabIndex={-1}>{pageTitle}</h1>
            <span className={`pub-state ${seen ? 'pub-state--on' : status === 'rejected' ? 'pub-state--back' : ''}`}>{stateName(data)}</span>
          </div>
          <div className="pub-editor-toolbar">
            {!forUser && (
              <>
                <button type="button" className="pub-btn" onClick={() => chat?.openChats()} title={t('chat.title', 'Mis charlas')}>
                  <MessagesSquare size={18} aria-hidden="true" />
                  <span className="pub-btn__text">{t('chat.title', 'Mis charlas')}</span>
                  {chat?.unreadTotal > 0 && <span className="gallery-badge">{chat.unreadTotal}</span>}
                </button>
                {/* Their profile in Autoras/es (artists can have one too); back here when done. */}
                <button type="button" className="pub-btn" onClick={() => leave(() => navigateToAuthorEditor({ from: 'myGallery' }))} title={t('gallery.mine.profile', 'Mi perfil de autor/a')}>
                  <User size={18} aria-hidden="true" />
                  <span className="pub-btn__text">{t('gallery.mine.profile', 'Mi perfil de autor/a')}</span>
                </button>
              </>
            )}
            {close}
          </div>
        </header>

        <div className="pub-wizard">
          {status === 'pending' && (
            <div className="editor-review-banner" role="status">
              <strong>{t('gallery.review.pending', 'En revisión')}</strong> <Approvals review={data.review_state} />
              <p>{t('gallery.review.pendingHint', 'Si cambias algo, se borran las aprobaciones que ya tiene: tendrán que aprobarla de nuevo.')}</p>
            </div>
          )}
          {status === 'rejected' && (
            <div className="editor-rejection-banner" role="alert">
              <strong>{t('editor.rejection.title')}</strong>
              <p>{data.rejection_reason || t('contests.review.noReason', 'sin motivo')}</p>
            </div>
          )}

          <main className="cine-page">
            <div className="cine-hero" ref={hero}>
              <div className="cine-in">
                <TranslateBar value={lang} onChange={setLang} filled={filled} onTranslate={toTranslate ? translate : undefined} made={!!mtMade[lang]} idPrefix="gallery" />
              </div>
              <div className="cine-band cine-in" style={{ '--i': 1 }}>
                <PlacedText line texts={texts} of={EXHIBITION} kind="exhibition" field="title" id="exhibition-title" className="cine-write--title"
                  label={t('gallery.mine.exhibitionTitle', 'Título de la exposición')} placeholder={artistName} />
                {!translating && !texts.get(EXHIBITION, 'title') && (
                  <p className="cine-note">
                    {forUser
                      ? t('gallery.forUser.titleHint', { name: artistName, defaultValue: 'Si lo dejas vacío, se llamará como la o el artista: {{name}}.' })
                      : t('gallery.mine.exhibitionTitleHint', 'Si lo dejas vacío, se llamará como tú.')}
                  </p>
                )}
              </div>
              <div className="my-gallery__statement cine-in" style={{ '--i': 2.2 }}>
                <PlacedText texts={texts} of={EXHIBITION} kind="exhibition" field="statement" id="exhibition-statement"
                  label={t('gallery.mine.statement', 'Texto de presentación')} placeholder={t('gallery.mine.statementPlaceholder', 'Presenta tu exposición en unas líneas (opcional)')} />
              </div>
            </div>

            <div className="cine-page__rest">
              {forUser && (
                <div className="cine-in" style={{ '--i': 2.8 }}>
                  <p className="cine-note" role="note">
                    {prepared
                      ? t('gallery.forUser.notice2', { name: artistName, defaultValue: 'La gestionáis las super admins hasta que {{name}} la acepte: entonces pasa a gestionarla. Si la rechaza, se borra con sus obras.' })
                      : t('gallery.forUser.noticeOwn', { name: artistName, defaultValue: 'Es la galería de {{name}}: la editas en su nombre, como un artículo. Tus cambios pasan por la revisión de todos los super admins.' })}
                  </p>
                  {/* One the magazine prepares: who sees it, and whether its
                      artist has been asked to accept it. */}
                  {prepared && (
                    <div className="cine-folds my-gallery__prepared">
                      <Fold
                        title={t('gallery.prepared.who', 'Quién la ve')}
                        summary={seen ? t('gallery.prepared.published', 'Publicada: la ve todo el mundo')
                          : data.published ? t('gallery.prepared.later', 'Todavía nadie: se verá cuando la aprueben todos los super admins')
                          : t('gallery.prepared.hidden', 'Oculta: solo la veis las super admins')}
                      >
                        <p className="cine-note">
                          {data.published
                            ? t('gallery.prepared.publishedHint', { name: artistName, defaultValue: 'Aparece en la Galería con el nombre de {{name}}, aunque aún no la haya aceptado.' })
                            : t('gallery.prepared.hiddenHint', 'Publícala cuando quieras, antes o después de que la acepte.')}
                        </p>
                        {(data.published || status === 'pending') && (
                          <button type="button" className="adm-btn adm-btn--line" onClick={() => show(!data.published)} disabled={busy}>
                            {data.published
                              ? <><EyeOff size={16} aria-hidden="true" /> {t('gallery.prepared.hide', 'Ocultar')}</>
                              : <><Globe size={16} aria-hidden="true" /> {publishLabel}</>}
                          </button>
                        )}
                      </Fold>
                      <Fold
                        title={t('gallery.prepared.invitation', 'Invitación')}
                        summary={offeredAt
                          ? t('gallery.prepared.offered', { date: offeredAt, defaultValue: 'Invitación enviada: {{date}}' })
                          : t('gallery.prepared.notOffered', { name: artistName, defaultValue: '{{name}} aún no ha recibido la invitación' })}
                      >
                        <p className="cine-note">
                          {!offeredAt
                            ? t('gallery.prepared.notOfferedHint', { email: invitation?.email_user, defaultValue: 'Cuando esté lista, envíale la invitación a {{email}}: solo tendrá que aceptarla.' })
                            : invitation?.email_sent_at
                              ? t('gallery.prepared.offeredHint', { email: invitation?.email_user, defaultValue: 'Le escribimos a {{email}}. La verá al entrar en la revista con ese email; cuando la acepte, pasará a gestionarla. Si la rechaza, se borrará con sus obras.' })
                              : t('gallery.prepared.emailFailed', { email: invitation?.email_user, defaultValue: 'El email a {{email}} no se pudo enviar: la verá igualmente al entrar en la revista con ese email.' })}
                        </p>
                        <button type="button" className="adm-btn adm-btn--line" onClick={sendOffer} disabled={busy || !works.length} title={needsWorks}>
                          <Mail size={16} aria-hidden="true" />
                          {offeredAt ? t('gallery.prepared.resend', 'Reenviar la invitación') : t('gallery.prepared.offer', 'Enviar la invitación')}
                        </button>
                      </Fold>
                    </div>
                  )}
                </div>
              )}

              {pieces.map((piece, i) => (
                <GalleryPiece
                  key={piece.id_piece}
                  piece={piece}
                  index={i}
                  pieces={pieces}
                  max={worksMax}
                  texts={texts}
                  uploads={uploads}
                  more={more}
                  onMore={setMore}
                  onAdd={addWorks}
                  onOrderPiece={orderPieces}
                  onRemovePiece={removePiece}
                  onOrder={orderWorks}
                  onReplace={replaceImage}
                  onMove={moveWork}
                  onRemove={removeWork}
                />
              ))}

              {pieces.length === 0 ? (
                <div className="my-gallery__first cine-in" style={{ '--i': 3 }}>
                  <AddWorks id="first-works" onAdd={(files) => addWorks(null, files)}>
                    {t('gallery.mine.first', 'Añade tus primeras ilustraciones')}
                  </AddWorks>
                </div>
              ) : piecesMax === null || pieces.length < piecesMax ? (
                <button type="button" className="my-gallery__new" onClick={newPiece}>
                  <span><Plus size={22} aria-hidden="true" /> {t('gallery.mine.addPiece', 'Nueva obra')}</span>
                </button>
              ) : (
                <p className="cine-note">{t('gallery.mine.full', { max: piecesMax, defaultValue: 'En tu exposición caben {{max}} obras: quita alguna para crear otra.' })}</p>
              )}

              {/* The limits, who publishes it (back-end utils/review.js) and
                  the other ways. */}
              <div className="my-gallery__end">
                <p className="cine-note my-gallery__count">
                  {piecesMax === null || pieces.length > piecesMax
                    ? t('gallery.mine.countUnlimited', { pieces: pieces.length, works: works.length, defaultValue: 'Obras: {{pieces}} · Ilustraciones: {{works}}' })
                    : t('gallery.mine.count', { pieces: pieces.length, max: piecesMax, works: works.length, defaultValue: 'Obras: {{pieces}} de {{max}} · Ilustraciones: {{works}}' })}
                </p>
                <p className="cine-note">
                  {worksMax === null
                    ? t('gallery.mine.pieceHintUnlimited', 'Cada obra reúne sus ilustraciones, con un título y una descripción cada una.')
                    : t('gallery.mine.pieceHint', { max: worksMax, defaultValue: 'Cada obra reúne hasta {{max}} ilustraciones, con un título y una descripción cada una.' })}
                  {' '}
                  {t('gallery.mine.fileHint', { max: IMAGE_MAX_MB, defaultValue: 'JPG, PNG, WebP, AVIF, GIF o TIFF, hasta {{max}} MB. Se guarda optimizada en formato WebP (hasta 4096 px de lado: se ve nítida a pantalla completa).' })}
                </p>
                {status !== 'pending' && (
                  <p className="cine-note">
                    {status === 'approved' && !data.published && !prepared
                      ? t('gallery.mine.hiddenHint', 'Está aprobada, pero las super admins la han ocultado: ahora no se ve en la Galería.')
                      : status === 'approved'
                        ? (isPresident
                          ? t('gallery.review.approvedPresident2', 'Como presidencia, tus cambios se publican directamente; si quieres que los vean antes los demás super admins, pide su revisión.')
                          : t('gallery.review.approvedHint', 'Si cambias algo (una ilustración, un título, el orden), vuelve a revisión y deja de verse hasta que la aprueben de nuevo todos los super admins.'))
                        : isPresident
                          ? t('gallery.review.draftPresident', 'Como presidencia, puedes publicarla directamente o enviarla a revisión para que la aprueben antes los demás super admins (tu aprobación ya cuenta).')
                          : t('gallery.review.draftHint', 'Cuando esté lista, envíala a revisión: se verá en la Galería cuando la aprueben todos los super admins.')}
                  </p>
                )}
                {(askReview || canPreview) && (
                  <div className="pub-review__actions">
                    {canPreview && (
                      <button type="button" className="pub-btn pub-btn--ghost" onClick={preview.go}>
                        <Eye size={18} aria-hidden="true" /> <span>{preview.label}</span>
                      </button>
                    )}
                    {askReview && (
                      <button type="button" className="pub-btn pub-btn--ghost" onClick={() => submit(true)} disabled={busy} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
                        <UserCheck size={18} aria-hidden="true" />
                        <span>{status === 'approved' ? t('gallery.review.askReview', 'Pedir la revisión de los demás') : reviewLabel}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </main>

          <div className="pub-wizard-footer is-final">
            <span className="pub-btn pub-btn--ghost pub-autosave is-quiet" role="status" title={savesItself ? t('gallery.mine.savesItself', 'Los textos se guardan solos mientras escribes; las imágenes, al subirlas') : undefined}>
              {uploads.length ? t('gallery.mine.uploadingCount', { count: uploads.length, defaultValue: 'Subiendo ilustraciones: {{count}}' })
                : saving || (dirty && savesItself && !failed) ? t('editor.saving', 'Guardando...')
                : dirty ? t('admin.hero.unsaved', 'Hay cambios sin guardar')
                : <><Check size={16} aria-hidden="true" /> {t('autosave.saved', 'Guardado')}</>}
            </span>
            <div className="pub-wizard-footer__side pub-wizard-footer__side--end">
              {next && (
                <button type="button" className={`pub-btn ${next.quiet ? 'my-gallery__see' : 'pub-btn--primary'}`} onClick={next.go} disabled={(!next.quiet && busy) || next.off} title={next.off ? needsWorks : undefined}>
                  <next.Icon size={18} aria-hidden="true" />
                  <span>{next.label}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {curtain}
    </div>
  );
}
