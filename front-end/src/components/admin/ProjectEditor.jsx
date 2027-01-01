// front-end/src/components/admin/ProjectEditor.jsx
//
// A project's editor, made of the creator's pieces (CineKit.jsx,
// CreatorCine.css): one page, with its cover behind and its title, subtitle
// and description written in place; under them, folded with what they hold,
// the original's language, its type and format, its sections and who signs it;
// and then its publications. It takes the creator's place
// (ArticleEditorBlocks.jsx), opened from its first step («Editar proyecto»)
// or from the project's page.
// Nothing changes until it's saved — the cover included. Who publishes it:
// back-end utils/review.js.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Save, Send, UserCheck, X } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { useAlwaysIn, useSectionCatalog } from '../../app_context/useSectionCatalog';
import axiosInstance from '../../utils/axiosConfig';
import { CONTENT_LANGS, LANG_NAMES, articleTitle, baseLang, changeOriginal, hasLang, hasText, parseTranslations, withTranslation } from '../../utils/contentLang';
import { articleAuthors, articleDate } from '../../utils/articleFilters';
import { localDate } from '../../utils/locale';
import { textJob, translateJobs } from '../../utils/machineTranslate';
import { PROJECT_FORMATS, PROJECT_TYPES, projectFormatLabel, projectTypeLabel } from '../../utils/projectKinds';
import { placesList, startingSections } from '../../utils/sections';
import TranslateBar from '../common/TranslateBar';
import AuthorsField from './AuthorsField';
import { CoverFrame, Fold, GrowingText } from './CineKit';
import { PublicationState } from './MyPublications';
import SectionsField from './SectionsField';
import { Thumb, adminImageUrl } from './permissions/AdminKit';
import useBackGuard from '../../hooks/useBackGuard';
import './ArticleEditorBlocks.css';
import './CreatorCine.css';
import './permissions/AdminCine.css';
import './MyPublications.css';
import './ProjectEditor.css';

const TITLE_MAX = 255;
const SUBTITLE_MAX = 100; // back-end utils/subtitle.js
// What's written in each language, and its column.
const TEXTS = { title: 'title_project', subtitle: 'subtitle_project', description: 'description_project' };

const authorsOf = (project) => {
  if (project.authors?.length) return project.authors;
  return project.author_id ? [{ id_user: project.author_id, name_user: project.author_name }] : [];
};
const toForm = (project, isSuperAdmin) => ({
  title_project: project.title_project || '',
  subtitle_project: project.subtitle_project || '',
  description_project: project.description_project || '',
  type_project: project.type_project || '',
  format_project: project.format_project || '',
  sections: startingSections(project, isSuperAdmin),
  lang_project: baseLang(project.lang_project),
  translations_project: parseTranslations(project.translations_project),
  authors: authorsOf(project).map((a) => a.id_user)
});

/** `onSaved(id)`: something was saved — resolves to the project as it is now.
 *  `onClose()`: back to where it was opened. `onEditPublication(article)`.
 *  `curtain`: the creator's ({ lower, raise }, useCurtain in CineKit.jsx): it
 *  has to outlive this page. */
