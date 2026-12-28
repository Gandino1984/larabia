// magazine-front/src/components/admin/ArticleEditorBlocks.jsx
import { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import {
  Plus, Save, ArrowLeft, Edit, Trash2, FileText, Image as ImageIcon, Video, FolderPlus, FolderOpen, File as FileIcon,
  X, User, Eye, Check, ChevronLeft, ChevronRight, Send, Undo2, Layers, Library, AlertCircle, AudioWaveform, ExternalLink, Newspaper, UserCheck, Languages
} from 'lucide-react';
import TextBlock from './blocks/TextBlock';
import ImageBlock from './blocks/ImageBlock';
import IframeBlock from './blocks/IframeBlock';
import LangSwitch from '../common/LangSwitch';
import { PROJECT_TYPES, PROJECT_FORMATS } from '../../utils/projectKinds';
import { CONTENT_LANGS, LANG_NAMES, baseLang, changeOriginal, parseTranslations, hasText, hasLang, withTranslation } from '../../utils/contentLang';
import { textJob, htmlJob, translateJobs } from '../../utils/machineTranslate';
import HScrollEditor from './HScrollEditor';
import MicroPerfilEditor, { AUDIO_CAPTION_MAX } from './MicroPerfilEditor';
import { isPieceComplete, pieceForSave } from '../../paisaje/integration/soundscape';
// Paisaje sonoro editor (engine + 4 converters + d3-geo): loaded on demand.
const PaisajeEditor = lazy(() => import('../../paisaje/integration/PaisajeEditor'));
import LoadFailBoundary from '../common/LoadFailBoundary';
import ArticleFilters from '../common/ArticleFilters';
import SectionPicker from '../common/SectionPicker';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { sectionsOf, requestedSectionsOf, sameKey, sectionList } from '../../utils/sections';
import { CATEGORIES, PICKABLE_CATEGORIES, EMPTY_ARTICLE_FILTERS, applyArticleFilters, categoryLabelKey, categoryLabel as categoryName } from '../../utils/articleFilters';
// The shared client: it sends the signed session (utils/axiosConfig.js). A
// bare axios sent only x-user-id, which the server refuses since sessions are
// signed — the creator's projects (list, create, save, cover, review, delete)
// failed with 401 (2026-12-28).
import axiosInstance from '../../utils/axiosConfig';
import './ArticleEditorBlocks.css';
import { userPhotoUrl } from '../../utils/userPhoto';

// Decide which editor UI to show for an article: comic panels win, then the
// category-driven micro-perfil format, otherwise the regular block editor.
const detectContentType = (blocks, category) => {
  if (blocks?.some(b => b.block_type === 'comic_panel')) return 'cómic';
  if (blocks?.some(b => b.block_type === 'paisaje')) return 'paisaje';
  // An editorial (back-end utils/editorialReview.js): text, image and
  // multimedia blocks, like a regular article.
  if ((category || '').trim().toLowerCase() === 'editorial') return 'editorial';
  if ((category || '').toLowerCase() === 'micro-perfiles') return 'microperfil';
  return 'regular';
};

// A block counts as content once it has something in it (empty blocks are
// skipped on save).
const isBlockComplete = (block) => {
  if (block.block_type === 'text') return !!(block.content && block.content.trim() !== '');
  if (block.block_type === 'image') return !!(block.image_url && block.image_url.trim() !== '');
  if (block.block_type === 'iframe') return !!(block.iframe_url && block.iframe_url.trim() !== '');
  if (block.block_type === 'paisaje') return isPieceComplete(block.soundscape_data);
  if (block.block_type === 'comic_panel') {
    if (block.interaction_type === 'iframe') return !!(block.interaction_data && block.interaction_data.trim() !== '');
    if (block.soundscape_data) return isPieceComplete(block.soundscape_data);
    return !!(block.image_url && block.image_url.trim() !== '');
  }
  return false;
};

// Project classification options (new-project step + edit-project modal):
// utils/projectKinds.js.

// A line under the title of an article or a project (back-end utils/subtitle.js).
const SUBTITLE_MAX = 100;
const EMPTY_WIZARD_PROJECT = { title_project: '', subtitle_project: '', description_project: '', type_project: '', format_project: '', sections: [], translations_project: {} };
const TOTAL_STEPS = 6;

function ArticleEditorBlocks() {
  const { currentUser, isArticleAuthor, isSuperAdmin, canPublishDirectly, canCreateContent } = useAuth();
  const {
    editorArticles,
    fetchEditorArticles,
    fetchArticles,
    editors,
    fetchEditors,
    selectedArticle,
    setSelectedArticle,
    createArticle,
    updateArticle,
    deleteArticle,
    uploadCoverImage,
    fetchBlocksByArticleId,
    createBlock,
    updateBlock,
    deleteBlock,
    reorderBlocks,
    uploadBlockImage,
    uploadPanelAudio,
    submitForApproval,
    revertToDraft,
    fetchArticleById,
    // The project shown on its page (refreshed after editing it from there).
    setSelectedProject: setPageProject
  } = useMagazine();
  const {
    showSuccess, showError, showInfo, navigateToHome, navigateToArticlesList, navigateToArticle, showEditor,
    openEditorToEdit, setOpenEditorToEdit, editorInitialView, editorReturnTo,
    editorProjectToEdit, setEditorProjectToEdit, returnToProjectDetail,
    editorPreset, setEditorPreset, navigateToEditorial
  } = useUI();
  const { t } = useTranslation();

  // Who can be credited: refreshed when the creator opens, so someone a super
  // admin has just signed up in «Autoras/es» is already on the list.
  useEffect(() => { fetchEditors?.(); }, [fetchEditors]);

  // The creator is a step-by-step process ('wizard'); the author's own list
  // lives apart in "Mis publicaciones" ('mine').
  const [view, setView] = useState(editorInitialView || 'wizard');
  const [step, setStep] = useState(1);
  // Step 1: the publication goes in a new project, an existing one or none.
  const [projectMode, setProjectMode] = useState(null); // 'new' | 'existing' | 'none' | null
  // The new project being set up in the wizard (created on the first save).
  const [wizardProject, setWizardProject] = useState(EMPTY_WIZARD_PROJECT);
  const [wizardProjectCoverFile, setWizardProjectCoverFile] = useState(null);
  const [wizardProjectCoverPreview, setWizardProjectCoverPreview] = useState(null);
  const [editingArticle, setEditingArticle] = useState(null);
  // Magazine sections (header buttons) a publication also appears in —
  // approved by a super admin (utils/sections.js).
  const sectionCatalog = useSectionCatalog();
  // What the section picker starts with for an article / a project: its
  // author edits what they asked for while it's pending; a super admin, the
  // approved sections.
  const startingSections = (pub) => {
    const asked = requestedSectionsOf(pub);
    return !isSuperAdmin && asked !== null ? asked : sectionsOf(pub);
  };
  const sameSections = (a, b) => a.length === b.length && a.every((k) => b.some((x) => sameKey(x, k)));
  // Under a section picker: who decides, and what readers see meanwhile.
  const sectionsNote = (pub, value) => {
    const live = pub ? sectionsOf(pub) : [];
    const asked = pub ? requestedSectionsOf(pub) : null;
    const published = !!pub && (pub.status_article ?? pub.status_project) === 'published';
    const none = t('sections.none', 'ninguna');
    // Super admins place it in sections directly (the content itself goes
    // through the review of every super admin).
    if (isSuperAdmin) {
      return asked !== null ? (
        <p className="pub-step-note">
          {t('sections.editor.requestedBy', {
            list: sectionList(asked, sectionCatalog, none),
            defaultValue: 'Su autora o autor pidió: {{list}}. Puedes aprobarlo en Admin › Pendientes o dejar marcadas aquí las secciones definitivas.'
          })}
        </p>
      ) : null;
    }
    return (
      <>
        <p className="pub-step-note">
          {t('sections.editor.approvalNote', 'Las secciones las valida el equipo de edición antes de publicarlas; si no encajan, pueden cambiarlas.')}
        </p>
        {published && !sameSections(value, live) && (
          <p className="pub-step-note">
            {t('sections.editor.pendingChange', {
              list: sectionList(live, sectionCatalog, none),
              defaultValue: 'Ahora aparece en: {{list}}. Tu cambio quedará pendiente hasta que se apruebe.'
            })}
          </p>
        )}
      </>
    );
  };
  const [formData, setFormData] = useState({
    title_article: '',
    subtitle_article: '',
    excerpt_article: '',
    category_article: 'general',
    authors: [currentUser?.id_user].filter(Boolean),
    project_id: '',
    status_article: 'draft',
    featured_article: false,
    sections: [],
    // The language it's written in (step 1), and its title / excerpt in the
    // others (utils/contentLang.js).
    lang_article: 'es',
    translations_article: {}
  });
  const mainLang = baseLang(formData.lang_article);
  const [selectedAuthorToAdd, setSelectedAuthorToAdd] = useState('');
  const [coverImageFile, setCoverImageFile] = useState(null);
  const [coverImagePreview, setCoverImagePreview] = useState(null);
  // Project cover image (separate from the article cover above).
  const [projectCoverFile, setProjectCoverFile] = useState(null);
  const [projectCoverPreview, setProjectCoverPreview] = useState(null);
  const [blocks, setBlocks] = useState([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [projects, setProjects] = useState([]);
  const [selectedProjectFormat, setSelectedProjectFormat] = useState(null);
  const [articleContentType, setArticleContentType] = useState('regular');
  const [showProjectModal, setShowProjectModal] = useState(false);
  // null = creating a new project; an id = editing/continuing an existing draft.
  const [editingProjectId, setEditingProjectId] = useState(null);
  // Articles (incl. comics) that belong to the project being edited, so the
  // author can jump straight into editing their panels in the article creator.
  const [projectArticles, setProjectArticles] = useState([]);
  // "Mis publicaciones": category / project / author / date filters + sort.
  const [mineFilters, setMineFilters] = useState(EMPTY_ARTICLE_FILTERS);
  // Editor article-list filter: 'all' | 'draft' | 'pending_approval' | 'published'.
  const [articleListFilter, setArticleListFilter] = useState('all');
  const [newProjectData, setNewProjectData] = useState({
    title_project: '',
    subtitle_project: '',
    description_project: '',
    type_project: '',
    format_project: '',
    status_project: 'published',
    sections: [],
    lang_project: 'es',
    translations_project: {}
  });
  const modalMainLang = baseLang(newProjectData.lang_project);
  const [newProjectAuthors, setNewProjectAuthors] = useState([]);
  // The language being written: the original's (mainLang) or a version in
  // another one — in the creator's steps, and in the project modal.
  const [editLang, setEditLang] = useState('es');
  // La Rabia's own translator (utils/machineTranslate.js): what it's doing
  // now ({ scope, target, done, total }) and the versions it has just made.
  const [mt, setMt] = useState(null);
  const [mtMade, setMtMade] = useState({});
  const [projectEditLang, setProjectEditLang] = useState('es');
  const [selectedProjectAuthorToAdd, setSelectedProjectAuthorToAdd] = useState('');

  // Fetch available projects on mount
  // Re-run once the logged-in user is known so the auth header is sent and the
  // author's own drafts/pending come back (not just published content).
  useEffect(() => {
    if (currentUser?.id_user) fetchProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id_user]);

  // Fetch articles (including the author's own drafts) for the editor list
  useEffect(() => {
    fetchEditorArticles();
  }, [fetchEditorArticles]);

  // Open on the requested view ("Mis publicaciones" from the articles section).
  useEffect(() => {
    if (showEditor) setView(editorInitialView || 'wizard');
  }, [showEditor, editorInitialView]);

  // «Escribir una editorial» (the Editorial page): a new publication that
  // starts as an editorial.
  useEffect(() => {
    if (!showEditor || editorPreset !== 'editorial' || openEditorToEdit) return;
    resetForm();
    selectEditorial();
    setView('wizard');
    setEditorPreset(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showEditor, editorPreset, openEditorToEdit]);

  // The content mark (step 5) clears as soon as there is some content.
  useEffect(() => {
    if (blocks.some(isBlockComplete)) clearFieldError('content');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks]);

  // Each step / view starts at the top of the page.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step, view]);

  // Detect project format when project_id changes. A comic project suggests the
  // comic content type for a new, still-empty publication (never a lock).
  useEffect(() => {
    if (formData.project_id) {
      const selectedProject = projects.find(p => p.id_project === parseInt(formData.project_id));
      if (selectedProject) {
        setSelectedProjectFormat(selectedProject.format_project);
        if (!editingArticle && selectedProject.format_project === 'cómic' && !blocks.some(isBlockComplete)) {
          setArticleContentType('cómic');
        }
      }
    } else {
      setSelectedProjectFormat(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.project_id, projects]);

  // Load selected article for editing when editor opens via Edit button from ArticleDetail
  // openEditorToEdit flag ensures this only triggers when coming from an explicit Edit action,
  // not when the editor is opened to create a new article (the header's «Publica», etc.)
  useEffect(() => {
    if (showEditor && selectedArticle && !editingArticle && openEditorToEdit) {
      setEditingArticle(selectedArticle);
      const authorIds = selectedArticle.authors?.map(a => a.id_user) ||
                       (selectedArticle.author_id ? [selectedArticle.author_id] : []);
      setFormData({
        title_article: selectedArticle.title_article,
        subtitle_article: selectedArticle.subtitle_article || '',
        excerpt_article: selectedArticle.excerpt_article || '',
        category_article: selectedArticle.category_article || 'general',
        authors: authorIds,
        project_id: selectedArticle.project_id || '',
        status_article: selectedArticle.status_article,
        featured_article: selectedArticle.featured_article,
        sections: startingSections(selectedArticle),
        lang_article: baseLang(selectedArticle.lang_article),
        translations_article: parseTranslations(selectedArticle.translations_article)
      });
      setEditLang(baseLang(selectedArticle.lang_article));

      // Detect content type from blocks + category (micro-perfil is category-driven).
      setArticleContentType(detectContentType(selectedArticle.blocks, selectedArticle.category_article));
      loadArticleBlocks(selectedArticle.id_article, selectedArticle.category_article);
      setProjectMode(selectedArticle.project_id ? 'existing' : 'none');
      setView('wizard');
      setStep(1);

      // Set cover image preview if exists
      if (selectedArticle.cover_image_article) {
        const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
        const coverUrl = selectedArticle.cover_image_article.startsWith('http')
          ? selectedArticle.cover_image_article
          : selectedArticle.cover_image_article.startsWith('/')
            ? `${apiUrl}${selectedArticle.cover_image_article}`
            : `${apiUrl}/${selectedArticle.cover_image_article}`;
        setCoverImagePreview(coverUrl);
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });

      // Clear selectedArticle and reset the edit intent flag after loading
      setSelectedArticle(null);
      setOpenEditorToEdit(false);
    }
  }, [showEditor, selectedArticle, editingArticle, openEditorToEdit]);

  const fetchProjects = async () => {
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      // Send identity so the back-end applies role visibility: authors also get
      // their own draft/pending projects (not just published ones) to attach to.
      const response = await axiosInstance.get(`${apiUrl}/magazine-project`, {
        headers: { 'x-user-id': currentUser?.id_user }
      });

      if (response.data && response.data.data) {
        setProjects(response.data.data);
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
      // Don't show error to user, just fail silently
    }
  };

  const handleProjectInputChange = (e) => {
    const { name, value } = e.target;
    setNewProjectData({
      ...newProjectData,
      [name]: value
    });
  };

  const handleProjectCoverChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!file.type.startsWith('image/')) {
        showError(t('editor.coverImage.mustBeImage'));
        e.target.value = '';
        return;
      }
      setProjectCoverFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setProjectCoverPreview(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveProjectCover = async () => {
    const hadNewFile = !!projectCoverFile;
    setProjectCoverFile(null);
    setProjectCoverPreview(null);
    const input = document.getElementById('project_cover');
    if (input) input.value = '';
    // If we're clearing an already-saved cover (not just an unsaved pick),
    // remove it on the server too.
    if (editingProjectId && !hadNewFile) {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
        await axiosInstance.delete(`${apiUrl}/magazine-project/remove-cover-image/${editingProjectId}`, {
          headers: { 'x-user-id': currentUser?.id_user }
        });
        await fetchProjects();
      } catch (error) {
        console.error('Error removing project cover:', error);
      }
    }
  };

  const handleAddProjectAuthor = (rawId) => {
    const authorId = parseInt(rawId);
    if (!authorId) return;
    if (newProjectAuthors.some(a => a.id_user === authorId)) {
      showError(t('editor.author.alreadyAdded'));
      return;
    }
    const editor = editors.find(e => e.id_user === authorId);
    if (editor) {
      const added = { id_user: editor.id_user, name_user: editor.name_user, image_user: editor.image_user, author_invite_status: editor.author_invite_status };
      if (writesOnBehalf(editor, newProjectAuthors.map(a => a.id_user))) {
        setNewProjectAuthors([added]);
        showInfo(onBehalfNotice(editor));
      } else {
        setNewProjectAuthors(prev => [...prev, added]);
      }
    }
    setSelectedProjectAuthorToAdd('');
  };

  const handleRemoveProjectAuthor = (userId) => {
    if (newProjectAuthors.length <= 1) {
      showError(t('editor.author.atLeastOne'));
      return;
    }
    setNewProjectAuthors(newProjectAuthors.filter(a => a.id_user !== userId));
  };

  // Build the content payload from the current modal state (no status — status
  // is managed separately so editing an existing project never changes it by
  // surprise).
  const buildProjectPayload = () => {
    const primaryAuthor = newProjectAuthors[0] || { id_user: currentUser.id_user, name_user: currentUser.name_user };
    return {
      title_project: newProjectData.title_project,
      subtitle_project: newProjectData.subtitle_project || '',
      description_project: newProjectData.description_project,
      type_project: newProjectData.type_project,
      format_project: newProjectData.format_project,
      sections: newProjectData.sections,
      lang_project: modalMainLang,
      translations_project: newProjectData.translations_project || null,
      author_id: primaryAuthor.id_user,
      author_name: primaryAuthor.name_user,
      authors: newProjectAuthors.map((a, index) => ({ user_id: a.id_user, author_order: index }))
    };
  };

  // Create the project on first save, then update it on subsequent saves —
  // returns the persisted project id. `statusOverride` sets the status on a NEW
  // project (defaults to draft) and only changes an EXISTING project's status
  // when explicitly given (so editing a published project keeps it published).
  // Upload the selected project cover (if any) once the project has an id.
  const uploadProjectCover = async (projectId) => {
    if (!projectCoverFile || !projectId) return;
    const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
    const formData = new FormData();
    formData.append('image', projectCoverFile);
    await axiosInstance.post(`${apiUrl}/magazine-project/upload-cover-image`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'x-user-id': currentUser?.id_user,
        'x-project-id': projectId
      }
    });
    setProjectCoverFile(null);
  };

  // The status of the project the modal last saved (to know whether it still
  // has to be sent to review).
  const lastProjectStatus = useRef(null);
  const persistProject = async (statusOverride) => {
    const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
    const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
    const payload = buildProjectPayload();
    if (editingProjectId) {
      if (statusOverride) payload.status_project = statusOverride;
      const res = await axiosInstance.patch(`${apiUrl}/magazine-project/update/${editingProjectId}`, payload, authHeader);
      await uploadProjectCover(editingProjectId);
      // What it is now (a published one edited goes back to review — back-end
      // utils/review.js).
      lastProjectStatus.current = res.data?.data?.status_project || null;
      return editingProjectId;
    }
    lastProjectStatus.current = 'draft';
    payload.status_project = statusOverride || 'draft';
    const response = await axiosInstance.post(`${apiUrl}/magazine-project/create`, payload, authHeader);
    const id = response.data?.data?.id_project;
    if (id) setEditingProjectId(id);
    await uploadProjectCover(id);
    return id;
  };

  const resetProjectModal = () => {
    setShowProjectModal(false);
    setEditingProjectId(null);
    setProjectArticles([]);
    setNewProjectAuthors(currentUser ? [{ id_user: currentUser.id_user, name_user: currentUser.name_user, image_user: currentUser.image_user }] : []);
    setSelectedProjectAuthorToAdd('');
    setNewProjectData({
      title_project: '',
      subtitle_project: '',
      description_project: '',
      type_project: '',
      format_project: '',
      status_project: 'draft',
      sections: [],
      lang_project: 'es',
      translations_project: {}
    });
    setProjectEditLang('es');
    setProjectCoverFile(null);
    setProjectCoverPreview(null);
  };

  const openEditProjectModal = (project) => {
    if (!project) return;
    setEditingProjectId(project.id_project);
    setNewProjectData({
      title_project: project.title_project || '',
      subtitle_project: project.subtitle_project || '',
      description_project: project.description_project || '',
      type_project: project.type_project || '',
      format_project: project.format_project || '',
      status_project: project.status_project || 'draft',
      sections: startingSections(project),
      lang_project: baseLang(project.lang_project),
      translations_project: parseTranslations(project.translations_project)
    });
    setProjectEditLang(baseLang(project.lang_project));
    const authors = (project.authors && project.authors.length > 0)
      ? project.authors.map(a => ({ id_user: a.id_user, name_user: a.name_user, image_user: a.image_user }))
      : (currentUser ? [{ id_user: currentUser.id_user, name_user: currentUser.name_user, image_user: currentUser.image_user }] : []);
    setNewProjectAuthors(authors);
    setSelectedProjectAuthorToAdd('');
    setProjectCoverFile(null);
    // Show the existing cover (if any) as the initial preview.
    if (project.cover_image_project) {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const c = project.cover_image_project;
      setProjectCoverPreview(
        c.startsWith('http') ? c : c.startsWith('/') ? `${apiUrl}${c}` : `${apiUrl}/${c}`
      );
    } else {
      setProjectCoverPreview(null);
    }
    fetchProjectArticles(project.id_project);
    setShowProjectModal(true);
  };

  // Load the articles/comics that belong to a project so they can be opened for
  // editing (their panels live in the article, not in the project).
  const fetchProjectArticles = async (projectId) => {
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const response = await axiosInstance.get(`${apiUrl}/magazine-article`, {
        params: { project_id: projectId, status: 'all' },
        headers: { 'x-user-id': currentUser?.id_user }
      });
      setProjectArticles(response.data?.data || []);
    } catch (error) {
      console.error('Error fetching project articles:', error);
      setProjectArticles([]);
    }
  };

  // Opened from the project's page («Editar proyecto»): its form at once, and
  // closing it goes back to that page, with the project as saved.
  const projectFormFromPage = useRef(null);
  useEffect(() => {
    if (!showEditor || !editorProjectToEdit) return;
    projectFormFromPage.current = editorProjectToEdit.id_project;
    openEditProjectModal(editorProjectToEdit);
    setEditorProjectToEdit(null);
  }, [showEditor, editorProjectToEdit]);

  const backToProjectPage = async (projectId) => {
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const res = await axiosInstance.get(`${apiUrl}/magazine-project/by-id/${projectId}`, { headers: { 'x-user-id': currentUser?.id_user } });
      if (res.data?.data) setPageProject(res.data.data);
    } catch (error) {
      console.error('Error reloading the project:', error);
    }
    resetForm();
    returnToProjectDetail();
  };

  const closeProjectModal = () => {
    const fromPage = projectFormFromPage.current;
    projectFormFromPage.current = null;
    resetProjectModal();
    if (fromPage) backToProjectPage(fromPage);
  };

  // Jump from the project modal into editing one of its articles (loads its
  // blocks/panels in the article creator's edit mode).
  const handleEditProjectArticle = (article) => {
    projectFormFromPage.current = null;
    resetProjectModal();
    handleEdit(article);
  };

  // Save progress without submitting: persists (or updates) the project as a
  // draft and keeps the modal open so the author can keep working.
  const handleSaveProjectDraft = async () => {
    if (!newProjectData.title_project.trim()) {
      showError(t('editor.project.titleRequired'));
      return;
    }
    try {
      // No status override: a new project is created as a draft; an existing one
      // keeps whatever status it already had (draft/pending/published).
      const id = await persistProject();
      await fetchProjects();
      if (id) setFormData(prev => ({ ...prev, project_id: id }));
      showSuccess(t('editor.project.draftSaved'));
    } catch (error) {
      console.error('Error saving project draft:', error);
      showError(error.response?.data?.error || t('messages.error.createProject'));
    }
  };

  // Final action: super admins publish directly; everyone else submits the
  // saved draft for super-admin review.
  // `askReview`: the president sends it to the other super admins' review
  // instead of publishing it.
  const handleSubmitProject = async ({ askReview = false } = {}) => {
    if (!newProjectData.title_project.trim()) {
      showError(t('editor.project.titleRequired'));
      return;
    }
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
      // The president publishes now; everyone else persists (new = draft) then
      // submits (every super admin approves it — back-end utils/review.js).
      const direct = canPublishDirectly && !askReview;
      const id = await persistProject(direct ? 'published' : undefined);
      if (!id) throw new Error('No project id returned');

      if (!direct) {
        // A draft is sent to review; one already in review or published that
        // was edited went back to review by itself.
        if (!lastProjectStatus.current || lastProjectStatus.current === 'draft') {
          await axiosInstance.post(`${apiUrl}/magazine-project/submit-for-approval/${id}`, askReview ? { review: true } : {}, authHeader);
          showSuccess(t('editor.project.submittedForReview'));
        } else {
          showInfo(t('review.editor.backInReview', 'Guardado. Vuelve a revisión: se publicará cuando lo aprueben todos los super admins.'));
        }
      } else {
        showSuccess(t('messages.success.projectCreated'));
      }

      await fetchProjects();
      setFormData(prev => ({ ...prev, project_id: id }));
      closeProjectModal();
    } catch (error) {
      console.error('Error submitting project:', error);
      showError(error.response?.data?.error || t('messages.error.createProject'));
    }
  };

  const handleDeleteProject = async () => {
    if (!formData.project_id) return;
    const project = projects.find(p => p.id_project === parseInt(formData.project_id));
    if (!project) return;

    const confirmed = window.confirm(t('editor.project.deleteConfirm', { title: project.title_project }));
    if (!confirmed) return;

    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      await axiosInstance.delete(`${apiUrl}/magazine-project/remove-by-id/${project.id_project}`, {
        headers: { 'x-user-id': currentUser?.id_user }
      });
      showSuccess(t('editor.project.deleteSuccess'));

      // Deselect the project and refresh the list
      setFormData({ ...formData, project_id: '' });
      setSelectedProjectFormat(null);
      await fetchProjects();
    } catch (error) {
      console.error('Error deleting project:', error);
      showError(error.response?.data?.error || t('editor.project.deleteError'));
    }
  };

  const loadArticleBlocks = async (article_id, category) => {
    const result = await fetchBlocksByArticleId(article_id);
    if (result.success) {
      const fetchedBlocks = result.data || [];
      setBlocks(fetchedBlocks);
      // Detect content type from the actual blocks + category. Micro-perfil is
      // driven by the category since it stores a plain image block.
      setArticleContentType(detectContentType(fetchedBlocks, category ?? formData.category_article));
    }
  };

  // After a save, take the saved blocks (now with ids, so the next save updates
  // instead of duplicating) without re-detecting the content type — a comic
  // saved before its first panel must stay a comic. Unsaved (empty) blocks are
  // kept at the end so nothing the author added disappears.
  const reloadSavedBlocks = async (article_id) => {
    const result = await fetchBlocksByArticleId(article_id);
    if (!result.success) return;
    const fetched = result.data || [];
    setBlocks(prev => {
      const pending = prev.filter(b => !isBlockComplete(b));
      if (articleContentType === 'microperfil' && !fetched.some(b => b.block_type === 'image')) return prev;
      return [...fetched, ...pending];
    });
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData({
      ...formData,
      [name]: type === 'checkbox' ? checked : value
    });
    if (fieldErrors[name]) {
      setFieldErrors(prev => { const next = { ...prev }; delete next[name]; return next; });
    }
  };

  // Switch to the micro-perfil format: force the category (so it publishes to
  // the micro-perfiles section) and keep a single image block to edit.
  const selectMicroPerfil = () => {
    setArticleContentType('microperfil');
    setFormData(prev => ({ ...prev, category_article: 'micro-perfiles' }));
    setBlocks(prev => {
      const existingImage = prev.find(b => b.block_type === 'image');
      if (existingImage) return [existingImage];
      return [{
        tempId: `mp_${Date.now()}`,
        block_type: 'image',
        block_order: 0,
        image_url: '',
        image_caption: '',
        is_interactive: false,
        interaction_type: null,
        interaction_data: null,
      }];
    });
  };

  // When leaving the micro-perfil format, drop the forced category.
  const clearMicroPerfilCategory = () => {
    setFormData(prev => prev.category_article === 'micro-perfiles' ? { ...prev, category_article: 'general' } : prev);
  };

  // An editorial: its category says so (it's published in Editorial), and it
  // goes in no project and no section (back-end utils/editorialReview.js).
  const selectEditorial = () => {
    setArticleContentType('editorial');
    setFormData(prev => ({ ...prev, category_article: 'editorial', project_id: '', sections: [] }));
    setProjectMode('none');
    setSelectedProjectFormat(null);
    clearWizardProject();
  };
  const clearEditorialCategory = () => {
    setFormData(prev => prev.category_article === 'editorial' ? { ...prev, category_article: 'general' } : prev);
  };

  const handleCoverImageChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];

      // The cover must be an image. accept="image/*" is not enforced on some
      // (esp. mobile) file pickers, so validate here too — otherwise a video
      // slips through and the server rejects it with a confusing 400.
      if (!file.type.startsWith('image/')) {
        showError(t('editor.coverImage.mustBeImage'));
        e.target.value = '';
        return;
      }

      setCoverImageFile(file);

      // Create preview URL
      const reader = new FileReader();
      reader.onloadend = () => {
        setCoverImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const addBlock = (blockType) => {
    // Generate unique tempId using timestamp and random string to avoid collisions
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    setBlocks(prevBlocks => {
      const newBlock = {
        tempId: tempId,
        block_type: blockType,
        block_order: prevBlocks.length,
        content: blockType === 'text' ? '' : null,
        image_url: blockType === 'image' ? '' : null,
        image_alt: blockType === 'image' ? '' : null,
        image_caption: blockType === 'image' ? '' : null,
        iframe_url: blockType === 'iframe' ? '' : null,
        iframe_width: blockType === 'iframe' ? '100%' : null,
        iframe_height: blockType === 'iframe' ? '400px' : null
      };
      return [...prevBlocks, newBlock];
    });
  };

  // The same block: saved ones have an id_block (and no tempId), new ones a
  // tempId (and no id_block). Comparing the bare fields matched every other
  // block of the same kind (undefined === undefined): deleting a saved image
  // deleted all the saved text blocks too.
  const sameBlock = (a, b) => (a.id_block != null && a.id_block === b.id_block)
    || (a.tempId != null && a.tempId === b.tempId);

  const handleBlockUpdate = (updatedBlock) => {
    setBlocks(prevBlocks => {
      return prevBlocks.map(block => {
        if (sameBlock(block, updatedBlock)) {
          return { ...block, ...updatedBlock };
        }
        return block;
      });
    });
  };

  const handleBlockDelete = (blockToDelete) => {
    if (!confirm(t('editor.confirmDeleteBlock'))) {
      return;
    }

    setBlocks(prevBlocks => prevBlocks.filter(block => !sameBlock(block, blockToDelete)));
  };

  const moveBlockUp = (index) => {
    if (index === 0) return;
    setBlocks(prevBlocks => {
      const newBlocks = [...prevBlocks];
      [newBlocks[index - 1], newBlocks[index]] = [newBlocks[index], newBlocks[index - 1]];
      return newBlocks;
    });
  };

  const moveBlockDown = (index) => {
    setBlocks(prevBlocks => {
      if (index === prevBlocks.length - 1) return prevBlocks;
      const newBlocks = [...prevBlocks];
      [newBlocks[index], newBlocks[index + 1]] = [newBlocks[index + 1], newBlocks[index]];
      return newBlocks;
    });
  };

  // ---------------------------------------------------------------------
  // Step-by-step creator
  // ---------------------------------------------------------------------

  // What still blocks a step: the field at fault and why (null when it's
  // complete). Steps 1–3 gate the "Next" button; content is only required to
  // publish.
  const stepProblem = (n) => {
    const problem = (field, message) => ({ field, message });
    if (n === 1) {
      if (projectMode === 'new') {
        return wizardProject.title_project.trim() ? null
          : problem('project_title', t('editor.wizard.need.projectTitle', 'Ponle un título al nuevo proyecto'));
      }
      if (projectMode === 'existing') {
        return formData.project_id ? null
          : problem('project_id', t('editor.wizard.need.projectPick', 'Elige un proyecto'));
      }
      if (projectMode === 'none') return null;
      return editingArticle ? null
        : problem('project_mode', t('editor.wizard.need.projectMode', 'Elige si la publicación va en un proyecto nuevo, en uno existente o en ninguno'));
    }
    if (n === 2) {
      if (projectMode === 'new' && !wizardProject.type_project) {
        return problem('project_type', t('editor.wizard.need.projectType', 'Elige el tipo del proyecto'));
      }
      if (!editingArticle && (!formData.category_article || formData.category_article === 'general')) {
        return problem('category_article', t('editor.wizard.need.category', 'Elige la categoría de la publicación'));
      }
      if (formData.authors.length === 0) {
        return problem('authors', t('editor.wizard.need.authors', 'Añade al menos una autora o autor'));
      }
      return null;
    }
    if (n === 3) {
      if (!formData.title_article.trim()) return problem('title_article', t('editor.wizard.need.title', 'Escribe un título'));
      if (formData.title_article.length > 200) {
        return problem('title_article', t('editor.wizard.need.titleLong', { count: formData.title_article.length, defaultValue: 'El título es demasiado largo ({{count}}/200 caracteres)' }));
      }
      if ((formData.subtitle_article || '').length > SUBTITLE_MAX) {
        return problem('subtitle_article', t('editor.wizard.need.subtitleLong', { count: formData.subtitle_article.length, max: SUBTITLE_MAX, defaultValue: 'El subtítulo es demasiado largo ({{count}}/{{max}} caracteres)' }));
      }
      if (formData.excerpt_article && formData.excerpt_article.length > 500) {
        return problem('excerpt_article', t('editor.wizard.need.excerptLong', { count: formData.excerpt_article.length, defaultValue: 'El extracto es demasiado largo ({{count}}/500 caracteres)' }));
      }
      return null;
    }
    return null;
  };
  const stepIssue = (n) => stepProblem(n)?.message || null;

  // The element to focus for each field with a problem.
  const FIELD_IDS = {
    project_mode: 'pub-choice-new',
    project_title: 'pub-project-title',
    project_id: 'pub-project',
    project_type: 'pub-project-type',
    category_article: 'pub-category',
    authors: 'pub-add-author',
    title_article: 'title',
    subtitle_article: 'subtitle',
    excerpt_article: 'excerpt'
  };

  // Mark the field at fault in red (with its message under it), show the error
  // card, go to its step and put the cursor on it.
  const flagProblem = (field, message, n) => {
    setEditLang(mainLang); // required fields are the original's
    setFieldErrors({ [field]: message });
    showError(message);
    setStep(n);
    setTimeout(() => {
      const el = document.getElementById(FIELD_IDS[field]);
      if (el) el.focus({ preventScroll: false });
    }, 350);
  };

  // A field stops being marked as soon as the author touches it.
  const clearFieldError = (field) => {
    setFieldErrors(prev => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // What the content still needs before it can be published (null = ready).
  const contentIssue = () => {
    if (!blocks.some(isBlockComplete)) {
      return articleContentType === 'cómic'
        ? t('editor.validation.addComicPanel')
        : articleContentType === 'microperfil'
        ? t('editor.microperfil.needImage')
        : articleContentType === 'paisaje'
        ? t('paisaje.editor.needPiece', 'Completa el dibujo y el sonido del paisaje sonoro.')
        : t('editor.validation.addContentBlock');
    }
    if (articleContentType === 'microperfil') {
      const caption = (blocks[0]?.image_caption || '').trim();
      if (!caption) return t('editor.microperfil.needCaption');
      if (caption.length > 700) return t('editor.microperfil.captionTooLong', { count: caption.length });
      // The audio's caption, web and Instagram (the server checks them too).
      if ((blocks[0]?.audio_caption || '').trim().length > AUDIO_CAPTION_MAX) {
        return t('editor.microperfil.audioCaptionTooLong', { max: AUDIO_CAPTION_MAX, defaultValue: 'El pie del audio es demasiado largo (máximo {{max}} caracteres)' });
      }
      const web = (blocks[0]?.profile_website || '').trim();
      if (web) {
        let url = null;
        try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(web) ? web : `https://${web}`); } catch { url = null; }
        if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) {
          return t('editor.microperfil.badWebsite', 'La web no es una dirección válida (por ejemplo, www.ejemplo.com)');
        }
      }
      const ig = (blocks[0]?.profile_instagram || '').trim();
      if (ig) {
        const handle = (ig.match(/instagram\.com\/([^/?#]+)/i)?.[1] || ig).replace(/^@/, '');
        if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) {
          return t('editor.microperfil.badInstagram', 'El usuario de Instagram no es válido: escribe @usuario o el enlace a su perfil');
        }
      }
    }
    return null;
  };

  const goNext = () => {
    const problem = stepProblem(step);
    if (problem) {
      flagProblem(problem.field, problem.message, step);
      return;
    }
    setFieldErrors({});
    setStep(prev => Math.min(TOTAL_STEPS, prev + 1));
  };

  const goPrev = () => setStep(prev => Math.max(1, prev - 1));

  // A step can be opened from the progress bar once the earlier gated steps are
  // complete (any step while editing a saved publication).
  const canVisitStep = (n) => !!editingArticle || [1, 2, 3].filter(k => k < n).every(k => !stepIssue(k));

  // Step 4: changing the content type clears content that isn't of that type.
  const chooseContentType = (type) => {
    clearFieldError('content');
    if (type === articleContentType) return;
    // An article and an editorial have the same blocks: they stay.
    const sameBlocks = ['regular', 'editorial'].includes(type) && ['regular', 'editorial'].includes(articleContentType);
    if (!sameBlocks && blocks.some(isBlockComplete) && !confirm(t('editor.wizard.confirmTypeChange', 'Cambiar el tipo de contenido borrará el contenido que ya has añadido. ¿Continuar?'))) {
      return;
    }
    if (type === 'editorial' && (projectMode === 'new' || (projectMode === 'existing' && formData.project_id))
      && !confirm(t('editorial.editor.confirmNoProject', 'Las editoriales no van en ningún proyecto: se quitará el proyecto que has elegido. ¿Continuar?'))) {
      return;
    }
    if (!sameBlocks) setBlocks([]);
    if (type === 'microperfil') {
      clearEditorialCategory();
      selectMicroPerfil();
      return;
    }
    if (type === 'editorial') {
      clearMicroPerfilCategory();
      selectEditorial();
      return;
    }
    setArticleContentType(type);
    clearMicroPerfilCategory();
    clearEditorialCategory();
  };

  // Step 2's category picker. «Editorial» makes it an editorial (as the type
  // card of step 4 does: no project, no sections — with the same warnings);
  // another category on an editorial makes it a plain article again (same
  // blocks, nothing lost).
  const handleCategoryChange = (e) => {
    const { value } = e.target;
    if (value === 'editorial') {
      chooseContentType('editorial');
      clearFieldError('category_article');
      return;
    }
    if (articleContentType === 'editorial') chooseContentType('regular');
    handleInputChange(e);
  };

  const handleWizardProjectCoverChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!file.type.startsWith('image/')) {
        showError(t('editor.coverImage.mustBeImage'));
        e.target.value = '';
        return;
      }
      setWizardProjectCoverFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setWizardProjectCoverPreview(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const clearWizardProject = () => {
    setWizardProject(EMPTY_WIZARD_PROJECT);
    setWizardProjectCoverFile(null);
    setWizardProjectCoverPreview(null);
  };

  // Create the new project set up in steps 1–2 (its authors are the
  // publication's). Returns its id.
  const createWizardProject = async (status) => {
    const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
    const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
    const authorIds = formData.authors.length ? formData.authors : [currentUser.id_user];
    const primary = getAuthorDetails(authorIds[0]) || currentUser;
    const payload = {
      title_project: wizardProject.title_project.trim(),
      subtitle_project: wizardProject.subtitle_project || '',
      description_project: wizardProject.description_project,
      type_project: wizardProject.type_project,
      format_project: wizardProject.format_project,
      sections: wizardProject.sections,
      lang_project: mainLang, // the new project's texts are in the publication's
      translations_project: wizardProject.translations_project || null,
      status_project: status,
      author_id: authorIds[0],
      author_name: primary?.name_user || currentUser.name_user,
      authors: authorIds.map((id, index) => ({ user_id: id, author_order: index }))
    };
    const response = await axiosInstance.post(`${apiUrl}/magazine-project/create`, payload, authHeader);
    const id = response.data?.data?.id_project;
    if (!id) throw new Error(response.data?.error || 'No project id returned');
    if (wizardProjectCoverFile) {
      const fd = new FormData();
      fd.append('image', wizardProjectCoverFile);
      await axiosInstance.post(`${apiUrl}/magazine-project/upload-cover-image`, fd, {
        headers: { 'Content-Type': 'multipart/form-data', 'x-user-id': currentUser?.id_user, 'x-project-id': id }
      });
    }
    return id;
  };

  // Save the publication.
  //   'draft'   — save as a draft (every new publication stays a draft until published)
  //   'publish' — the president publishes; everyone else submits it for review
  //   'update'  — save changes to a published / in-review publication (back
  //               to review unless the president saves them)
  //   'review'        — the president sends it to the others' review
  //   'update-review' — the president saves changes and asks for their review
  const saveArticle = async (intent) => {
    // A new publication needs its project (step 1) and a title (step 3) even as
    // a draft; publishing needs every step complete plus some content.
    const required = intent === 'draft' ? [1, 3] : [1, 2, 3];
    for (const n of required) {
      const problem = stepProblem(n);
      if (problem) {
        flagProblem(problem.field, problem.message, n);
        return;
      }
    }
    if (intent !== 'draft') {
      const issue = contentIssue();
      if (issue) {
        flagProblem('content', issue, 5);
        return;
      }
    }
    setFieldErrors({});
    setSaving(true);

    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
      // Every super admin approves what's published (a super admin sending it
      // approves it by doing so); only the president publishes directly
      // (back-end utils/review.js). Saving changes to something in review or
      // published sends it (back) to review — not the president's.
      const editorial = articleContentType === 'editorial';
      const publishNow = intent === 'publish' && canPublishDirectly;
      // The president can also ask for the other super admins' review.
      const presidentReview = canPublishDirectly && (intent === 'review' || intent === 'update-review');
      const submitForReview = (intent === 'publish' && !canPublishDirectly) || (presidentReview && intent === 'review');
      const backToReview = (intent === 'update' && !canPublishDirectly) || (presidentReview && intent === 'update-review');

      // New project: create it first (published along with the publication by
      // a super admin; otherwise a draft, submitted for review with it).
      let projectId = projectMode === 'none' || editorial ? null : (formData.project_id || null);
      let createdProjectId = null;
      if (projectMode === 'new') {
        createdProjectId = await createWizardProject(publishNow ? 'published' : 'draft');
        projectId = createdProjectId;
        setFormData(prev => ({ ...prev, project_id: createdProjectId }));
        setProjectMode('existing');
        clearWizardProject();
        fetchProjects();
      }

      const currentStatus = editingArticle?.status_article || 'draft';
      const targetStatus = publishNow ? 'published' : (intent === 'update' || intent === 'update-review') ? currentStatus : 'draft';
      const articleData = {
        ...formData,
        // The president asks for the review of their changes.
        ...(presidentReview && intent === 'update-review' ? { send_to_review: true } : {}),
        // The legacy primary author is whoever signs first (a super admin may
        // be publishing on someone else's behalf).
        author_id: formData.authors[0] || currentUser.id_user,
        authors: formData.authors,
        project_id: projectId,
        status_article: targetStatus,
        content_article: 'Block-based content' // Placeholder for backward compatibility
      };
      // If the author removed the cover (no new file and no preview left), clear
      // it on save. Otherwise leave it untouched (a new file is uploaded below).
      if (!coverImageFile && !coverImagePreview) {
        articleData.cover_image_article = null;
      }

      const articleResult = editingArticle
        ? await updateArticle(editingArticle.id_article, articleData)
        : await createArticle(articleData);
      if (articleResult.error) {
        showError(articleResult.error);
        return;
      }
      const article_id = articleResult.data.id_article;

      if (coverImageFile) {
        const uploadResult = await uploadCoverImage(article_id, coverImageFile);
        if (uploadResult.error) showError(uploadResult.error);
        else setCoverImageFile(null);
      }

      const { failedCount = 0 } = await saveBlocks(article_id, !!editingArticle) || {};
      if (failedCount > 0) {
        // Some blocks didn't persist — warn instead of a misleading success.
        showError(t('editor.blocks.saveFailed', { count: failedCount }));
      }

      if (submitForReview) {
        // Shows its own success / error message.
        await submitForApproval(article_id, { review: presidentReview });
        if (createdProjectId) {
          try {
            await axiosInstance.post(`${apiUrl}/magazine-project/submit-for-approval/${createdProjectId}`, presidentReview ? { review: true } : {}, authHeader);
          } catch (error) {
            console.error('Error submitting the new project for review:', error);
          }
        }
      } else if (failedCount === 0 && !backToReview) {
        showSuccess(
          intent === 'draft'
            ? t('editor.wizard.draftSaved', 'Borrador guardado')
            : publishNow
            ? (editingArticle ? t('messages.success.articleUpdated') : t('messages.success.articleCreated'))
            : t('messages.success.articleUpdated')
        );
      }
      await Promise.all([fetchArticles(), fetchEditorArticles()]);

      if (intent === 'publish' || submitForReview || backToReview) {
        // Done: back to the author's list, where the new status shows.
        // (Something in review or published that was edited is in review.)
        if (backToReview && failedCount === 0) {
          showInfo(editorial
            ? t('editorial.editor.backInReview', 'Guardada. La editorial vuelve a revisión: se publicará cuando la aprueben todos los super admins.')
            : t('review.editor.backInReview', 'Guardado. Vuelve a revisión: se publicará cuando lo aprueben todos los super admins.'));
        }
        resetForm();
        setView('mine');
      } else {
        // Keep working on the saved publication: further saves update it.
        setEditingArticle(prev => ({ ...(prev || {}), ...articleResult.data, status_article: targetStatus }));
        await reloadSavedBlocks(article_id);
      }
    } catch (err) {
      showError(err.response?.data?.error || t('messages.error.saveArticle'));
      console.error('Submit error:', err);
    } finally {
      setSaving(false);
    }
  };

  // Take a published / in-review publication back to draft.
  const handleRevertToDraft = async (article) => {
    const confirmed = confirm(t('editor.mine.confirmRevert', {
      title: article.title_article,
      defaultValue: '¿Pasar «{{title}}» a borrador? Dejará de estar visible hasta que la vuelvas a publicar.'
    }));
    if (!confirmed) return;
    const result = await revertToDraft(article.id_article);
    if (!result.error && editingArticle?.id_article === article.id_article) {
      setEditingArticle(prev => ({ ...prev, status_article: 'draft' }));
      setFormData(prev => ({ ...prev, status_article: 'draft' }));
    }
  };

  // Unsaved work that closing / starting over would lose (a never-saved
  // publication with something in it).
  const hasUnsavedNewWork = () => !editingArticle && (
    !!formData.title_article.trim() || blocks.some(isBlockComplete) || !!wizardProject.title_project.trim() || !!coverImageFile
  );

  const handleClose = () => {
    if (hasUnsavedNewWork() && !confirm(t('editor.wizard.confirmClose', 'Tienes cambios sin guardar. ¿Cerrar el editor igualmente?'))) {
      return;
    }
    resetForm();
    if (editorReturnTo === 'articlesList') navigateToArticlesList();
    else if (editorReturnTo === 'project') returnToProjectDetail();
    else if (editorReturnTo === 'editorial') navigateToEditorial();
    else navigateToHome();
  };

  // "Nueva publicación" from "Mis publicaciones".
  const startNewPublication = () => {
    if (hasUnsavedNewWork() && !confirm(t('editor.mine.confirmDiscard', 'Tienes una publicación sin guardar. ¿Descartarla?'))) {
      return;
    }
    resetForm();
    setView('wizard');
  };

  // "Editar" from "Mis publicaciones".
  const openPublicationForEdit = (article) => {
    if (hasUnsavedNewWork() && !confirm(t('editor.mine.confirmDiscard', 'Tienes una publicación sin guardar. ¿Descartarla?'))) {
      return;
    }
    handleEdit(article);
  };

  const saveBlocks = async (article_id, isExistingArticle = !!editingArticle) => {
    // Delete removed blocks (if editing)
    if (isExistingArticle) {
      const existingBlocks = await fetchBlocksByArticleId(article_id);
      if (existingBlocks.success) {
        const currentBlockIds = blocks
          .filter(b => b.id_block)
          .map(b => b.id_block);

        for (const existingBlock of existingBlocks.data) {
          if (!currentBlockIds.includes(existingBlock.id_block)) {
            await deleteBlock(existingBlock.id_block);
          }
        }
      }
    }

    // Validate and filter blocks before saving
    const isBlockComplete = (block) => {
      if (block.block_type === 'text') {
        return block.content && block.content.trim() !== '';
      }
      if (block.block_type === 'image') {
        return block.image_url && block.image_url.trim() !== '';
      }
      if (block.block_type === 'iframe') {
        return block.iframe_url && block.iframe_url.trim() !== '';
      }
      if (block.block_type === 'paisaje') {
        return isPieceComplete(block.soundscape_data);
      }
      if (block.block_type === 'comic_panel') {
        if (block.interaction_type === 'iframe') {
          return block.interaction_data && block.interaction_data.trim() !== '';
        }
        if (block.soundscape_data) return isPieceComplete(block.soundscape_data);
        return block.image_url && block.image_url.trim() !== '';
      }
      return false;
    };

    // Create or update blocks
    let failedCount = 0;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];

      // Skip incomplete blocks
      if (!isBlockComplete(block)) {
        console.log(`Skipping incomplete block at index ${i}:`, block.block_type);
        continue;
      }

      const blockData = {
        article_id,
        block_type: block.block_type,
        block_order: i,
        content: block.content,
        image_url: block.image_url,
        image_alt: block.image_alt,
        image_caption: block.image_caption,
        iframe_url: block.iframe_url,
        iframe_width: block.iframe_width,
        iframe_height: block.iframe_height,
        // Interactive panel fields
        is_interactive: block.is_interactive || false,
        interaction_type: block.interaction_type || null,
        interaction_data: block.interaction_data || null,
        // Audio configuration fields
        audio_stop_panel: block.audio_stop_panel || null,
        audio_mode: block.audio_mode || null,
        // Text / caption / alt in other languages.
        translations_block: block.translations_block || null,
        // Micro-perfiles: the audio's caption, the person's web and Instagram.
        ...(block.block_type === 'image' && {
          audio_caption: block.audio_caption ?? null,
          profile_website: block.profile_website ?? null,
          profile_instagram: block.profile_instagram ?? null
        }),
        // Paisaje sonoro (article format / comic panel): the server checks
        // and normalises it (and sets image_url to its reference image).
        ...(block.soundscape_data && {
          soundscape_data: typeof block.soundscape_data === 'string'
            ? block.soundscape_data
            : JSON.stringify(pieceForSave(block.soundscape_data))
        })
      };

      const blockResult = block.id_block
        ? await updateBlock(block.id_block, blockData)
        : await createBlock(blockData);
      if (blockResult?.error) failedCount++;
    }

    // Report so a partial failure isn't hidden behind a "saved" toast — the
    // author needs to know their content (text, panels, etc.) didn't persist.
    return { failedCount };
  };

  const handleDelete = async (id_article) => {
    if (!confirm(t('editor.confirmDeleteArticle'))) {
      return;
    }

    const result = await deleteArticle(id_article);
    if (!result.error) {
      showSuccess(t('messages.success.articleDeleted'));
      if (editingArticle?.id_article === id_article) resetForm();
      await fetchEditorArticles();
    }
  };

  const handleEdit = (article) => {
    setEditingArticle(article);
    const authorIds = article.authors?.map(a => a.id_user) ||
                     (article.author_id ? [article.author_id] : []);
    setFormData({
      title_article: article.title_article,
      subtitle_article: article.subtitle_article || '',
      excerpt_article: article.excerpt_article || '',
      category_article: article.category_article || 'general',
      authors: authorIds,
      project_id: article.project_id || '',
      status_article: article.status_article,
      featured_article: article.featured_article,
      sections: startingSections(article),
      lang_article: baseLang(article.lang_article),
      translations_article: parseTranslations(article.translations_article)
    });
    setEditLang(baseLang(article.lang_article));
    // Load the existing cover into the preview so it shows AND isn't wiped on
    // save (save clears the cover when there's no preview and no new file).
    setCoverImageFile(null);
    if (article.cover_image_article) {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const c = article.cover_image_article;
      setCoverImagePreview(c.startsWith('http') ? c : c.startsWith('/') ? `${apiUrl}${c}` : `${apiUrl}/${c}`);
    } else {
      setCoverImagePreview(null);
    }
    loadArticleBlocks(article.id_article, article.category_article);
    setProjectMode(article.project_id ? 'existing' : 'none');
    clearWizardProject();
    setFieldErrors({});
    setView('wizard');
    setStep(1);
  };

  // Open the saved draft in a new tab (renders images + comic panels/audio like
  // the public view). Save first to see the latest changes.
  const handlePreviewDraft = () => {
    if (!editingArticle?.id_article) return;
    window.open(`${window.location.origin}/?article=${editingArticle.id_article}&preview=1`, '_blank', 'noopener,noreferrer');
  };

  // A published publication: go to it as readers see it (not the preview).
  // From the review step it opens in a new tab (the editor stays as it is);
  // from "Mis publicaciones" it navigates there.
  const openPublishedInNewTab = (id_article) => {
    window.open(`${window.location.origin}/?article=${id_article}`, '_blank', 'noopener,noreferrer');
  };
  const goToPublishedArticle = async (article) => {
    const result = await fetchArticleById(article.id_article);
    if (result?.success) navigateToArticle();
  };

  const resetForm = () => {
    setEditingArticle(null);
    setFormData({
      title_article: '',
      subtitle_article: '',
      excerpt_article: '',
      category_article: 'general',
      authors: [currentUser?.id_user].filter(Boolean),
      project_id: '',
      status_article: 'draft',
      featured_article: false,
      sections: [],
      lang_article: 'es',
      translations_article: {}
    });
    setEditLang('es');
    setFieldErrors({});
    setBlocks([]);
    setCoverImageFile(null);
    setCoverImagePreview(null);
    setSelectedProjectFormat(null);
    setArticleContentType('regular');
    setSelectedAuthorToAdd('');
    setProjectMode(null);
    clearWizardProject();
    setStep(1);
  };

  const handleAddAuthor = (rawId) => {
    const authorId = parseInt(rawId);
    if (!authorId) return;
    if (formData.authors.includes(authorId)) {
      showError(t('editor.author.alreadyAdded'));
      return;
    }
    const added = getAuthorDetails(authorId);
    if (writesOnBehalf(added, formData.authors)) {
      setFormData(prev => ({ ...prev, authors: [authorId] }));
      setSelectedAuthorToAdd('');
      showInfo(onBehalfNotice(added));
      return;
    }
    // Functional update avoids stale-state loss when adding several in a row.
    setFormData(prev => ({ ...prev, authors: [...prev.authors, authorId] }));
    setSelectedAuthorToAdd('');
  };

  // The main author is the first one: they sign the publication.
  const handleMakeFirstAuthor = (authorId) => {
    setFormData(prev => ({ ...prev, authors: [authorId, ...prev.authors.filter(id => id !== authorId)] }));
  };

  const handleRemoveAuthor = (authorId) => {
    if (formData.authors.length <= 1) {
      showError(t('editor.author.atLeastOne'));
      return;
    }
    setFormData({ ...formData, authors: formData.authors.filter(id => id !== authorId) });
  };

  const getAuthorDetails = (authorId) => editors.find(e => e.id_user === authorId);

  // Authors a super admin signed up who haven't accepted yet: they can already
  // be credited (provisionally — if they decline, the magazine signs instead).
  const isPendingInvitee = (author) => author?.author_invite_status === 'pending';
  const authorOptionLabel = (author) => (isPendingInvitee(author)
    ? `${author.name_user} · ${t('editor.author.pendingInvite', 'pendiente de aceptar')}`
    : author.name_user);
  // A super admin who is still the only author and adds someone who hasn't
  // joined yet is writing on their behalf: the publication goes out in that
  // person's name, not the super admin's (who can add themselves back).
  const writesOnBehalf = (added, authorIds) => isSuperAdmin && isPendingInvitee(added)
    && authorIds.length === 1 && authorIds[0] === currentUser?.id_user;
  const onBehalfNotice = (added) => t('editor.author.onBehalf', {
    name: added.name_user,
    defaultValue: 'Se publicará en nombre de {{name}}. Si también quieres figurar, vuelve a añadirte.'
  });

  // Google-auth users store a full avatar URL in image_user; local uploads store
  // a filename served by the API. Resolve both so the thumbnail never breaks.
  const resolveUserImage = (img) => userPhotoUrl(img);

  if (!canCreateContent) {
    return (
      <div className="editor-unauthorized">
        <h2>{t('editor.unauthorized.title')}</h2>
        <p>{t('editor.unauthorized.message')}</p>
        <p>{t('editor.unauthorized.contact')}</p>
        <button onClick={navigateToHome} className="btn-back-nav btn-back"><ArrowLeft size={20} />{t('common.buttons.backToHome')}</button>
      </div>
    );
  }

  const STEPS = [
    { n: 1, short: t('editor.wizard.step.project', 'Inicio'), long: t('editor.wizard.step.projectLong', 'Idioma y proyecto') },
    { n: 2, short: t('editor.wizard.step.classification', 'Clasificación'), long: t('editor.wizard.step.classificationLong', 'Clasificación y autoras/es') },
    { n: 3, short: t('editor.wizard.step.basics', 'Portada y título'), long: t('editor.wizard.step.basicsLong', 'Portada, título y extracto') },
    { n: 4, short: t('editor.wizard.step.type', 'Tipo'), long: t('editor.wizard.step.typeLong', 'Tipo de contenido') },
    { n: 5, short: t('editor.wizard.step.content', 'Contenido'), long: t('editor.wizard.step.contentLong', 'Contenido') },
    { n: 6, short: t('editor.wizard.step.review', 'Publicar'), long: t('editor.wizard.step.reviewLong', 'Revisar y publicar') }
  ];
  const CONTENT_TYPES = [
    { key: 'regular', Icon: FileText, title: t('editor.contentType.regular'), desc: t('editor.wizard.type.regularDesc', 'Texto, imágenes y vídeos organizados en bloques.') },
    { key: 'cómic', Icon: Layers, title: t('editor.contentType.comic'), desc: t('editor.wizard.type.comicDesc', 'Viñetas que se leen en horizontal, con audio y paneles interactivos.') },
    { key: 'microperfil', Icon: User, title: t('editor.contentType.microperfil'), desc: t('editor.wizard.type.microperfilDesc', 'Una imagen con su texto y audio opcional. Se publica en Micro-perfiles.') },
    { key: 'paisaje', Icon: AudioWaveform, title: t('editor.contentType.paisaje', 'Paisaje sonoro'), desc: t('editor.wizard.type.paisajeDesc', 'Una imagen convertida en dibujo que se mueve con un audio. Herramienta de Cristian Vergara.') },
    { key: 'editorial', Icon: Newspaper, title: t('editor.contentType.editorial', 'Editorial'), desc: t('editor.wizard.type.editorialDesc', 'Texto, imágenes y multimedia en bloques. Se publica en Editorial cuando la aprueban todos los super admins.') }
  ];
  // An editorial (back-end utils/editorialReview.js): every super admin
  // approves it before it's published — even one written by a super admin.
  const isEditorialType = articleContentType === 'editorial';

  const status = editingArticle?.status_article || 'draft';
  // In review or published: it can't become an editorial nor stop being one.
  const editorialLocked = !!editingArticle && status !== 'draft';
  const statusLabel = (s) => (
    s === 'published' ? t('editor.status.published')
      : s === 'pending_approval' ? t('editor.review.statusShort')
      : t('editor.status.draft')
  );
  const selectedProject = projects.find(p => p.id_project === parseInt(formData.project_id));
  // A project can be managed (edited/deleted) by a super admin or by one of its
  // authors.
  const canManageProject = !!selectedProject && (
    isSuperAdmin
    || selectedProject.author_id === currentUser?.id_user
    || selectedProject.authors?.some(a => a.id_user === currentUser?.id_user)
  );
  const categoryLabel = (() => {
    const key = categoryLabelKey(formData.category_article);
    return key ? t(key) : (formData.category_article || t('editor.category.general'));
  })();
  const publishIssues = [1, 2, 3].map(stepIssue).filter(Boolean);
  const pendingContent = contentIssue();
  if (pendingContent) publishIssues.push(pendingContent);
  const completeBlocks = blocks.filter(isBlockComplete).length;
  const saveIntent = status === 'draft' ? 'draft' : 'update';

  // ---- Step 1: project ---------------------------------------------------
  // ---- Content in other languages (utils/contentLang.js) -----------------
  // The original is written in the language chosen on step 1 (mainLang); with
  // the switch on another one the same fields hold that language's version
  // (empty = readers get the original).
  const translating = editLang !== mainLang;
  const mainOf = (scope) => (scope === 'modalProject' ? modalMainLang : mainLang);
  const trOf = (translations, lang, field) => parseTranslations(translations)[lang]?.[field] || '';
  const setArticleTr = (field, text) => setFormData(prev => ({
    ...prev, translations_article: withTranslation(prev.translations_article, editLang, field, text)
  }));
  const setWizardProjectTr = (field, text) => setWizardProject(prev => ({
    ...prev, translations_project: withTranslation(prev.translations_project, editLang, field, text)
  }));
  const setModalProjectTr = (field, text) => setNewProjectData(prev => ({
    ...prev, translations_project: withTranslation(prev.translations_project, projectEditLang, field, text)
  }));
  const articleLangsFilled = CONTENT_LANGS.filter((l) => (l === mainLang
    ? hasText(formData.title_article)
    : hasLang(formData.translations_article, l) || blocks.some((b) => hasLang(b.translations_block, l))));
  const projectLangsFilled = (project, main = mainLang) => CONTENT_LANGS.filter((l) => (l === main
    ? hasText(project.title_project)
    : hasLang(project.translations_project, l)));
  // Fill one language's EMPTY fields with the translator's version of
  // another one (nothing the editor wrote is replaced). scope: 'article' (the
  // publication: title, subtitle, excerpt, text blocks, image captions and
  // alt texts), 'wizardProject' or 'modalProject' (title, subtitle,
  // description).
  const machineTranslate = async (scope, source, target) => {
    if (mt) return;
    const main = mainOf(scope);
    const jobs = [];
    const applies = [];
    const add = (orig, dest, makeJob, apply) => {
      if (hasText(orig) && !hasText(dest)) { jobs.push(makeJob(orig)); applies.push(apply); }
    };
    const trIn = (translations, lang, field) => parseTranslations(translations)[lang]?.[field] || '';
    if (scope === 'article') {
      const get = (lang, field) => (lang === main ? formData[`${field}_article`] || '' : trIn(formData.translations_article, lang, field));
      ['title', 'subtitle', 'excerpt'].forEach((field) => add(get(source, field), get(target, field), textJob, (text) => setFormData((prev) => (target === main
        ? { ...prev, [`${field}_article`]: text }
        : { ...prev, translations_article: withTranslation(prev.translations_article, target, field, text) }))));
      blocks.forEach((b) => {
        const getB = (lang, field, orig) => (lang === main ? b[orig] || '' : trIn(b.translations_block, lang, field));
        const setB = (field, orig) => (text) => setBlocks((prev) => prev.map((x) => (!sameBlock(x, b) ? x : target === main
          ? { ...x, [orig]: text }
          : { ...x, translations_block: withTranslation(x.translations_block, target, field, text) })));
        if (b.block_type === 'text') add(getB(source, 'content', 'content'), getB(target, 'content', 'content'), htmlJob, setB('content', 'content'));
        if (b.block_type === 'image') {
          add(getB(source, 'caption', 'image_caption'), getB(target, 'caption', 'image_caption'), textJob, setB('caption', 'image_caption'));
          add(getB(source, 'alt', 'image_alt'), getB(target, 'alt', 'image_alt'), textJob, setB('alt', 'image_alt'));
          // A micro-perfil's audio caption.
          add(getB(source, 'audio_caption', 'audio_caption'), getB(target, 'audio_caption', 'audio_caption'), textJob, setB('audio_caption', 'audio_caption'));
        }
      });
    } else {
      const project = scope === 'wizardProject' ? wizardProject : newProjectData;
      const setProject = scope === 'wizardProject' ? setWizardProject : setNewProjectData;
      const get = (lang, field) => (lang === main ? project[`${field}_project`] || '' : trIn(project.translations_project, lang, field));
      ['title', 'subtitle', 'description'].forEach((field) => add(get(source, field), get(target, field), textJob, (text) => setProject((prev) => (target === main
        ? { ...prev, [`${field}_project`]: text }
        : { ...prev, translations_project: withTranslation(prev.translations_project, target, field, text) }))));
    }
    if (!jobs.length) {
      showInfo(t('mt.nothing', { lang: LANG_NAMES[target], defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
      return;
    }
    setMt({ scope, target, done: 0, total: 1 });
    try {
      const out = await translateJobs(jobs, source, target, (done, total) => setMt({ scope, target, done, total }));
      out.forEach((text, i) => applies[i](text));
      setMtMade((prev) => ({ ...prev, [`${scope}-${target}`]: true }));
      showSuccess(t('mt.done', { lang: LANG_NAMES[target], defaultValue: 'Traducción hecha ({{lang}}): léela y corrígela antes de publicar.' }));
    } catch (err) {
      showError(err.message || t('mt.error', 'No se pudo traducir'));
    } finally {
      setMt(null);
    }
  };
  // The translator's buttons under the language switch: from the original
  // into the version being written, or into the original from a version.
  const mtActions = (scope, value, filled) => {
    const main = mainOf(scope);
    const sources = value === main ? filled.filter((l) => l !== main) : (filled.includes(main) ? [main] : []);
    if (!sources.length) return null;
    const busy = mt && mt.scope === scope && mt.target === value;
    const pct = busy ? Math.round((mt.done / Math.max(1, mt.total)) * 100) : 0;
    return (
      <div className="pub-mt">
        {sources.map((src) => (
          <button key={src} type="button" className="pub-mt__btn" onClick={() => machineTranslate(scope, src, value)} disabled={!!mt}>
            <Languages size={16} aria-hidden="true" />
            <span>
              {busy
                ? t('mt.busy', { pct, defaultValue: 'Traduciendo… {{pct}} %' })
                : value === 'es'
                  ? t('mt.toSpanish', { lang: LANG_NAMES[src], defaultValue: 'Traducir al castellano desde {{lang}}' })
                  : src === 'es'
                    ? t('mt.fromSpanish', 'Traducir del castellano')
                    : t('mt.from', { lang: LANG_NAMES[src], defaultValue: 'Traducir desde {{lang}}' })}
            </span>
          </button>
        ))}
        <p className="pub-mt__hint">
          {mtMade[`${scope}-${value}`]
            ? <strong>{t('mt.review', 'Traducción automática: léela y corrígela antes de publicar.')}</strong>
            : t('mt.onlyEmpty', 'Con el traductor propio de La Rabia. Solo rellena los campos vacíos.')}
        </p>
      </div>
    );
  };
  const langBar = (filled, value = editLang, onChange = setEditLang, scope = 'article') => (
    <div className="pub-lang-bar">
      <span className="pub-lang-bar__label">{t('contentLang.writing', 'Idioma en el que escribes')}</span>
      <LangSwitch value={value} onChange={onChange} filled={filled} label={t('contentLang.writing', 'Idioma en el que escribes')} />
      <p className="pub-lang-bar__hint">
        {value === mainOf(scope)
          ? t('contentLang.mainHint', { lang: LANG_NAMES[value], defaultValue: 'El original ({{lang}}). Si quieres, añade la versión en los otros idiomas: lo que dejes vacío se leerá en el original.' })
          : t('contentLang.translatingHint', { lang: LANG_NAMES[value], defaultValue: 'Escribes la versión en {{lang}}. Lo que dejes vacío se leerá en el original.' })}
      </p>
      {mtActions(scope, value, filled)}
    </div>
  );
  // The original, under a field being translated.
  const originalNote = (text) => (hasText(text)
    ? <span className="pub-original">{t('contentLang.original', 'Original')}: {String(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}</span>
    : null);
  const langSuffix = (lang, main = mainLang) => (lang === main ? '' : ` (${LANG_NAMES[lang]})`);

  // «¿En qué idioma escribes?» — the first thing on step 1 (and in the project
  // window): the original's language. A new project takes the publication's.
  const chooseMainLang = (scope, to) => {
    const from = mainOf(scope);
    if (to === from) return;
    // One thing's texts and versions with `to` as the original's language.
    const turn = (item, fields, trKey, swap) => {
      const out = changeOriginal({
        texts: Object.fromEntries(Object.entries(fields).map(([f, col]) => [f, item[col] || ''])),
        translations: item[trKey], from, to, swap
      });
      return { ...item, ...Object.fromEntries(Object.entries(fields).map(([f, col]) => [col, out.texts[f]])), [trKey]: out.translations };
    };
    const PROJECT = { title: 'title_project', subtitle: 'subtitle_project', description: 'description_project' };
    let written;
    let swap;
    if (scope === 'modalProject') {
      written = hasText(newProjectData.title_project);
      swap = hasLang(newProjectData.translations_project, to);
      setNewProjectData((p) => ({ ...turn(p, PROJECT, 'translations_project', swap), lang_project: to }));
      setProjectEditLang(to);
    } else {
      written = hasText(formData.title_article) || hasText(wizardProject.title_project) || blocks.some((b) => hasText(b.content) || hasText(b.image_caption));
      swap = hasLang(formData.translations_article, to) || hasLang(wizardProject.translations_project, to)
        || blocks.some((b) => hasLang(b.translations_block, to));
      const BLOCK = { text: { content: 'content' }, image: { caption: 'image_caption', alt: 'image_alt', audio_caption: 'audio_caption' } };
      setFormData((f) => ({ ...turn(f, { title: 'title_article', subtitle: 'subtitle_article', excerpt: 'excerpt_article' }, 'translations_article', swap), lang_article: to }));
      setWizardProject((p) => turn(p, PROJECT, 'translations_project', swap));
      setBlocks((prev) => prev.map((b) => (BLOCK[b.block_type] ? turn(b, BLOCK[b.block_type], 'translations_block', swap) : b)));
      setEditLang(to);
    }
    setMtMade({});
    if (swap) {
      showInfo(t('mainLang.swapped', { to: LANG_NAMES[to], from: LANG_NAMES[from], defaultValue: 'La versión en {{to}} pasa a ser el original; lo que había en {{from}} se queda como versión.' }));
    } else if (written) {
      showInfo(t('mainLang.relabelled', { to: LANG_NAMES[to], defaultValue: 'Lo que ya has escrito cuenta ahora como el original en {{to}}.' }));
    }
  };
  const mainLangPicker = (scope = 'article') => (
    <div className="pub-main-lang" role="group" aria-labelledby={`main-lang-${scope}`}>
      <span className="pub-main-lang__label" id={`main-lang-${scope}`}>{t('mainLang.question', '¿En qué idioma escribes?')}</span>
      <div className="pub-main-lang__options">
        {CONTENT_LANGS.map((l) => (
          <button key={l} type="button" lang={l} disabled={!!mt || saving}
            className={`pub-main-lang__btn ${mainOf(scope) === l ? 'is-selected' : ''}`}
            aria-pressed={mainOf(scope) === l} onClick={() => chooseMainLang(scope, l)}>
            {LANG_NAMES[l]}
          </button>
        ))}
      </div>
      <p className="pub-main-lang__hint">{t('mainLang.hint', 'Es el idioma principal, el del original. Después podrás añadir la versión en los otros dos, a mano o con el traductor.')}</p>
    </div>
  );

  const stepProject = isEditorialType ? (
    <>
      {mainLangPicker()}
      <p className="pub-step-note">
        {t('editorial.editor.projectNote', 'Estás escribiendo una editorial: no va en ningún proyecto. Se publica en Editorial cuando la aprueban todos los super admins.')}
      </p>
      <button type="button" className="pub-link" onClick={() => setStep(4)}>
        {t('editorial.editor.changeType', 'Cambiar el tipo de publicación')}
      </button>
    </>
  ) : (
    <>
      {mainLangPicker()}
      <h3 className="pub-step-subtitle">{t('editor.wizard.projectQuestion', '¿Va en un proyecto?')}</h3>
      <p className="pub-step-hint">
        {t('editor.wizard.projectHint', 'Una publicación puede formar parte de un proyecto (una serie, un fanzine, un libro…) o ir suelta. Crea un proyecto nuevo, añádela a uno que ya exista o publícala sin proyecto.')}
      </p>
      <div className={`pub-choice-grid pub-choice-grid--3 ${fieldErrors.project_mode ? 'has-error' : ''}`}>
        <button
          type="button"
          id="pub-choice-new"
          className={`pub-choice ${projectMode === 'new' ? 'is-selected' : ''}`}
          onClick={() => { setProjectMode('new'); clearFieldError('project_mode'); }}
          aria-pressed={projectMode === 'new'}
        >
          <FolderPlus size={28} />
          <span className="pub-choice__title">{t('editor.wizard.newProject', 'Nuevo proyecto')}</span>
          <span className="pub-choice__desc">{t('editor.wizard.newProjectDesc', 'Crea un proyecto que contenga esta publicación.')}</span>
        </button>
        <button
          type="button"
          className={`pub-choice ${projectMode === 'existing' ? 'is-selected' : ''}`}
          onClick={() => { setProjectMode('existing'); clearFieldError('project_mode'); }}
          aria-pressed={projectMode === 'existing'}
        >
          <FolderOpen size={28} />
          <span className="pub-choice__title">{t('editor.wizard.existingProject', 'Proyecto existente')}</span>
          <span className="pub-choice__desc">{t('editor.wizard.existingProjectDesc', 'Añade la publicación a un proyecto que ya existe.')}</span>
        </button>
        <button
          type="button"
          className={`pub-choice ${projectMode === 'none' ? 'is-selected' : ''}`}
          onClick={() => {
            setProjectMode('none');
            setFormData(prev => ({ ...prev, project_id: '' }));
            setSelectedProjectFormat(null);
            clearFieldError('project_mode');
          }}
          aria-pressed={projectMode === 'none'}
        >
          <FileIcon size={28} />
          <span className="pub-choice__title">{t('editor.wizard.noProject', 'Sin proyecto')}</span>
          <span className="pub-choice__desc">{t('editor.wizard.noProjectDesc', 'Una publicación suelta, que no pertenece a ningún proyecto.')}</span>
        </button>
      </div>
      {fieldErrors.project_mode && <span className="field-error-msg" role="alert">{fieldErrors.project_mode}</span>}

      {projectMode === 'existing' && (
        <div className="form-group pub-field">
          <label htmlFor="pub-project">{t('editor.project.label')}</label>
          <div className="project-selector-row">
            <select
              id="pub-project"
              name="project_id"
              value={formData.project_id}
              onChange={handleInputChange}
              className={`${!formData.project_id ? 'select-placeholder' : ''} ${fieldErrors.project_id ? 'input-error' : ''}`}
              aria-invalid={!!fieldErrors.project_id}
            >
              <option value="">{t('editor.wizard.pickProject', 'Elige un proyecto…')}</option>
              {projects.map(project => {
                const statusTag = project.status_project === 'draft'
                  ? ` · ${t('editor.status.draft')}`
                  : project.status_project === 'pending_approval'
                  ? ` · ${t('editor.review.statusShort')}`
                  : '';
                return (
                  <option key={project.id_project} value={project.id_project}>
                    {project.title_project}{statusTag}
                  </option>
                );
              })}
            </select>
            {canManageProject && (
              <>
                <button
                  type="button"
                  className="btn-edit-project"
                  onClick={() => openEditProjectModal(selectedProject)}
                  title={t('editor.project.editTitle')}
                >
                  <Edit size={15} />
                </button>
                <button
                  type="button"
                  className="btn-delete-project"
                  onClick={handleDeleteProject}
                  title={t('editor.project.deleteTitle')}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
          {fieldErrors.project_id && <span className="field-error-msg" role="alert">{fieldErrors.project_id}</span>}
          {selectedProject?.description_project && (
            <p className="pub-project-desc">{selectedProject.description_project}</p>
          )}
        </div>
      )}

      {projectMode === 'new' && (
        <div className="pub-new-project">
          {langBar(projectLangsFilled(wizardProject), editLang, setEditLang, 'wizardProject')}
          <div className="form-group">
            <label htmlFor="pub-project-title">{t('editor.project.titleLabel')}{langSuffix(editLang)}</label>
            <input
              type="text"
              id="pub-project-title"
              lang={editLang}
              value={translating ? trOf(wizardProject.translations_project, editLang, 'title') : wizardProject.title_project}
              onChange={(e) => {
                if (translating) { setWizardProjectTr('title', e.target.value); return; }
                setWizardProject(prev => ({ ...prev, title_project: e.target.value })); clearFieldError('project_title');
              }}
              placeholder={translating ? wizardProject.title_project : t('editor.project.titlePlaceholder')}
              className={fieldErrors.project_title ? 'input-error' : ''}
              aria-invalid={!!fieldErrors.project_title}
            />
            {translating && originalNote(wizardProject.title_project)}
            {fieldErrors.project_title && <span className="field-error-msg" role="alert">{fieldErrors.project_title}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="pub-project-subtitle">{t('editor.project.subtitleLabel', 'Subtítulo del proyecto (opcional)')}{langSuffix(editLang)}</label>
            <input
              type="text"
              id="pub-project-subtitle"
              lang={editLang}
              maxLength={SUBTITLE_MAX}
              value={translating ? trOf(wizardProject.translations_project, editLang, 'subtitle') : (wizardProject.subtitle_project || '')}
              onChange={(e) => (translating
                ? setWizardProjectTr('subtitle', e.target.value)
                : setWizardProject(prev => ({ ...prev, subtitle_project: e.target.value })))}
              placeholder={translating ? wizardProject.subtitle_project : t('editor.subtitle.placeholder', 'Una línea bajo el título')}
            />
            <span className="pub-count">{(translating ? trOf(wizardProject.translations_project, editLang, 'subtitle') : (wizardProject.subtitle_project || '')).length}/{SUBTITLE_MAX}</span>
            {translating && originalNote(wizardProject.subtitle_project)}
          </div>
          <div className="form-group">
            <label htmlFor="pub-project-description">{t('editor.project.descriptionLabel')}{langSuffix(editLang)}</label>
            <textarea
              id="pub-project-description"
              rows="3"
              lang={editLang}
              value={translating ? trOf(wizardProject.translations_project, editLang, 'description') : wizardProject.description_project}
              onChange={(e) => (translating
                ? setWizardProjectTr('description', e.target.value)
                : setWizardProject(prev => ({ ...prev, description_project: e.target.value })))}
              placeholder={translating ? wizardProject.description_project : t('editor.project.descriptionPlaceholder')}
            />
            {translating && originalNote(wizardProject.description_project)}
          </div>
          <div className="form-group cover-image-group">
            <label>{t('editor.project.coverLabel')}</label>
            <div className="cover-image-upload">
              {wizardProjectCoverPreview ? (
                <div className="cover-image-preview">
                  <img src={wizardProjectCoverPreview} alt={t('editor.coverImage.preview')} />
                  <button
                    type="button"
                    className="btn-remove-preview"
                    onClick={() => { setWizardProjectCoverFile(null); setWizardProjectCoverPreview(null); }}
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="file"
                    id="wizard_project_cover"
                    accept="image/*"
                    onChange={handleWizardProjectCoverChange}
                    className="cover-image-input"
                  />
                  <label htmlFor="wizard_project_cover" className="cover-image-label">
                    <Plus size={24} />
                    <span>{t('editor.coverImage.select')}</span>
                  </label>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {projectMode === 'none' && (
        <p className="pub-step-note">{t('editor.wizard.noProjectNote', 'Esta publicación no pertenece a ningún proyecto. Puedes añadirla a uno más adelante.')}</p>
      )}
    </>
  );

  // ---- Step 2: classification + authors ----------------------------------
  const stepClassification = (
    <>
      {projectMode === 'new' && (
        <fieldset className="pub-fieldset">
          <legend>{t('editor.wizard.projectClassification', 'Clasificación del proyecto')}</legend>
          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="pub-project-type">{t('editor.project.typeLabel')}</label>
              <select
                id="pub-project-type"
                value={wizardProject.type_project}
                onChange={(e) => { setWizardProject(prev => ({ ...prev, type_project: e.target.value })); clearFieldError('project_type'); }}
                className={`${!wizardProject.type_project ? 'select-placeholder' : ''} ${fieldErrors.project_type ? 'input-error' : ''}`}
                aria-invalid={!!fieldErrors.project_type}
              >
                <option value="">{t('editor.project.selectType')}</option>
                {PROJECT_TYPES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
              </select>
              {fieldErrors.project_type && <span className="field-error-msg" role="alert">{fieldErrors.project_type}</span>}
            </div>
            <div className="form-group">
              <label htmlFor="pub-project-format">{t('editor.project.formatLabel')}</label>
              <select
                id="pub-project-format"
                value={wizardProject.format_project}
                onChange={(e) => {
                  const format = e.target.value;
                  setWizardProject(prev => ({ ...prev, format_project: format }));
                  // A comic project suggests the comic content type (step 4).
                  if (format === 'cómic' && !blocks.some(isBlockComplete)) setArticleContentType('cómic');
                }}
                className={!wizardProject.format_project ? 'select-placeholder' : ''}
              >
                <option value="">{t('editor.project.selectFormat')}</option>
                {PROJECT_FORMATS.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group">
            <span className="pub-field-label">{t('sections.editor.legendProject', 'Secciones de la revista del proyecto')}</span>
            <p className="pub-step-hint">
              {t('sections.editor.hintProject', 'El proyecto aparece siempre en «Proyectos». Si quieres, añade en el desplegable otras secciones del menú en las que también debe aparecer.')}
            </p>
            <SectionPicker
              catalog={sectionCatalog}
              value={wizardProject.sections}
              onChange={(sections) => setWizardProject(prev => ({ ...prev, sections }))}
              idPrefix="pub-project-section"
            />
            {sectionsNote(null, wizardProject.sections)}
          </div>
        </fieldset>
      )}

      <fieldset className="pub-fieldset">
        <legend>{t('editor.wizard.publicationCategory', 'Categoría de la publicación')}</legend>
        <div className="form-group">
          <select
            id="pub-category"
            name="category_article"
            value={formData.category_article}
            onChange={handleCategoryChange}
            disabled={articleContentType === 'microperfil' || (isEditorialType && editorialLocked)}
            title={articleContentType === 'microperfil' ? t('editor.microperfil.categoryLocked')
              : isEditorialType && editorialLocked ? t('editorial.editor.typeLocked', 'Pásala a borrador para cambiar entre editorial y otro tipo.') : undefined}
            className={`${formData.category_article === 'general' ? 'select-placeholder' : ''} ${fieldErrors.category_article ? 'input-error' : ''}`}
            aria-label={t('editor.wizard.publicationCategory', 'Categoría de la publicación')}
            aria-invalid={!!fieldErrors.category_article}
          >
            <option value="general">{editingArticle ? t('editor.category.general') : t('editor.wizard.pickCategory', 'Elige una categoría…')}</option>
            {PICKABLE_CATEGORIES.map(([value, key]) => (
              // In review or published, it doesn't become an editorial (the
              // server refuses it too).
              <option key={value} value={value} disabled={value === 'editorial' && !isEditorialType && editorialLocked}>{t(key)}</option>
            ))}
            {/* A category that is now a section (Internacional…) on an older
                publication — or an editorial's — : keep it so saving doesn't
                change it. */}
            {formData.category_article !== 'general' && !PICKABLE_CATEGORIES.some(([value]) => value === formData.category_article) && (
              <option value={formData.category_article}>
                {categoryLabelKey(formData.category_article) ? t(categoryLabelKey(formData.category_article)) : formData.category_article}
              </option>
            )}
          </select>
          {fieldErrors.category_article && <span className="field-error-msg" role="alert">{fieldErrors.category_article}</span>}
        </div>
        {isEditorialType && (
          <p className="pub-step-note">{t('editorial.editor.typeNote', 'Una editorial no va en ningún proyecto ni sección: se publica en Editorial (Más › Editorial), y solo cuando la han aprobado todos los super admins.')}</p>
        )}
      </fieldset>

      {/* An editorial is published in Editorial only: no sections. */}
      {!isEditorialType && (
      <fieldset className="pub-fieldset">
        <legend>{t('sections.editor.legend', 'Secciones de la revista')}</legend>
        <p className="pub-step-hint">
          {t('sections.editor.hintArticle', 'Tu publicación aparece siempre en «Artículos». Si quieres, añade en el desplegable otras secciones del menú en las que también debe aparecer.')}
        </p>
        <SectionPicker
          catalog={sectionCatalog}
          value={formData.sections}
          onChange={(sections) => setFormData(prev => ({ ...prev, sections }))}
          idPrefix="pub-section"
        />
        {sectionsNote(editingArticle, formData.sections)}
      </fieldset>
      )}

      <fieldset className={`pub-fieldset ${fieldErrors.authors ? 'has-error' : ''}`}>
        <legend>{t('editor.authors.label')}</legend>
        <p className="pub-step-hint">
          {t('editor.wizard.authorsHint', '¿Quieres añadir colaboradoras/es? La primera persona de la lista figura como autora principal.')}
        </p>
        {isSuperAdmin && (
          <p className="pub-step-hint">
            {t('editor.author.onBehalfHint', 'Puedes publicar en nombre de alguien que aún no ha aceptado su alta en Autoras/es: añádela y la publicación saldrá con su nombre.')}
          </p>
        )}
        <div className="authors-list-compact">
          {formData.authors.map((authorId, index) => {
            const author = getAuthorDetails(authorId);
            return (
              <div key={authorId} className="author-item-compact">
                <span className="author-order">{index + 1}.</span>
                {author?.image_user
                  ? <img src={resolveUserImage(author.image_user)} alt={author.name_user} className="author-avatar-tiny" />
                  : <User className="author-icon-placeholder" size={14} />}
                <span className="author-name-compact">{author?.name_user || t('editor.author.unknown', { id: authorId })}</span>
                {isPendingInvitee(author) && (
                  <span className="author-pending-compact">{t('editor.author.pendingInvite', 'pendiente de aceptar')}</span>
                )}
                {index === 0 && <span className="first-author-badge-compact">{t('editor.author.firstBadge')}</span>}
                {index > 0 && (
                  <button
                    type="button"
                    className="btn-first-author-compact"
                    onClick={() => handleMakeFirstAuthor(authorId)}
                    title={t('editor.author.makeFirstTitle', 'Que firme en primer lugar')}
                  >
                    {t('editor.author.makeFirst', 'Poner primero')}
                  </button>
                )}
                {formData.authors.length > 1 && (
                  <button
                    type="button"
                    className="btn-remove-author-compact"
                    onClick={() => handleRemoveAuthor(authorId)}
                    title={t('editor.author.remove')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="add-author-row-compact">
          <select
            id="pub-add-author"
            className="author-selector-compact"
            value=""
            onChange={(e) => { if (e.target.value) { handleAddAuthor(e.target.value); clearFieldError('authors'); } }}
            aria-label={t('editor.author.add')}
          >
            <option value="">{t('editor.author.add')}</option>
            {editors.filter(e => !formData.authors.includes(e.id_user)).map(editor => (
              <option key={editor.id_user} value={editor.id_user}>{authorOptionLabel(editor)}</option>
            ))}
          </select>
        </div>
        {fieldErrors.authors && <span className="field-error-msg" role="alert">{fieldErrors.authors}</span>}
      </fieldset>
    </>
  );

  // ---- Step 3: cover, title, excerpt -------------------------------------
  const stepBasics = (
    <>
      <div className="form-group full-width cover-image-group">
        <label>{t('editor.wizard.coverLabel', 'Imagen de portada')}</label>
        <div className="cover-image-upload">
          {coverImagePreview ? (
            <div className="cover-image-preview">
              <img src={coverImagePreview} alt={t('editor.coverImage.preview')} />
              <button
                type="button"
                className="btn-remove-preview"
                onClick={() => {
                  setCoverImageFile(null);
                  setCoverImagePreview(null);
                  // The file <input> is only mounted when there's no preview,
                  // so it may not exist here — guard against a null crash.
                  const coverInput = document.getElementById('cover');
                  if (coverInput) coverInput.value = '';
                }}
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <>
              <input
                type="file"
                id="cover"
                accept="image/*"
                onChange={handleCoverImageChange}
                className="cover-image-input"
              />
              <label htmlFor="cover" className="cover-image-label">
                <Plus size={24} />
                <span>{t('editor.coverImage.select')}</span>
              </label>
            </>
          )}
        </div>
      </div>

      {langBar(articleLangsFilled)}

      <div className="form-group full-width">
        <label htmlFor="title">
          {translating ? `${t('editor.wizard.titleLabel', 'Título *').replace(' *', '')}${langSuffix(editLang)}` : t('editor.wizard.titleLabel', 'Título *')}
        </label>
        <input
          type="text"
          id="title"
          name="title_article"
          lang={editLang}
          value={translating ? trOf(formData.translations_article, editLang, 'title') : formData.title_article}
          onChange={translating ? (e) => setArticleTr('title', e.target.value) : handleInputChange}
          placeholder={translating ? formData.title_article : t('editor.title.placeholder')}
          className={fieldErrors.title_article ? 'input-error' : ''}
          aria-invalid={!!fieldErrors.title_article}
        />
        {translating && originalNote(formData.title_article)}
        {fieldErrors.title_article && <span className="field-error-msg" role="alert">{fieldErrors.title_article}</span>}
      </div>

      <div className="form-group full-width">
        <label htmlFor="subtitle">{t('editor.wizard.subtitleLabel', 'Subtítulo (opcional)')}{langSuffix(editLang)}</label>
        <input
          type="text"
          id="subtitle"
          name="subtitle_article"
          lang={editLang}
          maxLength={SUBTITLE_MAX}
          value={translating ? trOf(formData.translations_article, editLang, 'subtitle') : (formData.subtitle_article || '')}
          onChange={translating ? (e) => setArticleTr('subtitle', e.target.value) : handleInputChange}
          placeholder={translating ? formData.subtitle_article : t('editor.subtitle.placeholder', 'Una línea bajo el título')}
          className={fieldErrors.subtitle_article ? 'input-error' : ''}
          aria-invalid={!!fieldErrors.subtitle_article}
        />
        <span className="pub-count">{(translating ? trOf(formData.translations_article, editLang, 'subtitle') : (formData.subtitle_article || '')).length}/{SUBTITLE_MAX}</span>
        {translating && originalNote(formData.subtitle_article)}
        {fieldErrors.subtitle_article && <span className="field-error-msg" role="alert">{fieldErrors.subtitle_article}</span>}
      </div>

      <div className="form-group full-width">
        <label htmlFor="excerpt">{t('editor.wizard.excerptLabel', 'Extracto')}{langSuffix(editLang)}</label>
        <textarea
          id="excerpt"
          name="excerpt_article"
          lang={editLang}
          value={translating ? trOf(formData.translations_article, editLang, 'excerpt') : formData.excerpt_article}
          onChange={translating ? (e) => setArticleTr('excerpt', e.target.value) : handleInputChange}
          rows="3"
          placeholder={translating ? formData.excerpt_article : t('editor.excerpt.placeholder')}
          className={fieldErrors.excerpt_article ? 'input-error' : ''}
          aria-invalid={!!fieldErrors.excerpt_article}
        />
        {translating && originalNote(formData.excerpt_article)}
        {fieldErrors.excerpt_article && <span className="field-error-msg" role="alert">{fieldErrors.excerpt_article}</span>}
      </div>
    </>
  );

  // ---- Step 4: content type ----------------------------------------------
  const stepType = (
    <>
      <p className="pub-step-hint">{t('editor.wizard.typeHint', 'Elige cómo se va a leer tu publicación.')}</p>
      <div className="pub-choice-grid pub-choice-grid--3">
        {CONTENT_TYPES.map(({ key, Icon, title, desc }) => {
          // In review or published, a publication doesn't become an editorial
          // nor stops being one (the server refuses it too).
          const locked = !!editingArticle && status !== 'draft' && key !== articleContentType
            && (key === 'editorial' || isEditorialType);
          return (
          <button
            key={key}
            type="button"
            className={`pub-choice ${articleContentType === key ? 'is-selected' : ''}`}
            onClick={() => chooseContentType(key)}
            aria-pressed={articleContentType === key}
            disabled={locked}
            title={locked ? t('editorial.editor.typeLocked', 'Pásala a borrador para cambiar entre editorial y otro tipo.') : undefined}
          >
            <Icon size={28} />
            <span className="pub-choice__title">{title}</span>
            <span className="pub-choice__desc">{desc}</span>
          </button>
          );
        })}
      </div>
      {isEditorialType && (
        <p className="pub-step-note">{t('editorial.editor.typeNote', 'Una editorial no va en ningún proyecto ni sección: se publica en Editorial (Más › Editorial), y solo cuando la han aprobado todos los super admins.')}</p>
      )}
    </>
  );

  // ---- Step 5: content ---------------------------------------------------
  const stepContent = (
    <>
      <p className="pub-step-hint">
        {CONTENT_TYPES.find(c => c.key === articleContentType)?.title}
        {' · '}
        <button type="button" className="pub-link" onClick={() => setStep(4)}>
          {t('editor.wizard.changeType', 'Cambiar tipo')}
        </button>
      </p>
      {fieldErrors.content && <span className="field-error-msg" role="alert">{fieldErrors.content}</span>}
      <div className={`form-group full-width pub-content ${fieldErrors.content ? 'has-error' : ''}`}>
        {articleContentType === 'cómic' ? (
          // H-Scroll Editor for Comics
          <HScrollEditor
            articleTitle={formData.title_article}
            panels={blocks.filter(b => b.block_type === 'comic_panel')}
            onPanelsChange={(newPanels) => {
              // An array, or an update of the current panels (uploads).
              setBlocks(prev => (typeof newPanels === 'function'
                ? newPanels(prev.filter(b => b.block_type === 'comic_panel'))
                : newPanels));
            }}
            onUploadPanel={async (index, file, onProgress) => {
              const imageUrl = await uploadBlockImage(file, onProgress);
              return { image_url: imageUrl };
            }}
            onUploadAudio={uploadPanelAudio}
          />
        ) : articleContentType === 'paisaje' ? (
          // Paisaje sonoro: one 'paisaje' block holding the piece.
          <LoadFailBoundary hint={t('loadFail.saveFirstWizard', 'Si tienes cambios sin guardar, pulsa «Guardar» antes de recargar.')}>
            <Suspense fallback={<p className="pub-step-hint">{t('paisaje.editor.loadingEditor', 'Cargando editor…')}</p>}>
              <PaisajeEditor
                value={blocks[0]?.soundscape_data}
                title={formData.title_article}
                onChange={(draft) => setBlocks(prev => {
                  const keep = prev[0]?.id_block ? { id_block: prev[0].id_block } : { tempId: prev[0]?.tempId || `ps_${Date.now()}` };
                  return draft
                    ? [{ ...keep, block_type: 'paisaje', soundscape_data: draft, image_url: draft.imageUrl || prev[0]?.image_url || '' }]
                    : [];
                })}
              />
            </Suspense>
          </LoadFailBoundary>
        ) : articleContentType === 'microperfil' ? (
          // Dedicated micro-perfil UI (single image + caption + optional audio);
          // its captions in English / Basque too (and the translator).
          <>
            {langBar(articleLangsFilled)}
            <MicroPerfilEditor
              block={blocks[0]}
              onChange={(newBlock) => setBlocks([newBlock])}
              onUploadImage={uploadBlockImage}
              onUploadAudio={uploadPanelAudio}
              lang={editLang}
              mainLang={mainLang}
            />
          </>
        ) : (
          // Regular Block Editor for non-comic articles
          <>
            {langBar(articleLangsFilled)}
            <div className="blocks-container">
              {blocks.map((block) => (
                <div key={block.id_block || block.tempId} className="block-wrapper">
                  {block.block_type === 'text' && (
                    <TextBlock block={block} onUpdate={handleBlockUpdate} onDelete={handleBlockDelete} isEditing={true} lang={editLang} mainLang={mainLang} />
                  )}
                  {block.block_type === 'image' && (
                    <ImageBlock
                      block={block}
                      onUpdate={handleBlockUpdate}
                      onDelete={handleBlockDelete}
                      onUploadImage={uploadBlockImage}
                      isEditing={true}
                      lang={editLang}
                      mainLang={mainLang}
                    />
                  )}
                  {block.block_type === 'iframe' && (
                    <IframeBlock block={block} onUpdate={handleBlockUpdate} onDelete={handleBlockDelete} isEditing={true} />
                  )}
                </div>
              ))}
            </div>

            {/* Add Block Buttons */}
            <div className="add-block-buttons">
              <button type="button" className="btn-add-block" onClick={() => addBlock('text')}>
                <FileText size={20} />
                {t('editor.blocks.addText')}
              </button>
              <button type="button" className="btn-add-block" onClick={() => addBlock('image')}>
                <ImageIcon size={20} />
                {t('editor.blocks.addImage')}
              </button>
              <button type="button" className="btn-add-block" onClick={() => addBlock('iframe')}>
                <Video size={20} />
                {t('editor.blocks.addIframe')}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );

  // ---- Step 6: review + publish ------------------------------------------
  const reviewProjectName = projectMode === 'new'
    ? t('editor.wizard.review.newProject', { title: wizardProject.title_project || '—', defaultValue: '{{title}} (nuevo)' })
    : selectedProject?.title_project || t('editor.project.noProject');
  const reviewContent = articleContentType === 'cómic'
    ? t('editor.wizard.review.panels', { count: completeBlocks, defaultValue: 'Viñetas: {{count}}' })
    : articleContentType === 'microperfil'
    ? (completeBlocks ? t('editor.wizard.review.microperfil', 'Imagen con texto') : '—')
    : articleContentType === 'paisaje'
    ? (completeBlocks ? t('editor.wizard.review.paisaje', 'Paisaje sonoro listo') : '—')
    : t('editor.wizard.review.blocks', { count: completeBlocks, defaultValue: 'Bloques: {{count}}' });
  const publishLabel = canPublishDirectly
    ? t('editor.wizard.publish', 'Publicar')
    : t('editor.wizard.submitReview', 'Enviar a revisión');
  // In review: which super admins have approved it (from «Mis
  // publicaciones»; back-end utils/review.js).
  const reviewState = status === 'pending_approval'
    ? (editorArticles.find((a) => a.id_article === editingArticle?.id_article)?.review_state || editingArticle?.review_state || null)
    : null;

  const stepReview = (
    <div className="pub-review">
      <dl className="pub-review__list">
        <dt>{t('editor.wizard.review.project', 'Proyecto')}</dt>
        <dd>
          {reviewProjectName}
          <button type="button" className="pub-link" onClick={() => setStep(1)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        <dt>{t('editor.category.label')}</dt>
        <dd>
          {categoryLabel}
          <button type="button" className="pub-link" onClick={() => setStep(2)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        <dt>{t('sections.review.label', 'Secciones')}</dt>
        {isEditorialType ? (
          <dd>{t('editorial.editor.reviewSection', 'Editorial (Más › Editorial)')}</dd>
        ) : (
        <dd>
          {sectionList(formData.sections, sectionCatalog, t('sections.review.none', 'Solo «Artículos»'))}
          {!isSuperAdmin && formData.sections.length > 0 && !sameSections(formData.sections, editingArticle ? sectionsOf(editingArticle) : []) && (
            <> · {t('sections.review.pending', 'pendiente de aprobación')}</>
          )}
          <button type="button" className="pub-link" onClick={() => setStep(2)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        )}
        <dt>{t('editor.authors.label')}</dt>
        <dd>{formData.authors.map(id => getAuthorDetails(id)?.name_user).filter(Boolean).join(', ') || '—'}</dd>
        <dt>{t('contentLang.reviewLabel', 'Idiomas')}</dt>
        <dd>
          {articleLangsFilled.map((l) => LANG_NAMES[l]).join(', ') || LANG_NAMES[mainLang]}
          {articleLangsFilled.length > 1 && ` · ${t('contentLang.original', 'Original')}: ${LANG_NAMES[mainLang]}`}
          <button type="button" className="pub-link" onClick={() => setStep(1)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        <dt>{t('editor.wizard.titleLabel', 'Título *').replace(' *', '')}</dt>
        <dd>
          {formData.title_article || '—'}
          {formData.subtitle_article && <span className="pub-review__subtitle">{formData.subtitle_article}</span>}
          <button type="button" className="pub-link" onClick={() => setStep(3)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        <dt>{t('editor.wizard.coverLabel', 'Imagen de portada')}</dt>
        <dd>
          {coverImagePreview
            ? <img src={coverImagePreview} alt="" className="pub-review__cover" />
            : t('editor.wizard.review.noCover', 'Sin portada')}
        </dd>
        <dt>{t('editor.wizard.step.typeLong', 'Tipo de contenido')}</dt>
        <dd>{CONTENT_TYPES.find(c => c.key === articleContentType)?.title}</dd>
        <dt>{t('editor.wizard.step.content', 'Contenido')}</dt>
        <dd>
          {reviewContent}
          <button type="button" className="pub-link" onClick={() => setStep(5)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        </dd>
        <dt>{t('editor.status.label')}</dt>
        <dd>
          <span className={`status status-${status}`}>{statusLabel(status)}</span>
          {reviewState && (
            <span className="pub-review__approvals">
              {t('review.progress', { count: reviewState.count, total: reviewState.total, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })}
              {reviewState.approvers?.length > 0 && (
                <> · {reviewState.approvers.map((a) => `${a.name_user}${a.approved ? ' ✓' : ''}`).join(', ')}</>
              )}
            </span>
          )}
        </dd>
      </dl>

      {publishIssues.length > 0 && (
        <div className="pub-review__issues" role="status">
          <AlertCircle size={18} />
          <div>
            <strong>{t('editor.wizard.review.issuesTitle', 'Antes de publicar:')}</strong>
            <ul>{publishIssues.map(issue => <li key={issue}>{issue}</li>)}</ul>
          </div>
        </div>
      )}

      {/* An editorial goes in the hero only if a super admin puts it there
          (Admin › Portada). */}
      {!isEditorialType && (
      <label className="checkbox-label">
        <input
          type="checkbox"
          name="featured_article"
          checked={!!formData.featured_article}
          onChange={handleInputChange}
        />
        <span>{t('editor.featured.label')}</span>
      </label>
      )}

      {/* Who publishes it (back-end utils/review.js): every super admin
          approves it — the president publishes directly. */}
      <p className="pub-step-note">
        {canPublishDirectly
          ? t('review.editor.notePresident2', 'Como presidencia, puedes publicarlo directamente o enviarlo a revisión para que lo aprueben antes los demás super admins (tu aprobación ya cuenta).')
          : status === 'published'
          ? t('review.editor.notePublished', 'Si guardas cambios, vuelve a revisión y deja de verse hasta que lo aprueben de nuevo todos los super admins.')
          : status === 'pending_approval'
          ? t('review.editor.notePending', 'Si guardas cambios, se borran las aprobaciones que ya tiene: todos los super admins tendrán que aprobarlo de nuevo.')
          : t('review.editor.noteDraft', 'Todo lo que se publica en la revista lo aprueban antes todos los super admins.')}
      </p>

      {status === 'draft' && (
        <p className="pub-step-note">{t('editor.wizard.review.draftNote', 'La publicación se guarda como borrador hasta que la publiques.')}</p>
      )}

      <div className="pub-review__actions">
        {editingArticle?.id_article && status === 'published' ? (
          <button type="button" className="pub-btn pub-btn--ghost" onClick={() => openPublishedInNewTab(editingArticle.id_article)} title={t('editor.viewArticleHint', 'Abre el artículo publicado, tal como lo ven los lectores')}>
            <ExternalLink size={18} />
            <span>{t('editor.viewArticle', 'Ver artículo')}</span>
          </button>
        ) : editingArticle?.id_article ? (
          <button type="button" className="pub-btn pub-btn--ghost" onClick={handlePreviewDraft} title={t('editor.previewDraftHint')}>
            <Eye size={18} />
            <span>{t('editor.previewDraft')}</span>
          </button>
        ) : (
          <span className="pub-review__preview-hint">{t('editor.wizard.review.previewNeedsSave', 'Guarda el borrador para ver la vista previa.')}</span>
        )}

        {status === 'draft' ? (
          <>
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('draft')} disabled={saving}>
              <Save size={18} />
              <span>{saving ? t('editor.saving') : t('editor.project.saveDraftButton')}</span>
            </button>
            {/* The president chooses: publish it, or have the other super
                admins review it first. */}
            {canPublishDirectly && (
              <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('review')} disabled={saving || publishIssues.length > 0} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
                <UserCheck size={18} />
                <span>{t('editor.wizard.submitReview', 'Enviar a revisión')}</span>
              </button>
            )}
            <button
              type="button"
              className="pub-btn pub-btn--primary"
              onClick={() => saveArticle('publish')}
              disabled={saving || publishIssues.length > 0}
            >
              <Send size={18} />
              <span>{publishLabel}</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => handleRevertToDraft(editingArticle)} disabled={saving}>
              <Undo2 size={18} />
              <span>
                {status === 'pending_approval'
                  ? t('editor.mine.withdraw', 'Retirar de revisión')
                  : t('editor.mine.revert', 'Pasar a borrador')}
              </span>
            </button>
            {status === 'pending_approval' && canPublishDirectly && (
              <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('publish')} disabled={saving || publishIssues.length > 0}>
                <Send size={18} />
                <span>{t('editor.wizard.publish', 'Publicar')}</span>
              </button>
            )}
            {/* The president: save the changes published, or ask for the
                others' review of them. */}
            {canPublishDirectly && status === 'published' && (
              <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('update-review')} disabled={saving || publishIssues.length > 0} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
                <UserCheck size={18} />
                <span>{t('editorial.editor.saveAndReview', 'Guardar y volver a revisión')}</span>
              </button>
            )}
            <button
              type="button"
              className="pub-btn pub-btn--primary"
              onClick={() => saveArticle('update')}
              disabled={saving || publishIssues.length > 0}
            >
              <Save size={18} />
              <span>{saving ? t('editor.saving') : !canPublishDirectly
                ? t('editorial.editor.saveAndReview', 'Guardar y volver a revisión')
                : t('editor.wizard.saveChanges', 'Guardar cambios')}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );

  // ---- "Mis publicaciones" -----------------------------------------------
  const mineAll = editorArticles.filter(a => isSuperAdmin || isArticleAuthor(a));
  const mine = applyArticleFilters(mineAll, mineFilters, 'newest');
  const mineCounts = {
    all: mine.length,
    draft: mine.filter(a => a.status_article === 'draft').length,
    pending_approval: mine.filter(a => a.status_article === 'pending_approval').length,
    published: mine.filter(a => a.status_article === 'published').length
  };
  const mineVisible = articleListFilter === 'all' ? mine : mine.filter(a => a.status_article === articleListFilter);
  const MINE_FILTERS = [
    { key: 'all', label: t('editor.articlesList.filterAll') },
    { key: 'draft', label: t('editor.status.draft') },
    { key: 'pending_approval', label: t('editor.review.statusShort') },
    { key: 'published', label: t('editor.status.published') }
  ];

  return (
    <div className="article-editor-blocks">
      <div className="editor-container pub-editor">
        <header className="pub-editor-header">
          {/* Top-right toolbar: switch between the creator and "Mis
              publicaciones", then close (back to where the editor was opened). */}
          <div className="pub-editor-toolbar">
            {view === 'wizard' ? (
              <button
                type="button"
                className="pub-btn pub-btn--ghost"
                onClick={() => setView('mine')}
                title={t('editor.mine.button', 'Mis publicaciones')}
              >
                <Library size={18} />
                <span className="pub-btn__text">{t('editor.mine.button', 'Mis publicaciones')}</span>
              </button>
            ) : (
              <>
                {(editingArticle || hasUnsavedNewWork()) && (
                  <button
                    type="button"
                    className="pub-btn pub-btn--ghost"
                    onClick={() => setView('wizard')}
                    title={t('editor.mine.backToEditor', 'Volver a la publicación en curso')}
                  >
                    <Edit size={18} />
                    <span className="pub-btn__text">{t('editor.mine.backToEditor', 'Volver a la publicación en curso')}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="pub-btn pub-btn--primary"
                  onClick={startNewPublication}
                  title={t('editor.mine.new', 'Nueva publicación')}
                >
                  <Plus size={18} />
                  <span className="pub-btn__text">{t('editor.mine.new', 'Nueva publicación')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="pub-editor-close"
              onClick={handleClose}
              title={t('editor.wizard.close', 'Cerrar el editor')}
              aria-label={t('editor.wizard.close', 'Cerrar el editor')}
            >
              <X size={24} />
            </button>
          </div>

          <h1 className="pub-editor-title">
            {view === 'mine'
              ? t('editor.mine.title', 'Mis publicaciones')
              : editingArticle ? t('editor.title.edit') : t('editor.title.create')}
          </h1>

          {/* Progress: completed steps, current step, next steps. */}
          {view === 'wizard' && (
            <nav className="pub-progress" aria-label={t('editor.wizard.stepsLabel', 'Pasos de la publicación')}>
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
            {status === 'pending_approval' && (
              <div className="editor-review-banner" role="status">
                <strong>{t('editor.review.pendingTitle')}</strong>
                <p>{t('editor.review.pendingBody')}</p>
              </div>
            )}
            {editingArticle?.rejection_reason && status === 'draft' && (
              <div className="editor-rejection-banner" role="alert">
                <strong>{t('editor.rejection.title')}</strong>
                <p>{editingArticle.rejection_reason}</p>
              </div>
            )}

            <section className="pub-step-panel" aria-labelledby="pub-step-title">
              <div className="pub-step-heading">
                <span className="pub-step-eyebrow">
                  {t('editor.wizard.stepOf', { n: step, total: TOTAL_STEPS, defaultValue: 'Paso {{n}} de {{total}}' })}
                </span>
                <h2 id="pub-step-title" className="pub-step-title">{STEPS[step - 1].long}</h2>
              </div>
              {step === 1 && stepProject}
              {step === 2 && stepClassification}
              {step === 3 && stepBasics}
              {step === 4 && stepType}
              {step === 5 && stepContent}
              {step === 6 && stepReview}
            </section>

            <div className="pub-wizard-footer">
              <div className="pub-wizard-footer__side">
                {step > 1 && (
                  <button type="button" className="pub-btn pub-btn--ghost" onClick={goPrev}>
                    <ChevronLeft size={18} />
                    <span>{t('editor.wizard.prev', 'Anterior')}</span>
                  </button>
                )}
              </div>
              {step < TOTAL_STEPS && (
                <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle(saveIntent)} disabled={saving}>
                  <Save size={18} />
                  <span>
                    {saving
                      ? t('editor.saving')
                      : saveIntent === 'draft'
                      ? t('editor.project.saveDraftButton')
                      : t('editor.wizard.saveChanges', 'Guardar cambios')}
                  </span>
                </button>
              )}
              <div className="pub-wizard-footer__side pub-wizard-footer__side--end">
                {step < TOTAL_STEPS && (
                  <button type="button" className="pub-btn pub-btn--primary" onClick={goNext}>
                    <span>{t('editor.wizard.next', 'Siguiente')}</span>
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'mine' && (
          <div className="pub-mine">
            <p className="list-subtitle">
              {t('editor.mine.subtitle', 'Edita, elimina o revisa el estado de tus publicaciones.')}
            </p>
            <div className="articles-filter">
              {MINE_FILTERS.map(f => (
                <button
                  key={f.key}
                  type="button"
                  className={`articles-filter__btn ${articleListFilter === f.key ? 'is-active' : ''}`}
                  onClick={() => setArticleListFilter(f.key)}
                >
                  {f.label} <span className="articles-filter__count">{mineCounts[f.key]}</span>
                </button>
              ))}
            </div>
            <ArticleFilters
              articles={mineAll}
              filters={mineFilters}
              onChange={setMineFilters}
              defaultSort="newest"
              tone="light"
            />
            {mineVisible.length === 0 ? (
              <div className="empty-state">
                <p>{t('editor.articlesList.empty')}</p>
                <p>{t('editor.articlesList.emptyHint')}</p>
              </div>
            ) : (
              <div className="articles-grid">
                {mineVisible.map((article) => (
                  <div key={article.id_article} className="article-item">
                    <div className="article-item-info">
                      <h4>{article.title_article}</h4>
                      <p className="article-meta">
                        <span className={`status status-${article.status_article}`}>{statusLabel(article.status_article)}</span>
                        <span className="category-badge">{categoryName(article.category_article, t)}</span>
                      </p>
                      {/* In review: how many super admins have approved it. */}
                      {article.status_article === 'pending_approval' && article.review_state && (
                        <p className="pub-mine__approvals">
                          {t('review.progress', { count: article.review_state.count, total: article.review_state.total, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })}
                        </p>
                      )}
                      <p className="article-author">
                        {t('article.detail.by')} {article.authors?.map(a => a.name_user).join(', ') || article.author_name || t('editor.author.unknownAuthor')}
                      </p>
                      {article.rejection_reason && article.status_article === 'draft' && (
                        <p className="pub-mine__rejection">
                          <strong>{t('editor.rejection.title')}</strong> {article.rejection_reason}
                        </p>
                      )}
                    </div>
                    <div className="article-item-actions">
                      {article.status_article === 'published' && (
                        <button
                          type="button"
                          className="btn-view-article"
                          onClick={() => goToPublishedArticle(article)}
                          title={t('editor.viewArticleHint', 'Abre el artículo publicado, tal como lo ven los lectores')}
                        >
                          <ExternalLink size={16} />
                          <span>{t('editor.viewArticle', 'Ver artículo')}</span>
                        </button>
                      )}
                      <button className="btn-edit" onClick={() => openPublicationForEdit(article)} title={t('common.buttons.edit')}>
                        <Edit size={18} />
                      </button>
                      {(article.status_article === 'published' || article.status_article === 'pending_approval') && (
                        <button
                          className="btn-edit"
                          onClick={() => handleRevertToDraft(article)}
                          title={article.status_article === 'pending_approval'
                            ? t('editor.mine.withdraw', 'Retirar de revisión')
                            : t('editor.mine.revert', 'Pasar a borrador')}
                        >
                          <Undo2 size={18} />
                        </button>
                      )}
                      <button className="btn-delete" onClick={() => handleDelete(article.id_article)} title={t('common.buttons.delete')}>
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Project Modal — rendered via portal to escape overflow/transform ancestors */}
      {showProjectModal && createPortal(
        <div className="modal-overlay" onClick={closeProjectModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingProjectId ? t('editor.project.editTitle') : t('editor.project.createNew')}</h2>
              <button
                className="modal-close"
                onClick={closeProjectModal}
                aria-label={t('common.buttons.close')}
              >
                ×
              </button>
            </div>

            <div className="modal-body">
              {editingProjectId && (
                <div className="project-status-line">
                  <span>{t('editor.status.label')}:</span>
                  <span className={`status status-${newProjectData.status_project}`}>
                    {newProjectData.status_project === 'published'
                      ? t('editor.status.published')
                      : newProjectData.status_project === 'pending_approval'
                      ? t('editor.review.statusShort', 'En revisión')
                      : t('editor.status.draft')}
                  </span>
                </div>
              )}
              {mainLangPicker('modalProject')}
              {langBar(projectLangsFilled(newProjectData, modalMainLang), projectEditLang, setProjectEditLang, 'modalProject')}
              <div className="form-group">
                <label htmlFor="project_title">{t('editor.project.titleLabel')}{langSuffix(projectEditLang, modalMainLang)}</label>
                <input
                  type="text"
                  id="project_title"
                  name="title_project"
                  lang={projectEditLang}
                  value={projectEditLang !== modalMainLang ? trOf(newProjectData.translations_project, projectEditLang, 'title') : newProjectData.title_project}
                  onChange={projectEditLang !== modalMainLang ? (e) => setModalProjectTr('title', e.target.value) : handleProjectInputChange}
                  placeholder={projectEditLang !== modalMainLang ? newProjectData.title_project : t('editor.project.titlePlaceholder')}
                  required={projectEditLang === modalMainLang}
                />
                {projectEditLang !== modalMainLang && originalNote(newProjectData.title_project)}
              </div>

              <div className="form-group">
                <label htmlFor="project_subtitle">{t('editor.project.subtitleLabel', 'Subtítulo del proyecto (opcional)')}{langSuffix(projectEditLang, modalMainLang)}</label>
                <input
                  type="text"
                  id="project_subtitle"
                  name="subtitle_project"
                  lang={projectEditLang}
                  maxLength={SUBTITLE_MAX}
                  value={projectEditLang !== modalMainLang ? trOf(newProjectData.translations_project, projectEditLang, 'subtitle') : (newProjectData.subtitle_project || '')}
                  onChange={projectEditLang !== modalMainLang ? (e) => setModalProjectTr('subtitle', e.target.value) : handleProjectInputChange}
                  placeholder={projectEditLang !== modalMainLang ? newProjectData.subtitle_project : t('editor.subtitle.placeholder', 'Una línea bajo el título')}
                />
                <span className="pub-count">{(projectEditLang !== modalMainLang ? trOf(newProjectData.translations_project, projectEditLang, 'subtitle') : (newProjectData.subtitle_project || '')).length}/{SUBTITLE_MAX}</span>
                {projectEditLang !== modalMainLang && originalNote(newProjectData.subtitle_project)}
              </div>

              <div className="form-group">
                <label htmlFor="project_description">{t('editor.project.descriptionLabel')}{langSuffix(projectEditLang, modalMainLang)}</label>
                <textarea
                  id="project_description"
                  name="description_project"
                  lang={projectEditLang}
                  value={projectEditLang !== modalMainLang ? trOf(newProjectData.translations_project, projectEditLang, 'description') : newProjectData.description_project}
                  onChange={projectEditLang !== modalMainLang ? (e) => setModalProjectTr('description', e.target.value) : handleProjectInputChange}
                  rows="3"
                  placeholder={projectEditLang !== modalMainLang ? newProjectData.description_project : t('editor.project.descriptionPlaceholder')}
                />
                {projectEditLang !== modalMainLang && originalNote(newProjectData.description_project)}
              </div>

              <div className="form-group cover-image-group">
                <label>{t('editor.project.coverLabel')}</label>
                <div className="cover-image-upload">
                  {projectCoverPreview ? (
                    <div className="cover-image-preview">
                      <img src={projectCoverPreview} alt={t('editor.coverImage.preview')} />
                      <button
                        type="button"
                        className="btn-remove-preview"
                        onClick={handleRemoveProjectCover}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        type="file"
                        id="project_cover"
                        accept="image/*"
                        onChange={handleProjectCoverChange}
                        className="cover-image-input"
                      />
                      <label htmlFor="project_cover" className="cover-image-label">
                        <Plus size={24} />
                        <span>{t('editor.coverImage.select')}</span>
                      </label>
                    </>
                  )}
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="project_type">{t('editor.project.typeLabel')}</label>
                  <select
                    id="project_type"
                    name="type_project"
                    value={newProjectData.type_project}
                    onChange={handleProjectInputChange}
                    className={!newProjectData.type_project ? 'select-placeholder' : ''}
                  >
                    <option value="">{t('editor.project.selectType')}</option>
                    {PROJECT_TYPES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="project_format">{t('editor.project.formatLabel')}</label>
                  <select
                    id="project_format"
                    name="format_project"
                    value={newProjectData.format_project}
                    onChange={handleProjectInputChange}
                    className={!newProjectData.format_project ? 'select-placeholder' : ''}
                  >
                    <option value="">{t('editor.project.selectFormat')}</option>
                    {PROJECT_FORMATS.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>{t('sections.editor.legend', 'Secciones de la revista')}</label>
                <p className="pub-step-hint">
                  {t('sections.editor.hintProject', 'El proyecto aparece siempre en «Proyectos». Si quieres, añade en el desplegable otras secciones del menú en las que también debe aparecer.')}
                </p>
                <SectionPicker
                  catalog={sectionCatalog}
                  value={newProjectData.sections || []}
                  onChange={(sections) => setNewProjectData(prev => ({ ...prev, sections }))}
                  idPrefix="project-section"
                />
                {sectionsNote(editingProjectId ? projects.find(p => p.id_project === editingProjectId) : null, newProjectData.sections || [])}
              </div>

              <div className="form-group">
                <label>{t('editor.project.collaboratorsLabel')}</label>
                <div className="authors-list-compact">
                  {newProjectAuthors.map(author => (
                    <div key={author.id_user} className="author-tag-compact">
                      {author.image_user
                        ? <img src={resolveUserImage(author.image_user)} alt={author.name_user} className="author-avatar-tiny" />
                        : <User size={12} />}
                      <span>{author.name_user}</span>
                      {isPendingInvitee(author) && (
                        <span className="author-pending-compact">{t('editor.author.pendingInvite', 'pendiente de aceptar')}</span>
                      )}
                      <button
                        type="button"
                        className="remove-author-btn"
                        onClick={() => handleRemoveProjectAuthor(author.id_user)}
                        aria-label={t('editor.author.remove')}
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="add-author-row-compact">
                  <select
                    className="author-selector-compact"
                    value=""
                    onChange={(e) => { if (e.target.value) handleAddProjectAuthor(e.target.value); }}
                  >
                    <option value="">{t('editor.project.addCollaborator')}</option>
                    {editors.filter(e => !newProjectAuthors.some(a => a.id_user === e.id_user)).map(editor => (
                      <option key={editor.id_user} value={editor.id_user}>{authorOptionLabel(editor)}</option>
                    ))}
                  </select>
                </div>
              </div>

              {editingProjectId && projectArticles.length > 0 && (
                <div className="form-group">
                  <label>{t('editor.project.articlesLabel')}</label>
                  <ul className="project-articles-list">
                    {projectArticles.map(article => (
                      <li key={article.id_article} className="project-article-item">
                        <span className="project-article-title">
                          {article.title_article}
                          <span className={`status status-${article.status_article}`}>
                            {article.status_article === 'published'
                              ? t('editor.status.published')
                              : article.status_article === 'pending_approval'
                              ? t('editor.review.statusShort')
                              : t('editor.status.draft')}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="btn-edit-project-article"
                          onClick={() => handleEditProjectArticle(article)}
                        >
                          <Edit size={13} /> {t('common.buttons.edit')}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="project-articles-hint">{t('editor.project.articlesHint')}</p>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn-cancel"
                onClick={closeProjectModal}
              >
                {t('common.buttons.cancel')}
              </button>
              <button
                type="button"
                className="btn-save-draft"
                onClick={handleSaveProjectDraft}
                title={t('editor.project.saveDraftTitle')}
              >
                <Save size={15} />
                <span>{t('editor.project.saveDraftButton')}</span>
              </button>
              {/* The president chooses: publish it, or the others' review. */}
              {canPublishDirectly && (!editingProjectId || lastProjectStatus.current === 'draft' || newProjectData.status_project === 'draft') && (
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => handleSubmitProject({ askReview: true })}
                  title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}
                >
                  {t('editor.project.submitReviewButton')}
                </button>
              )}
              <button
                type="button"
                className="btn-save"
                onClick={() => handleSubmitProject()}
              >
                {canPublishDirectly
                  ? t('editor.project.publishButton')
                  : t('editor.project.submitReviewButton')}
              </button>
            </div>
          </div>
        </div>
      , document.body)}
    </div>
  );
}

export default ArticleEditorBlocks;
