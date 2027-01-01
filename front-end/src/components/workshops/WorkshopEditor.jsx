// magazine-front/src/components/workshops/WorkshopEditor.jsx
//
// The workshops' editor, like the publications' creator and made of the same
// pieces (admin/CineKit.jsx, admin/CreatorCine.css): a full dark page with
// four steps — what it is and who it's for → cover, title and description,
// written in place → when, where and who → review and publish — and «Mis
// talleres y convocatorias» (MyWorkshops.jsx), the ones you manage (super
// admins: all). It makes convocatorias too (utils/contests.js): chosen in
// step 1 when creating (fixed afterwards); their step 3 is the sign-up and
// jury days and the prizes. All of it waits for the super admins' review,
// except the president's.
// Its talleristas on the team edit a workshop like an article's authors do
// (useWorkshopAccess.canManageWorkshop, isWorkshopManager on the server);
// creating one is for admins and super admins. Opened from the workshops
// page, a workshop's ⋯ options and Admin › Talleres (UIContext:
// navigateToWorkshopEditor / navigateToMyWorkshops).
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X, Check, ChevronLeft, ChevronRight, Save, ExternalLink, CalendarDays, User, UserCheck, Send, AlertCircle
} from 'lucide-react';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { SectionOptions } from '../common/SectionPicker';
import { sameKey, sectionLabel } from '../../utils/sections';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import axiosInstance from '../../utils/axiosConfig';
import useKeptPart from '../../hooks/useKeptPart';
import useBackGuard, { useViewBefore } from '../../hooks/useBackGuard';
import BackButton from '../common/BackButton';
import { useAuthorPhoto } from '../../app_context/AuthorContext';
import { canManageWorkshop } from '../../app_context/useWorkshopAccess';
import LocationPicker from '../maps/LocationPicker';
import { localDate } from '../../utils/locale';
import { toForm, toAuthors, toPayload, formDate, resolveCover, priceProblem, PRICE_MIN, PRICE_MAX } from './workshopForm';
import { formatPrice } from '../../utils/price';
import { isContest, formatDay, signupRange, AWARD_PLACES, awardLabel, reviewStateOf } from '../../utils/contests';
import { isPastWorkshop, workshopDate } from '../../utils/workshopFilters';
import { CoverFrame, Fold, GrowingText, useCurtain, useStage } from '../admin/CineKit';
import '../admin/ArticleEditorBlocks.css';
import '../admin/CreatorCine.css';
import './WorkshopEditor.css';
import MyWorkshops, { SEE_COMING } from './MyWorkshops';
import TranslateBar from '../common/TranslateBar';
import { LANG_NAMES, hasText, hasLang, withTranslation } from '../../utils/contentLang';
import { textJob, translateJobs } from '../../utils/machineTranslate';

const TOTAL_STEPS = 4;
const TITLE_MAX = 255;

const AWARD_TEXT_MAX = 255;
const NOT_HALF = { date_day: false, date_time: false };
// Each step's look (CreatorCine.css): the review is the creator's fifth.
const STAGE_LOOK = { 1: 1, 2: 2, 3: 3, 4: 5 };

// A question of step 1: its answers in a row and, under them, what the chosen
// one means. `big`: the first one, in full size.
function Question({ label, options, value, onPick, big = false, i = 0, children }) {
  const id = useId();
  const chosen = options.find((o) => o.value === value);
  return (
    <div className="cine-question cine-in" style={{ '--i': i }} role="group" aria-labelledby={id}>
      <p className="pub-step-subtitle" id={id}>{label}</p>
      <div className={big ? 'pub-main-lang__options' : 'cine-choices'}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className={`${big ? 'pub-main-lang__btn' : 'pub-choice'} ${o.value === value ? 'is-selected' : ''}`}
            onClick={() => onPick(o.value)}
            aria-pressed={o.value === value}
          >
            {big ? o.title : <span className="pub-choice__title">{o.title}</span>}
          </button>
        ))}
      </div>
      {chosen?.desc && <p className="cine-note" aria-live="polite">{chosen.desc}</p>}
      {children}
    </div>
  );
}

