// magazine-front/src/components/admin/ArticleEditorBlocks.jsx
import { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import {
  Plus, Save, FileText, Image as ImageIcon, Video,
  X, User, Eye, Check, ChevronLeft, ChevronRight, Send, Undo2, Layers, Library, AlertCircle, AudioWaveform, Mic, ExternalLink, Newspaper, UserCheck, Languages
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
import PodcastEditor from './PodcastEditor';
import usePodcastUpload from './usePodcastUpload';
// Paisaje sonoro editor (engine + 4 converters + d3-geo): loaded on demand.
const PaisajeEditor = lazy(() => import('../../paisaje/integration/PaisajeEditor'));
import LoadFailBoundary from '../common/LoadFailBoundary';
import { useAlwaysIn, useSectionCatalog } from '../../app_context/useSectionCatalog';
import { sectionsOf, requestedSectionsOf, sameSections, placesList, startingSections } from '../../utils/sections';
import { TAGS_MIN, TAGS_MAX, EMPTY_ARTICLE_FILTERS, applyArticleFilters, articleLabelNames, startingTags, startingCategory } from '../../utils/articleFilters';
import TagPicker from '../common/TagPicker';
// The shared client: it sends the signed session (utils/axiosConfig.js). A
// bare axios sent only x-user-id, which the server refuses since sessions are
// signed — the creator's projects (list, create, save, cover, review, delete)
// failed with 401 (2026-12-28).
import axiosInstance from '../../utils/axiosConfig';
import useKeptPart from '../../hooks/useKeptPart';
import useBackGuard, { useViewBefore } from '../../hooks/useBackGuard';
import BackButton from '../common/BackButton';
import { blockFields, blockKey, isBlockComplete } from '../../utils/articleBlocks';
import { isTranscriptPublished, parsePodcast } from '../podcast/podcastData';
import useDraftAutosave from './useDraftAutosave';
import MyPublications, { SEE_ALL } from './MyPublications';
import { adminImageUrl } from './permissions/AdminKit';
import RelatedPicker, { relatedOf } from './RelatedPicker';
import JointPicker from './JointPicker';
import ProjectEditor from './ProjectEditor';
import SectionsField from './SectionsField';
import AuthorsField from './AuthorsField';
import articleSignedBy from '../../utils/articleSignedBy';
import { isAnyEditorial, isEditorial, jointForm, jointTitle } from '../../utils/editorials';
import { CoverFrame, Fold, GrowingText, useCurtain, useStage } from './CineKit';
import './ArticleEditorBlocks.css';
import './CreatorCine.css';

// Decide which editor UI to show for an article: comic panels win, then the
// category-driven micro-perfil format, otherwise the regular block editor.
const detectContentType = (blocks, category) => {
  if (blocks?.some(b => b.block_type === 'comic_panel')) return 'cómic';
  if (blocks?.some(b => b.block_type === 'paisaje')) return 'paisaje';
  if (blocks?.some(b => b.block_type === 'podcast')) return 'podcast';
  // An editorial (back-end utils/editorialReview.js): text, image and
  // multimedia blocks, like a regular article.
  if (isAnyEditorial(category || '')) return 'editorial';
  if ((category || '').toLowerCase() === 'micro-perfiles') return 'microperfil';
  return 'regular';
};

// A line under the title of an article or a project (back-end utils/subtitle.js).
const SUBTITLE_MAX = 100;
const JOINT_TITLE_MAX = 150; // a joint editorial's (back-end utils/jointEditorials.js)
const EMPTY_WIZARD_PROJECT = { title_project: '', subtitle_project: '', description_project: '', type_project: '', format_project: '', sections: [], translations_project: {} };
const TOTAL_STEPS = 5;
// A podcast starts with its own block; the ones of its text come after.
const newPodcastBlock = () => ({ tempId: `pc_${Date.now()}`, block_type: 'podcast', podcast_data: {} });
const isPodcastBlock = (b) => b.block_type === 'podcast';

function ArticleEditorBlocks() {
  const { currentUser, isArticleAuthor, isSuperAdmin, canPublishDirectly, canCreateContent, canDeleteArticle } = useAuth();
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
    stopSigning,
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
    editorPreset, setEditorPreset, navigateToEditorial, navigateToPodcasts, editorReopened, setEditorReopened, closeTo
  } = useUI();
  const { t, i18n } = useTranslation();

  // Who can be credited: refreshed when the creator opens, so someone a super
  // admin has just signed up in «Autoras/es» is already on the list.
  useEffect(() => { fetchEditors?.(); }, [fetchEditors]);

  // The creator is a step-by-step process ('wizard'); the author's own list
  // lives apart in "Mis publicaciones" ('mine').
  const [view, setView] = useState(editorInitialView || 'wizard');
  const [step, setStep] = useState(1);
  // The step on stage: it leaves before the next one comes in (CineKit.jsx).
  const stage = useStage(step);
  // On a computer, step 2 is ready to write the title once it's in.
  useEffect(() => {
    if (stage.n !== 2 || window.matchMedia?.('(pointer: coarse)').matches) return undefined;
    const timer = setTimeout(() => {
      const el = document.getElementById('title');
      if (el && !el.value && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) el.focus({ preventScroll: true });
    }, 900);
    return () => clearTimeout(timer);
  }, [stage.n]);
  // Step 1: the publication goes in a new project, an existing one or none.
  const [projectMode, setProjectMode] = useState('none'); // 'new' | 'existing' | 'none'
  // The new project being set up in the wizard (created on the first save).
  const [wizardProject, setWizardProject] = useState(EMPTY_WIZARD_PROJECT);
  const [wizardProjectCoverFile, setWizardProjectCoverFile] = useState(null);
  const [wizardProjectCoverPreview, setWizardProjectCoverPreview] = useState(null);
  const [editingArticle, setEditingArticle] = useState(null);
  // Magazine sections (header buttons) a publication also appears in —
  // approved by a super admin (utils/sections.js).
  const sectionCatalog = useSectionCatalog();
  const [formData, setFormData] = useState({
    title_article: '',
    subtitle_article: '',
    excerpt_article: '',
    category_article: 'general',
    tags_article: [],
    related_article: [], // their ids (RelatedPicker.jsx)
    authors: [currentUser?.id_user].filter(Boolean),
    project_id: '',
    // The joint editorial it's a text of: { id (null: a new one), title,
    // translations, starter } — null: none.
    joint_editorial: null,
    status_article: 'draft',
    featured_article: false,
    sections: [],
    // The language it's written in (step 1), and its title / excerpt in the
    // others (utils/contentLang.js).
    lang_article: 'es',
    translations_article: {}
  });
  const mainLang = baseLang(formData.lang_article);
  const [coverImageFile, setCoverImageFile] = useState(null);
  const [coverImagePreview, setCoverImagePreview] = useState(null);
  const [blocks, setBlocks] = useState([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [projects, setProjects] = useState([]);
  const [selectedProjectFormat, setSelectedProjectFormat] = useState(null);
  const [articleContentType, setArticleContentType] = useState('regular');
  // An editorial goes to Editorial if a super admin signs it first, and to
  // Espacio abierto otherwise (the server decides: its category).
  const goesToEditorial = articleContentType === 'editorial'
    && (isAnyEditorial(editingArticle) ? isEditorial(editingArticle) : isSuperAdmin);
  const alwaysPlaces = useAlwaysIn({ type: articleContentType === 'editorial' ? 'openEditorial' : articleContentType });
  // Nobody else has to approve it: the president, and a super admin with an
  // editorial they sign (back-end utils/review.js). They can ask for it.
  const publishesAlone = canPublishDirectly
    || (goesToEditorial && isSuperAdmin && formData.authors.includes(currentUser?.id_user));
  // The project being edited, in the creator's place (ProjectEditor.jsx).
  // Opened from its own page («Editar proyecto»), closing it goes back there.
  const [projectOpen, setProjectOpen] = useState(editorProjectToEdit);
  const projectFromPage = useRef(!!editorProjectToEdit && editorReopened?.projectFromPage !== false);
  const projectOpenedAt = useRef(null); // how far down step 1 was
  // «Mis publicaciones»: the list has been asked for at least once.
  const [mineLoaded, setMineLoaded] = useState(false);
  const [mineSeeing, setMineSeeing] = useState(SEE_ALL);
  // The language being written: the original's (mainLang) or a version in
  // another one.
  const [editLang, setEditLang] = useState('es');
  // La Rabia's own translator (utils/machineTranslate.js): what it's doing
  // now ({ scope, target, done, total }) and the versions it has just made.
  const [mt, setMt] = useState(null);
  const [mtMade, setMtMade] = useState({});

  // A reload comes back to it: the same publication, the same step.
  useKeptPart('creator', {
    article: editingArticle?.id_article || null,
    view,
    step,
    type: articleContentType,
    inProject: formData.project_id || null,
    joint: formData.joint_editorial,
    project: projectOpen?.id_project || null,
    projectFromPage: projectFromPage.current
  });
  useEffect(() => () => setEditorReopened(null), [setEditorReopened]);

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
  // starts as an editorial; «Añadir mi texto»: as a text of a joint one.
  useEffect(() => {
    if (!showEditor || !(editorPreset === 'editorial' || editorPreset?.joint) || openEditorToEdit) return;
    resetForm();
    selectEditorial();
    if (editorPreset.joint) setFormData(prev => ({ ...prev, joint_editorial: editorPreset.joint }));
    setView('wizard');
    setEditorPreset(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showEditor, editorPreset, openEditorToEdit]);

  // «Añadir un episodio» (a podcast's project): one that starts as a podcast,
  // in that project. «Subir un podcast» («Podcasts»): one with none chosen.
  useEffect(() => {
    if (!showEditor || !editorPreset?.podcast || openEditorToEdit) return;
    resetForm();
    selectPodcast();
    if (editorPreset.podcast !== 'alone') {
      setProjectMode('existing');
      setFormData(prev => ({ ...prev, project_id: editorPreset.podcast }));
    }
    setView('wizard');
    setEditorPreset(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showEditor, editorPreset, openEditorToEdit]);

  // The content mark (step 4) clears as soon as there is some content.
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
        if (!editingArticle && selectedProject.format_project === 'podcast' && articleContentType === 'regular' && !blocks.some(isBlockComplete)) {
          selectPodcast();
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
      setFormData({
        title_article: selectedArticle.title_article,
        subtitle_article: selectedArticle.subtitle_article || '',
        excerpt_article: selectedArticle.excerpt_article || '',
        category_article: startingCategory(selectedArticle),
        tags_article: startingTags(selectedArticle),
        related_article: relatedOf(selectedArticle),
        authors: articleSignedBy(selectedArticle),
        project_id: selectedArticle.project_id || '',
        joint_editorial: jointForm(selectedArticle),
        status_article: selectedArticle.status_article,
        featured_article: selectedArticle.featured_article,
        sections: startingSections(selectedArticle, isSuperAdmin),
        lang_article: baseLang(selectedArticle.lang_article),
        translations_article: parseTranslations(selectedArticle.translations_article)
      });
      setEditLang(baseLang(selectedArticle.lang_article));

      openSaved(selectedArticle);
      setProjectMode(selectedArticle.project_id ? 'existing' : 'none');
      setView('wizard');
      // Reopened by a reload: the step it was on.
      setStep(editorReopened?.step || 1);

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
      return response.data?.data || [];
    } catch (error) {
      console.error('Error fetching projects:', error);
      // Don't show error to user, just fail silently
      return [];
    }
  };

  // ---- The project's editor (ProjectEditor.jsx) ----
  useEffect(() => {
    if (editorProjectToEdit) setEditorProjectToEdit(null); // it's open (projectOpen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openProject = (project) => {
    projectOpenedAt.current = window.scrollY;
    setProjectOpen(project);
  };
  // The project as it is now, for its editor and step 1's list.
  const refreshProject = async (id) => (await fetchProjects()).find((p) => p.id_project === id) || null;
  const closeProject = async () => {
    if (projectFromPage.current) {
      try {
        const res = await axiosInstance.get(`/magazine-project/by-id/${projectOpen.id_project}`, { headers: { 'x-user-id': currentUser?.id_user } });
        if (res.data?.data) setPageProject(res.data.data);
      } catch (error) {
        console.error('Error reloading the project:', error);
      }
      resetForm();
      closeTo('projectDetail', returnToProjectDetail);
      return;
    }
    setProjectOpen(null);
  };
  // Back on step 1, where it was left.
  useEffect(() => {
    if (projectOpen || projectOpenedAt.current === null) return;
    window.scrollTo(0, projectOpenedAt.current);
    projectOpenedAt.current = null;
    document.querySelector('.btn-edit-project')?.focus({ preventScroll: true });
  }, [projectOpen]);
  // From the project to one of its publications.
  const editProjectPublication = async (article) => {
    if (!(await openPublicationForEdit(article))) return;
    projectFromPage.current = false;
    projectOpenedAt.current = null;
    setProjectOpen(null);
    window.scrollTo(0, 0);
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

  // The publication just opened: its blocks come from the server. Until they're
  // here nothing is saved by itself (they'd be taken for deleted).
  const openSaved = (article) => {
    setBlocks([]);
    setArticleContentType(detectContentType([], article.category_article));
    let isOnScreen = () => true;
    const loading = fetchBlocksByArticleId(article.id_article).then((result) => {
      if (!isOnScreen()) return null; // another one was opened meanwhile
      if (!result.success) {
        showError(result.error);
        return null;
      }
      const fetchedBlocks = result.data || [];
      flushSync(() => {
        setBlocks(fetchedBlocks);
        // Detect content type from the actual blocks + category. Micro-perfil is
        // driven by the category since it stores a plain image block.
        setArticleContentType(detectContentType(fetchedBlocks, article.category_article));
      });
      return fetchedBlocks;
    });
    isOnScreen = draft.open(article.id_article, { hasCover: article.cover_image_article, category: article.category_article, loading });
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

  // An editorial: its category says so (the server sets the one it ends up
  // with), and it goes in no project and no section of its author's choice
  // (back-end utils/editorialReview.js).
  const selectEditorial = () => {
    setArticleContentType('editorial');
    setFormData(prev => ({ ...prev, category_article: 'editorial', project_id: '', sections: [] }));
    setProjectMode('none');
    setSelectedProjectFormat(null);
    clearWizardProject();
  };
  const clearEditorialCategory = () => {
    setFormData(prev => isAnyEditorial(prev) ? { ...prev, category_article: 'general', joint_editorial: null } : prev);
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

  // A podcast: its block goes first; the text already written stays after it.
  // Its tag, if there's room for one more.
  const selectPodcast = () => {
    setArticleContentType('podcast');
    setBlocks(prev => (prev.some(isPodcastBlock) ? prev : [newPodcastBlock(), ...prev]));
    setFormData(prev => (prev.tags_article.length >= TAGS_MAX || prev.tags_article.includes('podcast')
      ? prev : { ...prev, tags_article: [...prev.tags_article, 'podcast'] }));
    setWizardProject(prev => (prev.format_project ? prev : { ...prev, format_project: 'podcast' }));
  };
  const updatePodcast = (patch) => setBlocks(prev => prev.map(b => (isPodcastBlock(b) ? { ...b, ...patch } : b)));
  // Its audio goes up while its author does the rest (usePodcastUpload.js).
  const podcastUpload = usePodcastUpload({
    userId: currentUser?.id_user,
    onReady: ({ audioId }) => setBlocks(prev => prev.map(b => (isPodcastBlock(b)
      ? { ...b, podcast_data: { ...parsePodcast(b.podcast_data), audioId, reviewed: false }, podcast_transcript: null }
      : b))),
    onError: (message) => showError(message || t('paisaje.editor.audio.failed', 'No se pudo procesar el audio.'))
  });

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
    // Straight to it, ready to write.
    setAdding(false);
    setActiveBlock(tempId);
    setTimeout(() => {
      const el = document.querySelector('.block-wrapper:last-of-type');
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
      el?.querySelector('.ql-editor, .iframe-url-input, .image-upload-area')?.focus({ preventScroll: true });
    }, 60);
  };

  // The same block: saved ones have an id_block (and no tempId), new ones a
  // tempId (and no id_block). Comparing the bare fields matched every other
  // block of the same kind (undefined === undefined): deleting a saved image
  // deleted all the saved text blocks too.
  const sameBlock = (a, b) => (a.id_block != null && a.id_block === b.id_block)
    || (a.tempId != null && a.tempId === b.tempId);

  // `was`: the text editor has only rewritten that block's HTML its own way.
  const handleBlockUpdate = (updatedBlock, { was } = {}) => {
    if (was) draft.absorb(was, updatedBlock);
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

  // by: -1 up, 1 down (the order they're saved in is the list's).
  const moveBlock = (index, by) => {
    setBlocks(prevBlocks => {
      const to = index + by;
      if (to < 0 || to >= prevBlocks.length) return prevBlocks;
      const newBlocks = [...prevBlocks];
      [newBlocks[index], newBlocks[to]] = [newBlocks[to], newBlocks[index]];
      return newBlocks;
    });
  };

  // The block being touched: only that one shows its tools (blocks/BlockStyles.css).
  const [activeBlock, setActiveBlock] = useState(null);
  // The «+» at the end of the story, open.
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (step !== 4) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.block-wrapper')) setActiveBlock(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [step]);

  // ---------------------------------------------------------------------
  // Step-by-step creator
  // ---------------------------------------------------------------------

  // What still blocks a step: the field at fault and why (null when it's
  // complete). Steps 1–3 gate the "Next" button; content is only required to
  // publish.
  // An editorial or a micro-perfil is labelled by its type: no tags.
  const usesTags = !['editorial', 'microperfil'].includes(articleContentType);
  const stepProblem = (n) => {
    const problem = (field, message) => ({ field, message });
    // Asked on both: step 1 of an editorial, and under its type on step 3.
    if ((n === 1 || n === 3) && goesToEditorial && formData.joint_editorial && !formData.joint_editorial.title.trim()) {
      return problem('joint_title', t('editorial.joint.need', 'Ponle un título a la editorial conjunta'));
    }
    if (n === 1) {
      if (projectMode === 'new') {
        return wizardProject.title_project.trim() ? null
          : problem('project_title', t('editor.wizard.need.projectTitle', 'Ponle un título al nuevo proyecto'));
      }
      if (projectMode === 'existing') {
        return formData.project_id ? null
          : problem('project_id', t('editor.wizard.need.projectPick', 'Elige un proyecto'));
      }
      return null;
    }
    if (n === 3) {
      if (projectMode === 'new' && !wizardProject.type_project) {
        return problem('project_type', t('editor.wizard.need.projectType', 'Elige el tipo del proyecto'));
      }
      // Something already published from before the tags can be corrected
      // without choosing them.
      if (usesTags && formData.tags_article.length < TAGS_MIN && editingArticle?.status_article !== 'published') {
        return problem('tags_article', t('tags.need', { min: TAGS_MIN, defaultValue: 'Elige al menos {{min}} etiquetas' }));
      }
      if (formData.authors.length === 0) {
        return problem('authors', t('editor.wizard.need.authors', 'Añade al menos una autora o autor'));
      }
      return null;
    }
    if (n === 2) {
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
    project_title: 'pub-project-title',
    project_id: 'pub-project',
    project_type: 'pub-project-type',
    tags_article: 'pub-tags',
    authors: 'pub-add-author',
    joint_title: 'pub-joint-title',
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
    }, 450);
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
    if (articleContentType === 'podcast') {
      if (podcastUpload.job) return t('podcast.editor.stillUploading', 'Espera a que termine de subir el audio');
      return blocks.some(b => isPodcastBlock(b) && isBlockComplete(b)) ? null : t('podcast.editor.need', 'Añade el audio del podcast');
    }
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

  // Step 3: changing the content type clears content that isn't of that type.
  const chooseContentType = (type) => {
    clearFieldError('content');
    if (type === articleContentType) return;
    // An article and an editorial have the same blocks: they stay.
    // (Neither does a podcast lose its text: its audio goes, which is asked.)
    const inBlocks = ['regular', 'editorial', 'podcast'];
    const losesAudio = articleContentType === 'podcast' && (!!podcastUpload.job || blocks.some(b => isPodcastBlock(b) && isBlockComplete(b)));
    const sameBlocks = inBlocks.includes(type) && inBlocks.includes(articleContentType);
    if (!sameBlocks && blocks.some(isBlockComplete) && !confirm(t('editor.wizard.confirmTypeChange', 'Cambiar el tipo de contenido borrará el contenido que ya has añadido. ¿Continuar?'))) {
      return;
    }
    if (type === 'editorial' && (projectMode === 'new' || (projectMode === 'existing' && formData.project_id))
      && !confirm(t('editorial.editor.confirmNoProject', 'Las editoriales no van en ningún proyecto: se quitará el proyecto que has elegido. ¿Continuar?'))) {
      return;
    }
    if (losesAudio && inBlocks.includes(type) && !confirm(t('podcast.editor.confirmLeave', 'Se quitará el audio del podcast; el texto se queda. ¿Continuar?'))) {
      return;
    }
    if (articleContentType === 'podcast') {
      // What choosing it brought along.
      podcastUpload.cancel();
      setFormData(prev => ({ ...prev, tags_article: prev.tags_article.filter((tag) => tag !== 'podcast') }));
      setWizardProject(prev => (prev.format_project === 'podcast' ? { ...prev, format_project: '' } : prev));
    }
    if (!inBlocks.includes(type) || !inBlocks.includes(articleContentType)) setBlocks([]);
    else if (type !== 'podcast') setBlocks(prev => prev.filter(b => !isPodcastBlock(b)));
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
    clearMicroPerfilCategory();
    clearEditorialCategory();
    if (type === 'podcast') selectPodcast();
    else setArticleContentType(type);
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

  // Who signs a new project: only whoever signs the publication first. The
  // others sign the publication, not its project (a project's authors edit it
  // and can delete it whole). Outside super admins, one signs what one
  // creates, even if somebody else is first.
  const newProjectSigner = (isSuperAdmin && formData.authors[0]) || currentUser?.id_user;

  // Create the new project set up in steps 1–2. Returns its id.
  const createWizardProject = async (status) => {
    const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
    const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
    const primary = getAuthorDetails(newProjectSigner) || currentUser;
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
      author_id: newProjectSigner,
      author_name: primary?.name_user || currentUser.name_user,
      authors: [{ user_id: newProjectSigner, author_order: 0 }]
    };
    const response = await axiosInstance.post(`${apiUrl}/magazine-project/create`, payload, authHeader);
    const id = response.data?.data?.id_project;
    if (!id) throw new Error(response.data?.error || 'No project id returned');
    if (wizardProjectCoverFile) {
      const fd = new FormData();
      fd.append('image', wizardProjectCoverFile);
      try {
        await axiosInstance.post(`${apiUrl}/magazine-project/upload-cover-image`, fd, {
          headers: { 'Content-Type': 'multipart/form-data', 'x-user-id': currentUser?.id_user, 'x-project-id': id }
        });
      } catch (error) {
        // The project exists: failing here would create it again next time.
        showError(error.response?.data?.error || t('messages.error.uploadImage'));
      }
    }
    return id;
  };

  // Its new project is created, and from then on it's the one chosen.
  const settleNewProject = async (status) => {
    const id = await createWizardProject(status);
    flushSync(() => {
      setFormData(prev => ({ ...prev, project_id: id }));
      setProjectMode('existing');
      clearWizardProject();
    });
    fetchProjects();
    return id;
  };

  const lastJoint = useRef(null); // the one left on choosing «Un solo artículo»
  const ownJoint = useRef(null); // …and their own, on choosing another's (JointPicker)
  const canNameJoint = (joint) => !joint.id || joint.starter === currentUser?.id_user;

  // What is stored of the publication, besides its cover and its blocks.
  const articleFields = useMemo(() => ({
    ...formData,
    tags_article: ['editorial', 'microperfil'].includes(articleContentType) ? [] : formData.tags_article,
    // The legacy primary author is whoever signs first (a super admin may be
    // publishing on someone else's behalf).
    author_id: formData.authors[0] || currentUser?.id_user,
    project_id: projectMode === 'none' || articleContentType === 'editorial' ? null : (formData.project_id || null),
    // Its title, only from whoever started it.
    joint_editorial: !goesToEditorial || !formData.joint_editorial ? null
      : canNameJoint(formData.joint_editorial)
        ? {
          id: formData.joint_editorial.id, title: formData.joint_editorial.title.trim(), translations: formData.joint_editorial.translations, lang: mainLang,
          // A new one, not the one it was in.
          ...(!formData.joint_editorial.id && formData.joint_editorial.instead_of && { instead_of: formData.joint_editorial.instead_of })
        }
        : { id: formData.joint_editorial.id },
    status_article: undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [formData, articleContentType, goesToEditorial, projectMode, currentUser?.id_user]);

  // The names it's signed with, as the server has them (a new one: whoever
  // writes it).
  const signedBy = editingArticle ? articleSignedBy(editingArticle) : [currentUser?.id_user].filter(Boolean);

  // Unsaved work that closing / starting over would lose (a never-saved
  // publication with something in it).
  const hasUnsavedNewWork = () => !editingArticle && (
    !!formData.title_article.trim() || blocks.some(isBlockComplete) || !!wizardProject.title_project.trim() || !!coverImageFile
  );

  // Drafts save themselves (useDraftAutosave.js).
  const isDraft = (editingArticle?.status_article || 'draft') === 'draft';
  const draft = useDraftAutosave({
    article: articleFields,
    blocks,
    coverFile: coverImageFile,
    // The author removed it (no new file and no preview left).
    noCover: !coverImageFile && !coverImagePreview,
    isDraft,
    userId: currentUser?.id_user,
    step,
    paused: saving,
    hasWork: hasUnsavedNewWork(),
    // A new project isn't created while it's still being described (it's
    // finished on step 3). And someone who doesn't sign it couldn't open it
    // any more (taking one's own name off is handleStopSigning).
    allowed: isDraft && canCreateContent && !stepProblem(1) && !stepProblem(2)
      && (projectMode !== 'new' || (step >= 4 && !stepProblem(3)))
      && (isSuperAdmin || formData.authors.includes(currentUser?.id_user)),
    newProject: projectMode === 'new',
    createProject: () => settleNewProject('draft'),
    onSaved: (data, { created, sent }) => {
      setEditingArticle(prev => ({ ...(prev || {}), ...data }));
      if (created) fetchEditorArticles();
      const taken = {};
      // The joint editorial it has just started: which one it is (it may have
      // been another, that went with its only text).
      const started = data.joint_editorial;
      const was = sent.joint_editorial?.id || null;
      if (started && sent.joint_editorial && started.id !== was) {
        setFormData(prev => (prev.joint_editorial && (prev.joint_editorial.id || null) === was
          ? { ...prev, joint_editorial: { ...prev.joint_editorial, id: started.id, starter: started.starter } } : prev));
        taken.joint_editorial = { ...sent.joint_editorial, id: started.id };
        delete taken.joint_editorial.instead_of;
      }
      // Who signs it, as the server has it: whoever was just added has been
      // asked (invited_authors), and someone may have signed it or stopped
      // meanwhile. Not if the list has been touched here since it was sent.
      const now = articleSignedBy(data);
      if (!now.length || now.join() === sent.authors.join() || formData.authors.join() !== sent.authors.join()) return taken;
      setFormData(prev => ({ ...prev, authors: now }));
      return { ...taken, authors: now, author_id: now[0] };
    },
    onCover: (file) => setCoverImageFile(prev => (prev === file ? null : prev)),
    onProblem: (message) => showError(message || t('autosave.failed', 'No se ha podido guardar. Se volverá a intentar en unos segundos.')),
    loadError: t('messages.error.loadBlocks'),
    lastKnownId: () => Math.max(0, ...editorArticles.map(a => a.id_article)),
    findDrafts: async () => {
      const response = await axiosInstance.get('/magazine-article', {
        params: { status: 'all', include_editorials: 1 }, headers: { 'x-user-id': currentUser?.id_user }
      });
      return response.data.data || [];
    }
  });
  // «Mis publicaciones»: with what was just being written.
  useEffect(() => {
    if (view !== 'mine') return;
    (async () => {
      if (draft.ready() && draft.unsaved()) await draft.save();
      await fetchEditorArticles();
      setMineLoaded(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Save the publication.
  //   'draft'   — save as a draft (every new publication stays a draft until published)
  //   'publish' — whoever needs nobody's approval (publishesAlone) publishes
  //               it; everyone else submits it for review
  //   'update'  — save changes to a published / in-review publication (back
  //               to review unless they're publishesAlone's)
  //   'review'        — publishesAlone, sent to the others' review anyway
  //   'update-review' — …changes saved, asking for their review
  // Published or sent: fade to black with the logo, and the author's list
  // appears behind it (CineKit.jsx).
  const { curtain, lower: lowerCurtain, raise: raiseCurtain } = useCurtain();

  // `settled`: no draft is saving itself (its answer could be on the way: the
  // article would be created twice).
  const saveArticle = async (intent, { settled = false } = {}) => {
    // A new publication needs its project (step 1) and a title (step 2) even as
    // a draft; publishing needs every step complete plus some content.
    const required = intent === 'draft' ? [1, 2] : [1, 2, 3];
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
        flagProblem('content', issue, 4);
        return;
      }
    }
    setFieldErrors({});
    setSaving(true);

    // A draft: the same as when it saves itself, and it says so.
    if (intent === 'draft') {
      const { ok, error } = await draft.save({ manual: true });
      if (ok) showSuccess(t('editor.wizard.draftSaved', 'Borrador guardado'));
      else showError(error || t('messages.error.saveArticle'));
      setSaving(false);
      return;
    }
    if (!settled) {
      try {
        await draft.settle();
        if (await draft.loaded()) await saveArticleRef.current(intent, { settled: true });
        else showError(t('messages.error.loadBlocks'));
      } finally {
        setSaving(false);
      }
      return;
    }

    let created = null;
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      const authHeader = { headers: { 'x-user-id': currentUser?.id_user } };
      // Every super admin approves what's published (a super admin sending it
      // approves it by doing so); the president publishes directly, and a
      // super admin their own editorials (back-end utils/review.js). Saving
      // changes to something in review or published sends it (back) to review
      // — not theirs.
      const editorial = articleContentType === 'editorial';
      const publishNow = intent === 'publish' && publishesAlone;
      // They can also ask for the other super admins' review.
      const askedReview = publishesAlone && (intent === 'review' || intent === 'update-review');
      const submitForReview = (intent === 'publish' && !publishesAlone) || (askedReview && intent === 'review');
      const backToReview = (intent === 'update' && !publishesAlone) || (askedReview && intent === 'update-review');

      // New project: create it first (published along with the publication by
      // a super admin; otherwise a draft, submitted for review with it).
      let projectId = articleFields.project_id;
      let createdProjectId = null;
      if (projectMode === 'new') {
        createdProjectId = await settleNewProject(publishNow ? 'published' : 'draft');
        projectId = createdProjectId;
      }
      // Made for this publication and still a draft (it was saved before
      // publishing): it goes with it — step 5 says so.
      const projectAlong = submitForReview && createdProjectId ? createdProjectId
        : intent === 'publish' || submitForReview ? draftProject?.id_project : null;

      const currentStatus = editingArticle?.status_article || 'draft';
      const targetStatus = publishNow ? 'published' : (intent === 'update' || intent === 'update-review') ? currentStatus : 'draft';
      const articleData = {
        ...articleFields,
        // They ask for the review of their changes.
        ...(askedReview && intent === 'update-review' ? { send_to_review: true } : {}),
        project_id: projectId,
        status_article: targetStatus,
        content_article: 'Block-based content' // Placeholder for backward compatibility
      };
      // If the author removed the cover (no new file and no preview left), clear
      // it on save. Otherwise leave it untouched (a new file is uploaded below).
      if (!coverImageFile && !coverImagePreview) {
        articleData.cover_image_article = null;
      }
      // Who signs it, only if it was changed here: the others who sign it may
      // have changed it meanwhile.
      if (editingArticle && articleSignedBy(editingArticle).join() === formData.authors.join()) {
        delete articleData.authors;
        delete articleData.author_id;
      } else if (editingArticle) {
        articleData.authors_were = articleSignedBy(editingArticle);
      }

      const articleResult = editingArticle
        ? await updateArticle(editingArticle.id_article, articleData)
        : await createArticle(articleData);
      if (articleResult.error) {
        showError(articleResult.error);
        return;
      }
      const article_id = articleResult.data.id_article;
      if (!editingArticle) created = articleResult.data;
      // Whoever was added has been asked to sign it: not one of its names yet.
      const signers = articleSignedBy(articleResult.data);
      const savedFields = { ...articleFields, project_id: projectId, ...(signers.length && { authors: signers, author_id: signers[0] }) };
      if (signers.length) setFormData(prev => ({ ...prev, authors: signers }));
      draft.learnArticle(article_id, savedFields, articleData.cover_image_article === null ? { hasCover: false } : {});

      if (coverImageFile) {
        const uploadResult = await uploadCoverImage(article_id, coverImageFile);
        if (uploadResult.error) showError(uploadResult.error);
        else {
          setCoverImageFile(null);
          draft.learnArticle(article_id, savedFields, { hasCover: true });
        }
      }

      const { failedCount = 0 } = await saveBlocks(article_id, !!editingArticle) || {};
      if (failedCount > 0) {
        // Some blocks didn't persist — warn instead of a misleading success.
        showError(t('editor.blocks.saveFailed', { count: failedCount }));
      }

      let sent = failedCount === 0;
      if (submitForReview) {
        // Shows its own success / error message.
        const submitted = await submitForApproval(article_id, { review: askedReview });
        if (submitted?.error) sent = false;
      } else if (failedCount === 0 && !backToReview) {
        showSuccess(
          publishNow
            ? (currentStatus === 'draft' ? t('messages.success.articleCreated') : t('messages.success.articleUpdated'))
            : t('messages.success.articleUpdated')
        );
      }
      if (projectAlong && sent) {
        try {
          await axiosInstance.post(`${apiUrl}/magazine-project/submit-for-approval/${projectAlong}`, askedReview ? { review: true } : {}, authHeader);
          fetchProjects();
        } catch (error) {
          console.error('Error sending its project along:', error);
          showError(error.response?.data?.error || t('messages.error.saveArticle'));
        }
      }
      await Promise.all([fetchArticles(), fetchEditorArticles()]);

      if (intent === 'publish' || submitForReview || backToReview) {
        if (sent) {
          await lowerCurtain(publishNow ? t('editor.status.published') : t('editor.review.statusShort'));
        }
        // Done: back to the author's list, where the new status shows.
        // (Something in review or published that was edited is in review.)
        if (backToReview && failedCount === 0) {
          showInfo(editorial
            ? t('editorial.editor.backInReview', 'Guardada. La editorial vuelve a revisión: se publicará cuando la aprueben todos los super admins.')
            : t('review.editor.backInReview', 'Guardado. Vuelve a revisión: se publicará cuando lo aprueben todos los super admins.'));
        }
        resetForm();
        setView('mine');
        raiseCurtain();
      } else {
        // Keep working on the saved publication: further saves update it.
        const saved = { ...(editingArticle || {}), ...articleResult.data, status_article: targetStatus };
        setEditingArticle(saved);
        openSaved(saved);
      }
    } catch (err) {
      // Created before failing: the next try updates it.
      if (created) setEditingArticle(created);
      showError(err.response?.data?.error || t('messages.error.saveArticle'));
      console.error('Submit error:', err);
    }
  };
  const saveArticleRef = useRef(null);
  saveArticleRef.current = saveArticle;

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

  // Leaving the publication on screen: a draft is saved first; what can't be
  // saved (it has no title yet, the connection failed) is asked about.
  const mayLeave = async (question) => {
    if (draft.ready() && draft.unsaved()) {
      setSaving(true);
      await draft.save();
      setSaving(false);
    }
    return (!draft.unsaved() && !podcastUpload.job) || confirm(question);
  };

  const handleClose = async () => {
    if (!(await mayLeave(t('editor.wizard.confirmClose', 'Tienes cambios sin guardar. ¿Cerrar el editor igualmente?')))) return;
    resetForm();
    if (editorReturnTo === 'articlesList') closeTo('articlesList', navigateToArticlesList);
    else if (editorReturnTo === 'project') closeTo('projectDetail', returnToProjectDetail);
    else if (editorReturnTo === 'editorial') closeTo('editorial', navigateToEditorial);
    else if (editorReturnTo === 'podcasts') closeTo('podcasts', navigateToPodcasts);
    else closeTo('home', navigateToHome);
  };

  // The browser's «back», from inside out: the step before, the list or the
  // publication it came from, and then out — saving or asking first.
  const { before: viewBefore, goBack: toViewBefore } = useViewBefore(view, setView);
  useBackGuard(() => {
    if (projectOpen) return null; // ProjectEditor says
    if (view === 'wizard' && step > 1) return () => { goPrev(); };
    if (view === 'wizard' && viewBefore.current === 'mine') return toViewBefore;
    if (view === 'mine' && viewBefore.current === 'wizard' && (editingArticle || hasUnsavedNewWork())) return toViewBefore;
    if (!draft.unsaved() && !podcastUpload.job) return null;
    return () => mayLeave(t('editor.wizard.confirmClose', 'Tienes cambios sin guardar. ¿Cerrar el editor igualmente?'));
  });

  // "Nueva publicación" from "Mis publicaciones".
  const startNewPublication = async () => {
    if (!(await mayLeave(t('editor.mine.confirmDiscard', 'Tienes una publicación sin guardar. ¿Descartarla?')))) return;
    resetForm();
    setView('wizard');
  };

  // "Editar" from "Mis publicaciones".
  const openPublicationForEdit = async (article) => {
    if (!(await mayLeave(t('editor.mine.confirmDiscard', 'Tienes una publicación sin guardar. ¿Descartarla?')))) return false;
    // As it is now: the list may be from before the last things were saved.
    const fresh = await axiosInstance.get(`/magazine-article/by-id/${article.id_article}`, { headers: { 'x-user-id': currentUser?.id_user } })
      .then((response) => response.data?.data, () => null);
    handleEdit({ ...article, ...(fresh || {}) });
    return true;
  };

  const saveBlocks = async (article_id, isExistingArticle = !!editingArticle) => {
    // Delete removed blocks (if editing)
    if (isExistingArticle) {
      const existingBlocks = await fetchBlocksByArticleId(article_id);
      if (existingBlocks.success) {
        const currentBlockIds = blocks.map(draft.idOf).filter(Boolean);

        for (const existingBlock of existingBlocks.data) {
          if (!currentBlockIds.includes(existingBlock.id_block)) {
            await deleteBlock(existingBlock.id_block);
          }
        }
      }
    }

    // Create or update blocks
    let failedCount = 0;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];

      // Skip incomplete blocks
      if (!isBlockComplete(block)) {
        console.log(`Skipping incomplete block at index ${i}:`, block.block_type);
        continue;
      }

      const blockData = { ...blockFields(block), article_id, block_order: i };
      const id_block = draft.idOf(block);
      const blockResult = id_block
        ? await updateBlock(id_block, blockData)
        : await createBlock(blockData);
      if (blockResult?.success) draft.learnBlock(block, id_block || blockResult.data.id_block);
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

  // One of several authors takes their own name off (from the list, or from
  // step 3 of the one that's open).
  const handleStopSigning = async (article) => {
    const inReview = article.status_article === 'pending_approval' || (article.status_article === 'published' && !canPublishDirectly);
    const question = [
      t('editor.leave.ask', { title: article.title_article, defaultValue: '¿Dejar de firmar «{{title}}»? Se quitará tu nombre; las demás personas que la firman la conservan.' }),
      !isSuperAdmin && t('editor.leave.out', 'Dejará de estar en «Mis publicaciones» y ya no podrás editarla.'),
      inReview && t('editor.leave.review', 'Tendrán que aprobarla de nuevo todos los super admins y, mientras tanto, no se verá en la revista.')
    ].filter(Boolean).join('\n\n');
    if (!confirm(question)) return;
    const open = editingArticle?.id_article === article.id_article;
    if (open && !(await mayLeave(t('editor.wizard.confirmClose', 'Tienes cambios sin guardar. ¿Cerrar el editor igualmente?')))) return;
    const result = await stopSigning(article.id_article);
    if (result.error || !open) return;
    resetForm();
    setView('mine');
  };

  // Who signs it and who's been asked, as they are now.
  const refreshSigners = async (id_article) => {
    const fresh = await axiosInstance.get(`/magazine-article/by-id/${id_article}`, { headers: { 'x-user-id': currentUser?.id_user } })
      .then((response) => response.data?.data, () => null);
    if (!fresh) return;
    const now = articleSignedBy(fresh);
    setEditingArticle(prev => (prev?.id_article === id_article
      ? { ...prev, authors: fresh.authors, invited_authors: fresh.invited_authors } : prev));
    setFormData(prev => (now.length && prev.authors.join() === signedBy.join() ? { ...prev, authors: now } : prev));
  };
  // On step 3, if somebody has been asked: they may have answered.
  useEffect(() => {
    if (step === 3 && view === 'wizard' && editingArticle?.invited_authors?.length) refreshSigners(editingArticle.id_article);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, view]);
  // An invitation to sign it, taken back.
  const handleCancelInvite = async (person) => {
    const id_article = editingArticle.id_article;
    if (!confirm(t('editor.author.confirmCancel', { name: person.name_user, defaultValue: '¿Retirar la invitación a {{name}}? Ya no podrá firmar esta publicación.' }))) return;
    try {
      const { data } = await axiosInstance.post('/magazine-article/cancel-invitation', { article_id: id_article, invitee_user_id: person.id_user }, { headers: { 'x-user-id': currentUser?.id_user } });
      showSuccess(data.success);
    } catch (err) {
      showError(err.response?.data?.error || t('messages.error.updateArticle', 'Error al actualizar el artículo'));
    }
    await refreshSigners(id_article); // answered meanwhile, maybe
  };

  const handleEdit = (article) => {
    podcastUpload.cancel();
    lastJoint.current = null;
    ownJoint.current = null;
    setEditingArticle(article);
    setFormData({
      title_article: article.title_article,
      subtitle_article: article.subtitle_article || '',
      excerpt_article: article.excerpt_article || '',
      category_article: startingCategory(article),
      tags_article: startingTags(article),
      related_article: relatedOf(article),
      authors: articleSignedBy(article),
      project_id: article.project_id || '',
      joint_editorial: jointForm(article),
      status_article: article.status_article,
      featured_article: article.featured_article,
      sections: startingSections(article, isSuperAdmin),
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
    openSaved(article);
    setProjectMode(article.project_id ? 'existing' : 'none');
    clearWizardProject();
    setFieldErrors({});
    setView('wizard');
    setStep(1);
  };

  const openPreview = (id_article) => {
    window.open(`${window.location.origin}/?article=${id_article}&preview=1`, '_blank', 'noopener,noreferrer');
  };
  // Open the saved draft in a new tab (renders images + comic panels/audio like
  // the public view). Save first to see the latest changes.
  const handlePreviewDraft = () => {
    if (editingArticle?.id_article) openPreview(editingArticle.id_article);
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
    draft.reset();
    podcastUpload.cancel();
    setEditingArticle(null);
    setFormData({
      title_article: '',
      subtitle_article: '',
      excerpt_article: '',
      category_article: 'general',
      tags_article: [],
      related_article: [],
      authors: [currentUser?.id_user].filter(Boolean),
      project_id: '',
      joint_editorial: null,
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
    setProjectMode('none');
    clearWizardProject();
    lastJoint.current = null;
    ownJoint.current = null;
    setStep(1);
  };

  const getAuthorDetails = (authorId) => editors.find(e => e.id_user === authorId)
    || editingArticle?.authors?.find(a => a.id_user === authorId);
  // Who signs it already; the rest of the list (and `invited`) hasn't said
  // yes: an invitation in their bell (back-end utils/articleAuthors.js).
  const invited = (editingArticle?.invited_authors || []).filter((p) => !formData.authors.includes(p.id_user));
  const signsNow = (id) => signedBy.includes(id) || id === currentUser?.id_user || getAuthorDetails(id)?.author_invite_status === 'pending';
  const namesOf = (ids) => ids.map((id) => getAuthorDetails(id)?.name_user).filter(Boolean).join(', ');
  const signerNames = namesOf(formData.authors.filter(signsNow));
  const waitingNames = [namesOf(formData.authors.filter((id) => !signsNow(id))), invited.map((p) => p.name_user).join(', ')].filter(Boolean).join(', ');
  const signersLine = (
    <>
      {signerNames || '—'}
      {waitingNames && <> · {t('editor.author.waiting', { names: waitingNames, defaultValue: 'sin firmar todavía: {{names}}' })}</>}
    </>
  );
  // Signs it, but not first: edits it, and only adds names (AuthorsField.jsx).
  const coAuthor = !!editingArticle?.id_article && !canDeleteArticle(editingArticle);

  if (!canCreateContent) {
    return (
      <div className="editor-unauthorized">
        <h2>{t('editor.unauthorized.title')}</h2>
        <p>{t('editor.unauthorized.message')}</p>
        <p>{t('editor.unauthorized.contact')}</p>
        <BackButton label />
      </div>
    );
  }

  const STEPS = [
    { n: 1, short: t('editor.wizard.step.project', 'Inicio'), long: t('editor.wizard.step.projectLong', 'Idioma y proyecto') },
    { n: 2, short: t('editor.wizard.step.basics', 'Portada y título'), long: t('editor.wizard.step.basicsLong', 'Portada, título y extracto') },
    { n: 3, short: t('editor.wizard.step.classification', 'Tipo y etiquetas'), long: t('editor.wizard.step.classificationLong', 'Tipo, etiquetas y autoras/es') },
    { n: 4, short: t('editor.wizard.step.content', 'Contenido'), long: t('editor.wizard.step.contentLong', 'Contenido') },
    { n: 5, short: t('editor.wizard.step.review', 'Publicar'), long: t('editor.wizard.step.reviewLong', 'Revisar y publicar') }
  ];
  const CONTENT_TYPES = [
    { key: 'regular', Icon: FileText, title: t('editor.contentType.regular'), desc: t('editor.wizard.type.regularDesc', 'Texto, imágenes y vídeos organizados en bloques.') },
    { key: 'cómic', Icon: Layers, title: t('editor.contentType.comic'), desc: t('editor.wizard.type.comicDesc', 'Viñetas que se leen en horizontal, con audio y paneles interactivos.') },
    { key: 'podcast', Icon: Mic, title: t('podcast.name', 'Podcast'), desc: t('editor.wizard.type.podcastDesc', 'Un audio con su onda y, si quieres, su transcripción y un texto que lo acompañe. Varios en un proyecto forman una serie.') },
    { key: 'microperfil', Icon: User, title: t('editor.contentType.microperfil'), desc: t('editor.wizard.type.microperfilDesc', 'Una imagen con su texto y audio opcional. Se publica en Micro-perfiles.') },
    { key: 'paisaje', Icon: AudioWaveform, title: t('editor.contentType.paisaje', 'Paisaje sonoro'), desc: t('editor.wizard.type.paisajeDesc', 'Una imagen convertida en dibujo que se mueve con un audio. Herramienta de Cristian Vergara.') },
    { key: 'editorial', Icon: Newspaper, title: t('editor.contentType.editorial', 'Editorial') } // (editorialNote says what it is)
  ];
  const isEditorialType = articleContentType === 'editorial';
  // Where it goes and who approves it (back-end utils/editorialReview.js).
  const editorialNote = goesToEditorial
    ? t('editorial.editor.noteSuper', 'Una editorial no va en ningún proyecto ni sección. Las de los super admins se publican directamente en Editorial (Más › Editorial).')
    : t('editorial.editor.noteTeam', 'Una editorial no va en ningún proyecto. Las del equipo se publican en Espacio abierto, cuando las aprueban todos los super admins.');

  // A single article, or one of the texts of a joint editorial: decided
  // while it's a draft (back-end utils/jointEditorials.js).
  const joint = goesToEditorial ? formData.joint_editorial : null;
  const jointLocked = (editingArticle?.status_article || 'draft') !== 'draft';
  const setJoint = (change) => setFormData(prev => ({ ...prev, joint_editorial: change(prev.joint_editorial) }));
  const isOwnJoint = !!joint && canNameJoint(joint);
  const pickOwnJoint = () => {
    setJoint((now) => {
      const own = ownJoint.current || { id: null, title: '', translations: {} };
      return own.id ? own : { ...own, instead_of: now?.id || null };
    });
  };
  const pickJoint = (picked) => {
    if (isOwnJoint) ownJoint.current = joint;
    setJoint(() => jointForm({ joint_editorial: picked }));
    clearFieldError('joint_title');
  };
  const jointChoice = goesToEditorial && (
    <>
      <h3 className="pub-step-subtitle" id="pub-joint-question">{t('editorial.joint.question', '¿La escribes solo tú o entre varias personas?')}</h3>
      <div className="cine-choices" role="group" aria-labelledby="pub-joint-question">
        {[
          { key: 'single', on: !joint, label: t('editorial.joint.single', 'Un solo artículo'), go: () => { if (joint) lastJoint.current = joint; setJoint(() => null); clearFieldError('joint_title'); } },
          { key: 'joint', on: !!joint, label: t('editorial.joint.name', 'Editorial conjunta'), go: () => setJoint((now) => now || lastJoint.current || { id: null, title: '', translations: {} }) }
        ].map(({ key, on, label, go }) => (
          <button key={key} type="button" className={`pub-choice ${on ? 'is-selected' : ''}`} onClick={go} aria-pressed={on}
            disabled={jointLocked && !on} title={jointLocked && !on ? t('editorial.joint.locked', 'Pásala a borrador para cambiarlo.') : undefined}>
            <span className="pub-choice__title">{label}</span>
          </button>
        ))}
      </div>
      <p className="cine-note" role="status">
        {!joint ? t('editorial.joint.singleDesc', 'Una editorial normal: un artículo y ya.')
          : canNameJoint(joint) ? t('editorial.joint.jointDesc', 'Varios textos bajo un mismo título, como una serie. Los demás super admins reciben un aviso y añaden el suyo (uno por persona); cada texto sale en cuanto se publica.')
          : t('editorial.joint.joined', { title: jointTitle(joint, i18n.language), defaultValue: 'Tu texto va en la editorial conjunta «{{title}}».' })}
        {jointLocked && ` ${t('editorial.joint.locked', 'Pásala a borrador para cambiarlo.')}`}
      </p>
      {joint && !jointLocked && (
        <JointPicker joint={joint} own={isOwnJoint ? joint : ownJoint.current} isOwn={isOwnJoint} articleId={editingArticle?.id_article || null}
          signer={formData.authors[0] || currentUser?.id_user} userId={currentUser?.id_user} onOwn={pickOwnJoint} onPick={pickJoint} />
      )}
      {isOwnJoint && (
        <div className="cine-fields">
          <div className="form-group">
            <label htmlFor="pub-joint-title">{t('editorial.joint.titleLabel', 'Título de la editorial conjunta')}</label>
            <input
              type="text"
              id="pub-joint-title"
              lang={mainLang}
              maxLength={JOINT_TITLE_MAX}
              value={joint.title}
              onChange={(e) => { const title = e.target.value; setJoint((now) => ({ ...now, title })); clearFieldError('joint_title'); }}
              placeholder={t('editorial.joint.titlePlaceholder', 'El tema que une los textos')}
              className={fieldErrors.joint_title ? 'input-error' : ''}
              aria-invalid={!!fieldErrors.joint_title}
            />
            {fieldErrors.joint_title && <span className="field-error-msg" role="alert">{fieldErrors.joint_title}</span>}
          </div>
        </div>
      )}
    </>
  );

  const status = editingArticle?.status_article || 'draft';
  const statusLabel = (s) => (
    s === 'published' ? t('editor.status.published')
      : s === 'pending_approval' ? t('editor.review.statusShort')
      : t('editor.status.draft')
  );
  const selectedProject = projects.find(p => p.id_project === parseInt(formData.project_id));
  // It's in a project not published yet that somebody else signs (a co-author:
  // the publication is shared, not its project): only its name is known here.
  const othersProject = !selectedProject && formData.project_id && Number(formData.project_id) === editingArticle?.project_id
    ? editingArticle.project_title : null;
  // A project can be managed (edited/deleted) by a super admin or by one of its
  // authors.
  const canManageProject = !!selectedProject && (
    isSuperAdmin
    || selectedProject.author_id === currentUser?.id_user
    || selectedProject.authors?.some(a => a.id_user === currentUser?.id_user)
  );
  // A project still in draft with nothing else in it was made for this
  // publication (it's saved along with the draft): it's sent or published with
  // it. One with more publications has its own pace.
  const draftProject = selectedProject?.status_project === 'draft' && articleFields.project_id
    && (selectedProject.author_id === currentUser?.id_user
      || selectedProject.authors?.some(a => a.id_user === currentUser?.id_user)
      || (isSuperAdmin && selectedProject.author_id === formData.authors[0]))
    && !editorArticles.some(a => a.project_id === selectedProject.id_project && a.id_article !== editingArticle?.id_article)
    ? selectedProject : null;
  const publishIssues = [1, 2, 3, 4]
    .map((n) => ({ n, message: n === 4 ? contentIssue() : stepIssue(n) }))
    .filter((issue, i, all) => issue.message && all.findIndex((x) => x.message === issue.message) === i);
  const completeBlocks = blocks.filter(isBlockComplete).length;
  // A draft saves itself: the button is only a button while there's something
  // it can't save alone; the rest of the time it's a word saying how it goes
  // (still the same button: pressing it saves now).
  const draftSignal = saving ? 'saving' : draft.signal;
  const draftButton = (
    <button
      type="button"
      className={`pub-btn pub-btn--ghost pub-autosave ${draftSignal === 'manual' ? '' : 'is-quiet'}`}
      onClick={() => saveArticle('draft')}
      disabled={saving}
      title={draftSignal === 'manual' ? undefined : t('autosave.hint', 'El borrador se guarda solo mientras escribes')}
    >
      {draftSignal === 'manual' && <Save size={18} aria-hidden="true" />}
      {draftSignal === 'saved' && <Check size={16} aria-hidden="true" />}
      <span key={draftSignal}>
        {draftSignal === 'manual' ? t('editor.project.saveDraftButton')
          : draftSignal === 'saved' ? t('autosave.saved', 'Guardado')
          : t('editor.saving')}
      </span>
    </button>
  );

  // ---- Step 1: project ---------------------------------------------------
  // ---- Content in other languages (utils/contentLang.js) -----------------
  // The original is written in the language chosen on step 1 (mainLang); with
  // the switch on another one the same fields hold that language's version
  // (empty = readers get the original).
  const translating = editLang !== mainLang;
  const trOf = (translations, lang, field) => parseTranslations(translations)[lang]?.[field] || '';
  const setArticleTr = (field, text) => setFormData(prev => ({
    ...prev, translations_article: withTranslation(prev.translations_article, editLang, field, text)
  }));
  const setWizardProjectTr = (field, text) => setWizardProject(prev => ({
    ...prev, translations_project: withTranslation(prev.translations_project, editLang, field, text)
  }));
  const articleLangsFilled = CONTENT_LANGS.filter((l) => (l === mainLang
    ? hasText(formData.title_article)
    : hasLang(formData.translations_article, l) || blocks.some((b) => hasLang(b.translations_block, l))));
  const projectLangsFilled = CONTENT_LANGS.filter((l) => (l === mainLang
    ? hasText(wizardProject.title_project)
    : hasLang(wizardProject.translations_project, l)));
  // Fill one language's EMPTY fields with the translator's version of
  // another one (nothing the editor wrote is replaced). scope: 'article' (the
  // publication: title, subtitle, excerpt, text blocks, image captions and
  // alt texts) or 'wizardProject' (title, subtitle, description).
  const machineTranslate = async (scope, source, target) => {
    if (mt) return;
    const main = mainLang;
    const jobs = [];
    const applies = [];
    const add = (orig, dest, makeJob, apply) => {
      if (hasText(orig) && !hasText(dest)) { jobs.push(makeJob(orig)); applies.push(apply); }
    };
    const trIn = (translations, lang, field) => parseTranslations(translations)[lang]?.[field] || '';
    if (scope === 'article') {
      const get = (lang, field) => (lang === main ? formData[`${field}_article`] || '' : trIn(formData.translations_article, lang, field));
      if (joint && canNameJoint(joint) && target !== main) {
        add(source === main ? joint.title : trIn(joint.translations, source, 'title'), trIn(joint.translations, target, 'title'), textJob,
          (text) => setJoint((now) => now && { ...now, translations: withTranslation(now.translations, target, 'title', text) }));
      }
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
      const get = (lang, field) => (lang === main ? wizardProject[`${field}_project`] || '' : trIn(wizardProject.translations_project, lang, field));
      ['title', 'subtitle', 'description'].forEach((field) => add(get(source, field), get(target, field), textJob, (text) => setWizardProject((prev) => (target === main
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
    const sources = value === mainLang ? filled.filter((l) => l !== mainLang) : (filled.includes(mainLang) ? [mainLang] : []);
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
  // Just ES · EN · EU; it only explains itself while a version is being
  // written.
  const langLine = (filled, scope = 'article') => (
    <div className="pub-lang-bar cine-lang">
      <LangSwitch value={editLang} onChange={setEditLang} filled={filled} label={t('contentLang.writing', 'Idioma en el que escribes')} />
      {editLang !== mainLang && (
        <p className="pub-lang-bar__hint">
          {t('contentLang.translatingHint', { lang: LANG_NAMES[editLang], defaultValue: 'Escribes la versión en {{lang}}. Lo que dejes vacío se leerá en el original.' })}
        </p>
      )}
      {mtActions(scope, editLang, filled)}
    </div>
  );
  // The original, under a field being translated.
  const originalNote = (text) => (hasText(text)
    ? <span className="pub-original">{t('contentLang.original', 'Original')}: {String(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}</span>
    : null);
  const langSuffix = (lang) => (lang === mainLang ? '' : ` (${LANG_NAMES[lang]})`);

  // «¿En qué idioma escribes?» — the first thing on step 1: the original's
  // language. A new project takes the publication's.
  const chooseMainLang = (to) => {
    const from = mainLang;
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
    const written = hasText(formData.title_article) || hasText(wizardProject.title_project) || blocks.some((b) => hasText(b.content) || hasText(b.image_caption));
    const swap = hasLang(formData.translations_article, to) || hasLang(wizardProject.translations_project, to)
      || blocks.some((b) => hasLang(b.translations_block, to));
    const BLOCK = { text: { content: 'content' }, image: { caption: 'image_caption', alt: 'image_alt', audio_caption: 'audio_caption' } };
    setFormData((f) => ({
      ...turn(f, { title: 'title_article', subtitle: 'subtitle_article', excerpt: 'excerpt_article' }, 'translations_article', swap),
      joint_editorial: f.joint_editorial && canNameJoint(f.joint_editorial)
        ? turn(f.joint_editorial, { title: 'title' }, 'translations', swap) : f.joint_editorial,
      lang_article: to
    }));
    setWizardProject((p) => turn(p, PROJECT, 'translations_project', swap));
    setBlocks((prev) => prev.map((b) => (BLOCK[b.block_type] ? turn(b, BLOCK[b.block_type], 'translations_block', swap) : b)));
    setEditLang(to);
    setMtMade({});
    if (swap) {
      showInfo(t('mainLang.swapped', { to: LANG_NAMES[to], from: LANG_NAMES[from], defaultValue: 'La versión en {{to}} pasa a ser el original; lo que había en {{from}} se queda como versión.' }));
    } else if (written) {
      showInfo(t('mainLang.relabelled', { to: LANG_NAMES[to], defaultValue: 'Lo que ya has escrito cuenta ahora como el original en {{to}}.' }));
    }
  };
  const mainLangPicker = (
    <div className="pub-main-lang" role="group" aria-labelledby="main-lang-article">
      <span className="pub-main-lang__label" id="main-lang-article">{t('mainLang.question', '¿En qué idioma escribes?')}</span>
      <div className="pub-main-lang__options">
        {CONTENT_LANGS.map((l) => (
          <button key={l} type="button" lang={l} disabled={!!mt || saving}
            className={`pub-main-lang__btn ${mainLang === l ? 'is-selected' : ''}`}
            aria-pressed={mainLang === l} onClick={() => chooseMainLang(l)}>
            {LANG_NAMES[l]}
          </button>
        ))}
      </div>
      <p className="pub-main-lang__hint">{t('mainLang.hint', 'Es el idioma principal, el del original. Después podrás añadir la versión en los otros dos, a mano o con el traductor.')}</p>
    </div>
  );

  const stepProject = isEditorialType ? (
    <>
      <div className="cine-question cine-in">{mainLangPicker}</div>
      <div className="cine-question cine-in" style={{ '--i': 2 }}>
      {jointChoice}
      <p className="pub-step-note pub-editorial-note">{editorialNote}</p>
      <button type="button" className="pub-link" onClick={() => setStep(3)}>
        {t('editorial.editor.changeType', 'Cambiar el tipo de publicación')}
      </button>
      </div>
    </>
  ) : (
    <>
      <div className="cine-question cine-in">{mainLangPicker}</div>
      <div className="cine-question cine-in" style={{ '--i': 2 }}>
      <h3 className="pub-step-subtitle" id="pub-project-question">{t('editor.wizard.projectQuestion', '¿Va en un proyecto?')}</h3>
      <div className="cine-choices" role="group" aria-labelledby="pub-project-question">
        <button
          type="button"
          className={`pub-choice ${projectMode === 'none' ? 'is-selected' : ''}`}
          onClick={() => {
            setProjectMode('none');
            setFormData(prev => ({ ...prev, project_id: '' }));
            setSelectedProjectFormat(null);
          }}
          aria-pressed={projectMode === 'none'}
        >
          <span className="pub-choice__title">{t('editor.wizard.noProject', 'Sin proyecto')}</span>
        </button>
        <button
          type="button"
          id="pub-choice-new"
          className={`pub-choice ${projectMode === 'new' ? 'is-selected' : ''}`}
          onClick={() => { setProjectMode('new'); }}
          aria-pressed={projectMode === 'new'}
        >
          <span className="pub-choice__title">{t('editor.wizard.newProject', 'Nuevo proyecto')}</span>
        </button>
        <button
          type="button"
          className={`pub-choice ${projectMode === 'existing' ? 'is-selected' : ''}`}
          onClick={() => { setProjectMode('existing'); }}
          aria-pressed={projectMode === 'existing'}
        >
          <span className="pub-choice__title">{t('editor.wizard.existingProject', 'Proyecto existente')}</span>
        </button>
      </div>
      <p className="cine-note" role="status">
        {projectMode === 'new' ? t('editor.wizard.newProjectDesc', 'Crea un proyecto que contenga esta publicación.')
          : projectMode === 'existing' ? t('editor.wizard.existingProjectDesc', 'Añade la publicación a un proyecto que ya existe.')
          : t('editor.wizard.noProjectDesc', 'Una publicación suelta, que no pertenece a ningún proyecto.')}
      </p>

      {projectMode === 'existing' && (
        <div className="cine-fields cine-in">
        <div className="form-group pub-field">
          <label htmlFor="pub-project">{t('editor.project.label')}</label>
          <select
            id="pub-project"
            name="project_id"
            value={formData.project_id}
            onChange={handleInputChange}
            className={`${!formData.project_id ? 'select-placeholder' : ''} ${fieldErrors.project_id ? 'input-error' : ''}`}
            aria-invalid={!!fieldErrors.project_id}
          >
            <option value="">{t('editor.wizard.pickProject', 'Elige un proyecto…')}</option>
            {othersProject && <option value={formData.project_id}>{othersProject}</option>}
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
          {fieldErrors.project_id && <span className="field-error-msg" role="alert">{fieldErrors.project_id}</span>}
          {selectedProject?.description_project && (
            <p className="pub-project-desc">{selectedProject.description_project}</p>
          )}
          {canManageProject && (
            <p className="pub-project-actions">
              <button type="button" className="pub-link btn-edit-project" onClick={() => openProject(selectedProject)}>{t('editor.project.editTitle')}</button>
              <button type="button" className="pub-link btn-delete-project" onClick={handleDeleteProject}>{t('editor.project.deleteTitle')}</button>
            </p>
          )}
        </div>
        </div>
      )}

      {projectMode === 'new' && (
        <div className="pub-new-project cine-fields cine-in">
          {langLine(projectLangsFilled, 'wizardProject')}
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
          <CoverFrame
            id="wizard_project_cover"
            label={t('editor.project.coverLabel')}
            preview={wizardProjectCoverPreview}
            onPick={handleWizardProjectCoverChange}
            onRemove={() => { setWizardProjectCoverFile(null); setWizardProjectCoverPreview(null); }}
          />
        </div>
      )}
      </div>
    </>
  );

  // ---- Step 3: the content type comes first -----------------------------
  const typeChoice = (
    <fieldset className="pub-fieldset cine-in">
      <legend>{t('editor.wizard.step.typeLong', 'Tipo de contenido')}</legend>
      <div className="pub-type-grid">
        {CONTENT_TYPES.map(({ key, Icon, title }) => {
          // In review or published, a publication doesn't become an editorial
          // nor stops being one (the server refuses it too).
          const locked = !!editingArticle && status !== 'draft' && key !== articleContentType
            && (key === 'editorial' || isEditorialType);
          return (
          <button
            key={key}
            type="button"
            className={`pub-choice pub-choice--compact ${articleContentType === key ? 'is-selected' : ''}`}
            onClick={() => chooseContentType(key)}
            aria-pressed={articleContentType === key}
            disabled={locked}
            title={locked ? t('editorial.editor.typeLocked', 'Pásala a borrador para cambiar entre editorial y otro tipo.') : undefined}
          >
            <Icon size={26} strokeWidth={1.5} aria-hidden="true" />
            <span className="pub-choice__title">{title}</span>
          </button>
          );
        })}
      </div>
      {/* What the chosen type is. */}
      <p className="cine-note" role="status">
        {isEditorialType
          ? editorialNote
          : CONTENT_TYPES.find((c) => c.key === articleContentType)?.desc}
      </p>
    </fieldset>
  );

  // ---- Step 3: type, tags, sections, authors -----------------------------
  const stepClassification = (
    <>
      {typeChoice}
      {goesToEditorial && <div className="cine-question cine-in" style={{ '--i': 0.8 }}>{jointChoice}</div>}

      {projectMode === 'new' && (
        <fieldset className="pub-fieldset cine-fields cine-in" style={{ '--i': 1 }}>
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
                  // A comic project suggests the comic type, if none was picked; a podcast's, a podcast.
                  if (format === 'cómic' && articleContentType === 'regular' && !blocks.some(isBlockComplete)) setArticleContentType('cómic');
                  if (format === 'podcast' && articleContentType === 'regular' && !blocks.some(isBlockComplete)) selectPodcast();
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
            <SectionsField
              project
              value={wizardProject.sections}
              onChange={(sections) => setWizardProject(prev => ({ ...prev, sections }))}
              idPrefix="pub-project-section"
            />
          </div>
        </fieldset>
      )}

      {usesTags && (
      <fieldset className="pub-fieldset cine-in" style={{ '--i': 1.4 }}>
        <legend>{t('tags.label', 'Etiquetas')}</legend>
        <p className="cine-note">
          {t('tags.hint', { min: TAGS_MIN, max: TAGS_MAX, defaultValue: 'Dicen de un vistazo de qué va la publicación. Elige entre {{min}} y {{max}}.' })}
        </p>
        <TagPicker
          id="pub-tags"
          value={formData.tags_article}
          onChange={(tags_article) => { setFormData(prev => ({ ...prev, tags_article })); clearFieldError('tags_article'); }}
          invalid={!!fieldErrors.tags_article}
        />
        {fieldErrors.tags_article && <span className="field-error-msg" role="alert">{fieldErrors.tags_article}</span>}
      </fieldset>
      )}

      {/* Where an editorial goes isn't chosen: no sections. */}
      <div className="cine-folds cine-in" style={{ '--i': 2.6 }}>
      {!isEditorialType && (
      <Fold
        title={t('sections.editor.legend', 'Secciones de la revista')}
        summary={placesList(alwaysPlaces, formData.sections, sectionCatalog)}
        startOpen={!!editingArticle && requestedSectionsOf(editingArticle) !== null}
      >
        <SectionsField
          of={editingArticle}
          type={articleContentType}
          value={formData.sections}
          onChange={(sections) => setFormData(prev => ({ ...prev, sections }))}
          idPrefix="pub-section"
        />
      </Fold>
      )}

      <Fold
        title={t('editor.authors.label')}
        summary={signersLine}
        startOpen={!!fieldErrors.authors}
        invalid={!!fieldErrors.authors}
      >
        <p className="pub-step-hint">
          {coAuthor
            ? t('editor.author.coAuthorHint', {
              name: editingArticle?.authors?.[0]?.name_user || t('editor.author.unknownAuthor'),
              defaultValue: 'Firmas esta publicación con otras personas: puedes editarla, invitar a alguien o dejar de firmarla. Quitar a otras personas o eliminarla es cosa de {{name}}, que firma en primer lugar, y de los super admins.'
            })
            : t('editor.wizard.authorsHint', '¿Quieres añadir colaboradoras/es? La primera persona de la lista figura como autora principal.')}
        </p>
        {/* What signing it means: this publication, not its project. */}
        {!coAuthor && (
          <p className="pub-step-hint">
            {t('editor.author.accessHint', 'A quien añadas le llega una invitación a la campana: puede leer esta publicación y decidir si la firma. Cuando acepte, saldrá su nombre y podrá editarla, pero no el resto del proyecto. Quitar firmas o eliminarla solo puede hacerlo quien firma en primer lugar y los super admins.')}
          </p>
        )}
        {projectMode === 'new' && (formData.authors.length > 1 || invited.length > 0) && (
          <p className="pub-step-hint">
            {t('editor.author.newProjectHint', {
              name: getAuthorDetails(newProjectSigner)?.name_user || currentUser?.name_user,
              defaultValue: 'El proyecto nuevo lo firmará solo {{name}}.'
            })}
          </p>
        )}
        {isSuperAdmin && (
          <p className="pub-step-hint">
            {t('editor.author.onBehalfHint', 'Puedes publicar en nombre de alguien que aún no ha aceptado su alta en Autoras/es: añádela y la publicación saldrá con su nombre.')}
          </p>
        )}
        <AuthorsField
          id="pub-add-author"
          publication={formData.title_article}
          value={formData.authors}
          onChange={(authors) => { setFormData(prev => ({ ...prev, authors })); clearFieldError('authors'); }}
          people={editors}
          known={editingArticle?.authors}
          signed={signedBy}
          invited={invited}
          onCancelInvite={handleCancelInvite}
          mustSign={!isSuperAdmin}
          first={!isSuperAdmin && !coAuthor}
          coAuthor={coAuthor}
          onLeave={editingArticle?.id_article ? () => handleStopSigning(editingArticle) : undefined}
        />
        {fieldErrors.authors && <span className="field-error-msg" role="alert">{fieldErrors.authors}</span>}
      </Fold>
      </div>
    </>
  );

  // ---- Step 2: cover, title, excerpt — written on the story's own hero ----
  const heroProject = projectMode === 'new' ? wizardProject.title_project.trim()
    : projectMode === 'existing' ? selectedProject?.title_project || othersProject : '';
  const stepBasics = (
    <div className="cine-hero">
      <div className="cine-in" style={{ '--i': 0 }}>{langLine(articleLangsFilled)}</div>

      <div className="cine-band cine-in" style={{ '--i': 1 }}>
        {heroProject && (
          <span className="cine-band__project">{t('article.projectLabel', { title: heroProject, defaultValue: 'Proyecto: {{title}}' })}</span>
        )}
        {/* A joint editorial's own title: written on step 1; here, its
            versions in the other languages. */}
        {joint && (translating && canNameJoint(joint) ? (
          <div className="cine-band__joint">
            <label htmlFor="pub-joint-title-tr">{t('editorial.joint.titleLabel', 'Título de la editorial conjunta')}{langSuffix(editLang)}</label>
            <input
              type="text"
              id="pub-joint-title-tr"
              lang={editLang}
              maxLength={JOINT_TITLE_MAX}
              value={trOf(joint.translations, editLang, 'title')}
              onChange={(e) => { const title = e.target.value; setJoint((now) => ({ ...now, translations: withTranslation(now.translations, editLang, 'title', title) })); }}
              placeholder={joint.title}
            />
            {originalNote(joint.title)}
          </div>
        ) : (
          <span className="cine-band__project">{t('editorial.joint.label', { title: translating ? jointTitle(joint, editLang) : joint.title, defaultValue: 'Editorial conjunta: {{title}}' })}</span>
        ))}
        <GrowingText
          line
          id="title"
          name="title_article"
          lang={editLang}
          value={translating ? trOf(formData.translations_article, editLang, 'title') : formData.title_article}
          onChange={translating ? (e) => setArticleTr('title', e.target.value) : handleInputChange}
          placeholder={(translating && formData.title_article) || t('cine.titlePlaceholder', 'Escribe el título')}
          className={`cine-write--title ${fieldErrors.title_article ? 'input-error' : ''}`}
          aria-label={`${t('editor.wizard.titleLabel', 'Título *').replace(' *', '')}${langSuffix(editLang)}`}
          aria-required={!translating}
          aria-invalid={!!fieldErrors.title_article}
        />
        {translating && originalNote(formData.title_article)}
        {fieldErrors.title_article && <span className="field-error-msg" role="alert">{fieldErrors.title_article}</span>}
        <GrowingText
          line
          id="subtitle"
          name="subtitle_article"
          lang={editLang}
          maxLength={SUBTITLE_MAX}
          value={translating ? trOf(formData.translations_article, editLang, 'subtitle') : (formData.subtitle_article || '')}
          onChange={translating ? (e) => setArticleTr('subtitle', e.target.value) : handleInputChange}
          placeholder={(translating && formData.subtitle_article) || t('editor.wizard.subtitleLabel', 'Subtítulo (opcional)')}
          className={`cine-write--subtitle ${fieldErrors.subtitle_article ? 'input-error' : ''}`}
          aria-label={`${t('editor.wizard.subtitleLabel', 'Subtítulo (opcional)')}${langSuffix(editLang)}`}
          aria-invalid={!!fieldErrors.subtitle_article}
        />
        <span className="pub-count">{(translating ? trOf(formData.translations_article, editLang, 'subtitle') : (formData.subtitle_article || '')).length}/{SUBTITLE_MAX}</span>
        {translating && originalNote(formData.subtitle_article)}
        {fieldErrors.subtitle_article && <span className="field-error-msg" role="alert">{fieldErrors.subtitle_article}</span>}
      </div>

      <div className="cine-body cine-in" style={{ '--i': 2.4 }}>
        <div>
          <GrowingText
            id="excerpt"
            name="excerpt_article"
            lang={editLang}
            value={translating ? trOf(formData.translations_article, editLang, 'excerpt') : (formData.excerpt_article || '')}
            onChange={translating ? (e) => setArticleTr('excerpt', e.target.value) : handleInputChange}
            placeholder={(translating && formData.excerpt_article) || t('cine.excerptPlaceholder', 'Un par de frases que inviten a leer. Salen en la portada y en las tarjetas.')}
            className={`cine-write--excerpt ${fieldErrors.excerpt_article ? 'input-error' : ''}`}
            aria-label={`${t('editor.wizard.excerptLabel', 'Extracto')}${langSuffix(editLang)}`}
            aria-invalid={!!fieldErrors.excerpt_article}
          />
          {translating && originalNote(formData.excerpt_article)}
        {fieldErrors.excerpt_article && <span className="field-error-msg" role="alert">{fieldErrors.excerpt_article}</span>}
        </div>
        <CoverFrame
          id="cover"
          label={t('editor.wizard.coverLabel', 'Imagen de portada')}
          preview={coverImagePreview}
          onPick={handleCoverImageChange}
          onRemove={() => { setCoverImageFile(null); setCoverImagePreview(null); }}
        />
      </div>
    </div>
  );

  // ---- Step 4: content ---------------------------------------------------
  const usesBlocks = ['regular', 'editorial', 'podcast'].includes(articleContentType);
  const podcastBlock = articleContentType === 'podcast' ? blocks.find(isPodcastBlock) : null;
  // The ones written in the sheet: all but the podcast's own.
  const sheetBlocks = blocks.filter((b) => !isPodcastBlock(b));
  const podcastSeries = projectMode === 'new' ? { id: 'new' }
    : projectMode === 'existing' && formData.project_id ? { id: Number(formData.project_id) } : null;
  const ADD_BLOCKS = [
    { type: 'text', Icon: FileText, label: t('editor.blocks.textLabel', 'Texto') },
    { type: 'image', Icon: ImageIcon, label: t('editor.blocks.imageLabel', 'Imagen') },
    { type: 'iframe', Icon: Video, label: t('cine.blockVideo', 'Vídeo') }
  ];
  const addOpen = adding || sheetBlocks.length === 0;
  // The story's title, at the head of the sheet, in the language being written.
  const heroTitle = (translating && trOf(formData.translations_article, editLang, 'title')) || formData.title_article;
  const stepContent = (
    <>
      <div className="cine-in">
      {usesBlocks || articleContentType === 'microperfil' ? langLine(articleLangsFilled) : null}
      <p className="cine-note cine-kind">
        {CONTENT_TYPES.find(c => c.key === articleContentType)?.title}
        {' · '}
        <button type="button" className="pub-link" onClick={() => setStep(3)}>
          {t('editor.wizard.changeType', 'Cambiar tipo')}
        </button>
      </p>
      </div>
      {fieldErrors.content && <span className="field-error-msg" role="alert">{fieldErrors.content}</span>}
      {/* A white sheet to write on; the comic's editor is already dark. */}
      <div
        className={`pub-content cine-in ${articleContentType === 'cómic' ? 'cine-wide' : 'cine-paper'} ${usesBlocks ? 'cine-paper--story' : ''} ${fieldErrors.content ? 'has-error' : ''}`}
        style={{ '--i': 1 }}
      >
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
                  // The rest of the block stays as it was.
                  const keep = prev[0] || { tempId: `ps_${Date.now()}` };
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
          <MicroPerfilEditor
            block={blocks[0]}
            // One with no image yet isn't stored: it's given its name here.
            onChange={(newBlock) => setBlocks([blockKey(newBlock) ? newBlock : { ...newBlock, tempId: `mp_${Date.now()}` }])}
            onUploadImage={uploadBlockImage}
            onUploadAudio={uploadPanelAudio}
            lang={editLang}
            mainLang={mainLang}
          />
        ) : (
          // Regular Block Editor for non-comic articles
          <>
            {heroTitle && <p className="cine-paper__title" lang={editLang}>{heroTitle}</p>}
            {articleContentType === 'podcast' && (
              <PodcastEditor
                block={podcastBlock}
                onChange={updatePodcast}
                upload={podcastUpload}
                project={podcastSeries}
                ownId={editingArticle?.id_article}
                mainLang={mainLang}
                title={heroTitle}
              />
            )}
            {sheetBlocks.length > 0 && (
              <div className="story-blocks">
                {blocks.map((block, index) => {
                  if (isPodcastBlock(block)) return null;
                  const shared = {
                    block,
                    onUpdate: handleBlockUpdate,
                    onDelete: handleBlockDelete,
                    onMove: (by) => moveBlock(index, by),
                    first: index === (podcastBlock ? 1 : 0),
                    last: index === blocks.length - 1
                  };
                  const activate = () => setActiveBlock(blockKey(block));
                  return (
                    <div
                      key={blockKey(block)}
                      className={`block-wrapper ${activeBlock === blockKey(block) ? 'is-active' : ''}`}
                      onPointerDown={activate}
                      onFocus={activate}
                    >
                      {block.block_type === 'text' && <TextBlock {...shared} lang={editLang} mainLang={mainLang} />}
                      {block.block_type === 'image' && <ImageBlock {...shared} onUploadImage={uploadBlockImage} lang={editLang} mainLang={mainLang} />}
                      {block.block_type === 'iframe' && <IframeBlock {...shared} />}
                    </div>
                  );
                })}
              </div>
            )}

            {/* One «+» that opens what can be added; open on an empty sheet. */}
            <div className={`cine-add ${addOpen ? 'is-open' : ''}`}>
              {sheetBlocks.length > 0 && (
                <button
                  type="button"
                  className="cine-add__plus"
                  onClick={() => setAdding((v) => !v)}
                  aria-expanded={adding}
                  aria-label={t('cine.addBlock', 'Añadir')}
                  title={t('cine.addBlock', 'Añadir')}
                >
                  <Plus size={24} strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
              {addOpen && (
                <div className="cine-add__options" role="group" aria-label={t('cine.addBlock', 'Añadir')}>
                  {ADD_BLOCKS.map(({ type, Icon, label }) => (
                    <button key={type} type="button" className="btn-add-block" onClick={() => addBlock(type)}>
                      <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );

  // ---- Step 5: the finished cover, and publish ---------------------------
  const reviewProjectName = projectMode === 'new'
    ? t('editor.wizard.review.newProject', { title: wizardProject.title_project || '—', defaultValue: '{{title}} (nuevo)' })
    : selectedProject?.title_project || othersProject || t('editor.project.noProject');
  const reviewContent = articleContentType === 'cómic'
    ? t('editor.wizard.review.panels', { count: completeBlocks, defaultValue: 'Viñetas: {{count}}' })
    : articleContentType === 'microperfil'
    ? (completeBlocks ? t('editor.wizard.review.microperfil', 'Imagen con texto') : '—')
    : articleContentType === 'paisaje'
    ? (completeBlocks ? t('editor.wizard.review.paisaje', 'Paisaje sonoro listo') : '—')
    : articleContentType === 'podcast'
    ? (podcastUpload.job ? t('podcast.editor.stillUploading', 'Espera a que termine de subir el audio')
      : !isBlockComplete(podcastBlock || {}) ? '—'
        : isTranscriptPublished(podcastBlock.podcast_data) ? t('podcast.editor.reviewReady', 'El audio está listo, con su transcripción')
          : t('podcast.editor.reviewReadyNoText', 'El audio está listo, sin transcripción'))
    : t('editor.wizard.review.blocks', { count: completeBlocks, defaultValue: 'Bloques: {{count}}' });
  const publishLabel = publishesAlone
    ? t('editor.wizard.publish', 'Publicar')
    : t('editor.wizard.submitReview', 'Enviar a revisión');
  // In review: which super admins have approved it (from «Mis
  // publicaciones»; back-end utils/review.js).
  const reviewState = status === 'pending_approval'
    ? (editorArticles.find((a) => a.id_article === editingArticle?.id_article)?.review_state || editingArticle?.review_state || null)
    : null;

  // The main action, in the bar at the bottom like «Siguiente» on the others.
  const publishIntent = status === 'draft' ? 'publish' : 'update';
  const finalLabel = saving
    ? t('editor.saving')
    : status === 'draft'
    ? publishLabel
    : publishesAlone
    ? t('editor.wizard.saveChanges', 'Guardar cambios')
    : t('editorial.editor.saveAndReview', 'Guardar y volver a revisión');
  const reviewRow = (label, value, n) => (
    <div className="pub-review__row">
      <dt>{label}</dt>
      <dd>
        <span>{value}</span>
        {n && (
          <button type="button" className="pub-link" onClick={() => setStep(n)}>{t('editor.wizard.review.change', 'Cambiar')}</button>
        )}
      </dd>
    </div>
  );

  const stepReview = (
    <div className="pub-review">
      {/* As it will open the magazine: cover, project, title, subtitle, names. */}
      <div className={`cine-poster ${coverImagePreview ? '' : 'is-bare'}`}>
        {coverImagePreview && (
          <div className="cine-poster__cover" aria-hidden="true">
            <img src={coverImagePreview} alt="" className="cine-poster__img" />
          </div>
        )}
        <div className="cine-poster__text">
          {heroProject && (
            <span className="cine-band__project cine-in" style={{ '--i': 1.2 }}>{t('article.projectLabel', { title: heroProject, defaultValue: 'Proyecto: {{title}}' })}</span>
          )}
          {joint && (
            <span className="cine-band__project cine-in" style={{ '--i': 1.2 }}>{t('editorial.joint.label', { title: joint.title, defaultValue: 'Editorial conjunta: {{title}}' })}</span>
          )}
          <p className="cine-poster__title cine-in" style={{ '--i': 1.8 }} lang={mainLang}>{formData.title_article || '—'}</p>
          {formData.subtitle_article && (
            <p className="cine-poster__subtitle cine-in" style={{ '--i': 2.6 }} lang={mainLang}>{formData.subtitle_article}</p>
          )}
          <p className="cine-poster__by cine-in" style={{ '--i': 3.3 }}>
            {signerNames && <span>{signerNames}</span>}
            <button type="button" className="pub-link" onClick={() => setStep(2)}>
              {coverImagePreview
                ? t('cine.changeCover', 'Cambiar portada y título')
                : `${t('editor.wizard.review.noCover', 'Sin portada')} · ${t('cine.coverAdd', 'Añade la portada')}`}
            </button>
          </p>
        </div>
      </div>

      <div className="cine-final cine-in" style={{ '--i': 4 }}>
        {/* What's missing, in one line: each thing takes you to its step. */}
        {publishIssues.length > 0 && (
          <p className="pub-review__issues" role="status">
            <AlertCircle size={18} aria-hidden="true" />
            <span>
              {t('editor.wizard.review.issuesTitle', 'Antes de publicar:')}{' '}
              {publishIssues.map(({ n, message }, i) => (
                <span key={message}>
                  {i > 0 && ' · '}
                  <button type="button" className="pub-link" onClick={() => setStep(n)}>{message}</button>
                </span>
              ))}
            </span>
          </p>
        )}

        <dl className="pub-review__list">
          {!isEditorialType && reviewRow(t('editor.wizard.review.project', 'Proyecto'), (
            <>
              {reviewProjectName}
              {draftProject && status === 'draft' && ` · ${canPublishDirectly
                ? t('autosave.projectAlongPresident', 'en borrador: se publicará, o irá a revisión, con esta publicación')
                : t('autosave.projectAlong', 'en borrador: irá a revisión con esta publicación')}`}
              {othersProject && ` · ${t('editor.wizard.review.othersProject', 'aún sin publicar: de eso se encarga quien lo firma')}`}
            </>
          ), 1)}
          {reviewRow(t('editor.wizard.step.typeLong', 'Tipo de contenido'), CONTENT_TYPES.find((c) => c.key === articleContentType)?.title, 3)}
          {usesTags && reviewRow(t('tags.label', 'Etiquetas'), articleLabelNames(formData, t).join(', ') || '—', 3)}
          {isEditorialType
            ? reviewRow(t('sections.review.label', 'Secciones'), goesToEditorial
              ? t('editorial.editor.reviewSection', 'Editorial (Más › Editorial)')
              : placesList(alwaysPlaces, [], sectionCatalog))
            : reviewRow(t('sections.review.label', 'Secciones'), (
              <>
                {placesList(alwaysPlaces, formData.sections, sectionCatalog)}
                {!isSuperAdmin && formData.sections.length > 0 && !sameSections(formData.sections, editingArticle ? sectionsOf(editingArticle) : []) && (
                  <> · {t('sections.review.pending', 'pendiente de aprobación')}</>
                )}
              </>
            ), 3)}
          {reviewRow(t('editor.authors.label'), (
            <>
              {signersLine}
              {waitingNames && (
                <span className="pub-review__approvals">{t('editor.author.waitingNote', 'Si se publica antes de que firmen, su nombre se añadirá cuando acepten.')}</span>
              )}
            </>
          ), 3)}
          {reviewRow(t('contentLang.reviewLabel', 'Idiomas'), (
            <>
              {articleLangsFilled.map((l) => LANG_NAMES[l]).join(', ') || LANG_NAMES[mainLang]}
              {articleLangsFilled.length > 1 && ` · ${t('contentLang.original', 'Original')}: ${LANG_NAMES[mainLang]}`}
            </>
          ), 1)}
          {reviewRow(t('editor.wizard.step.content', 'Contenido'), reviewContent, 4)}
          {reviewRow(t('editor.status.label'), (
            <>
              {statusLabel(status)}
              {reviewState && (
                <span className="pub-review__approvals">
                  {t('review.progress', { count: reviewState.count, total: reviewState.total, defaultValue: 'Aprobaciones: {{count}} de {{total}} super admins' })}
                  {reviewState.approvers?.length > 0 && (
                    <> · {reviewState.approvers.map((a) => `${a.name_user}${a.approved ? ' ✓' : ''}`).join(', ')}</>
                  )}
                </span>
              )}
            </>
          ))}
        </dl>

        <RelatedPicker
          value={formData.related_article}
          onChange={(related_article) => setFormData(prev => ({ ...prev, related_article }))}
          articles={editorArticles}
          ownId={editingArticle?.id_article}
          isMine={isArticleAuthor}
          statusLabel={statusLabel}
        />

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
        <p className="cine-note">
          {publishesAlone && goesToEditorial
            ? t('editorial.editor.noteOwn', 'Es una editorial tuya: puedes publicarla directamente o enviarla a revisión para que la aprueben antes los demás super admins (tu aprobación ya cuenta).')
            : canPublishDirectly
            ? t('review.editor.notePresident2', 'Como presidencia, puedes publicarlo directamente o enviarlo a revisión para que lo aprueben antes los demás super admins (tu aprobación ya cuenta).')
            : status === 'published'
            ? t('review.editor.notePublished', 'Si guardas cambios, vuelve a revisión y deja de verse hasta que lo aprueben de nuevo todos los super admins.')
            : status === 'pending_approval'
            ? t('review.editor.notePending', 'Si guardas cambios, se borran las aprobaciones que ya tiene: todos los super admins tendrán que aprobarlo de nuevo.')
            : t('review.editor.noteDraft', 'Todo lo que se publica en la revista lo aprueban antes todos los super admins.')}
          {status === 'draft' && ` ${t('editor.wizard.review.draftNote', 'La publicación se guarda sola como borrador hasta que la publiques.')}`}
          {!editingArticle?.id_article && ` ${t('editor.wizard.review.previewNeedsSave', 'Guarda el borrador para ver la vista previa.')}`}
        </p>

        {/* The other actions; the main one is in the bar at the bottom. */}
        <div className="pub-review__actions">
          {editingArticle?.id_article && (status === 'published' ? (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => openPublishedInNewTab(editingArticle.id_article)} title={t('editor.viewArticleHint', 'Abre el artículo publicado, tal como lo ven los lectores')}>
              <ExternalLink size={18} />
              <span>{t('editor.viewArticle', 'Ver artículo')}</span>
            </button>
          ) : (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={handlePreviewDraft} title={t('editor.previewDraftHint')}>
              <Eye size={18} />
              <span>{t('editor.previewDraft')}</span>
            </button>
          ))}
          {status === 'draft' ? draftButton : (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => handleRevertToDraft(editingArticle)} disabled={saving}>
              <Undo2 size={18} />
              <span>
                {status === 'pending_approval'
                  ? t('editor.mine.withdraw', 'Retirar de revisión')
                  : t('editor.mine.revert', 'Pasar a borrador')}
              </span>
            </button>
          )}
          {/* They choose: publish it, or have the other super admins review it
              first. */}
          {publishesAlone && status === 'draft' && (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('review')} disabled={saving || publishIssues.length > 0} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
              <UserCheck size={18} />
              <span>{t('editor.wizard.submitReview', 'Enviar a revisión')}</span>
            </button>
          )}
          {publishesAlone && status === 'pending_approval' && (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('publish')} disabled={saving || publishIssues.length > 0}>
              <Send size={18} />
              <span>{t('editor.wizard.publish', 'Publicar')}</span>
            </button>
          )}
          {publishesAlone && status === 'published' && (
            <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('update-review')} disabled={saving || publishIssues.length > 0} title={t('review.editor.askReviewHint', 'Que lo aprueben también los demás super admins antes de publicarse')}>
              <UserCheck size={18} />
              <span>{t('editorial.editor.saveAndReview', 'Guardar y volver a revisión')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  // ---- «Mis publicaciones» (MyPublications.jsx) --------------------------
  const mineAll = editorArticles.filter(a => isSuperAdmin || isArticleAuthor(a));
  const inProgress = editingArticle || hasUnsavedNewWork() ? { title: formData.title_article.trim() } : null;
  // The picture behind: the one being written, or the author's latest.
  const mineCover = adminImageUrl(applyArticleFilters(mineAll, EMPTY_ARTICLE_FILTERS).find(a => a.cover_image_article)?.cover_image_article);
  const backdrop = coverImagePreview || (view === 'mine' ? mineCover : null);

  const creator = (
    <div className={`article-editor-blocks is-cine ${view === 'mine' ? 'is-mine' : ''}`} style={{ '--cine-dir': stage.dir }}>
      {/* The cover stays behind the whole process; in full on its step. */}
      <div className={`cine-backdrop ${view === 'mine' ? '' : step === 5 ? 'is-off' : coverImagePreview && step === 2 ? 'is-strong' : ''}`} aria-hidden="true">
        {backdrop && <div key={backdrop} className="cine-backdrop__img" style={{ backgroundImage: `url("${backdrop}")` }} />}
      </div>
      {view === 'wizard' && (
        <div className="cine-line" aria-hidden="true"><span style={{ transform: `scaleX(${step / TOTAL_STEPS})` }} /></div>
      )}
      <div className="editor-container pub-editor">
        <header className="pub-editor-header">
          {/* Top right: to «Mis publicaciones», and close (back to where the
              editor was opened). */}
          <div className="pub-editor-toolbar">
            {view === 'wizard' && (
              <button
                type="button"
                className="pub-btn pub-btn--ghost"
                onClick={() => setView('mine')}
                title={t('editor.mine.button', 'Mis publicaciones')}
              >
                <Library size={18} />
                <span className="pub-btn__text">{t('editor.mine.button', 'Mis publicaciones')}</span>
              </button>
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

          {view === 'wizard' && (
            <h1 className="pub-editor-title cine-hidden">
              {editingArticle ? t('editor.title.edit') : t('editor.title.create')}
            </h1>
          )}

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

            <section
              key={stage.n}
              className={`pub-step-panel cine-stage cine-stage--${stage.n} ${stage.leaving ? 'is-leaving' : ''}`}
              aria-labelledby="pub-step-title"
            >
              <div className="cine-hidden">
                <span>
                  {t('editor.wizard.stepOf', { n: stage.n, total: TOTAL_STEPS, defaultValue: 'Paso {{n}} de {{total}}' })}
                </span>
                <h2 id="pub-step-title">{STEPS[stage.n - 1].long}</h2>
              </div>
              {stage.n === 1 && stepProject}
              {stage.n === 2 && stepBasics}
              {stage.n === 3 && stepClassification}
              {stage.n === 4 && stepContent}
              {stage.n === 5 && stepReview}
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
              {step < TOTAL_STEPS && (status === 'draft' ? draftButton : (
                <button type="button" className="pub-btn pub-btn--ghost" onClick={() => saveArticle('update')} disabled={saving}>
                  <Save size={18} />
                  <span>{saving ? t('editor.saving') : t('editor.wizard.saveChanges', 'Guardar cambios')}</span>
                </button>
              ))}
              <div className="pub-wizard-footer__side pub-wizard-footer__side--end">
                {step < TOTAL_STEPS && (
                  <button type="button" className="pub-btn pub-btn--primary" onClick={goNext}>
                    <span>{t('editor.wizard.next', 'Siguiente')}</span>
                    <ChevronRight size={18} />
                  </button>
                )}
                {step === TOTAL_STEPS && (
                  <button
                    type="button"
                    className="pub-btn pub-btn--primary"
                    onClick={() => saveArticle(publishIntent)}
                    disabled={saving || publishIssues.length > 0}
                  >
                    {publishIntent === 'publish' ? <Send size={18} /> : <Save size={18} />}
                    <span>{finalLabel}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'mine' && (
          <MyPublications
            articles={mineAll}
            loaded={mineLoaded}
            current={inProgress}
            everyone={isSuperAdmin}
            userId={currentUser?.id_user}
            seeing={mineSeeing}
            onSee={setMineSeeing}
            onContinue={() => setView('wizard')}
            onNew={startNewPublication}
            onEdit={openPublicationForEdit}
            onView={goToPublishedArticle}
            onPreview={(article) => openPreview(article.id_article)}
            onRevert={handleRevertToDraft}
            onDelete={handleDelete}
            onLeave={handleStopSigning}
          />
        )}
      </div>
    </div>
  );

  // The project's editor takes the creator's place; the curtain (published or
  // sent: lowerCurtain) falls over either of them.
  return (
    <>
      {projectOpen ? (
        <ProjectEditor
          key={projectOpen.id_project}
          project={projectOpen}
          onSaved={refreshProject}
          onClose={closeProject}
          onEditPublication={editProjectPublication}
          curtain={{ lower: lowerCurtain, raise: raiseCurtain }}
        />
      ) : creator}
      {curtain}
    </>
  );
}

export default ArticleEditorBlocks;
