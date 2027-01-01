// magazine-front/src/app_context/UIContext.jsx
import { createContext, useContext, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { entryNow, hasPageBehind, leaveSteps, replaceNext, whatBeforeLeaving } from '../utils/viewMemory';

const UIContext = createContext();

export const UIProvider = ({ children }) => {
  // Navigation states
  const [showHome, setShowHome] = useState(true);
  const [showArticleDetail, setShowArticleDetail] = useState(false);
  const [showArticlesList, setShowArticlesList] = useState(false);
  // The projects page (ProjectsList) — the top bar's «Proyectos».
  const [showProjectsList, setShowProjectsList] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [showAuthors, setShowAuthors] = useState(false);
  const [showAuthorEditor, setShowAuthorEditor] = useState(false);
  const [showAuthorProfile, setShowAuthorProfile] = useState(false);
  const [showAuthorPublications, setShowAuthorPublications] = useState(false);
  const [showProjectDetail, setShowProjectDetail] = useState(false);
  const [showOpenMic, setShowOpenMic] = useState(false);
  // «Propón una actividad» (Barrio): proposals of workshops and open calls.
  const [showActivityProposals, setShowActivityProposals] = useState(false);
  const [showMicroPerfiles, setShowMicroPerfiles] = useState(false);
  const [showTalleres, setShowTalleres] = useState(false);
  // The Galería: the exhibitions, one exhibition (galleryView.exhibitionId;
  // chat: open the chat with its artist), and the artist's own «Mi galería»
  // (galleryView.tab: 'works' | 'messages', conversationId: one to open;
  // forUser: { id_user, name_user } — a super admin preparing the gallery of
  // someone invited, on their behalf; focusPiece / focusWork: the obra or
  // illustration a shared link points to — focusComments: open its comments).
  const [showGallery, setShowGallery] = useState(false);
  const [showExhibition, setShowExhibition] = useState(false);
  const [showMyGallery, setShowMyGallery] = useState(false);
  const [galleryView, setGalleryView] = useState({ exhibitionId: null, chat: false, tab: 'works', conversationId: null, forUser: null, focusPiece: null, focusWork: null, focusComments: false });
  const [showWorkshopDetail, setShowWorkshopDetail] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  // «Editorial» (Más › Editorial): the magazine's editorials, for everyone.
  const [showEditorial, setShowEditorial] = useState(false);
  const [editorialVisit, setEditorialVisit] = useState(0); // asked for again while open: it reloads
  // «Podcasts» (Más › Podcasts): the series and the rest, for everyone.
  const [showPodcasts, setShowPodcasts] = useState(false);
  // The legal pages (components/legal/LegalPage.jsx): 'aviso' | 'privacidad' | 'cuota'.
  const [showLegal, setShowLegal] = useState(false);
  const [legalDoc, setLegalDoc] = useState('aviso');
  const [showAdmin, setShowAdmin] = useState(false);
  // The section Admin shows (navigateToAdmin('workshops')…); 'home' = what's
  // waiting for a decision.
  const [adminTab, setAdminTab] = useState('home');
  // The workshop editor (WorkshopEditor): the workshop it edits (null = a new
  // one), its first view ('wizard' | 'mine' = «Mis talleres») and where its
  // close button returns ('talleres' | 'workshopDetail' | 'admin').
  const [showWorkshopEditor, setShowWorkshopEditor] = useState(false);
  const [workshopEditor, setWorkshopEditor] = useState({ workshop: null, view: 'wizard', returnTo: 'talleres' });
  const [openEditorToEdit, setOpenEditorToEdit] = useState(false);
  // Publication creator: which view it opens on ('wizard' = the step-by-step
  // creator, 'mine' = "Mis publicaciones"), and where its close button returns
  // ('home' | 'articlesList').
  const [editorInitialView, setEditorInitialView] = useState('wizard');
  // A project to open in the creator's project form (its page's «Editar
  // proyecto»); closing that form returns to the project's page.
  const [editorProjectToEdit, setEditorProjectToEdit] = useState(null);
  const [editorReturnTo, setEditorReturnTo] = useState('home');
  // What a new publication starts as: 'editorial' when the creator is opened
  // from the Editorial page («Escribir una editorial») — { joint }: a text of
  // that joint editorial —; null otherwise.
  const [editorPreset, setEditorPreset] = useState(null);
  // The creator reopened by a reload: the step it was on, and whether its
  // project's form had been opened from the project's page.
  const [editorReopened, setEditorReopened] = useState(null);

  // Selected data for views
  const [selectedAuthorProfile, setSelectedAuthorProfile] = useState(null);
  const [selectedAuthorId, setSelectedAuthorId] = useState(null);

  // Super admin: profile being edited (null = editing own profile)
  const [superAdminEditingProfile, setSuperAdminEditingProfile] = useState(null);

  // Fullscreen state for HScrollViewer
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Contact modal
  const [showContactModal, setShowContactModal] = useState(false);
  const openContactModal = useCallback(() => setShowContactModal(true), []);
  const closeContactModal = useCallback(() => setShowContactModal(false), []);

  // Recommendations modal (admins: send article recommendations to the
  // newsletter subscribers) — opened from the header's "Más" menu.
  const [showRecommendationsModal, setShowRecommendationsModal] = useState(false);
  const openRecommendationsModal = useCallback(() => setShowRecommendationsModal(true), []);
  // «Reportar un error» (ReportProblemModal, rendered by the Header).
  const [showReportModal, setShowReportModal] = useState(false);
  const openReportModal = useCallback(() => setShowReportModal(true), []);
  const closeReportModal = useCallback(() => setShowReportModal(false), []);
  const closeRecommendationsModal = useCallback(() => setShowRecommendationsModal(false), []);

  // Newsletter modal
  const [showNewsletterModal, setShowNewsletterModal] = useState(false);
  const openNewsletterModal = useCallback(() => setShowNewsletterModal(true), []);
  const closeNewsletterModal = useCallback(() => setShowNewsletterModal(false), []);

  // Author info card (opened by clicking an author's name/avatar anywhere).
  const [authorCardUser, setAuthorCardUser] = useState(null);
  const openAuthorCard = useCallback((user) => { if (user) setAuthorCardUser(user); }, []);
  const closeAuthorCard = useCallback(() => setAuthorCardUser(null), []);

  // Navigation history (to track where user came from)
  const [previousView, setPreviousView] = useState('home');
  // Dedicated origin for the project detail view. The single `previousView`
  // above gets overwritten when you open an article from inside a project, so
  // the project's own "Volver" needs its own remembered origin.
  const [projectBackView, setProjectBackView] = useState('home');
  // The magazine section (header button such as «Internacional») the
  // «Artículos» list is showing, or null for all of it. Kept while the reader
  // opens a publication from it and comes back.
  const [articlesSection, setArticlesSection] = useState(null);

  // Card notification states
  const [error, setError] = useState({ databaseResponseError: '', imageError: '', articleError: '', userError: '' });
  const [success, setSuccess] = useState({ databaseResponseSuccess: '', imageSuccess: '', articleSuccess: '', userSuccess: '' });
  const [info, setInfo] = useState({ databaseResponseInfo: '', imageInfo: '', articleInfo: '', userInfo: '' });
  const [infoIconType, setInfoIconType] = useState(null);

  const [showErrorCard, setShowErrorCard] = useState(false);
  const [showSuccessCard, setShowSuccessCard] = useState(false);
  const [showInfoCard, setShowInfoCard] = useState(false);

  // Card history tracking
  const [cardHistory, setCardHistory] = useState([]);

  // Uploading state for image uploads
  const [uploading, setUploading] = useState(false);

  // Language management
  const { t, i18n } = useTranslation();
  const [currentLanguage, setCurrentLanguage] = useState(
    localStorage.getItem('userLanguage') || 'es'
  );

  const changeLanguage = useCallback((lng) => {
    i18n.changeLanguage(lng);
    setCurrentLanguage(lng);
    localStorage.setItem('userLanguage', lng);
  }, [i18n]);

  const getCurrentLocale = useCallback(() => {
    const localeMap = {
      es: 'es-ES',
      en: 'en-US',
      eu: 'eu-ES'
    };
    return localeMap[currentLanguage] || 'es-ES';
  }, [currentLanguage]);

  // Navigation helpers
  const resetAllViews = () => {
    setShowHome(false);
    setShowArticleDetail(false);
    setShowArticlesList(false);
    setShowProjectsList(false);
    setShowEditor(false);
    setShowLogin(false);
    setShowAuthors(false);
    setShowAuthorEditor(false);
    setShowAuthorProfile(false);
    setShowAuthorPublications(false);
    setShowProjectDetail(false);
    setShowOpenMic(false);
    setShowActivityProposals(false);
    setShowMicroPerfiles(false);
    setShowTalleres(false);
    setShowWorkshopDetail(false);
    setShowGallery(false);
    setShowExhibition(false);
    setShowMyGallery(false);
    setShowAbout(false);
    setShowEditorial(false);
    setShowPodcasts(false);
    setShowLegal(false);
    setShowAdmin(false);
    setShowWorkshopEditor(false);
    setIsFullscreen(false); // a comic's
  };

  const navigateToHome = () => {
    resetAllViews();
    setShowHome(true);
  };

  // ── Where the reader is (a reload comes back here: hooks/useViewMemory.js) ──
  const views = {
    home: [showHome, setShowHome],
    articleDetail: [showArticleDetail, setShowArticleDetail],
    articlesList: [showArticlesList, setShowArticlesList],
    projectsList: [showProjectsList, setShowProjectsList],
    editor: [showEditor, setShowEditor],
    login: [showLogin, setShowLogin],
    authors: [showAuthors, setShowAuthors],
    authorEditor: [showAuthorEditor, setShowAuthorEditor],
    authorProfile: [showAuthorProfile, setShowAuthorProfile],
    authorPublications: [showAuthorPublications, setShowAuthorPublications],
    projectDetail: [showProjectDetail, setShowProjectDetail],
    openmic: [showOpenMic, setShowOpenMic],
    activityProposals: [showActivityProposals, setShowActivityProposals],
    microperfiles: [showMicroPerfiles, setShowMicroPerfiles],
    talleres: [showTalleres, setShowTalleres],
    workshopDetail: [showWorkshopDetail, setShowWorkshopDetail],
    workshopEditor: [showWorkshopEditor, setShowWorkshopEditor],
    gallery: [showGallery, setShowGallery],
    exhibition: [showExhibition, setShowExhibition],
    myGallery: [showMyGallery, setShowMyGallery],
    about: [showAbout, setShowAbout],
    editorial: [showEditorial, setShowEditorial],
    podcasts: [showPodcasts, setShowPodcasts],
    legal: [showLegal, setShowLegal],
    admin: [showAdmin, setShowAdmin]
  };
  const place = {
    view: Object.keys(views).find((name) => views[name][0]) || 'home',
    previousView,
    projectBackView,
    articlesSection,
    adminTab,
    legalDoc,
    gallery: { exhibitionId: galleryView.exhibitionId, from: galleryView.from || null, tab: galleryView.tab, forUser: galleryView.forUser },
    author: selectedAuthorId,
    profile: selectedAuthorProfile?.user_id || null,
    editingProfile: superAdminEditingProfile?.user_id || null,
    editorReturnTo,
    workshopEditor: { returnTo: workshopEditor.returnTo, kind: workshopEditor.kind }
  };

  // Back to a place as it was. What it shows comes loaded: the article, the
  // project and the workshop in their contexts; the rest here (useViewMemory).
  const returnToPlace = (to, { profile = null, editingProfile = null, creator = null, workshopEditor: workshops = null } = {}) => {
    resetAllViews();
    setPreviousView(to.previousView || 'home');
    setProjectBackView(to.projectBackView || 'home');
    setArticlesSection(to.articlesSection || null);
    setAdminTab(to.adminTab || 'home');
    setLegalDoc(to.legalDoc || 'aviso');
    setGalleryView((v) => ({ ...v, chat: false, conversationId: null, focusPiece: null, focusWork: null, focusComments: false, card: null, ...to.gallery }));
    setSelectedAuthorId(to.author || null);
    setSelectedAuthorProfile(profile);
    setSuperAdminEditingProfile(editingProfile);
    if (to.view === 'editor') {
      setOpenEditorToEdit(!!creator?.draft);
      setEditorInitialView(creator?.view || 'wizard');
      setEditorReturnTo(to.editorReturnTo || 'home');
      setEditorProjectToEdit(creator?.draftProject || null);
      // Nothing saved yet: a new one of the same kind.
      const kind = creator?.draft || creator?.view === 'mine' ? null : creator?.type;
      setEditorPreset(kind === 'editorial' ? (creator.joint ? { joint: creator.joint } : 'editorial') : kind === 'podcast' ? { podcast: creator.inProject || 'alone' } : null);
      setEditorReopened({ step: creator?.draft ? creator.step : 1, projectFromPage: creator?.projectFromPage !== false });
    }
    if (to.view === 'workshopEditor') {
      setWorkshopEditor({ ...to.workshopEditor, workshop: workshops?.editing || null, view: workshops?.view || 'wizard', step: workshops?.editing ? workshops.step : 1 });
    }
    (views[to.view] || views.home)[1](true);
  };

  const navigateToArticle = () => {
    if (showHome) setPreviousView('home');
    else if (showArticlesList) setPreviousView('articlesList');
    else if (showEditor) setPreviousView('editor');
    else if (showProjectDetail) setPreviousView('projectDetail');
    // A convocatoria's page (its published works).
    else if (showWorkshopDetail) setPreviousView('workshopDetail');
    else if (showEditorial) setPreviousView('editorial');
    // From here, or by the small player (MiniPlayer), that's on every page.
    else if (showPodcasts) setPreviousView('podcasts');
    else if (showProjectsList) setPreviousView('projectsList');
    else if (showGallery) setPreviousView('gallery');
    else if (showExhibition) setPreviousView('exhibition');
    else if (showTalleres) setPreviousView('talleres');
    else if (showMicroPerfiles) setPreviousView('microperfiles');
    // A preview from Admin › Pendientes.
    else if (showAdmin) setPreviousView('admin');
    resetAllViews();
    setShowArticleDetail(true);
  };

  const navigateToArticleDetail = (article) => {
    if (showHome) setPreviousView('home');
    else if (showArticlesList) setPreviousView('articlesList');
    else if (showEditor) setPreviousView('editor');
    else if (showProjectDetail) setPreviousView('projectDetail');
    else if (showEditorial) setPreviousView('editorial');
    resetAllViews();
    setShowArticleDetail(true);
  };

  // `section`: a section key (header button) — anything else (no argument,
  // a click event) means the whole list.
  const navigateToArticlesList = (section) => {
    setArticlesSection(typeof section === 'string' && section ? section : null);
    setPreviousView('home');
    resetAllViews();
    setShowArticlesList(true);
  };
  // Back to the list as it was (same section).
  const returnToArticlesList = () => {
    setPreviousView('home');
    resetAllViews();
    setShowArticlesList(true);
  };

  const navigateBack = () => {
    switch (previousView) {
      case 'authors':
        navigateToAuthors();
        break;
      case 'authorProfile':
        if (selectedAuthorProfile) {
          navigateToAuthorProfile(selectedAuthorProfile);
        } else {
          navigateToAuthors();
        }
        break;
      case 'articlesList':
        returnToArticlesList();
        break;
      case 'editor':
        navigateToEditor();
        break;
      case 'projectDetail':
        resetAllViews();
        setShowProjectDetail(true);
        break;
      case 'exhibition':
        resetAllViews();
        setShowExhibition(true);
        break;
      case 'myGallery':
        resetAllViews();
        setShowMyGallery(true);
        break;
      case 'workshopDetail':
        resetAllViews();
        setShowWorkshopDetail(true);
        break;
      case 'editorial':
        navigateToEditorial();
        break;
      case 'podcasts':
        navigateToPodcasts();
        break;
      case 'projectsList':
        navigateToProjectsList();
        break;
      case 'gallery':
        navigateToGallery();
        break;
      case 'talleres':
        navigateToTalleres();
        break;
      case 'microperfiles':
        navigateToMicroPerfiles();
        break;
      case 'admin':
        navigateToAdmin(adminTab);
        break;
      case 'home':
      default:
        navigateToHome();
        break;
    }
  };

  const navigateToEditor = () => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('wizard');
    setEditorReturnTo('home');
    setEditorPreset(null);
    setShowEditor(true);
  };

  // «Escribir una editorial» (the Editorial page): the creator, starting an
  // editorial; closing it returns to the Editorial page. `joint`: a text of
  // that joint editorial («Añadir mi texto»).
  const navigateToEditorialEditor = (joint = null) => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('wizard');
    setEditorReturnTo('editorial');
    setEditorPreset(joint ? { joint } : 'editorial');
    setShowEditor(true);
  };

  // «Añadir un episodio» (a podcast's project): the creator, starting one.
  const navigateToNewEpisode = (project) => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('wizard');
    setEditorReturnTo('project');
    setEditorPreset({ podcast: project.id_project });
    setShowEditor(true);
  };

  // «Subir un podcast» («Podcasts»): the same, with no series chosen.
  const navigateToNewPodcast = () => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('wizard');
    setEditorReturnTo('podcasts');
    setEditorPreset({ podcast: 'alone' });
    setShowEditor(true);
  };

  // `returnTo`: where its close button leads (a click event isn't one).
  const navigateToEditorForEdit = (returnTo) => {
    resetAllViews();
    setOpenEditorToEdit(true);
    setEditorInitialView('wizard');
    setEditorReturnTo(typeof returnTo === 'string' ? returnTo : 'home');
    setEditorPreset(null);
    setShowEditor(true);
  };

  // «Editar proyecto» on a project's page: the creator, with that project's form.
  const navigateToProjectEdit = (project) => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('mine');
    setEditorReturnTo('project');
    setEditorProjectToEdit(project);
    setEditorPreset(null);
    setShowEditor(true);
  };

  // Open the creator on "Mis publicaciones" (the author's own list). `from`
  // is where its close button should return.
  const navigateToMyPublications = (from = 'home') => {
    resetAllViews();
    setOpenEditorToEdit(false);
    setEditorInitialView('mine');
    setEditorReturnTo(from);
    setEditorPreset(null);
    setShowEditor(true);
  };

  const navigateToLogin = () => {
    resetAllViews();
    setShowLogin(true);
  };

  const navigateToAuthors = () => {
    setPreviousView('home');
    resetAllViews();
    setShowAuthors(true);
  };

  // `from`: where it returns ('myGallery' from «Mi galería»).
  const navigateToAuthorEditor = ({ from } = {}) => {
    setSuperAdminEditingProfile(null); // own profile
    setPreviousView(from || (showAuthors ? 'authors' : 'home'));
    resetAllViews();
    setShowAuthorEditor(true);
  };

  // Super admin: navigate to author editor for a specific author's profile
  const navigateToAuthorEditorForProfile = (profile) => {
    setSuperAdminEditingProfile(profile);
    setPreviousView('authors');
    resetAllViews();
    setShowAuthorEditor(true);
  };

  // Super admin: navigate to author editor to CREATE a profile for an editor without one
  // editorUser = { id_user, name_user, image_user }
  const navigateToAuthorEditorForUser = (editorUser) => {
    // Use a synthetic object so AuthorProfileEditor treats it as "no existing profile"
    // but knows which user to create it for
    setSuperAdminEditingProfile({ _noProfile: true, user: editorUser, user_id: editorUser.id_user });
    setPreviousView('authors');
    resetAllViews();
    setShowAuthorEditor(true);
  };

  // `from`: where its back button returns ('authors', or 'exhibition' — an artist's).
  const navigateToAuthorProfile = (profile, { from = 'authors' } = {}) => {
    setPreviousView(from);
    setSelectedAuthorProfile(profile);
    resetAllViews();
    setShowAuthorProfile(true);
  };

  const navigateToAuthorPublications = (authorId) => {
    setPreviousView(showAuthorProfile ? 'authorProfile' : 'authors');
    setSelectedAuthorId(authorId);
    resetAllViews();
    setShowAuthorPublications(true);
  };

  const navigateToProjectDetail = () => {
    // Remember the actual page we came from so the project's back button
    // returns there (home, article list, an article, authors, admin, etc.).
    const origin =
      showArticleDetail ? 'articleDetail' :
      showArticlesList ? 'articlesList' :
      showProjectsList ? 'projectsList' :
      showAuthors ? 'authors' :
      showAuthorProfile ? 'authorProfile' :
      showAuthorPublications ? 'authorPublications' :
      showAdmin ? 'admin' :
      showTalleres ? 'talleres' :
      showWorkshopDetail ? 'workshopDetail' :
      showOpenMic ? 'openmic' :
      showActivityProposals ? 'activityProposals' :
      showMicroPerfiles ? 'microperfiles' :
      showPodcasts ? 'podcasts' :
      'home';
    setProjectBackView(origin);
    setPreviousView('home');
    resetAllViews();
    setShowProjectDetail(true);
  };

  // Back to the project's page after editing it (its «Volver» keeps leading
  // where it did before).
  const returnToProjectDetail = () => {
    resetAllViews();
    setShowProjectDetail(true);
  };

  // Back from the project detail view — uses the project's own remembered origin.
  const navigateBackFromProject = () => {
    resetAllViews();
    switch (projectBackView) {
      case 'articlesList': setShowArticlesList(true); break;
      case 'projectsList': setShowProjectsList(true); break;
      case 'articleDetail': setShowArticleDetail(true); break;
      case 'authors': setShowAuthors(true); break;
      case 'authorProfile': setShowAuthorProfile(true); break;
      case 'authorPublications': setShowAuthorPublications(true); break;
      case 'admin': setShowAdmin(true); break;
      case 'talleres': setShowTalleres(true); break;
      case 'workshopDetail': setShowWorkshopDetail(true); break;
      case 'openmic': setShowOpenMic(true); break;
      case 'activityProposals': setShowActivityProposals(true); break;
      case 'microperfiles': setShowMicroPerfiles(true); break;
      case 'podcasts': setShowPodcasts(true); break;
      case 'home':
      default: setShowHome(true); break;
    }
  };

  const navigateToProjectsList = () => {
    setPreviousView('home');
    resetAllViews();
    setShowProjectsList(true);
  };

  const navigateToActivityProposals = () => {
    setPreviousView('home');
    resetAllViews();
    setShowActivityProposals(true);
  };

  const navigateToOpenMic = () => {
    setPreviousView('home');
    resetAllViews();
    setShowOpenMic(true);
  };

  const navigateToMicroPerfiles = () => {
    setPreviousView('home');
    resetAllViews();
    setShowMicroPerfiles(true);
  };

  const navigateToTalleres = () => {
    setPreviousView('home');
    resetAllViews();
    setShowTalleres(true);
  };

  const navigateToGallery = () => {
    setPreviousView('home');
    resetAllViews();
    setShowGallery(true);
  };

  // piece / work: a shared link to one obra (scrolled to) or one illustration
  // (opened large) — with `comments`, its comments open too (the artist's bell).
  // `card`: it as the Galería's list gives it, when it's at hand — the page
  // opens with it (title, picture, text) while the works come.
  const navigateToExhibition = (exhibitionId, { chat = false, piece = null, work = null, comments = false, card = null } = {}) => {
    // from: seen from Admin › Galería or «Mi galería», its back button
    // returns there.
    setGalleryView((v) => ({ ...v, exhibitionId, chat, focusPiece: piece, focusWork: work, focusComments: comments, card, from: showAdmin ? 'admin' : showMyGallery ? 'mine' : null }));
    resetAllViews();
    setShowExhibition(true);
  };

  const navigateToMyGallery = ({ tab = 'works', conversationId = null, forUser = null } = {}) => {
    setGalleryView((v) => ({ ...v, tab, conversationId, forUser }));
    resetAllViews();
    setShowMyGallery(true);
  };

  const navigateToWorkshopDetail = () => {
    // From Admin › Pendientes (a preview), back to it.
    setPreviousView(showAdmin ? 'admin' : 'talleres');
    resetAllViews();
    setShowWorkshopDetail(true);
  };

  // Back from a workshop's page or an exhibition: to the list — or to Admin,
  // when it was being looked at from there.
  const workshopFromAdmin = previousView === 'admin';
  const navigateBackFromWorkshop = () => (workshopFromAdmin ? navigateToAdmin(adminTab) : navigateToTalleres());
  const navigateBackFromExhibition = () => {
    if (galleryView.from === 'admin') navigateToAdmin('gallery');
    else if (galleryView.from === 'mine') navigateToMyGallery({ forUser: galleryView.forUser });
    else navigateToGallery();
  };

  // «Volver», wherever it is: the page before, like the browser's «back».
  // With none behind (a link, a new tab), the page this one belongs to.
  const goBack = async () => {
    if (hasPageBehind()) { window.history.back(); return; }
    const instead = whatBeforeLeaving();
    if (instead && !(await instead())) return;
    replaceNext();
    if (showProjectDetail) navigateBackFromProject();
    else if (showWorkshopDetail) navigateBackFromWorkshop();
    else if (showExhibition) navigateBackFromExhibition();
    else if (showArticleDetail || showAuthorProfile || showAuthorPublications || showAuthorEditor) navigateBack();
    else navigateToHome();
  };
  // Closing an editor, once it has asked: to the page it was opened from, as
  // it was left. `view`: where it returns; `navigate`: how, if it isn't behind.
  const closeTo = (view, navigate) => {
    if (hasPageBehind() && entryNow().from?.view === view) leaveSteps(-1);
    else navigate();
  };

  const navigateToAbout = () => {
    setPreviousView('home');
    resetAllViews();
    setShowAbout(true);
  };

  const navigateToEditorial = () => {
    setEditorialVisit((n) => n + 1);
    setPreviousView('home');
    resetAllViews();
    setShowEditorial(true);
  };

  const navigateToPodcasts = () => {
    setPreviousView('home');
    resetAllViews();
    setShowPodcasts(true);
  };

  const navigateToLegal = (doc = 'aviso') => {
    setPreviousView('home');
    resetAllViews();
    setLegalDoc(doc);
    setShowLegal(true);
  };

  const navigateToAdmin = (tab) => {
    setPreviousView('home');
    resetAllViews();
    setAdminTab(typeof tab === 'string' ? tab : 'home');
    setShowAdmin(true);
  };

  // The workshop editor, like the publications creator: a workshop to edit
  // (null = create one) or «Mis talleres». `from` = where closing returns.
  // `kind`: what a new one starts as — 'workshop' | 'contest'.
  const navigateToWorkshopEditor = (workshop = null, from = 'talleres', kind = 'workshop') => {
    resetAllViews();
    setWorkshopEditor({ workshop, view: 'wizard', returnTo: from, kind });
    setShowWorkshopEditor(true);
  };
  const navigateToMyWorkshops = (from = 'talleres') => {
    resetAllViews();
    setWorkshopEditor({ workshop: null, view: 'mine', returnTo: from });
    setShowWorkshopEditor(true);
  };

  // Notification helpers
  const showSuccess = useCallback((message) => {
    setSuccess(prev => ({ ...prev, databaseResponseSuccess: message }));
  }, []);

  const showError = useCallback((message) => {
    setError(prev => ({ ...prev, databaseResponseError: message }));
  }, []);

  const showInfo = useCallback((message, iconType = null) => {
    console.log('UIContext showInfo called with:', message, iconType);
    setInfo(prev => ({ ...prev, databaseResponseInfo: message }));
    setInfoIconType(iconType);
  }, []);

  const clearError = useCallback(() => {
    setError({ databaseResponseError: '', imageError: '', articleError: '', userError: '' });
  }, []);

  const clearSuccess = useCallback(() => {
    setSuccess({ databaseResponseSuccess: '', imageSuccess: '', articleSuccess: '', userSuccess: '' });
  }, []);

  const clearInfo = useCallback(() => {
    setInfo({ databaseResponseInfo: '', imageInfo: '', articleInfo: '', userInfo: '' });
  }, []);

  const addToCardHistory = (type, content) => {
    const newEntry = {
      id: Date.now(),
      type,
      content,
      timestamp: new Date()
    };
    setCardHistory(prev => [newEntry, ...prev].slice(0, 50)); // Keep last 50 notifications
  };

  const value = {
    // Navigation states
    showHome,
    showArticleDetail,
    showArticlesList,
    showEditor,
    showLogin,
    showAuthors,
    showAuthorEditor,
    showAuthorProfile,
    showAuthorPublications,
    showProjectDetail,
    selectedAuthorProfile,
    selectedAuthorId,
    isFullscreen,
    setIsFullscreen,
    showContactModal,
    openContactModal,
    closeContactModal,
    showNewsletterModal,
    openNewsletterModal,
    closeNewsletterModal,
    showRecommendationsModal,
    openRecommendationsModal,
    showReportModal,
    openReportModal,
    closeReportModal,
    closeRecommendationsModal,
    authorCardUser,
    openAuthorCard,
    closeAuthorCard,

    // Navigation methods
    navigateToHome,
    place,
    returnToPlace,
    goBack,
    closeTo,
    editorReopened,
    setEditorReopened,
    navigateToArticle,
    navigateToArticleDetail,
    navigateToArticlesList,
    articlesSection,
    navigateToEditor,
    navigateToEditorForEdit,
    navigateToMyPublications,
    editorInitialView,
    editorProjectToEdit,
    setEditorProjectToEdit,
    navigateToProjectEdit,
    navigateToNewEpisode,
    returnToProjectDetail,
    editorReturnTo,
    openEditorToEdit,
    setOpenEditorToEdit,
    navigateToLogin,
    navigateToAuthors,
    navigateToAuthorEditor,
    navigateToAuthorEditorForProfile,
    navigateToAuthorEditorForUser,
    superAdminEditingProfile,
    setSuperAdminEditingProfile,
    navigateToAuthorProfile,
    navigateToAuthorPublications,
    navigateToProjectDetail,
    showOpenMic,
    navigateToOpenMic,
    showActivityProposals,
    navigateToActivityProposals,
    showMicroPerfiles,
    navigateToMicroPerfiles,
    showTalleres,
    showProjectsList,
    showGallery,
    showExhibition,
    showMyGallery,
    galleryView,
    navigateToGallery,
    navigateToExhibition,
    navigateToMyGallery,
    navigateToProjectsList,
    navigateToTalleres,
    showWorkshopDetail,
    navigateToWorkshopDetail,
    showWorkshopEditor,
    workshopEditor,
    navigateToWorkshopEditor,
    navigateToMyWorkshops,
    adminTab,
    showAbout,
    navigateToAbout,
    showEditorial,
    editorialVisit,
    navigateToEditorial,
    navigateToEditorialEditor,
    showPodcasts,
    navigateToPodcasts,
    navigateToNewPodcast,
    editorPreset,
    setEditorPreset,
    showLegal,
    legalDoc,
    navigateToLegal,
    showAdmin,
    navigateToAdmin,
    navigateBack,

    // Card notifications
    error,
    success,
    info,
    infoIconType,
    setError,
    setSuccess,
    setInfo,
    showError,
    showSuccess,
    showInfo,
    clearError,
    clearSuccess,
    clearInfo,
    showErrorCard,
    showSuccessCard,
    showInfoCard,
    setShowErrorCard,
    setShowSuccessCard,
    setShowInfoCard,
    cardHistory,
    addToCardHistory,
    uploading,
    setUploading,

    // Language management
    currentLanguage,
    changeLanguage,
    getCurrentLocale,
    t
  };

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
};

export const useUI = () => {
  const context = useContext(UIContext);
  if (!context) {
    throw new Error('useUI must be used within a UIProvider');
  }
  return context;
};

export default UIContext;