function WorkshopEditor() {
  const { t } = useTranslation();
  // Talleristas' photos: their author profile's first (as in «Autoras/es»).
  const photoOf = useAuthorPhoto();
  const {
    workshopEditor, closeTo, navigateToTalleres, navigateToWorkshopDetail, navigateToAdmin, showSuccess, showError, showInfo
  } = useUI();
  const { currentUser, isSuperAdmin, isAdmin, canCreateContent, canPublishDirectly } = useAuth();
  const {
    workshops, fetchWorkshops, fetchWorkshopById, createWorkshop, updateWorkshop,
    uploadWorkshopCover, deleteWorkshop, setSelectedWorkshop
  } = useWorkshop();
  // Who can teach it: the team and the Galería's artists (super admins: also
  // the authors and artists invited who haven't answered) — GET /hosts.
  const [hosts, setHosts] = useState([]);
  const canCreate = isAdmin || isSuperAdmin;
  // A convocatoria's section: where the works it accepts are published.
  const sectionCatalog = useSectionCatalog();

  const initial = workshopEditor?.workshop || null;
  const [view, setView] = useState(workshopEditor?.view === 'mine' || (!initial && !canCreate) ? 'mine' : 'wizard');
  const [editing, setEditing] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial, workshopEditor?.kind));
  const [authors, setAuthors] = useState(() => toAuthors(initial, currentUser));
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(() => resolveCover(initial?.cover_image_workshop));
  const [coverRemoved, setCoverRemoved] = useState(false);
  const [step, setStep] = useState(workshopEditor?.step || 1);
  const stage = useStage(step);
  const [dirty, setDirty] = useState(false);
  // Its title and description in English / Basque, and La Rabia's translator
  // (TranslateBar): the language being written, the versions just translated.
  const [editLang, setEditLang] = useState('es');
  const [mtMade, setMtMade] = useState({});
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  // «Mis talleres»: how it's being looked at, and whether it has arrived.
  const [seeing, setSeeing] = useState(SEE_COMING);
  const [listLoaded, setListLoaded] = useState(false);
  // A day or time typed only halfway: the field's value stays empty
  // (validity.badInput), so it's tracked apart to warn about it.
  const [halfTyped, setHalfTyped] = useState(NOT_HALF);
  const blobRef = useRef(null);
  // Published or sent: fade to black, and the list appears behind it.
  const { curtain, lower: lowerCurtain, raise: raiseCurtain } = useCurtain();

  useEffect(() => { fetchWorkshops().then(() => setListLoaded(true)); }, [fetchWorkshops]);
  useEffect(() => {
    if (!currentUser?.id_user) return;
    axiosInstance.get('/magazine-workshop/hosts', { headers: { 'x-user-id': currentUser.id_user } })
      .then((res) => setHosts(res.data?.data || []))
      .catch(() => setHosts([]));
  }, [currentUser?.id_user]);
  useEffect(() => () => { if (blobRef.current) URL.revokeObjectURL(blobRef.current); }, []);

  // Off its step, a day typed halfway is gone (the field starts again).
  useEffect(() => { if (stage.n !== 3) setHalfTyped(NOT_HALF); }, [stage.n]);
  // On a computer, step 2 is ready to write the title once it's in.
  useEffect(() => {
    if (stage.n !== 2 || window.matchMedia?.('(pointer: coarse)').matches) return undefined;
    const timer = setTimeout(() => {
      const el = document.getElementById('ws-title');
      if (el && !el.value && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) el.focus({ preventScroll: true });
    }, 900);
    return () => clearTimeout(timer);
  }, [stage.n]);

  // Load a workshop into the form (the list's copy may lack fields: the
  // whole workshop comes from the server).
  const loadWorkshop = useCallback((w) => {
    setEditing(w);
    setForm(toForm(w, workshopEditor?.kind));
    setAuthors(toAuthors(w, currentUser));
    setCoverFile(null);
    setCoverRemoved(false);
    setCoverPreview(resolveCover(w?.cover_image_workshop));
    setErrors({});
    setDirty(false);
    setEditLang('es');
    setMtMade({});
    setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  const editingId = editing?.id_workshop || null;
  useKeptPart('workshopEditor', { workshop: editingId, view, step });
  useEffect(() => {
    if (!editingId) return;
    let alive = true;
    fetchWorkshopById(editingId).then((res) => {
      if (alive && res?.success && res.data) {
        setEditing(res.data);
        setForm((f) => (dirty ? f : toForm(res.data)));
        setAuthors((a) => (dirty ? a : toAuthors(res.data, currentUser)));
        // A cover picked while it loaded (a blob: preview) stays.
        if (!dirty) setCoverPreview((p) => (p?.startsWith('blob:') ? p : resolveCover(res.data.cover_image_workshop)));
      }
    });
    return () => { alive = false; };
    // Only when another workshop is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setDirty(true);
    setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const contest = form.kind_workshop === 'contest';
  // ---- Title and description in other languages ----
  const translating = editLang !== 'es';
  const trOf = (field) => form.translations_workshop?.[editLang]?.[field] || '';
  const setTr = (field, value) => {
    setForm((f) => ({ ...f, translations_workshop: withTranslation(f.translations_workshop, editLang, field, value) }));
    setDirty(true);
  };
  const langsFilled = ['es', 'en', 'eu'].filter((l) => (l === 'es' ? hasText(form.title_workshop) : hasLang(form.translations_workshop, l)));
  const original = (text) => (translating && hasText(text)
    ? <span className="pub-original">{t('contentLang.original', 'Original')}: {text}</span>
    : null);
  // The translator fills the EMPTY title / description of `target`.
  const ORIGINAL_FIELD = { title: 'title_workshop', description: 'description_workshop' };
  const translateTexts = async (source, target, onProgress) => {
    const get = (lang, field) => (lang === 'es' ? form[ORIGINAL_FIELD[field]] || '' : form.translations_workshop?.[lang]?.[field] || '');
    const jobs = [];
    const fields = [];
    for (const field of ['title', 'description']) {
      if (hasText(get(source, field)) && !hasText(get(target, field))) { jobs.push(textJob(get(source, field))); fields.push(field); }
    }
    if (!jobs.length) {
      showInfo(t('mt.nothing', { lang: LANG_NAMES[target], defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
      return;
    }
    try {
      const out = await translateJobs(jobs, source, target, onProgress);
      setForm((f) => out.reduce((next, text, i) => (target === 'es'
        ? { ...next, [ORIGINAL_FIELD[fields[i]]]: text }
        : { ...next, translations_workshop: withTranslation(next.translations_workshop, target, fields[i], text) }), f));
      setDirty(true);
      setMtMade((m) => ({ ...m, [target]: true }));
      showSuccess(t('mt.done', { lang: LANG_NAMES[target], defaultValue: 'Traducción hecha ({{lang}}): léela y corrígela antes de publicar.' }));
    } catch (err) {
      showError(err.message || t('mt.error', 'No se pudo traducir'));
    }
  };
  // A convocatoria that's also a contest: prizes and a jury.
  const prizes = contest && !!form.with_prizes_workshop;
  const setAward = (place, key, value) => {
    setForm((f) => ({ ...f, awards_workshop: { ...f.awards_workshop, [place]: { ...f.awards_workshop[place], [key]: value } } }));
    setDirty(true);
  };

  // ---- Steps ----------------------------------------------------------------
  const stepProblem = (n) => {
    if (n === 2) {
      if (!form.title_workshop.trim()) return { field: 'title_workshop', message: t('workshops.editor.need.title', 'Escribe el título del taller') };
      if (form.title_workshop.length > TITLE_MAX) return { field: 'title_workshop', message: t('workshops.editor.need.titleLong', { max: TITLE_MAX, defaultValue: 'El título es demasiado largo (máximo {{max}} caracteres)' }) };
    }
    if (n === 1) {
      if (contest && !form.section_workshop) return { field: 'section_workshop', message: t('calls.editor.need.section', 'Elige la sección donde se publicarán los trabajos') };
      // For socios/as: the price for anyone else, from the start.
      if (!contest && !form.free_workshop) {
        const problem = priceProblem(form.price_workshop);
        if (problem === 'missing') return { field: 'price_workshop', message: t('workshops.editor.need.price', 'Pon el precio para quien no es socio/a') };
        if (problem) return { field: 'price_workshop', message: t('workshops.editor.need.priceInvalid', 'El precio tiene que estar entre 0,50 € y 999 €') };
      }
    }
    if (n === 3 && contest) {
      const { registration_start_workshop: start, registration_end_workshop: end, resolution_date_workshop: jury } = form;
      if (!start) return { field: 'registration_start_workshop', message: t('contests.editor.need.start', 'Pon el día en que se abren las inscripciones') };
      if (!end) return { field: 'registration_end_workshop', message: t('contests.editor.need.end', 'Pon el último día de inscripciones') };
      if (!jury) return { field: 'resolution_date_workshop', message: prizes ? t('contests.editor.need.jury', 'Pon el día del fallo del jurado') : t('calls.editor.need.resolution', 'Pon el día de resolución (cierre de la votación)') };
      if (end < start) return { field: 'registration_end_workshop', message: t('contests.editor.need.endAfterStart', 'Las inscripciones no pueden cerrarse antes de abrirse') };
      if (jury < end) return { field: 'resolution_date_workshop', message: prizes ? t('contests.editor.need.juryAfterEnd', 'El fallo del jurado no puede ser antes del cierre de inscripciones') : t('calls.editor.need.resolutionAfterEnd', 'La resolución no puede ser antes del cierre de inscripciones') };
      return null;
    }
    if (n === 3) {
      if (halfTyped.date_day) return { field: 'date_day', message: t('workshops.editor.need.dayIncomplete', 'La fecha está incompleta: pon el día, el mes y el año') };
      if (halfTyped.date_time) return { field: 'date_time', message: t('workshops.editor.need.timeIncomplete', 'La hora está incompleta: pon la hora y los minutos') };
      if (form.date_day && !form.date_time) return { field: 'date_time', message: t('workshops.editor.need.time', 'Pon también la hora del taller') };
      if (form.date_time && !form.date_day) return { field: 'date_day', message: t('workshops.editor.need.day', 'Pon también la fecha del taller') };
      if (form.capacity_workshop !== '') {
        const c = Number(form.capacity_workshop);
        if (!Number.isInteger(c) || c < 0) return { field: 'capacity_workshop', message: t('workshops.editor.need.capacity', 'El aforo tiene que ser un número entero (0 o más)') };
      }
    }
    return null;
  };
  const FIELD_IDS = {
    title_workshop: 'ws-title', section_workshop: 'ws-section', capacity_workshop: 'ws-capacity', date_day: 'ws-date', date_time: 'ws-time', price_workshop: 'ws-price',
    registration_start_workshop: 'ct-start', registration_end_workshop: 'ct-end', resolution_date_workshop: 'ct-jury'
  };
  // Taken to its step, if it's another one (once that one is in).
  const showProblem = (p, n = step) => {
    setErrors({ [p.field]: p.message });
    if (p.field === 'title_workshop') setEditLang('es');
    if (n !== step) setStep(n);
    setTimeout(() => document.getElementById(FIELD_IDS[p.field])?.focus(), n === stage.n ? 0 : 450);
  };
  // Editing: any step. Creating: once the steps before it are complete.
  const canVisitStep = (n) => !!editingId || [...Array(n - 1)].every((_, i) => !stepProblem(i + 1));
  const goNext = () => {
    const p = stepProblem(step);
    if (p) { showProblem(p); return; }
    setStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };
  const goPrev = () => setStep((s) => Math.max(1, s - 1));

  // ---- Saving ---------------------------------------------------------------
  // `askReview`: the president sends it to the other super admins' review
  // instead of publishing it (back-end utils/review.js).
  const save = async ({ askReview = false } = {}) => {
    for (const n of [1, 2, 3]) {
      const p = stepProblem(n);
      if (p) { showProblem(p, n); return; }
    }
    setSaving(true);
    try {
      const before = editingId ? reviewStateOf(editing) : null;
      const payload = toPayload(form, authors);
      if (askReview) payload.send_to_review = true;
      if (coverRemoved && !coverFile) payload.cover_image_workshop = null;
      const result = editingId ? await updateWorkshop(editingId, payload) : await createWorkshop(payload, { quiet: true });
      if (!result?.success || !result.data) return;
      let saved = result.data;
      let coverOk = true;
      if (coverFile) {
        const up = await uploadWorkshopCover(saved.id_workshop, coverFile);
        coverOk = !!up?.success;
        if (coverOk) await fetchWorkshops();
      }
      const fresh = await fetchWorkshopById(saved.id_workshop);
      if (fresh?.success && fresh.data) saved = fresh.data;
      setEditing(saved);
      // The picture didn't go up (its error is on screen): it's still here.
      if (!coverOk) { setStep(2); return; }
      setCoverFile(null);
      setCoverRemoved(false);
      setCoverPreview(resolveCover(saved.cover_image_workshop));
      setDirty(false);
      // New, sent to review or published just now: its place is the list.
      // Otherwise it goes on being edited.
      const now = reviewStateOf(saved);
      if (now === before) return;
      const said = await lowerCurtain(now === 'pending' ? t('contests.review.pending', 'En revisión') : t('editor.status.published', 'Publicado'));
      if (!said && result.message) showSuccess(result.message);
      loadWorkshop(null);
      setSeeing({ ...SEE_COMING, when: isPastWorkshop(saved) ? 'past' : 'upcoming' });
      setView('mine');
      window.scrollTo(0, 0);
      raiseCurtain();
    } finally {
      setSaving(false);
    }
  };

  // ---- Leaving --------------------------------------------------------------
  const confirmLeave = () => !dirty || window.confirm(t('workshops.editor.confirmLeave', 'Tienes cambios sin guardar en el taller. ¿Salir igualmente?'));

  const openWorkshop = (w) => {
    if (!confirmLeave()) return;
    setSelectedWorkshop(w);
    navigateToWorkshopDetail();
  };

  const close = () => {
    if (!confirmLeave()) return;
    const back = workshopEditor?.returnTo;
    // Back to the page it was opened from (if it's still there).
    const page = back === 'workshopDetail'
      && (editing || (workshops || []).find((w) => w.id_workshop === workshopEditor?.workshop?.id_workshop));
    if (page) {
      setSelectedWorkshop(page);
      closeTo('workshopDetail', navigateToWorkshopDetail);
    } else if (back === 'admin') {
      closeTo('admin', () => navigateToAdmin('workshops'));
    } else {
      closeTo('talleres', navigateToTalleres);
    }
  };

  // The browser's «back», from inside out: the step before, «Mis talleres»
  // or the workshop it came from, and then out — asking first.
  const { before: viewBefore, goBack: toViewBefore } = useViewBefore(view, setView);
  useBackGuard(() => {
    if (view === 'wizard' && step > 1) return () => { goPrev(); };
    if (view === 'wizard' && viewBefore.current === 'mine') return toViewBefore;
    if (view === 'mine' && viewBefore.current === 'wizard' && (editingId || dirty)) return toViewBefore;
    return dirty ? confirmLeave : null;
  });

  const startNew = () => {
    if (!confirmLeave()) return;
    loadWorkshop(null);
    setView('wizard');
    window.scrollTo(0, 0);
  };

  const editFromList = (w) => {
    if (editingId !== w.id_workshop && !confirmLeave()) return;
    if (editingId !== w.id_workshop) loadWorkshop(w);
    setView('wizard');
    window.scrollTo(0, 0);
  };

  const removeWorkshop = async (w) => {
    const sure = isContest(w)
      ? t('contests.confirmDelete', '¿Eliminar esta convocatoria? Se borrarán también sus inscripciones y sus votos. Esta acción no se puede deshacer.')
      : t('workshops.confirmDelete', '¿Eliminar este taller? Se borrarán también sus reservas. Si aún no ha empezado, avisamos por correo a las personas apuntadas y devolvemos el dinero de las plazas pagadas. Esta acción no se puede deshacer.');
    if (!window.confirm(sure)) return;
    const res = await deleteWorkshop(w.id_workshop);
    if (res?.success && editingId === w.id_workshop) loadWorkshop(null);
  };

  // ---- Cover and talleristas -----------------------------------------------
  const pickCover = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !f.type.startsWith('image/')) return;
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    blobRef.current = URL.createObjectURL(f);
    setCoverFile(f);
    setCoverPreview(blobRef.current);
    setCoverRemoved(false);
    setDirty(true);
  };
  const removeCover = () => {
    setCoverFile(null);
    setCoverPreview(null);
    setCoverRemoved(true);
    setDirty(true);
  };
  const addAuthor = (rawId) => {
    const id = parseInt(rawId, 10);
    if (!id || authors.some((a) => a.id_user === id)) return;
    const ed = hosts.find((e) => e.id_user === id);
    if (ed) {
      setAuthors((prev) => [...prev, { id_user: ed.id_user, name_user: ed.name_user, image_user: ed.image_user }]);
      setDirty(true);
    }
  };
  const removeAuthor = (id) => { setAuthors((prev) => prev.filter((a) => a.id_user !== id)); setDirty(true); };

  // ---- «Mis talleres» (MyWorkshops.jsx) ---------------------------------------
  const mine = useMemo(
    () => (workshops || []).filter((w) => canManageWorkshop(w, currentUser, { isSuperAdmin, canCreateContent })),
    [workshops, currentUser, isSuperAdmin, canCreateContent]
  );
  // The picture behind the list: the next one's (or the latest).
  const mineCover = useMemo(() => {
    const withCover = mine.filter((w) => w.cover_image_workshop);
    const at = (w) => workshopDate(w)?.getTime() ?? Infinity;
    const next = withCover.filter((w) => !isPastWorkshop(w)).sort((a, b) => at(a) - at(b))[0];
    return resolveCover((next || withCover.sort((a, b) => at(b) - at(a))[0])?.cover_image_workshop);
  }, [mine]);

  if (!currentUser || !canCreateContent) {
    return (
      <div className="unauthorized-message">
        <h2>{t('editor.unauthorized.title')}</h2>
        <p>{t('workshops.editor.unauthorized', 'Solo el equipo de la revista puede editar talleres.')}</p>
        <BackButton label />
      </div>
    );
  }


  const STEPS = [
    { n: 1, short: t('workshops.editor.step.kind', 'Qué es'), long: t('workshops.editor.step.kindLong', 'Qué es y para quién') },
    { n: 2, short: t('editor.wizard.step.basics', 'Portada y título'), long: t('workshops.editor.step.textsLong', 'Portada, título y descripción') },
    contest
      ? {
        n: 3,
        short: prizes ? t('contests.editor.step.dates', 'Fechas y premios') : t('calls.editor.step.dates', 'Fechas'),
        long: prizes ? t('contests.editor.step.datesLong', 'Fechas, premios y organización') : t('calls.editor.step.datesLong', 'Fechas y organización')
      }
      : { n: 3, short: t('workshops.editor.step.where', 'Cuándo y dónde'), long: t('workshops.editor.step.whereLong', 'Cuándo, dónde y quién') },
    { n: 4, short: t('editor.wizard.step.review', 'Publicar'), long: t('editor.wizard.step.reviewLong', 'Revisar y publicar') }
  ];
  // Every super admin approves a workshop or contest before it's published —
  // the president's is published at once (back-end utils/review.js). Its
  // review is shown while editing one that's pending or was sent back.
  const needsReview = !canPublishDirectly;
  const review = editing ? reviewStateOf(editing) : 'approved';
  const kindLabel = contest
    ? (prizes ? t('contests.kindPrizes', 'Convocatoria con premios') : t('contests.kind', 'Convocatoria'))
    : form.audience_workshop === 'infantil' ? t('workshops.form.audienceKids', 'Taller infantil') : t('workshops.form.audienceGeneral', 'Taller');
  const errorOf = (field) => (errors[field] ? <span className="field-error-msg" role="alert">{errors[field]}</span> : null);
  const names = authors.map((a) => a.name_user).join(', ');

  // ---- Step 1: what it is and who it's for ----
  const stepKind = (
    <>
      {editingId ? (
        <div className="cine-question cine-in">
          <p className="workshop-editor__kind">{contest ? t('contests.kind', 'Convocatoria') : t('workshops.form.audienceGeneral', 'Taller')}</p>
          <p className="cine-note">{t('contests.editor.kindFixed', 'Lo que es (taller o convocatoria) no se cambia una vez creado.')}</p>
        </div>
      ) : (
        <Question
          big
          label={t('contests.editor.kind', '¿Qué vas a crear?')}
          value={form.kind_workshop}
          onPick={(kind) => set('kind_workshop', kind)}
          options={[
            { value: 'workshop', title: t('workshops.form.audienceGeneral', 'Taller'), desc: t('contests.editor.kindWorkshopDesc', 'Con fecha, lugar y plazas: la gente reserva la suya.') },
            { value: 'contest', title: t('contests.kind', 'Convocatoria'), desc: t('calls.editor.kindDesc', 'Una llamada a enviar obras: participa quien tenga cuenta, las aceptadas se publican en la sección que elijas y el público las vota.') }
          ]}
        />
      )}

      {contest ? (
        <>
          <Question
            i={1.6}
            label={t('calls.editor.prizes', '¿Es también un concurso?')}
            value={!!form.with_prizes_workshop}
            onPick={(value) => set('with_prizes_workshop', value)}
            options={[
              { value: false, title: t('calls.editor.plain', 'Solo convocatoria'), desc: t('calls.editor.plainDesc', 'Se publican las obras aceptadas y el público las vota. Sin premios.') },
              { value: true, title: t('calls.editor.withPrizes', 'Concurso con premios'), desc: t('calls.editor.withPrizesDesc', 'Además, premios (1.º, 2.º y 3.º puesto y mención) que decide un jurado el día de resolución.') }
            ]}
          />
          <div className="cine-question cine-in" style={{ '--i': 2.6 }}>
            <div className="cine-fields">
              <div className="form-group">
                <label htmlFor="ws-section">{t('calls.editor.section', 'Sección donde se publican los trabajos *')}</label>
                <select
                  id="ws-section"
                  value={form.section_workshop}
                  onChange={(e) => set('section_workshop', e.target.value)}
                  className={errors.section_workshop ? 'input-error' : ''}
                  aria-invalid={!!errors.section_workshop}
                  aria-describedby="ws-section-hint"
                >
                  <option value="">{t('calls.editor.sectionPick', 'Elige una sección…')}</option>
                  <SectionOptions sections={sectionCatalog} />
                  {form.section_workshop && !sectionCatalog.some((sec) => sameKey(sec.key, form.section_workshop)) && (
                    <option value={form.section_workshop}>{form.section_workshop}</option>
                  )}
                </select>
                {errorOf('section_workshop')}
                <p className="workshop-editor__hint" id="ws-section-hint">{t('calls.editor.sectionHint', 'Un super admin revisa cada obra recibida: las que acepta se publican en esta sección, con su autor/a, y el público puede votarlas.')}</p>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <Question
            i={1.6}
            label={t('workshops.editor.audience', '¿Para quién es?')}
            value={form.audience_workshop}
            onPick={(value) => set('audience_workshop', value)}
            options={[
              { value: 'general', title: t('workshops.editor.audienceAdults', 'Personas adultas'), desc: t('workshops.editor.generalDesc', 'Sale en «Talleres».') },
              { value: 'infantil', title: t('workshops.editor.audienceKids', 'Niñas y niños'), desc: t('workshops.editor.kidsDesc', 'Sale en «Talleres infantiles».') }
            ]}
          />
          <Question
            i={2.6}
            label={t('workshops.editor.accessQuestion', '¿Quién puede reservar plaza?')}
            value={!!form.free_workshop}
            onPick={(value) => set('free_workshop', value)}
            options={[
              { value: false, title: t('workshops.access.members', 'Gratis para socios/as'), desc: t('workshops.editor.membersDesc', 'Los socios/as reservan sin pagar; quien no lo es paga el precio que pongas aquí.') },
              { value: true, title: t('workshops.access.free', 'Gratis'), desc: t('workshops.editor.freeDesc', 'Cualquier persona con cuenta en la revista puede reservar plaza, sin ser socio/a.') }
            ]}
          >
            {/* For socios/as: what someone who isn't one pays, online, to book. */}
            {!form.free_workshop && (
              <div className="cine-fields workshop-editor__price">
                <div className="form-group">
                  <label htmlFor="ws-price">{t('workshops.editor.price', 'Precio para quien no es socio/a (€) *')}</label>
                  <input
                    type="number"
                    id="ws-price"
                    min={PRICE_MIN}
                    max={PRICE_MAX}
                    step="0.01"
                    inputMode="decimal"
                    value={form.price_workshop}
                    onChange={(e) => set('price_workshop', e.target.value)}
                    placeholder={t('workshops.editor.pricePlaceholder', 'Ej. 15')}
                    className={errors.price_workshop ? 'input-error' : ''}
                    aria-invalid={!!errors.price_workshop}
                  />
                  {errorOf('price_workshop')}
                </div>
              </div>
            )}
          </Question>
        </>
      )}
    </>
  );

  // ---- Step 2: cover, title and description, written on its own hero ----
  const langSuffix = translating ? ` (${LANG_NAMES[editLang]})` : '';
  const stepTexts = (
    <div className="cine-hero">
      <div className="cine-in" style={{ '--i': 0 }}>
        <TranslateBar value={editLang} onChange={setEditLang} filled={langsFilled} onTranslate={translateTexts} made={!!mtMade[editLang]} idPrefix="ws-tr" />
      </div>

      <div className="cine-band cine-in" style={{ '--i': 1 }}>
        <span className="cine-band__project">{kindLabel}</span>
        <GrowingText
          line
          id="ws-title"
          lang={editLang}
          value={translating ? trOf('title') : form.title_workshop}
          maxLength={TITLE_MAX}
          onChange={(e) => (translating ? setTr('title', e.target.value) : set('title_workshop', e.target.value))}
          placeholder={(translating && form.title_workshop) || t('cine.titlePlaceholder', 'Escribe el título')}
          className={`cine-write--title ${!translating && errors.title_workshop ? 'input-error' : ''}`}
          aria-label={`${t('workshops.form.title', 'Título')}${langSuffix}`}
          aria-required={!translating}
          aria-invalid={!translating && !!errors.title_workshop}
        />
        {original(form.title_workshop)}
        {!translating && errorOf('title_workshop')}
      </div>

      <div className="cine-body cine-in" style={{ '--i': 2.4 }}>
        <div>
          <GrowingText
            id="ws-description"
            lang={editLang}
            value={translating ? trOf('description') : form.description_workshop}
            onChange={(e) => (translating ? setTr('description', e.target.value) : set('description_workshop', e.target.value))}
            placeholder={(translating && form.description_workshop) || (contest
              ? t('contests.editor.descriptionPlaceholder', '¿De qué trata? ¿Quién puede participar, cómo y qué hay que presentar?')
              : t('workshops.form.descriptionPlaceholder', '¿De qué trata el taller?'))}
            className="cine-write--excerpt"
            aria-label={`${contest ? t('contests.editor.description', 'Descripción y bases') : t('workshops.form.description', 'Descripción')}${langSuffix}`}
          />
          {original(form.description_workshop)}
        </div>
        <CoverFrame
          id="ws-cover"
          label={t('workshops.form.cover', 'Imagen de portada')}
          preview={coverPreview}
          onPick={pickCover}
          onRemove={removeCover}
        />
      </div>
    </div>
  );

  // ---- Who teaches it / organizes it: folded, their names in its heading ----
  const people = (
    <div className="cine-folds cine-in" style={{ '--i': 3 }}>
      <Fold
        title={contest ? t('contests.editor.organizers', 'Organizan') : t('workshops.form.hosts', 'Talleristas')}
        summary={names || (contest ? t('contests.editor.noOrganizers', 'Nadie todavía.') : t('workshops.editor.noHosts', 'Sin talleristas todavía.'))}
      >
        <p className="workshop-editor__hint">
          {contest
            ? t('contests.editor.organizersHint', 'Quien organiza la convocatoria. Las personas del equipo que la organizan también pueden editarla y ver las inscripciones.')
            : t('workshops.editor.hostsHint', 'Quien imparte el taller. Sus talleristas del equipo también pueden editarlo y gestionar las plazas.')}
        </p>
        <div className="authors-list-compact">
          {authors.map((a) => (
            <div key={a.id_user} className="author-item-compact">
              {photoOf(a) ? <img src={photoOf(a)} alt="" className="author-avatar-tiny" /> : <User size={20} className="author-icon-placeholder" aria-hidden="true" />}
              <span className="author-name-compact">{a.name_user}</span>
              <button
                type="button"
                className="btn-remove-author-compact"
                onClick={() => removeAuthor(a.id_user)}
                aria-label={`${t('workshops.form.removeHost', 'Quitar')}: ${a.name_user}`}
                title={t('workshops.form.removeHost', 'Quitar')}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
        <select
          id="ws-add-host"
          className="author-selector-compact"
          value=""
          onChange={(e) => { if (e.target.value) addAuthor(e.target.value); }}
          aria-label={contest ? t('contests.editor.addOrganizer', '+ Añadir a la organización') : t('workshops.form.addHost', '+ Añadir tallerista')}
        >
          <option value="">{contest ? t('contests.editor.addOrganizer', '+ Añadir a la organización') : t('workshops.form.addHost', '+ Añadir tallerista')}</option>
          {hosts.filter((e) => !authors.some((a) => a.id_user === e.id_user)).map((ed) => (
            <option key={ed.id_user} value={ed.id_user}>
              {ed.name_user}
              {ed.kind === 'artist' ? ` · ${t('workshops.editor.hostArtist', 'artista')}`
                : ed.kind === 'invited' ? ` · ${t('workshops.editor.hostInvited', 'invitación pendiente')}` : ''}
            </option>
          ))}
        </select>
      </Fold>
    </div>
  );

  // ---- Step 3 (a convocatoria): its days, its prizes and who organizes it ----
  const stepContestDates = (
    <>
      <div className="cine-in">
        <div className="cine-fields workshop-editor__fields workshop-editor__fields--three">
          {[
            { field: 'registration_start_workshop', id: 'ct-start', label: t('contests.editor.start', 'Se abren las inscripciones') },
            { field: 'registration_end_workshop', id: 'ct-end', label: t('contests.editor.end', 'Último día de inscripción') },
            { field: 'resolution_date_workshop', id: 'ct-jury', label: prizes ? t('contests.editor.jury', 'Fallo del jurado') : t('calls.editor.resolution', 'Resolución (fin de la votación)') }
          ].map(({ field, id, label }) => (
            <div className="form-group" key={field}>
              <label htmlFor={id}>{label}</label>
              <input
                type="date"
                id={id}
                value={form[field]}
                onChange={(e) => set(field, e.target.value)}
                className={errors[field] ? 'input-error' : ''}
                aria-invalid={!!errors[field]}
              />
              {errorOf(field)}
            </div>
          ))}
        </div>
        <p className="workshop-editor__hint">
          {prizes
            ? t('calls.editor.datesHintPrizes', 'Las inscripciones se abren el primer día y se cierran al acabar el último. El público vota las obras publicadas hasta el día del fallo: ese día se publican las ganadoras y los ganadores y los resultados de la votación.')
            : t('calls.editor.datesHint', 'Las inscripciones se abren el primer día y se cierran al acabar el último. El público vota las obras publicadas hasta el día de resolución: ese día se cierra la votación y se publican sus resultados.')}
        </p>
      </div>

      {prizes && (
        <fieldset className="pub-fieldset cine-in" style={{ '--i': 1.5 }}>
          <legend>{t('contests.editor.awards', 'Premios')}</legend>
          <p className="workshop-editor__hint">{t('contests.editor.awardsHint', 'Opcional. El premio de cada puesto se ve desde el principio; las ganadoras y los ganadores, a partir del día del fallo (escríbelos cuando el jurado decida).')}</p>
          <div className="contest-editor__awards">
            {AWARD_PLACES.map((place) => (
              <div key={place} className="contest-editor__award cine-fields" role="group" aria-label={awardLabel(place, t)}>
                <span className="contest-editor__place">{awardLabel(place, t)}</span>
                <div className="form-group">
                  <label htmlFor={`ct-prize-${place}`}>{t('contests.editor.prize', 'Premio')}</label>
                  <input
                    type="text"
                    id={`ct-prize-${place}`}
                    maxLength={AWARD_TEXT_MAX}
                    value={form.awards_workshop[place].prize}
                    onChange={(e) => setAward(place, 'prize', e.target.value)}
                    placeholder={place === 'mention'
                      ? t('contests.editor.mentionPrizePlaceholder', 'Ej. publicación en la revista')
                      : t('contests.editor.prizePlaceholder', 'Ej. 300 € y publicación')}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor={`ct-winner-${place}`}>
                    {place === 'mention' ? t('contests.editor.mentionWinners', 'Quién la recibe') : t('contests.editor.winner', 'Ganador/a')}
                  </label>
                  {place === 'mention' ? (
                    <GrowingText
                      id={`ct-winner-${place}`}
                      maxLength={1000}
                      value={form.awards_workshop[place].winner}
                      onChange={(e) => setAward(place, 'winner', e.target.value)}
                      placeholder={t('contests.editor.mentionPlaceholder', 'Uno o varios nombres (y sus obras)')}
                    />
                  ) : (
                    <input
                      type="text"
                      id={`ct-winner-${place}`}
                      maxLength={AWARD_TEXT_MAX}
                      value={form.awards_workshop[place].winner}
                      onChange={(e) => setAward(place, 'winner', e.target.value)}
                      placeholder={t('contests.editor.winnerPlaceholder', 'Nombre (y su obra)')}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      )}

      {people}
    </>
  );

  // ---- Step 3: when, where and who ----
  const stepWhere = (
    <>
      <div className="cine-in">
        <div className="cine-fields workshop-editor__fields workshop-editor__fields--three">
          {[
            { field: 'date_day', id: 'ws-date', type: 'date', label: t('workshops.editor.day', 'Fecha') },
            { field: 'date_time', id: 'ws-time', type: 'time', label: t('workshops.editor.time', 'Hora') }
          ].map(({ field, id, type, label }) => (
            <div className="form-group" key={field}>
              <label htmlFor={id}>{label}</label>
              <input
                type={type}
                id={id}
                value={form[field]}
                onChange={(e) => { set(field, e.target.value); setHalfTyped((h) => ({ ...h, [field]: e.target.validity.badInput })); }}
                onBlur={(e) => setHalfTyped((h) => ({ ...h, [field]: e.target.validity.badInput }))}
                className={errors[field] ? 'input-error' : ''}
                aria-invalid={!!errors[field]}
              />
              {errorOf(field)}
            </div>
          ))}
          <div className="form-group">
            <label htmlFor="ws-capacity">{t('workshops.form.capacity', 'Aforo (plazas)')}</label>
            <input
              type="number"
              id="ws-capacity"
              min="0"
              step="1"
              inputMode="numeric"
              value={form.capacity_workshop}
              onChange={(e) => set('capacity_workshop', e.target.value)}
              placeholder={t('workshops.editor.noLimit', 'Sin límite')}
              className={errors.capacity_workshop ? 'input-error' : ''}
              aria-invalid={!!errors.capacity_workshop}
            />
            {errorOf('capacity_workshop')}
          </div>
        </div>
        <p className="workshop-editor__hint">{t('workshops.editor.whenHint', 'Si la fecha aún no está decidida, déjala vacía.')}</p>
      </div>

      <div className="cine-fields workshop-editor__fields cine-in" style={{ '--i': 1.5 }}>
        <div className="form-group">
          <label htmlFor="ws-place">{t('workshops.form.place', 'Lugar')}</label>
          <input
            type="text"
            id="ws-place"
            value={form.location_workshop}
            onChange={(e) => set('location_workshop', e.target.value)}
            placeholder={t('workshops.editor.placePlaceholder', 'El nombre del sitio')}
          />
        </div>
        <div className="form-group workshop-editor__map">
          <span className="pub-field-label">{t('workshops.form.mapLocation', 'Ubicación en el mapa')}</span>
          <p className="workshop-editor__hint">{t('workshops.editor.mapHint', 'Sale en la página del taller. Si no es aquí, busca la dirección o mueve el marcador.')}</p>
          <LocationPicker
            lat={form.lat_workshop}
            lng={form.lng_workshop}
            initialQuery={form.location_workshop}
            onChange={({ lat, lng }) => { setForm((f) => ({ ...f, lat_workshop: lat, lng_workshop: lng })); setDirty(true); }}
          />
        </div>
      </div>

      {people}
    </>
  );

  // ---- Step 4: as it will be announced, the details, and publish ----
  const when = formDate(form) ? localDate(formDate(form), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  const signups = t('contests.editor.range', {
    from: signupRange(form.registration_start_workshop, form.registration_end_workshop).from || '—',
    to: formatDay(form.registration_end_workshop) || '—',
    defaultValue: 'Del {{from}} al {{to}}'
  });
  const awards = AWARD_PLACES.filter((p) => form.awards_workshop[p].prize || form.awards_workshop[p].winner);
  const row = (label, value, n) => (
    <div className="pub-review__row">
      <dt>{label}</dt>
      <dd>
        <span>{value}</span>
        {n && <button type="button" className="pub-link" onClick={() => setStep(n)}>{t('editor.wizard.review.change', 'Cambiar')}</button>}
      </dd>
    </div>
  );
  // What's missing (only while editing: creating, each step asks for its own).
  const issues = [1, 2, 3].map((n) => ({ n, problem: stepProblem(n) })).filter((x) => x.problem);
  const stepReview = (
    <div className="pub-review">
      <div className={`cine-poster ${coverPreview ? '' : 'is-bare'}`}>
        {coverPreview && (
          <div className="cine-poster__cover" aria-hidden="true">
            <img src={coverPreview} alt="" className="cine-poster__img" />
          </div>
        )}
        <div className="cine-poster__text">
          <span className="cine-band__project cine-in" style={{ '--i': 1.2 }}>{kindLabel}</span>
          <p className="cine-poster__title cine-in" style={{ '--i': 1.8 }} lang="es">{form.title_workshop || '—'}</p>
          <p className="cine-poster__by cine-in" style={{ '--i': 2.8 }}>
            {names && <span>{names}</span>}
            <button type="button" className="pub-link" onClick={() => setStep(2)}>
              {coverPreview
                ? t('cine.changeCover', 'Cambiar portada y título')
                : `${t('editor.wizard.review.noCover', 'Sin portada')} · ${t('cine.coverAdd', 'Añade la portada')}`}
            </button>
          </p>
        </div>
      </div>

      <div className="cine-final cine-in" style={{ '--i': 3.6 }}>
        {issues.length > 0 && (
          <p className="pub-review__issues" role="status">
            <AlertCircle size={18} aria-hidden="true" />
            <span>
              {t('editor.wizard.review.issuesTitle', 'Antes de publicar:')}{' '}
              {issues.map(({ n, problem }, i) => (
                <span key={problem.field}>
                  {i > 0 && ' · '}
                  <button type="button" className="pub-link" onClick={() => showProblem(problem, n)}>{problem.message}</button>
                </span>
              ))}
            </span>
          </p>
        )}

        <dl className="pub-review__list">
          {contest ? (
            <>
              {row(t('calls.editor.sectionShort', 'Se publica en'), form.section_workshop ? sectionLabel(form.section_workshop, sectionCatalog) : '—', 1)}
              {row(t('contests.editor.signups', 'Inscripciones'), signups, 3)}
              {row(prizes ? t('contests.editor.jury', 'Fallo del jurado') : t('calls.editor.resolution', 'Resolución (fin de la votación)'), formatDay(form.resolution_date_workshop) || '—', 3)}
              {prizes && row(t('contests.editor.awards', 'Premios'), awards.length === 0 ? '—' : awards.map((p) => (
                <span key={p} className="contest-editor__review-award">
                  <strong>{awardLabel(p, t)}</strong>
                  {[form.awards_workshop[p].prize, form.awards_workshop[p].winner].filter(Boolean).join(' — ')}
                </span>
              )), 3)}
            </>
          ) : (
            <>
              {row(t('workshops.form.date', 'Fecha y hora'), when || t('admin.workshops.noDate', 'Sin fecha'), 3)}
              {row(t('workshops.form.place', 'Lugar'), form.location_workshop || '—', 3)}
              {row(t('workshops.form.capacity', 'Aforo (plazas)'), form.capacity_workshop === '' ? t('workshops.editor.noLimit', 'Sin límite') : form.capacity_workshop, 3)}
              {row(t('workshops.editor.access', 'Quién puede reservar plaza'), form.free_workshop ? t('workshops.access.free', 'Gratis') : (
                <>
                  {t('workshops.access.members', 'Gratis para socios/as')}
                  {' · '}
                  {t('workshops.editor.priceShort', 'Precio sin ser socio/a')}: {form.price_workshop ? formatPrice(form.price_workshop) : '—'}
                </>
              ), 1)}
            </>
          )}
          {row(contest ? t('contests.editor.organizers', 'Organizan') : t('workshops.form.hosts', 'Talleristas'), names || '—', 3)}
          {row(
            contest ? t('contests.editor.description', 'Descripción y bases') : t('workshops.form.description', 'Descripción'),
            hasText(form.description_workshop) ? <span className="workshop-editor__excerpt" lang="es">{form.description_workshop}</span> : '—',
            2
          )}
          {row(t('contentLang.reviewLabel', 'Idiomas'), langsFilled.map((l) => LANG_NAMES[l]).join(', ') || LANG_NAMES.es, 2)}
          {editingId && row(t('editor.status.label', 'Estado'), review === 'pending' ? t('contests.review.pending', 'En revisión')
            : review === 'rejected' ? t('contests.review.rejected', 'Devuelto') : t('editor.status.published', 'Publicado'))}
        </dl>

        {/* Who publishes it: every super admin approves it — the president
            publishes directly. */}
        <p className="cine-note">
          {review === 'pending'
            ? t('review.editor.notePending', 'Si guardas cambios, se borran las aprobaciones que ya tiene: todos los super admins tendrán que aprobarlo de nuevo.')
            : !needsReview
            ? t('review.editor.notePresident2', 'Como presidencia, puedes publicarlo directamente o enviarlo a revisión para que lo aprueben antes los demás super admins (tu aprobación ya cuenta).')
            : editingId && review === 'approved'
            ? t('review.editor.notePublished', 'Si guardas cambios, vuelve a revisión y deja de verse hasta que lo aprueben de nuevo todos los super admins.')
            : t('contests.editor.reviewNote', 'Al guardarlo se envía a revisión: se publicará cuando lo aprueben todos los super admins.')}
          {dirty && editingId && <strong> {t('workshops.editor.unsaved', 'Hay cambios sin guardar.')}</strong>}
        </p>

        {/* The other actions; the main one is in the bar at the bottom. */}
        <div className="pub-review__actions">
          {editingId && (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => openWorkshop(editing)}>
              <ExternalLink size={18} />
              <span>{contest ? t('contests.editor.view', 'Ver la convocatoria') : t('workshops.editor.view', 'Ver el taller')}</span>
            </button>
          )}
          {/* The president chooses: publish it (or save it published), or
              have the other super admins review it first. */}
          {!needsReview && review !== 'pending' && (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => save({ askReview: true })} disabled={saving} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
              <UserCheck size={18} />
              <span>{editingId && review === 'approved'
                ? t('editorial.editor.saveAndReview', 'Guardar y volver a revisión')
                : t('editor.wizard.submitReview', 'Enviar a revisión')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
  // The main action: publish or send to review what isn't yet; save the rest.
  const publishes = !editingId || review === 'rejected';
  const finalLabel = saving ? t('editor.saving')
    : publishes && !needsReview ? t('editor.wizard.publish', 'Publicar')
    : !editingId ? t('contests.editor.submit', 'Enviar a revisión')
    : review === 'rejected' ? t('contests.editor.resubmit', 'Enviar de nuevo a revisión')
    : needsReview && review === 'approved' ? t('editorial.editor.saveAndReview', 'Guardar y volver a revisión')
    : t('editor.wizard.saveChanges', 'Guardar cambios');

  const backdrop = view === 'mine' ? mineCover : coverPreview;

  return (
    <div className={`article-editor-blocks is-cine workshop-editor ${view === 'mine' ? 'is-mine' : ''}`} style={{ '--cine-dir': stage.dir }}>
      {/* The cover stays behind the whole process; in full on its step. */}
      <div className={`cine-backdrop ${view === 'mine' ? '' : step === TOTAL_STEPS ? 'is-off' : coverPreview && step === 2 ? 'is-strong' : ''}`} aria-hidden="true">
        {backdrop && <div key={backdrop} className="cine-backdrop__img" style={{ backgroundImage: `url("${backdrop}")` }} />}
      </div>
      {view === 'wizard' && (
        <div className="cine-line" aria-hidden="true"><span style={{ transform: `scaleX(${step / TOTAL_STEPS})` }} /></div>
      )}
      <div className="editor-container pub-editor">
        <header className="pub-editor-header">
          <div className="pub-editor-toolbar">
            {view === 'wizard' && (
              <button type="button" className="pub-btn pub-btn--ghost" onClick={() => { setView('mine'); window.scrollTo(0, 0); }} title={t('workshops.editor.mine.button', 'Mis talleres y convocatorias')}>
                <CalendarDays size={18} />
                <span className="pub-btn__text">{t('workshops.editor.mine.button', 'Mis talleres y convocatorias')}</span>
              </button>
            )}
            <button
              type="button"
              className="pub-editor-close"
              onClick={close}
              title={t('workshops.editor.close', 'Cerrar el editor de talleres')}
              aria-label={t('workshops.editor.close', 'Cerrar el editor de talleres')}
            >
              <X size={24} />
            </button>
          </div>

          {view === 'wizard' && (
            <h1 className="pub-editor-title cine-hidden">
              {contest
                ? (editingId ? t('contests.edit', 'Editar convocatoria') : t('contests.editor.createTitle', 'Crea una convocatoria'))
                : editingId ? t('workshops.edit', 'Editar taller') : t('workshops.editor.createTitle', 'Crea un taller')}
            </h1>
          )}

          {view === 'wizard' && (
            <nav className="pub-progress" aria-label={contest ? t('contests.editor.stepsLabel', 'Pasos de la convocatoria') : t('workshops.editor.stepsLabel', 'Pasos del taller')}>
              <ol className="pub-steps">
                {STEPS.map(({ n, short }) => {
                  const state = n < step ? 'is-done' : n === step ? 'is-current' : 'is-next';
                  const clickable = n !== step && canVisitStep(n);
                  return (
                    <li key={n} className={`pub-step ${state}`}>
                      <button
                        type="button"
                        className="pub-step__btn"
                        onClick={() => clickable && setStep(n)}
                        disabled={!clickable && n !== step}
                        aria-current={n === step ? 'step' : undefined}
                      >
                        <span className="pub-step__bar" aria-hidden="true" />
                        <span className="pub-step__num">
                          {String(n).padStart(2, '0')}
                          {n < step && <Check size={13} className="pub-step__check" />}
                        </span>
                        <span className="pub-step__label">{short}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
        </header>

        {view === 'wizard' && (
          <div className="pub-wizard">
            {/* Waiting for review, or sent back: why. */}
            {editingId && review === 'pending' && (
              <div className="editor-review-banner" role="status">
                <strong>{t('editor.review.pendingTitle', 'En revisión')}</strong>
                <p>{t('editor.review.pendingBody', 'Se publicará cuando lo aprueben todos los super admins.')}</p>
              </div>
            )}
            {editingId && review === 'rejected' && (
              <div className="editor-rejection-banner" role="alert">
                <strong>{t('editor.rejection.title')}</strong>
                <p>{editing.rejection_reason_workshop || t('contests.review.noReason', 'sin motivo')}</p>
              </div>
            )}

            <section
              key={stage.n}
              className={`pub-step-panel cine-stage cine-stage--${STAGE_LOOK[stage.n]} ${stage.leaving ? 'is-leaving' : ''}`}
              aria-labelledby="ws-step-title"
            >
              <div className="cine-hidden">
                <span>
                  {t('editor.wizard.stepOf', { n: stage.n, total: TOTAL_STEPS, defaultValue: 'Paso {{n}} de {{total}}' })}
                </span>
                <h2 id="ws-step-title">{STEPS[stage.n - 1].long}</h2>
              </div>
              {stage.n === 1 && stepKind}
              {stage.n === 2 && stepTexts}
              {stage.n === 3 && (contest ? stepContestDates : stepWhere)}
              {stage.n === 4 && stepReview}
            </section>

            <div className={`pub-wizard-footer ${step === TOTAL_STEPS ? 'is-final' : ''}`}>
              <div className="pub-wizard-footer__side">
                {step > 1 && (
                  <button type="button" className="pub-btn pub-btn--ghost" onClick={goPrev}>
                    <ChevronLeft size={18} />
                    <span>{t('editor.wizard.prev', 'Anterior')}</span>
                  </button>
                )}
              </div>
              {/* Not when it was sent back: saving it sends it again, and that's
                  the last step's button. */}
              {step < TOTAL_STEPS && editingId && review !== 'rejected' && (
                <button type="button" className="pub-btn pub-btn--ghost" onClick={() => save()} disabled={saving}>
                  <Save size={18} />
                  <span>{saving ? t('editor.saving') : t('editor.wizard.saveChanges', 'Guardar cambios')}</span>
                </button>
              )}
              <div className="pub-wizard-footer__side pub-wizard-footer__side--end">
                {step < TOTAL_STEPS ? (
                  <button type="button" className="pub-btn pub-btn--primary" onClick={goNext}>
                    <span>{t('editor.wizard.next', 'Siguiente')}</span>
                    <ChevronRight size={18} />
                  </button>
                ) : (
                  <button type="button" className="pub-btn pub-btn--primary" onClick={() => save()} disabled={saving}>
                    {publishes ? <Send size={18} /> : <Save size={18} />}
                    <span>{finalLabel}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'mine' && (
          <MyWorkshops
            workshops={mine}
            loaded={listLoaded}
            current={editingId || dirty ? { title: form.title_workshop.trim() } : null}
            everyone={isSuperAdmin}
            canCreate={canCreate}
            seeing={seeing}
            onSee={setSeeing}
            onContinue={() => { setView('wizard'); window.scrollTo(0, 0); }}
            onNew={startNew}
            onEdit={editFromList}
            onView={openWorkshop}
            onDelete={removeWorkshop}
          />
        )}
      </div>
      {curtain}
    </div>
  );
}

export default WorkshopEditor;
