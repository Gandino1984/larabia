// magazine-front/src/components/layout/Header.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { useSpring, animated, to } from '@react-spring/web';
import { useTranslation } from 'react-i18next';
import { articleTitle, articleExcerpt, projectTitle } from '../../utils/contentLang';
import { articleLabels, articleLabelNames } from '../../utils/articleFilters';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useAuthor } from '../../app_context/AuthorContext';
import { useMetadata } from '../../app_context/MetadataContext';
import { useNav } from '../../app_context/NavContext';
import { usePendingReview } from '../../app_context/PendingReviewContext';
import { useNotifications } from '../../app_context/NotificationContext';
import { useNavActions } from '../../app_context/navActions';
import { navLabel, navCycleLabel, canSeeNavItem } from '../../app_context/navConfig';
import { User, LogOut, Menu, X, Trash2, Plus, FolderPlus, Search, ChevronDown, Globe, Shield, Bell, ArrowLeft, Edit } from 'lucide-react';
import UserInfoCard from '../user/UserInfoCard';
import NavGroupDropdown from './NavGroupDropdown';

const LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'eu', label: 'Euskara' }
];
import SpringDropdown from './SpringDropdown';
import RollText, { CycleText } from '../common/RollText';
import AnimatedLogo from './AnimatedLogo';
import ContactModal from '../contact/ContactModal';
import ReportProblemModal from './ReportProblemModal';
import NewsletterModal from '../newsletter/NewsletterModal';
import RecommendationsModal from '../admin/RecommendationsModal';
import SubscriberMark from '../common/SubscriberMark';
import './Header.css';
import { userPhotoUrl, personPhotoUrl } from '../../utils/userPhoto';

const apiBaseUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';