export default function ProjectEditor({ project, onSaved, onClose, onEditPublication, curtain }) {
  const { t, i18n } = useTranslation();
  const { currentUser, isSuperAdmin, isArticleAuthor, canPublishDirectly } = useAuth();
  const { editors } = useMagazine();
  const { showSuccess, showError, showInfo } = useUI();
  const catalog = useSectionCatalog();
  const alwaysPlaces = useAlwaysIn({ project: true });
  const id = project.id_project;

  const [saved, setSaved] = useState(project); // as the server has it
  const [form, setForm] = useState(() => toForm(project, isSuperAdmin));
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(() => adminImageUrl(project.cover_image_project));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [titleError, setTitleError] = useState('');
  const main = form.lang_project;
  const [lang, setLang] = useState(main); // the one being written
  const [mtMade, setMtMade] = useState({});
  const [publications, setPublications] = useState(null);
  const status = saved.status_project || 'draft';

  const heading = useRef(null);
  const hero = useRef(null);
  const [heroSeen, setHeroSeen] = useState(true);
  const blobRef = useRef(null);

  // It comes in place of another page: from the top, and read from its name.
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    return () => { if (blobRef.current) URL.revokeObjectURL(blobRef.current); };
  }, []);
  // The cover is bright behind the title, and a trace behind the rest.
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setHeroSeen(entry.isIntersecting), { rootMargin: '-25% 0px 0px' });
    seen.observe(hero.current);
    return () => seen.disconnect();
  }, []);
  // What's in it: everything a super admin sees; for its authors, what's
  // published and their own.
  useEffect(() => {
    axiosInstance.get('/magazine-article', { params: { project_id: id, status: 'all' }, headers: { 'x-user-id': currentUser?.id_user } })
      .then((res) => setPublications([...(res.data?.data || [])].sort((a, b) => a.id_article - b.id_article)))
      .catch(() => setPublications([]));
  }, [id, currentUser?.id_user]);

  const change = (fields) => {
    setForm((f) => ({ ...f, ...(typeof fields === 'function' ? fields(f) : fields) }));
    setDirty(true);
  };

  // ---- Its texts, in each language ----
  const translating = lang !== main;
  const textOf = (l, field, from = form) => (l === from.lang_project
    ? from[TEXTS[field]]
    : from.translations_project[l]?.[field] || '');
  const withText = (l, field, text) => (f) => (l === f.lang_project
    ? { [TEXTS[field]]: text }
    : { translations_project: withTranslation(f.translations_project, l, field, text) });
  const write = (field) => (e) => {
    if (field === 'title' && !translating) setTitleError('');
    change(withText(lang, field, e.target.value));
  };
  const langsFilled = CONTENT_LANGS.filter((l) => (l === main ? hasText(form.title_project) : hasLang(form.translations_project, l)));
  const langSuffix = translating ? ` (${LANG_NAMES[lang]})` : '';
  const original = (field) => (translating && hasText(form[TEXTS[field]])
    ? <span className="pub-original">{t('contentLang.original', 'Original')}: {form[TEXTS[field]]}</span>
    : null);

  // The translator fills the EMPTY texts of `target`: offered while there's
  // one that `source` has.
  const missing = (source, target) => Object.keys(TEXTS).filter((field) => hasText(textOf(source, field)) && !hasText(textOf(target, field)));
  const toTranslate = mtMade[lang] || CONTENT_LANGS.some((l) => l !== lang && (l === main || !translating) && missing(l, lang).length > 0);
  const translate = async (source, target, onProgress) => {
    const fields = missing(source, target);
    if (!fields.length) {
      showInfo(t('mt.nothing', { lang: LANG_NAMES[target], defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
      return;
    }
    try {
      const out = await translateJobs(fields.map((field) => textJob(textOf(source, field))), source, target, onProgress);
      out.forEach((text, i) => change(withText(target, fields[i], text)));
      setMtMade((made) => ({ ...made, [target]: true }));
      showSuccess(t('mt.done', { lang: LANG_NAMES[target], defaultValue: 'Traducción hecha ({{lang}}): léela y corrígela antes de publicar.' }));
    } catch (err) {
      showError(err.message || t('mt.error', 'No se pudo traducir'));
    }
  };

  // Another language is the original's (utils/contentLang.js, changeOriginal).
  const chooseMain = (to) => {
    if (to === main) return;
    const swap = hasLang(form.translations_project, to);
    const out = changeOriginal({
      texts: Object.fromEntries(Object.keys(TEXTS).map((field) => [field, form[TEXTS[field]]])),
      translations: form.translations_project, from: main, to, swap
    });
    change({
      ...Object.fromEntries(Object.entries(TEXTS).map(([field, column]) => [column, out.texts[field]])),
      translations_project: out.translations,
      lang_project: to
    });
    setLang(to);
    setMtMade({});
    if (swap) {
      showInfo(t('mainLang.swapped', { to: LANG_NAMES[to], from: LANG_NAMES[main], defaultValue: 'La versión en {{to}} pasa a ser el original; lo que había en {{from}} se queda como versión.' }));
    } else {
      showInfo(t('mainLang.relabelled', { to: LANG_NAMES[to], defaultValue: 'Lo que ya has escrito cuenta ahora como el original en {{to}}.' }));
    }
  };

  // ---- Its cover ----
  const pickCover = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showError(t('editor.coverImage.mustBeImage'));
      return;
    }
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    blobRef.current = URL.createObjectURL(file);
    setCoverFile(file);
    setCoverPreview(blobRef.current);
    setDirty(true);
  };
  const removeCover = () => {
    setCoverFile(null);
    setCoverPreview(null);
    setDirty(true);
  };

  // ---- Saving ----
  const known = authorsOf(saved);
  const nameOf = (userId) => (editors.find((p) => p.id_user === userId) || known.find((p) => p.id_user === userId))?.name_user;

  // Its texts and cover. `review`: the president wants the others to approve
  // the change to something already published.
  const store = async (review) => {
    const headers = { 'x-user-id': currentUser?.id_user };
    const { authors, ...fields } = form;
    await axiosInstance.patch(`/magazine-project/update/${id}`, {
      ...fields,
      title_project: form.title_project.trim(),
      ...(authors.length ? {
        author_id: authors[0],
        author_name: nameOf(authors[0]),
        authors: authors.map((user_id, author_order) => ({ user_id, author_order }))
      } : {}),
      ...(review ? { send_to_review: true } : {})
    }, { headers });
    if (coverFile) {
      const data = new FormData();
      data.append('image', coverFile);
      await axiosInstance.post('/magazine-project/upload-cover-image', data, {
        headers: { ...headers, 'Content-Type': 'multipart/form-data', 'x-project-id': id }
      });
      setCoverFile(null);
    } else if (!coverPreview && saved.cover_image_project) {
      await axiosInstance.delete(`/magazine-project/remove-cover-image/${id}`, { headers });
    }
  };

  // 'draft': saved, and it goes on being edited. The others leave this page:
  // 'publish' (the president), 'review' (sent, or back to it) and 'save'.
  const save = async (intent) => {
    if (saving) return;
    if (!form.title_project.trim()) {
      setLang(main);
      setTitleError(t('editor.project.titleRequired'));
      setTimeout(() => document.getElementById('project-title')?.focus(), 0);
      return;
    }
    setSaving(true);
    try {
      await store(intent === 'review' && canPublishDirectly && status === 'published');
      const headers = { 'x-user-id': currentUser?.id_user };
      if (status === 'draft' && (intent === 'publish' || intent === 'review')) {
        // The president's is published by sending it, unless they ask for
        // the review.
        await axiosInstance.post(`/magazine-project/submit-for-approval/${id}`, canPublishDirectly && intent === 'review' ? { review: true } : {}, { headers });
      } else if (intent === 'publish') {
        await axiosInstance.patch(`/magazine-project/approve/${id}`, { now: true }, { headers });
      }
      const now = await onSaved(id) || saved;
      setDirty(false);
      if (intent === 'draft') {
        setSaved(now);
        setCoverPreview(adminImageUrl(now.cover_image_project));
        showSuccess(t('editor.project.draftSaved'));
        return;
      }
      const published = now.status_project === 'published';
      const moved = now.status_project !== status;
      const said = moved && await curtain.lower(published ? t('editor.status.published') : t('editor.review.statusShort'));
      if (!said) {
        if (published) showSuccess(moved ? t('project.editor.published', 'Proyecto publicado') : t('project.editor.saved', 'Cambios guardados'));
        else if (status === 'draft') showSuccess(t('editor.project.submittedForReview'));
        else showInfo(t('review.editor.backInReview', 'Guardado. Vuelve a revisión: se publicará cuando lo aprueben todos los super admins.'));
      }
      await onClose();
      if (said) curtain.raise();
    } catch (err) {
      console.error('Error saving the project:', err);
      showError(err.response?.data?.error || t('project.editor.saveError', 'No se ha podido guardar el proyecto'));
    } finally {
      setSaving(false);
    }
  };

  // ---- Leaving ----
  const mayLeave = () => !dirty || window.confirm(t('project.editor.confirmLeave', 'Tienes cambios sin guardar en el proyecto. ¿Salir igualmente?'));
  // The browser's «back»: the same as closing it.
  useBackGuard(() => () => { if (!saving && mayLeave()) onClose(); });

  const kind = [projectTypeLabel(form.type_project, t), projectFormatLabel(form.format_project, t)].filter(Boolean).join(' · ');
  const saveAndReview = t('editorial.editor.saveAndReview', 'Guardar y volver a revisión');
  // The main action, and the president's other ways.
  const mainAction = status === 'draft'
    ? (canPublishDirectly
      ? { intent: 'publish', label: t('editor.wizard.publish', 'Publicar'), Icon: Send }
      : { intent: 'review', label: t('editor.wizard.submitReview', 'Enviar a revisión'), Icon: Send })
    : canPublishDirectly
      ? { intent: 'save', label: t('editor.wizard.saveChanges', 'Guardar cambios'), Icon: Save }
      : { intent: 'review', label: saveAndReview, Icon: Save };
  const otherAction = !canPublishDirectly ? null
    : status === 'pending_approval'
      ? { intent: 'publish', label: t('editor.wizard.publish', 'Publicar'), Icon: Send }
      : {
        intent: 'review',
        label: status === 'draft' ? t('editor.wizard.submitReview', 'Enviar a revisión') : saveAndReview,
        hint: t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse'),
        Icon: UserCheck
      };

  return (
    <div className="article-editor-blocks is-cine project-editor">
      <div className={`cine-backdrop ${coverPreview && heroSeen ? 'is-strong' : ''}`} aria-hidden="true">
        {coverPreview && <div key={coverPreview} className="cine-backdrop__img" style={{ backgroundImage: `url("${coverPreview}")` }} />}
      </div>
      <div className="editor-container pub-editor">
        <header className="pub-editor-header">
          <div className="cine-name">
            <h1 ref={heading} tabIndex={-1}>{t('editor.project.editTitle')}</h1>
            <span className={`pub-state ${status === 'published' ? 'pub-state--on' : ''}`}>
              {status === 'published' ? t('editor.status.published')
                : status === 'pending_approval' ? t('editor.review.statusShort')
                : t('editor.status.draft')}
            </span>
          </div>
          <div className="pub-editor-toolbar">
            <button type="button" className="pub-editor-close" onClick={() => { if (mayLeave()) onClose(); }} disabled={saving} title={t('common.buttons.close')} aria-label={t('common.buttons.close')}>
              <X size={24} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="pub-wizard">
          {status === 'pending_approval' && (
            <div className="editor-review-banner" role="status">
              <strong>{t('editor.review.pendingTitle')}</strong>
              <p>{t('editor.review.pendingBody')}</p>
            </div>
          )}
          {status === 'draft' && saved.rejection_reason && (
            <div className="editor-rejection-banner" role="alert">
              <strong>{t('editor.rejection.title')}</strong>
              <p>{saved.rejection_reason}</p>
            </div>
          )}

          <main className="cine-page">
            {/* As it opens on its page: title, subtitle, description, cover. */}
            <div className="cine-hero" ref={hero}>
              <div className="cine-in">
                <TranslateBar main={main} value={lang} onChange={setLang} filled={langsFilled} onTranslate={toTranslate ? translate : undefined} made={!!mtMade[lang]} idPrefix="project" />
              </div>
              <div className="cine-band cine-in" style={{ '--i': 1 }}>
                <GrowingText
                  line
                  id="project-title"
                  lang={lang}
                  maxLength={TITLE_MAX}
                  value={textOf(lang, 'title')}
                  onChange={write('title')}
                  placeholder={(translating && form.title_project) || t('cine.titlePlaceholder', 'Escribe el título')}
                  className={`cine-write--title ${titleError ? 'input-error' : ''}`}
                  aria-label={`${t('editor.project.titleLabel').replace(' *', '')}${langSuffix}`}
                  aria-required={!translating}
                  aria-invalid={!!titleError}
                />
                {original('title')}
                {titleError && <span className="field-error-msg" role="alert">{titleError}</span>}
                <GrowingText
                  line
                  id="project-subtitle"
                  lang={lang}
                  maxLength={SUBTITLE_MAX}
                  value={textOf(lang, 'subtitle')}
                  onChange={write('subtitle')}
                  placeholder={(translating && form.subtitle_project) || t('editor.wizard.subtitleLabel', 'Subtítulo (opcional)')}
                  className="cine-write--subtitle"
                  aria-label={`${t('editor.project.subtitleLabel', 'Subtítulo del proyecto (opcional)')}${langSuffix}`}
                />
                <span className="pub-count">{textOf(lang, 'subtitle').length}/{SUBTITLE_MAX}</span>
                {original('subtitle')}
              </div>
              <div className="cine-body cine-in" style={{ '--i': 2.4 }}>
                <div>
                  <GrowingText
                    id="project-description"
                    lang={lang}
                    value={textOf(lang, 'description')}
                    onChange={write('description')}
                    placeholder={(translating && form.description_project) || t('editor.project.descriptionPlaceholder')}
                    className="cine-write--excerpt"
                    aria-label={`${t('editor.project.descriptionLabel')}${langSuffix}`}
                  />
                  {original('description')}
                </div>
                <CoverFrame id="project-cover" label={t('editor.project.coverLabel')} preview={coverPreview} onPick={pickCover} onRemove={removeCover} />
              </div>
            </div>

            <div className="cine-page__rest">
              <div className="cine-folds cine-in" style={{ '--i': 3.4 }}>
                <Fold title={t('project.editor.kind', 'Tipo y formato')} summary={kind || t('project.editor.noKind', 'Sin definir')}>
                  <div className="cine-fields project-editor__kind">
                    {[
                      ['type_project', t('editor.project.typeLabel'), t('editor.project.selectType'), PROJECT_TYPES],
                      ['format_project', t('editor.project.formatLabel'), t('editor.project.selectFormat'), PROJECT_FORMATS]
                    ].map(([column, label, none, options]) => (
                      <div className="form-group" key={column}>
                        <label htmlFor={column}>{label}</label>
                        <select id={column} value={form[column]} onChange={(e) => change({ [column]: e.target.value })}>
                          <option value="">{none}</option>
                          {options.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                </Fold>
                <Fold title={t('project.editor.mainLang', 'Idioma del original')} summary={LANG_NAMES[main]}>
                  <div className="cine-choices project-editor__langs" role="group" aria-label={t('project.editor.mainLang', 'Idioma del original')}>
                    {CONTENT_LANGS.map((l) => (
                      <button key={l} type="button" lang={l} className={`pub-choice ${l === main ? 'is-selected' : ''}`} aria-pressed={l === main} onClick={() => chooseMain(l)}>
                        <span className="pub-choice__title">{LANG_NAMES[l]}</span>
                      </button>
                    ))}
                  </div>
                </Fold>
                <Fold title={t('sections.editor.legend', 'Secciones de la revista')} summary={placesList(alwaysPlaces, form.sections, catalog)}>
                  <SectionsField project of={saved} value={form.sections} onChange={(sections) => change({ sections })} idPrefix="project-section" />
                </Fold>
                <Fold title={t('editor.authors.label')} summary={form.authors.map(nameOf).filter(Boolean).join(', ') || saved.author_name || '—'}>
                  <AuthorsField id="project-add-author" publication={form.title_project} value={form.authors} onChange={(authors) => change({ authors })} people={editors} known={known} />
                </Fold>
              </div>

              <section className="cine-in" style={{ '--i': 4.2 }} aria-labelledby="project-publications">
                <h2 className="cine-related__heading" id="project-publications">{t('editor.project.articlesLabel')}</h2>
                {publications?.length === 0 && (
                  <p className="cine-note">{t('project.editor.empty', 'Aún no hay ninguna. Al escribir una publicación, elige este proyecto en el primer paso.')}</p>
                )}
                {publications?.length > 0 && (
                  <ul className="adm-list project-editor__list">
                    {publications.map((a) => {
                      const mine = isSuperAdmin || isArticleAuthor(a);
                      const edit = () => { if (mayLeave()) onEditPublication(a); };
                      const title = articleTitle(a, i18n.language);
                      const when = articleDate(a);
                      return (
                        <li key={a.id_article} className="adm-row">
                          <Thumb src={adminImageUrl(a.cover_image_article)} of={title} />
                          <span className="adm-item__text">
                            {mine
                              ? <button type="button" className="adm-item__title adm-row__open" onClick={edit} title={t('common.buttons.edit', 'Editar')}>{title}</button>
                              : <span className="adm-item__title">{title}</span>}
                            <span className="adm-item__over pub-states">
                              <PublicationState of={a} />
                              <span>
                                {[articleAuthors(a).map((p) => p.name).join(', '), when && localDate(when, { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                          </span>
                          {mine && (
                            <span className="adm-row__actions">
                              <button type="button" className="adm-btn adm-btn--line" onClick={edit} aria-label={`${t('common.buttons.edit', 'Editar')}: ${title}`}>{t('common.buttons.edit', 'Editar')}</button>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Who publishes it (back-end utils/review.js), and the
                  president's other way. */}
              <div className="project-editor__end cine-in" style={{ '--i': 4.8 }}>
                <p className="cine-note">
                  {canPublishDirectly
                    ? (status === 'draft'
                      ? t('review.editor.notePresident2', 'Como presidencia, puedes publicarlo directamente o enviarlo a revisión para que lo aprueben antes los demás super admins (tu aprobación ya cuenta).')
                      : t('review.editor.notePresident', 'Como presidencia, lo que publicas sale directamente, sin esperar a los demás super admins.'))
                    : status === 'published'
                      ? t('review.editor.notePublished', 'Si guardas cambios, vuelve a revisión y deja de verse hasta que lo aprueben de nuevo todos los super admins.')
                      : status === 'pending_approval'
                        ? t('review.editor.notePending', 'Si guardas cambios, se borran las aprobaciones que ya tiene: todos los super admins tendrán que aprobarlo de nuevo.')
                        : t('review.editor.noteDraft', 'Todo lo que se publica en la revista lo aprueban antes todos los super admins.')}
                </p>
                {otherAction && (
                  <div className="pub-review__actions">
                    <button type="button" className="pub-btn pub-btn--ghost" onClick={() => save(otherAction.intent)} disabled={saving} title={otherAction.hint}>
                      <otherAction.Icon size={18} aria-hidden="true" />
                      <span>{otherAction.label}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </main>

          <div className="pub-wizard-footer is-final">
            {status === 'draft' ? (
              <button type="button" className={`pub-btn pub-btn--ghost pub-autosave ${dirty ? '' : 'is-quiet'}`} onClick={() => save('draft')} disabled={saving || !dirty}>
                {dirty ? <Save size={18} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
                <span>{dirty ? t('editor.project.saveDraftButton') : t('autosave.saved', 'Guardado')}</span>
              </button>
            ) : <span />}
            <div className="pub-wizard-footer__side pub-wizard-footer__side--end">
              <button type="button" className="pub-btn pub-btn--primary" onClick={() => save(mainAction.intent)} disabled={saving}>
                <mainAction.Icon size={18} aria-hidden="true" />
                <span>{saving ? t('editor.saving') : mainAction.label}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
