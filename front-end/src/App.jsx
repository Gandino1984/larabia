// magazine-front/src/App.jsx
import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, X } from 'lucide-react';
import { useUI } from './app_context/UIContext';
import { useMagazine } from './app_context/MagazineContext';
import { useAuth } from './app_context/AuthContext';
import { useWorkshop } from './app_context/WorkshopContext';
import { usePreloader } from './hooks/usePreloader';
import useViewMemory, { useScrollMemory } from './hooks/useViewMemory';
import { cleanAddress, placeAtLoad } from './utils/viewMemory';
import axiosInstance from './utils/axiosConfig';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import SubscribeButton from './components/layout/SubscribeButton';
import AnimatedView from './components/layout/AnimatedView';
import HomePage from './components/magazine/HomePage';
import ArticleDetail from './components/magazine/ArticleDetail';
import SignInvitationBar from './components/magazine/SignInvitationBar';
import ArticlesList from './components/magazine/ArticlesList';
import ProjectsList from './components/magazine/ProjectsList';
import ArticleEditorBlocks from './components/admin/ArticleEditorBlocks';
import WorkshopEditor from './components/workshops/WorkshopEditor';
import AuthorsList from './components/authors/AuthorsList';
import AuthorProfileEditor from './components/authors/AuthorProfileEditor';
import AuthorProfileReader from './components/authors/AuthorProfileReader';
import AuthorPublications from './components/authors/AuthorPublications';
import ProjectDetail from './components/magazine/ProjectDetail';
import OpenMicPublications from './components/openmic/OpenMicPublications';
import ActivityProposalsPage from './components/activityProposals/ActivityProposalsPage';
import CategorySectionPage from './components/magazine/CategorySectionPage';
import AboutRabia from './components/magazine/AboutRabia';
import EditorialPage from './components/editorial/EditorialPage';
import PodcastsPage from './components/podcast/PodcastsPage';
import MiniPlayer from './components/podcast/MiniPlayer';
import LegalPage from './components/legal/LegalPage';
import { LEGAL_DOCS } from './legal/legalEntity';
import WorkshopsList from './components/workshops/WorkshopsList';
import WorkshopDetail from './components/workshops/WorkshopDetail';
import GalleryPage from './components/gallery/GalleryPage';
import ExhibitionPage from './components/gallery/ExhibitionPage';
import MyGallery from './components/gallery/MyGallery';
import GalleryInvitationModal from './components/gallery/GalleryInvitationModal';
import ChatPanel from './components/chat/ChatPanel';
import AdminPage from './components/admin/permissions/AdminPage';
import LoginPage from './components/layout/LoginPage';
import CardDisplay from './components/notifications/CardDisplay';
import LoadingScreen from './components/layout/LoadingScreen';
import UserInfoCard from './components/user/UserInfoCard';
import AuthorInvitationModal from './components/authors/AuthorInvitationModal';
import InvitationAnswer, { invitationInUrl } from './components/authors/InvitationAnswer';
import { useAuthor } from './app_context/AuthorContext';
import './App.css';