function AuthorResultAvatar({ profile }) {
  const [imgError, setImgError] = useState(false);
  const src = personPhotoUrl(profile.user, profile.profile_image);

  if (!src || imgError) {
    return (
      <span className="search-result-author-avatar search-result-author-avatar--fallback">
        {profile.display_name?.charAt(0)?.toUpperCase() || '?'}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={profile.display_name}
      className="search-result-author-avatar"
      onError={() => setImgError(true)}
    />
  );
}

function Header({ ready = true }) {
  const { t, i18n } = useTranslation();
  // Titles in the language chosen here (or the original — utils/contentLang.js).
  const lang = i18n.language;
  const { currentUser, canCreateContent, isEditor, isAdmin, isSuperAdmin, logout } = useAuth();
  const { totalAttention } = usePendingReview();
  const { notifications, count: notifCount, markAllSeen, dismiss: dismissNotification, clearAll: clearNotifications } = useNotifications();
  const { showArticleDetail, showAuthors, showHome, showProjectDetail, showWorkshopDetail, showArticlesList, showTalleres, showProjectsList, showGallery, showExhibition, navigateToGallery, navigateToHome, navigateToArticlesList, navigateToLogin, navigateBack, navigateBackFromProject, navigateBackFromWorkshop, navigateBackFromExhibition, navigateToTalleres, navigateToEditor, navigateToAuthors, navigateToProjectDetail, navigateToOpenMic, navigateToAdmin, navigateToEditorial, showSuccess, showError, navigateToArticle, currentLanguage, changeLanguage, showContactModal, openContactModal, closeContactModal, showNewsletterModal, openNewsletterModal, closeNewsletterModal, showRecommendationsModal, closeRecommendationsModal, navigateToAuthorProfile, showReportModal, closeReportModal } = useUI();
  const { selectedArticle, deleteArticle, allArticles, projects, fetchProjects, setSelectedProject, setSelectedArticle, setFilters } = useMagazine();
  const { setAuthorSearch, authorProfiles, fetchAllProfiles } = useAuthor();
  const { metadata, resolveLogoUrl } = useMetadata();
  const { navConfig } = useNav();
  const runNavAction = useNavActions();

  // Entrance animation for the header bar: a "rabid" shake (like the La Rabia
  // logo) while it fades in, then it settles to normal. Triggered when the app
  // becomes visible (after the loading screen), not on mount — otherwise it
  // would play behind the loading overlay and never be seen. Two independent
  // springs so the shake and the fade don't interrupt each other.
  const [fade, fadeApi] = useSpring(() => ({ opacity: 0 }));
  const [shake, shakeApi] = useSpring(() => ({ x: 0, y: 0, r: 0 }));
  const hasAnimatedRef = useRef(false);
  useEffect(() => {
    if (!ready || hasAnimatedRef.current) return;
    hasAnimatedRef.current = true;
    fadeApi.start({ from: { opacity: 0 }, to: { opacity: 1 }, config: { duration: 800 } });
    // Randomised, decaying shake — each jolt goes in a random direction so it
    // feels chaotic ("rabid"), like the logo, rather than a fixed back-and-forth.
    // Slow decay keeps it violent for longer before it settles.
    const N = 30;
    const rand = (m) => (Math.random() * 2 - 1) * m;
    let prevSign = 1;
    const steps = [];
    for (let i = 0; i < N; i++) {
      const decay = Math.pow(1 - i / N, 0.6);
      const sign = -prevSign; // alternate side but with random magnitude
      prevSign = sign;
      steps.push({
        x: sign * (34 + Math.random() * 66) * decay,
        y: rand(54) * decay,
        r: sign * (4 + Math.random() * 9) * decay,
        config: { duration: 42 + Math.random() * 30 },
      });
    }
    steps.push({ x: 0, y: 0, r: 0, config: { tension: 240, friction: 10 } });
    shakeApi.start({ from: { x: 0, y: 0, r: 0 }, to: steps });
  }, [ready, fadeApi, shakeApi]);
  const [showUserCard, setShowUserCard] = useState(false);
  const [isHeaderActive, setIsHeaderActive] = useState(false);
  // Publish the header bar's real height as --header-bar-h so the fixed
  // create-article button can line up with it exactly (offsetHeight ignores
  // the entrance/shake transforms).
  const headerBarRef = useRef(null);
  useEffect(() => {
    const bar = headerBarRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--header-bar-h', `${bar.offsetHeight}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [imageTimestamp, setImageTimestamp] = useState(Date.now());
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [expandedMobileGroup, setExpandedMobileGroup] = useState(null);
  const [expandedMobileSubGroup, setExpandedMobileSubGroup] = useState(null);
  const searchRef = useRef(null);
  const mobileSearchRef = useRef(null);

  // Configurable top-bar items the current user may see (visibility + role).
  const roleFlags = { isSignedIn: !!currentUser, isEditor, isAdmin, isSuperAdmin };
  // «Proyectos» (the fixed special item) opens the projects page, like any
  // link — it used to open a dropdown of every project.
  const visibleNavItems = (navConfig || [])
    .filter((item) => item.visible !== false && canSeeNavItem(item, roleFlags))
    .map((item) => (item.kind === 'projects' ? { ...item, action: { type: 'section', value: 'projects' } } : item));
  // Run a link item's action (also used for group children); close the mobile menu.
  const handleNavItemSelect = (item) => {
    runNavAction(item.action);
    setIsMobileMenuOpen(false);
  };

  // Reset image load error and update timestamp when user changes
  useEffect(() => {
    setImageLoadError(false);
    setImageTimestamp(Date.now());
  }, [currentUser?.id_user, currentUser?.image_user]);


  // Construct user profile image URL with cache-busting.
  // Google-auth users store a full avatar URL in image_user; local uploads store
  // a filename served by the API. Use the URL as-is when it's already absolute,
  // otherwise it stays broken and the button falls back to the default icon.
  const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
  // The photo they chose (utils/userPhoto.js).
  const userImageUrl = userPhotoUrl(currentUser?.image_user, /^https?:/.test(currentUser?.image_user || '') ? null : imageTimestamp);

  const handleLogoClick = () => {
    navigateToHome();
    setIsMobileMenuOpen(false);
  };

  const handleLoginClick = () => {
    navigateToLogin();
    setIsMobileMenuOpen(false);
  };

  const handleArticlesClick = () => {
    navigateToArticlesList();
    setIsMobileMenuOpen(false);
  };

  const handleUserClick = () => {
    setShowUserCard(true);
    setIsMobileMenuOpen(false);
    // Ensure author profiles are loaded so the card can show the user's bio.
    if (authorProfiles.length === 0) fetchAllProfiles();
  };

  const handleLogout = () => {
    logout();
    navigateToHome();
    setIsMobileMenuOpen(false);
  };

  const handleProjectSelect = (project) => {
    setSelectedProject(project);
    navigateToProjectDetail();
    setIsMobileMenuOpen(false);
  };

  const handleAutorasClick = () => {
    navigateToAuthors();
    setIsMobileMenuOpen(false);
  };

  const handleGaleriaClick = () => {
    // TODO: Navigate to Galería section
    console.log('Galería clicked');
    setIsMobileMenuOpen(false);
  };

  const handleInternacionalClick = () => {
    setFilters({ category: 'internacional', searchTerm: '' });
    navigateToArticlesList();
    setIsMobileMenuOpen(false);
  };

  const handleContactoClick = () => {
    openContactModal();
    setIsMobileMenuOpen(false);
  };

  const handleNewsletterClick = () => {
    openNewsletterModal();
    setIsMobileMenuOpen(false);
  };

  const handleMicroAbiertoClick = () => {
    navigateToOpenMic();
    setIsMobileMenuOpen(false);
  };

  // «Editorial» (EditorialPage) — the menu's button goes through navActions.
  const handleEditorialClick = () => {
    navigateToEditorial();
    setIsMobileMenuOpen(false);
  };

  const handleAdminClick = () => {
    navigateToAdmin();
    setIsMobileMenuOpen(false);
  };

  // On computers the language is chosen at the end of «Más» (the group with
  // id 'more', else the last group); on phones, at the end of the menu.
  // (Until 2026-12-22 it was a pill outside the bar, with «Reportar un
  // error» — which is in «Más» too — under it.)
  const languageGroupId = (visibleNavItems.find((i) => i.kind === 'group' && i.id === 'more')
    || [...visibleNavItems].reverse().find((i) => i.kind === 'group'))?.id;

  const handleLanguageChange = (langCode) => {
    changeLanguage(langCode);
    setIsMobileMenuOpen(false);
  };

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen(!isMobileMenuOpen);
  };

  const handleBackClick = () => {
    navigateBack();
  };

  // Back button that lives inside the header bar (shown on every inner page
  // where the header is visible). Each view has its own notion of "back", so we
  // route to the right one here. Hidden on home (nothing to go back to).
  const showHeaderBack = !showHome;
  const handleHeaderBack = () => {
    if (showProjectDetail) { navigateBackFromProject(); return; }
    if (showWorkshopDetail) { navigateBackFromWorkshop(); return; }
    if (showArticlesList || showTalleres || showProjectsList || showGallery) { navigateToHome(); return; }
    if (showExhibition) { navigateBackFromExhibition(); return; }
    navigateBack();
  };

  const handleDeleteClick = async () => {
    if (!selectedArticle) return;

    if (!confirm(t('article.detail.confirmDelete', { title: selectedArticle.title_article }))) {
      return;
    }

    const result = await deleteArticle(selectedArticle.id_article);
    if (!result.error) {
      showSuccess(t('messages.success.articleDeleted'));
      navigateToHome();
    } else {
      showError(result.error || t('messages.error.deleteArticle'));
    }
  };

  const handleCreateProject = () => {
    navigateToEditor();
    setIsMobileMenuOpen(false);
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (showAuthors) {
      setAuthorSearch(val);
      setShowSearchResults(false);
    } else {
      setShowSearchResults(val.length > 0);
    }
  };

  const handleSearchClear = () => {
    setSearchQuery('');
    setShowSearchResults(false);
    setAuthorSearch('');
  };

  const handleMobileSearchToggle = () => {
    setShowMobileSearch(!showMobileSearch);
    if (showMobileSearch) {
      setSearchQuery('');
      setShowSearchResults(false);
    }
  };

  const handleArticleResultClick = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
    setSearchQuery('');
    setShowSearchResults(false);
    setIsMobileMenuOpen(false);
  };

  const handleAuthorResultClick = (profile) => {
    navigateToAuthorProfile(profile);
    setSearchQuery('');
    setShowSearchResults(false);
    setIsMobileMenuOpen(false);
  };

  // Filter articles based on search query — uses allArticles to search across all sections
  const searchResults = searchQuery.length > 0 ? allArticles.filter(article => {
    const searchLower = searchQuery.toLowerCase();
    return (
      article.title_article?.toLowerCase().includes(searchLower) ||
      article.excerpt_article?.toLowerCase().includes(searchLower) ||
      // …and its version in the language being read
      articleTitle(article, lang)?.toLowerCase().includes(searchLower) ||
      articleExcerpt(article, lang)?.toLowerCase().includes(searchLower) ||
      article.content_article?.toLowerCase().includes(searchLower) ||
      article.author_name?.toLowerCase().includes(searchLower) ||
      [...articleLabels(article), ...articleLabelNames(article, t)].some(label => label.toLowerCase().includes(searchLower))
    );
  }) : [];

  // Resolve an uploaded media path (or absolute URL) to a usable image URL.
  const resolveMediaUrl = (path) => {
    if (!path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    return `${apiBaseUrl}/${path.replace(/^\/+/, '')}`;
  };

  // Projects, most recent first (dropdown shows ~5, the rest scroll inside it).
  const sortedProjects = [...(projects || [])].sort((a, b) => {
    const ta = new Date(a.date_published || a.created_at || 0).getTime();
    const tb = new Date(b.date_published || b.created_at || 0).getTime();
    if (tb !== ta) return tb - ta;
    return (b.id_project || 0) - (a.id_project || 0);
  });

  // Projects matching the search query.
  const projectResults = searchQuery.length > 0 ? sortedProjects.filter(project => {
    const searchLower = searchQuery.toLowerCase();
    return (
      project.title_project?.toLowerCase().includes(searchLower) ||
      project.description_project?.toLowerCase().includes(searchLower) ||
      projectTitle(project, lang)?.toLowerCase().includes(searchLower) ||
      project.type_project?.toLowerCase().includes(searchLower) ||
      project.format_project?.toLowerCase().includes(searchLower)
    );
  }) : [];

  const handleProjectResultClick = (project) => {
    handleProjectSelect(project);
    setSearchQuery('');
    setShowSearchResults(false);
  };

  // Filter authors based on search query (shown in dropdown on non-authors
  // pages, and not when projects match: then only the projects' names).
  const authorResults = !showAuthors && searchQuery.length > 0 && projectResults.length === 0 ? authorProfiles.filter(profile => {
    const searchLower = searchQuery.toLowerCase();
    return (
      profile.display_name?.toLowerCase().includes(searchLower) ||
      profile.bio_text?.toLowerCase().includes(searchLower) ||
      profile.specialty_tags?.some(tag => tag.toLowerCase().includes(searchLower))
    );
  }) : [];

  // Clear author search and article dropdown when switching views
  useEffect(() => {
    if (!showAuthors) {
      setAuthorSearch('');
      setSearchQuery('');
      setShowSearchResults(false);
    }
  }, [showAuthors]);

  // Lazy-load author profiles on first search (so editor names appear in dropdown)
  useEffect(() => {
    if (searchQuery.length > 0 && authorProfiles.length === 0) {
      fetchAllProfiles();
    }
  }, [searchQuery]);

  // Fetch projects on mount
  useEffect(() => {
    fetchProjects();
  }, []);

  // Close search results when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setShowSearchResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // The notifications bell + dropdown. Rendered in two spots (only one visible
  // per breakpoint via CSS): next to the burger on mobile, and inside the
  // desktop nav (between "Más" and the language selector) on desktop.
  // The bell: right after the profile photo, on phones too (it used to sit
  // by the burger there).
  const renderNotifBell = () => currentUser && (
    <div className="notif-wrapper">
      <button
        className="notif-bell-btn"
        onClick={() => { if (showNotifications) markAllSeen(); setShowNotifications(v => !v); }}
        title={t('notifications.title')}
        aria-label={t('notifications.title')}
      >
        <Bell size={20} />
        {notifCount > 0 && <span className="notif-badge">{notifCount > 9 ? '9+' : notifCount}</span>}
      </button>
      <SpringDropdown
        open={showNotifications}
        className="notif-dropdown"
        onMouseLeave={() => { markAllSeen(); setShowNotifications(false); }}
      >
        <div className="notif-dropdown-header">
          <span>{t('notifications.title')}</span>
          {/* They stay until deleted: one by one («×») or all at once. */}
          {notifications.some((n) => n.deletable) && (
            <button
              type="button"
              className="notif-clear-all"
              onClick={() => { if (window.confirm(t('notifications.clearAllConfirm', '¿Borrar todas las notificaciones? Las que esperan tu respuesta se quedan.'))) clearNotifications(); }}
            >
              {t('notifications.clearAll', 'Borrar todas')}
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <div className="notif-empty">{t('notifications.empty')}</div>
        ) : (
          <ul className="notif-list">
            {notifications.map((n) => (
              <li key={n.id} className={`notif-entry${n.actions ? ' notif-entry--actions' : ''}${n.read ? ' is-read' : ''}`}>
                <div className="notif-entry-row">
                  <button
                    className="notif-item"
                    onClick={() => { markAllSeen(); setShowNotifications(false); n.onClick?.(); }}
                  >
                    {!n.read && <span className="notif-unread-dot" aria-hidden="true" />}
                    <span className="notif-item-title">{n.title}</span>
                    <span className="notif-item-message">{n.message}</span>
                  </button>
                  {n.deletable && (
                    <button
                      type="button"
                      className="notif-delete"
                      onClick={(e) => { e.stopPropagation(); dismissNotification(n.id); }}
                      title={t('notifications.delete', 'Borrar')}
                      aria-label={t('notifications.deleteNamed', { title: n.title, defaultValue: 'Borrar «{{title}}»' })}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                {/* Answer right here (e.g. a workshop invitation). */}
                {n.actions && (
                  <div className="notif-item-actions">
                    {n.actions.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        className={`notif-action notif-action--${a.variant || 'secondary'}`}
                        onClick={() => { if (a.closes) { markAllSeen(); setShowNotifications(false); } a.onClick(); }}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SpringDropdown>
    </div>
  );

  return (
    <header className={`header ${showArticleDetail ? 'header-hidden' : ''}`}>
      <animated.div
        ref={headerBarRef}
        className={`header-bar ${isHeaderActive ? 'active' : ''}`}
        onMouseEnter={() => setIsHeaderActive(true)}
        onMouseLeave={() => setIsHeaderActive(false)}
        onClick={() => setIsHeaderActive(true)}
        style={{
          opacity: fade.opacity,
          transform: to([shake.x, shake.y, shake.r], (x, y, r) =>
            Math.abs(x) < 0.1 && Math.abs(y) < 0.1 && Math.abs(r) < 0.1
              ? 'none'
              : `translate3d(${x}px, ${y}px, 0) rotate(${r}deg)`
          ),
        }}
      >
        {/* Logo and User Info in single container */}
        <div className="header-logo-user-container">
          {/* Back button — grouped with the logo so it doesn't disrupt the
              header-bar's space-between layout on inner pages. */}
          {showHeaderBack && (
            <button
              className="header-back-btn"
              onClick={(e) => { e.stopPropagation(); handleHeaderBack(); }}
              title={t('common.buttons.back')}
              aria-label={t('common.buttons.back')}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <div className="header-logo" onClick={handleLogoClick}>
            <AnimatedLogo
              src={
                isHeaderActive
                  ? (resolveLogoUrl(metadata.logo_dark) || '/logoLaRabiaBlack.png')
                  : (resolveLogoUrl(metadata.logo_light) || '/LogoLaRabiaWhite.png')
              }
              alt={metadata.name || 'La Rabia'}
              className="logo-image"
            />
          </div>

          <div className="header-user-section">
            {currentUser ? (
              <button className="user-info-btn" onClick={handleUserClick} title={currentUser.name_user}>
                {userImageUrl && !imageLoadError ? (
                  <SubscriberMark userId={currentUser.id_user}>
                    <img
                      src={userImageUrl}
                      alt={currentUser.name_user}
                      className="user-profile-image"
                      onError={() => setImageLoadError(true)}
                    />
                  </SubscriberMark>
                ) : (
                  <User size={20} />
                )}
              </button>
            ) : (
              <button className="login-btn-header" onClick={handleLoginClick} title={t('common.buttons.login')}>
                <User size={20} />
              </button>
            )}
            {renderNotifBell()}
          </div>
        </div>

        {/* Article Actions - Only visible when viewing an article */}
        {showArticleDetail && canCreateContent && (
          <div className="header-article-actions">
            <button className="article-action-btn create-project-btn" onClick={handleCreateProject} title={t('header.user.createArticle')}>
              <FolderPlus size={20} />
            </button>
          </div>
        )}

        {/* Search Bar - Desktop */}
        <div className="header-search-container desktop-search" ref={searchRef}>
          <div className="search-input-wrapper">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder={t('header.search.placeholder')}
              value={searchQuery}
              onChange={handleSearchChange}
              onFocus={() => searchQuery.length > 0 && setShowSearchResults(true)}
            />
            {searchQuery && (
              <button className="search-clear-btn" onClick={handleSearchClear}>
                <X size={16} />
              </button>
            )}
          </div>
          {showSearchResults && (
            <div className="search-results">
              {authorResults.length === 0 && searchResults.length === 0 && projectResults.length === 0 ? (
                <p className="search-no-results">{t('header.search.noResults', { query: searchQuery })}</p>
              ) : (
                <>
                  {projectResults.length > 0 && (
                    <>
                      <div className="search-results-header">
                        <span className="search-results-count">{t('header.nav.projects', 'Proyectos')}</span>
                      </div>
                      <div className="search-results-list">
                        {projectResults.map((project) => (
                          <button
                            key={`p-${project.id_project}`}
                            className="search-result-item search-result-item--with-thumb"
                            onClick={() => handleProjectResultClick(project)}
                          >
                            <div className="search-result-content">
                              <h4 className="search-result-title">{projectTitle(project, lang)}</h4>
                            </div>
                            {project.cover_image_project && (
                              <img className="search-result-thumb" src={resolveMediaUrl(project.cover_image_project)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            )}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {authorResults.length > 0 && (
                    <>
                      <div className="search-results-header">
                        <span className="search-results-count">{t('header.nav.authors')}</span>
                      </div>
                      <div className="search-results-list">
                        {authorResults.map((profile) => (
                          <button
                            key={profile.id_author_profile}
                            className="search-result-item search-result-author-item"
                            onClick={() => handleAuthorResultClick(profile)}
                          >
                            <AuthorResultAvatar profile={profile} />
                            <div className="search-result-content">
                              <h4 className="search-result-title">{profile.display_name}</h4>
                              {profile.specialty_tags?.length > 0 && (
                                <span className="search-result-category">{profile.specialty_tags.slice(0, 2).join(', ')}</span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {searchResults.length > 0 && (
                    <>
                      <div className="search-results-header">
                        <span className="search-results-count">
                          {authorResults.length > 0 ? t('header.nav.articles') : t('header.search.resultCount', { count: searchResults.length })}
                        </span>
                      </div>
                      <div className="search-results-list">
                        {searchResults.map((article) => (
                          <button
                            key={article.id_article}
                            className="search-result-item search-result-item--with-thumb"
                            onClick={() => handleArticleResultClick(article)}
                          >
                            <div className="search-result-content">
                              <h4 className="search-result-title">{articleTitle(article, lang)}</h4>
                              {articleLabels(article).length > 0 && (
                                <span className="search-result-category">{articleLabelNames(article, t).join(', ')}</span>
                              )}
                              {article.excerpt_article && (
                                <p className="search-result-excerpt">
                                  {articleExcerpt(article, lang).substring(0, 100)}
                                  {articleExcerpt(article, lang).length > 100 ? '...' : ''}
                                </p>
                              )}
                              {(article.authors?.length > 0 || article.author_name) && (
                                <span className="search-result-author">
                                  {t('article.detail.by')} {article.authors?.length > 0
                                    ? article.authors.map(a => a.name_user).join(', ')
                                    : article.author_name}
                                </span>
                              )}
                            </div>
                            {article.cover_image_article && (
                              <img className="search-result-thumb" src={resolveMediaUrl(article.cover_image_article)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            )}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Desktop Navigation */}
        <nav className="header-nav desktop-nav">
          {visibleNavItems.map((item) => {
            if (item.kind === 'group') {
              return (
                <NavGroupDropdown
                  key={item.id}
                  item={item}
                  lang={currentLanguage}
                  roles={roleFlags}
                  onSelect={handleNavItemSelect}
                  footer={item.id === languageGroupId ? (close) => (
                    <div className="more-dropdown-lang" role="group" aria-label={t('header.language', 'Idioma')}>
                      <span className="more-dropdown-lang__label">{t('header.language', 'Idioma')}</span>
                      <div className="more-dropdown-lang__options">
                        {LANGUAGES.map((l) => (
                          <button
                            key={l.code}
                            type="button"
                            className={`more-dropdown-lang__option ${currentLanguage === l.code ? 'is-active' : ''}`}
                            aria-pressed={currentLanguage === l.code}
                            title={l.label}
                            onClick={() => { handleLanguageChange(l.code); close(); }}
                          >
                            {l.code.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                />
              );
            }
            // A button with a second text (Talleres ↔ Concursos) alternates them.
            const label = navLabel(item, currentLanguage);
            const cycle = navCycleLabel(item, currentLanguage);
            return (
              <button key={item.id} className="nav-link" onClick={() => handleNavItemSelect(item)} aria-label={cycle ? `${label} / ${cycle}` : undefined}>
                {cycle ? <CycleText texts={[label, cycle]} /> : <RollText text={label} />}
              </button>
            );
          })}

          {isSuperAdmin && (
            <button className="nav-link nav-link--admin" onClick={handleAdminClick} title={t('header.admin.title', 'Administración')}>
              <RollText text={t('header.admin.label', 'Admin')} />
              {totalAttention > 0 && (
                <span className="admin-pending-badge" title={t('header.admin.pending', { count: totalAttention, defaultValue: '{{count}} pendientes de revisión' })}>
                  {totalAttention}
                </span>
              )}
            </button>
          )}

          {/* Publish (editors and up) — where the language picker was; that
              one is now outside the bar (FloatingLanguage, App.jsx). */}
          {canCreateContent && (
            <button
              type="button"
              className="nav-publish-btn"
              onClick={navigateToEditor}
              title={t('header.user.createArticle')}
            >
              <Edit size={17} aria-hidden="true" />
              <RollText text={t('floatingEditor.label', 'Publica')} />
            </button>
          )}

        </nav>

        {/* Mobile Navigation: publish (editors and up), then the burger. */}
        <div className="mobile-nav">
          {canCreateContent && (
            <button
              type="button"
              className="mobile-publish-btn"
              onClick={() => { setIsMobileMenuOpen(false); navigateToEditor(); }}
              title={t('header.user.createArticle')}
              aria-label={t('floatingEditor.label', 'Publica')}
            >
              <Edit size={20} aria-hidden="true" />
            </button>
          )}
          <button
            className={`burger-menu-btn ${isMobileMenuOpen ? 'is-open' : ''}`}
            onClick={toggleMobileMenu}
            aria-label={t('header.menu', 'Menú')}
            aria-expanded={isMobileMenuOpen}
          >
            <span className="burger-box">
              <span className="burger-line"></span>
              <span className="burger-line"></span>
              <span className="burger-line"></span>
            </span>
          </button>
        </div>
      </animated.div>

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <div className={`mobile-menu-overlay ${isHeaderActive ? 'active' : ''}`}>
          <nav className="mobile-menu-content">
            {/* User (image left + name) at the very top */}
            {currentUser ? (
              <div className="mobile-user-header">
                <button className="mobile-user-header-main" onClick={handleUserClick}>
                  {userImageUrl ? (
                    <img src={userImageUrl} alt={currentUser.name_user} className="mobile-user-header-img" />
                  ) : (
                    <span className="mobile-user-header-img mobile-user-header-img--fallback"><User size={20} /></span>
                  )}
                  <span className="mobile-user-header-name">{currentUser.name_user}</span>
                </button>
                <button className="mobile-user-logout" onClick={handleLogout} title={t('common.buttons.logout')} aria-label={t('common.buttons.logout')}>
                  <LogOut size={20} />
                </button>
              </div>
            ) : (
              <button className="mobile-nav-link login" onClick={handleLoginClick}>
                <User size={18} />
                <span>{t('common.buttons.login')}</span>
              </button>
            )}

            {/* Mobile Search — always visible, no toggle needed */}
            <div className="mobile-search-container" ref={mobileSearchRef}>
                <div className="mobile-search-input-wrapper">
                  <Search size={16} className="mobile-search-icon" />
                  <input
                    type="text"
                    className="mobile-search-input"
                    placeholder={t('header.search.placeholder')}
                    value={searchQuery}
                    onChange={handleSearchChange}
                  />
                  {searchQuery && (
                    <button className="mobile-search-clear-btn" onClick={handleSearchClear}>
                      <X size={16} />
                    </button>
                  )}
                </div>

                {searchQuery.length > 0 && (
                  <div className="mobile-search-results">
                    {searchResults.length > 0 || projectResults.length > 0 ? (
                      <>
                        {projectResults.length > 0 && (
                          <>
                            <div className="mobile-search-results-header">
                              <span className="mobile-search-results-count">{t('header.nav.projects', 'Proyectos')}</span>
                            </div>
                            <div className="mobile-search-results-list">
                              {projectResults.map((project) => (
                                <button
                                  key={`p-${project.id_project}`}
                                  className="mobile-search-result-item mobile-search-result-item--with-thumb"
                                  onClick={() => handleProjectResultClick(project)}
                                >
                                  <div className="mobile-search-result-text">
                                    <h4 className="mobile-search-result-title">{projectTitle(project, lang)}</h4>
                                  </div>
                                  {project.cover_image_project && (
                                    <img className="search-result-thumb" src={resolveMediaUrl(project.cover_image_project)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                                  )}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                        {searchResults.length > 0 && (
                          <>
                            <div className="mobile-search-results-header">
                              <span className="mobile-search-results-count">
                                {t('header.search.resultCount', { count: searchResults.length })}
                              </span>
                            </div>
                            <div className="mobile-search-results-list">
                              {searchResults.map((article) => (
                                <button
                                  key={article.id_article}
                                  className="mobile-search-result-item mobile-search-result-item--with-thumb"
                                  onClick={() => handleArticleResultClick(article)}
                                >
                                  <div className="mobile-search-result-text">
                                    <h4 className="mobile-search-result-title">{articleTitle(article, lang)}</h4>
                                    {articleLabels(article).length > 0 && (
                                      <span className="mobile-search-result-category">{articleLabelNames(article, t).join(', ')}</span>
                                    )}
                                    {(article.authors?.length > 0 || article.author_name) && (
                                      <span className="mobile-search-result-author">
                                        {t('article.detail.by')} {article.authors?.length > 0
                                          ? article.authors.map(a => a.name_user).join(', ')
                                          : article.author_name}
                                      </span>
                                    )}
                                  </div>
                                  {article.cover_image_article && (
                                    <img className="search-result-thumb" src={resolveMediaUrl(article.cover_image_article)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                                  )}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </>
                    ) : (
                      <p className="mobile-search-no-results">{t('header.search.noResults', { query: searchQuery })}</p>
                    )}
                  </div>
                )}
              </div>

            {visibleNavItems.map((item) => {
              if (item.kind === 'group') {
                const groupChildren = (item.children || []).filter(
                  (c) => c.visible !== false && canSeeNavItem(c, roleFlags)
                );
                if (groupChildren.length === 0) return null;
                const open = expandedMobileGroup === item.id;
                return (
                  <div className="mobile-more-section" key={item.id}>
                    <button className="mobile-nav-link" onClick={() => setExpandedMobileGroup(open ? null : item.id)}>
                      <span>{navLabel(item, currentLanguage)}</span>
                      <ChevronDown size={14} className={`chevron-icon ${open ? 'rotated' : ''}`} />
                    </button>
                    {open && (
                      <div className="mobile-more-list">
                        {groupChildren.map((child) => {
                          if (child.kind === 'group') {
                            const subChildren = (child.children || []).filter(
                              (c) => c.visible !== false && canSeeNavItem(c, roleFlags)
                            );
                            if (subChildren.length === 0) return null;
                            const subOpen = expandedMobileSubGroup === child.id;
                            return (
                              <div className="mobile-subgroup" key={child.id}>
                                <button
                                  className="mobile-project-item mobile-subgroup-btn"
                                  onClick={() => setExpandedMobileSubGroup(subOpen ? null : child.id)}
                                >
                                  <span>{navLabel(child, currentLanguage)}</span>
                                  <ChevronDown size={13} className={`chevron-icon ${subOpen ? 'rotated' : ''}`} />
                                </button>
                                {subOpen && (
                                  <div className="mobile-subgroup-list">
                                    {subChildren.map((sub) => (
                                      <button
                                        key={sub.id}
                                        className="mobile-project-item mobile-subgroup-item"
                                        onClick={() => handleNavItemSelect(sub)}
                                      >
                                        {navLabel(sub, currentLanguage)}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          }
                          return (
                            <button
                              key={child.id}
                              className="mobile-project-item"
                              onClick={() => handleNavItemSelect(child)}
                            >
                              {navLabel(child, currentLanguage)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={item.id}
                  className="mobile-nav-link"
                  onClick={() => handleNavItemSelect(item)}
                  aria-label={navCycleLabel(item, currentLanguage) ? `${navLabel(item, currentLanguage)} / ${navCycleLabel(item, currentLanguage)}` : undefined}
                >
                  {navCycleLabel(item, currentLanguage)
                    ? <CycleText texts={[navLabel(item, currentLanguage), navCycleLabel(item, currentLanguage)]} />
                    : <span>{navLabel(item, currentLanguage)}</span>}
                </button>
              );
            })}

            {currentUser && isSuperAdmin && (
              <button className="mobile-nav-link" onClick={handleAdminClick}>
                <Shield size={18} />
                <span>{t('header.admin.label', 'Admin')}</span>
                {totalAttention > 0 && (
                  <span className="admin-pending-badge">{totalAttention}</span>
                )}
              </button>
            )}

            {/* Language: single 3-option toggle on one line — at the very bottom */}
            <div className="mobile-lang-toggle" role="group" aria-label={t('header.language', 'Idioma')}>
              {LANGUAGES.map(lang => (
                <button
                  key={lang.code}
                  className={`mobile-lang-option ${currentLanguage === lang.code ? 'active' : ''}`}
                  onClick={() => handleLanguageChange(lang.code)}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </nav>
        </div>
      )}

      {/* User Profile Card */}
      {showUserCard && currentUser && (
        <UserInfoCard
          user={currentUser}
          bioText={authorProfiles.find(p => p.user_id === currentUser.id_user)?.bio_text}
          onClose={() => setShowUserCard(false)}
          isOwner={true}
          onLogout={handleLogout}
        />
      )}

      {/* Contact Modal */}
      {showContactModal && (
        <ContactModal onClose={closeContactModal} />
      )}

      {/* «Reportar un error» (signed in): from the menu or the pill under the
          language picker. */}
      {showReportModal && currentUser && (
        <ReportProblemModal onClose={closeReportModal} />
      )}

      {/* Newsletter Modal */}
      {/* Admins only — the menu item is admin-gated; re-check here too. */}
      {showRecommendationsModal && (isAdmin || isSuperAdmin) && (
        <RecommendationsModal onClose={closeRecommendationsModal} />
      )}
      {showNewsletterModal && (
        <NewsletterModal onClose={closeNewsletterModal} />
      )}
    </header>
  );
}

export default Header;