function App() {
  const { showHome, showArticleDetail, showArticlesList, showProjectsList, showGallery, showExhibition, showMyGallery, galleryView, showEditor, showLogin, showAuthors, showAuthorEditor, showAuthorProfile, showAuthorPublications, showProjectDetail, showOpenMic, showActivityProposals, showMicroPerfiles, showTalleres, showWorkshopDetail, showWorkshopEditor, showAbout, showEditorial, showPodcasts, showLegal, navigateToLegal, openContactModal, showAdmin, isFullscreen, navigateToArticle, navigateToTalleres, navigateToWorkshopDetail, navigateToExhibition, showSuccess, showError, showInfo, authorCardUser, closeAuthorCard } = useUI();
  const { fetchArticleById, featuredLoaded } = useMagazine();
  const { authorProfiles, fetchAllProfiles, authorPhotoOf } = useAuthor();
  const { currentUser, setUser, loading: authLoading, sessionNotice, clearSessionNotice } = useAuth();
  const { fetchWorkshopById, setFocusWorkshopId, confirmWorkshopPayment } = useWorkshop();
  // Opened as a draft preview from the editor (this tab stays one when reloaded).
  const [isPreview] = useState(
    () => new URLSearchParams(window.location.search).get('preview') === '1' || !!placeAtLoad()?.preview
  );
  // A reload stays on the page that was open (not the landing page), and the
  // browser's «back» goes from page to page.
  const { restoring, turn } = useViewMemory({ preview: isPreview });
  const [opensHome] = useState(!restoring);
  const { isLoading: preloading, progress } = usePreloader({ home: opensHome });
  const isLoading = preloading || restoring;
  const { t } = useTranslation();
  const [showLoadingScreen, setShowLoadingScreen] = useState(true);
  const [showContent, setShowContent] = useState(false);
  // Capture the deep-linked article id once, before we clean up the URL.
  const [pendingArticleId, setPendingArticleId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('article');
    return id ? parseInt(id) : null;
  });

  // From the e-mail to somebody invited to be an author: they answer on a
  // page of its own, before the magazine (the URL is kept, to reload it).
  const [invitationLink, setInvitationLink] = useState(invitationInUrl);
  const closeInvitationLink = useCallback(() => {
    cleanAddress();
    setInvitationLink(null);
  }, []);

  // Signed out by the server (AuthContext.sessionNotice): say why, once,
  // when the page is on screen (not under the loading screen).
  const noticeVisible = showContent && !showLoadingScreen;
  useEffect(() => {
    if (!sessionNotice || !noticeVisible) return;
    showError(sessionNotice === 'expired'
      ? t('auth.session.expired', 'Tu sesión ha caducado. Vuelve a entrar con Google para seguir.')
      : sessionNotice === 'revoked'
        ? t('auth.session.revoked', 'Se ha cerrado tu sesión en este dispositivo. Vuelve a entrar con Google para seguir.')
        : t('auth.session.signInAgain', 'Hemos reforzado la seguridad de la revista: vuelve a entrar con Google, solo esta vez.'));
    clearSessionNotice();
  }, [sessionNotice, noticeVisible, clearSessionNotice, showError, t]);

  // Open a deep-linked article only after auth has finished restoring the
  // session from localStorage. Otherwise fetchArticleById fires with no
  // x-user-id and the backend hides drafts/pending content (only published
  // articles would load). Waiting lets authors/super admins preview drafts.
  useEffect(() => {
    if (pendingArticleId == null || authLoading) return;
    cleanAddress();
    fetchArticleById(pendingArticleId).then(result => {
      if (result?.success) navigateToArticle();
    });
    setPendingArticleId(null);
  }, [pendingArticleId, authLoading, fetchArticleById, navigateToArticle]);

  // A legal page's own link (?legal=aviso|privacidad|cuota — the footer,
  // Stripe's customer portal).
  const legalHandled = useRef(false);
  useEffect(() => {
    if (legalHandled.current || authLoading) return;
    legalHandled.current = true;
    const doc = new URLSearchParams(window.location.search).get('legal');
    if (!doc || !LEGAL_DOCS.includes(doc)) return;
    cleanAddress();
    navigateToLegal(doc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // The contact form's own link (?contacto — Stripe's page, e-mails…): its
  // window, over the landing page; no sign-in needed.
  const contactHandled = useRef(false);
  useEffect(() => {
    if (contactHandled.current || authLoading) return;
    contactHandled.current = true;
    if (!new URLSearchParams(window.location.search).has('contacto')) return;
    cleanAddress();
    openContactModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // «Darme de baja» from a newsletter email (?newsletter_unsubscribe=<token>):
  // no sign-in needed. If it's the signed-in reader's, their copy follows.
  const unsubscribeHandled = useRef(false);
  useEffect(() => {
    if (unsubscribeHandled.current || authLoading) return;
    const token = new URLSearchParams(window.location.search).get('newsletter_unsubscribe');
    if (!token) return;
    unsubscribeHandled.current = true;
    cleanAddress();
    axiosInstance.post(`/user/newsletter/unsubscribe/${encodeURIComponent(token)}`)
      .then((res) => {
        if (currentUser && res.data?.data?.id_user === currentUser.id_user) {
          setUser({ ...currentUser, receives_newsletter: false });
        }
        showSuccess(t('newsletter.unsubscribedByLink', 'Te has dado de baja: ya no recibirás las recomendaciones por correo.'));
      })
      .catch((err) => showError(err.response?.data?.error || t('newsletter.error')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // A shared exhibition link (?exhibition=<id>, ExhibitionPage «Compartir»),
  // maybe to one of its obras (&piece=<id>) or illustrations (&work=<id>):
  // the Galería is public, so it opens for anyone, signed in or not.
  const sharedExhibitionHandled = useRef(false);
  useEffect(() => {
    if (sharedExhibitionHandled.current || authLoading) return;
    const params = new URLSearchParams(window.location.search);
    const id = parseInt(params.get('exhibition'), 10);
    if (!id) return;
    sharedExhibitionHandled.current = true;
    cleanAddress();
    navigateToExhibition(id, {
      piece: parseInt(params.get('piece'), 10) || null,
      work: parseInt(params.get('work'), 10) || null
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // A shared workshop link (?workshop=<id>, WorkshopOptions). Opening a
  // workshop needs an account: signed out, the reader lands on its card in
  // Talleres (public — WorkshopsList finds and highlights it) with a note to
  // sign in, and the workshop opens as soon as they have.
  const [pendingWorkshopId, setPendingWorkshopId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('workshop');
    return id ? parseInt(id, 10) : null;
  });
  // Back from paying a place on Stripe (&payment=success&session_id=… |
  // &payment=cancel): the booking is confirmed, and the workshop opens.
  const [workshopPayment] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('payment');
    return params.get('workshop') && status ? { status, sessionId: params.get('session_id') } : null;
  });
  const showedSharedWorkshop = useRef(false);
  useEffect(() => {
    if (pendingWorkshopId == null || authLoading) return;
    if (new URLSearchParams(window.location.search).has('workshop')) {
      cleanAddress();
    }
    if (!currentUser) {
      if (!showedSharedWorkshop.current) {
        showedSharedWorkshop.current = true;
        setFocusWorkshopId(pendingWorkshopId);
        navigateToTalleres();
      }
      return;
    }
    setPendingWorkshopId(null);
    const open = () => fetchWorkshopById(pendingWorkshopId).then((res) => {
      if (res?.success) navigateToWorkshopDetail();
      else navigateToTalleres();
    });
    if (workshopPayment?.status === 'success' && workshopPayment.sessionId) {
      confirmWorkshopPayment(pendingWorkshopId, workshopPayment.sessionId).then((r) => {
        if (r.status === 'paid') showSuccess(r.message || t('workshops.pay.done', 'Pago recibido: tu plaza está reservada'));
        else showInfo(t('workshops.pay.checking', 'Estamos confirmando tu pago: tu plaza aparecerá en unos segundos.'));
        open();
      });
      return;
    }
    if (workshopPayment?.status === 'cancel') {
      showInfo(t('workshops.pay.cancelled', 'Has cancelado el pago: no se ha hecho ningún cargo.'));
    }
    open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingWorkshopId, authLoading, currentUser]);

  // Start showing content as soon as preloader finishes (while LoadingScreen is still fading out)
  useEffect(() => {
    if (!isLoading) {
      setShowContent(true);
    }
  }, [isLoading]);

  // Safety net: if data is ready but preloader got stuck, show content anyway
  useEffect(() => {
    if (featuredLoaded) {
      setShowContent(true);
    }
  }, [featuredLoaded]);

  const handleLoadingComplete = useCallback(() => {
    // Loading screen has finished fading out — just remove it from the DOM
    setShowLoadingScreen(false);
  }, []);

  // True once the loading screen is gone and content is visible — used to
  // sequence the entrance animations (header → create button → hero).
  const appReady = showContent && !showLoadingScreen;
  useScrollMemory(showContent && !restoring, turn);

  const renderMainContent = () => {
    if (restoring) return null; // on its way to the page that was open
    // Priority-based rendering
    if (showLogin) return <LoginPage />;
    if (showEditor) return <ArticleEditorBlocks />;
    if (showWorkshopEditor) return <WorkshopEditor />;
    if (showAuthorEditor) return <AuthorProfileEditor />;
    if (showAuthorPublications) return <AuthorPublications />;
    if (showAuthorProfile) return <AuthorProfileReader />;
    if (showAuthors) return <AuthorsList />;
    if (showAdmin) return <AdminPage />;
    if (showProjectDetail) return <ProjectDetail />;
    if (showOpenMic) return <OpenMicPublications />;
    if (showActivityProposals) return <ActivityProposalsPage />;
    if (showMicroPerfiles) return <CategorySectionPage category="micro-perfiles" sectionKey="microperfiles" titleKey="microperfiles.title" subtitleKey="microperfiles.subtitle" />;
    if (showWorkshopDetail) return <WorkshopDetail />;
    if (showTalleres) return <WorkshopsList />;
    if (showProjectsList) return <ProjectsList />;
    if (showGallery) return <GalleryPage />;
    if (showExhibition) return <ExhibitionPage key={galleryView.exhibitionId} />;
    if (showMyGallery) return <MyGallery key={`${galleryView.tab}-${galleryView.conversationId}-${galleryView.forUser?.id_user || ''}`} />;
    if (showAbout) return <AboutRabia />;
    if (showEditorial) return <EditorialPage />;
    if (showPodcasts) return <PodcastsPage />;
    if (showLegal) return <LegalPage />;
    if (showArticleDetail) return <ArticleDetail previewMode={isPreview} />;
    if (showArticlesList) return <ArticlesList />;
    if (showHome) return <HomePage ready={appReady} />;

    // Default
    return <HomePage ready={appReady} />;
  };

  // A key that changes whenever the active top-level view changes, so the page
  // entrance animation replays on every navigation. With `turn`: a page opened
  // from the history starts again, from what was kept of it.
  const viewKey = (
    (showLogin && 'login') ||
    (showEditor && 'editor') ||
    (showWorkshopEditor && 'workshopEditor') ||
    (showAuthorEditor && 'authorEditor') ||
    (showAuthorPublications && 'authorPublications') ||
    (showAuthorProfile && 'authorProfile') ||
    (showAuthors && 'authors') ||
    (showAdmin && 'admin') ||
    (showProjectDetail && 'projectDetail') ||
    (showOpenMic && 'openmic') ||
    (showActivityProposals && 'activity-proposals') ||
    (showMicroPerfiles && 'microperfiles') ||
    (showWorkshopDetail && 'workshopDetail') ||
    (showTalleres && 'talleres') ||
    (showProjectsList && 'projectsList') ||
    (showGallery && 'gallery') ||
    (showExhibition && `exhibition-${galleryView.exhibitionId}`) ||
    (showMyGallery && 'myGallery') ||
    (showAbout && 'about') ||
    (showEditorial && 'editorial') ||
    (showPodcasts && 'podcasts') ||
    (showLegal && 'legal') ||
    (showArticleDetail && 'articleDetail') ||
    (showArticlesList && 'articlesList') ||
    (showHome && 'home') ||
    'home'
  );

  // The editors take the whole screen: without the bar and the footer.
  const isEditing = showEditor || showAuthorEditor || showWorkshopEditor || showMyGallery;
  const appClassName = `app ${showContent ? 'content-visible' : ''} ${isEditing ? 'editor-active' : ''} ${isPreview && showArticleDetail ? 'preview-active' : ''}`;
  console.log('App render - showContent:', showContent, 'className:', appClassName);

  const handleClosePreview = useCallback(() => {
    // The editor is still open in the tab that spawned this preview, so the
    // cleanest "back to editor" is to close this preview tab. If the browser
    // refuses (e.g. tab wasn't script-opened), fall back to going home.
    window.close();
    window.location.href = '/';
  }, []);

  // Author info card (opened by clicking an author anywhere). Make sure the
  // profiles are loaded so we can show the author's bio and full details.
  useEffect(() => {
    if (authorCardUser && authorProfiles.length === 0) fetchAllProfiles();
  }, [authorCardUser, authorProfiles.length, fetchAllProfiles]);

  const authorCardProfile = authorCardUser
    ? authorProfiles.find((p) => String(p.user_id) === String(authorCardUser.id_user))
    : null;
  const authorCardResolvedUser = authorCardProfile?.user
    ? {
        ...authorCardProfile.user,
        name_user: authorCardUser.name_user || authorCardProfile.user.name_user,
        image_user: authorCardProfile.user.image_user || authorCardUser.image_user,
      }
    : authorCardUser;
  const authorCardBio = authorCardProfile?.bio_text;
  // «Charlar» on it: an author with a published profile (the chat's hosts).
  const authorCardChatHost = authorCardProfile && authorCardProfile.status_profile !== 'draft'
    ? { id_user: authorCardProfile.user_id, name_user: authorCardResolvedUser?.name_user || authorCardProfile.display_name }
    : null;

  if (invitationLink) {
    return (
      <>
        <CardDisplay />
        <InvitationAnswer link={invitationLink} onClose={closeInvitationLink} />
      </>
    );
  }

  return (
    <>
      {isPreview && showArticleDetail && (
        <div className="preview-banner" role="status">
          <span className="preview-banner__label">
            <Eye size={18} />
            {t('preview.banner.label')}
          </span>
          <button type="button" className="preview-banner__back" onClick={handleClosePreview}>
            <X size={16} />
            {t('preview.banner.back')}
          </button>
        </div>
      )}

      {showLoadingScreen && (
        <LoadingScreen
          isLoading={isLoading}
          progress={progress}
          onLoadingComplete={handleLoadingComplete}
        />
      )}

      <div className={appClassName}>
        {!isPreview && !isEditing && !isFullscreen && <Header ready={appReady} />}
        {/* The language and «Reportar un error» are in the bar's «Más» (and the
            phone menu) since 2026-12-22, not pills outside it. */}
        {!isPreview && <SubscribeButton ready={appReady} />}
        {!isPreview && <CardDisplay />}
        <main className="main-content">
          <AnimatedView key={`${viewKey}-${turn}`}>
            {renderMainContent()}
          </AnimatedView>
        </main>
        {!isPreview && !isFullscreen && <SignInvitationBar />}
        {!isPreview && !isEditing && !isFullscreen && <Footer />}
      </div>

      {!isPreview && <AuthorInvitationModal />}
      {!isPreview && <GalleryInvitationModal />}
      {!isPreview && <ChatPanel />}
      {!isPreview && <MiniPlayer editing={isEditing} hidden={isFullscreen} />}

      {authorCardUser && (
        <UserInfoCard
          user={authorCardResolvedUser}
          imageUrl={authorPhotoOf(authorCardResolvedUser)}
          bioText={authorCardBio}
          chatHost={authorCardChatHost}
          onClose={closeAuthorCard}
          isOwner={false}
        />
      )}
    </>
  );
}

export default App;
