// magazine-front/src/components/magazine/HomePage.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useSpring, animated } from '@react-spring/web';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { ChevronLeft, ChevronRight, Calendar, Share2, FileText, Image as ImageIcon, Music, Video } from 'lucide-react';
import SectionPreviews from './SectionPreviews';
import ScrollHint from '../common/ScrollHint';
import RollText from '../common/RollText';
import SubscriberMark from '../common/SubscriberMark';
import { categoryLabel } from '../../utils/articleFilters';
import { inSection, sameKey } from '../../utils/sections';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { localDate } from '../../utils/locale';
import { articleTitle, articleSubtitle, articleExcerpt, articleProjectTitle } from '../../utils/contentLang';
import { isExhibitionSlide, heroKey, heroImageUrl, shortStatement } from '../../utils/heroItems';
import { exhibitionTitle, exhibitionStatement, exhibitionLink } from '../gallery/galleryUtils';
import './HomePage.css';
import { useAuthorPhoto } from '../../app_context/AuthorContext';

function AuthorAvatar({ author, getUrl }) {
  const [imgError, setImgError] = useState(false);
  const url = getUrl(author);

  const avatar = (!url || imgError) ? (
    <span className="hero-author-avatar hero-author-avatar--fallback">
      {author.name_user?.charAt(0)?.toUpperCase() || '?'}
    </span>
  ) : (
    <img
      src={url}
      alt={author.name_user}
      className="hero-author-avatar"
      onError={() => setImgError(true)}
    />
  );
  return <SubscriberMark userId={author.id_user}>{avatar}</SubscriberMark>;
}

// Play the hero staggered entrance only once per page load; afterwards the
// hero content is simply there.
let heroEntrancePlayed = false;

// The scroll-hint overlay: only the very first time the home page loads in
// this browser (user, 2026-12-19 — it came back after visiting a section).
// Remembered in localStorage (and here, if storage is blocked), and marked as
// soon as it's due — leaving the home page before it appears counts too.
const SCROLL_HINT_KEY = 'larabia_scroll_hint_seen';
let scrollOverlayShown = (() => {
  try { return localStorage.getItem(SCROLL_HINT_KEY) === '1'; } catch { return false; }
})();
const markScrollOverlayShown = () => {
  scrollOverlayShown = true;
  try { localStorage.setItem(SCROLL_HINT_KEY, '1'); } catch { /* storage blocked: this page load only */ }
};

// Sections whose name also goes on the story's image, next to its category.
const HERO_SECTIONS = ['internacional'];

function HomePage({ ready = true }) {
  const { t, i18n } = useTranslation();
  const { featuredArticles, setSelectedArticle, fetchArticleById, projects, fetchProjects } = useMagazine();
  const { navigateToArticle, navigateToExhibition, openAuthorCard, showSuccess } = useUI();
  const sectionCatalog = useSectionCatalog();

  const handleShare = (e, article) => {
    e.stopPropagation();
    const url = isExhibitionSlide(article)
      ? exhibitionLink(article.id_exhibition)
      : `${window.location.origin}?article=${article.id_article}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showSuccess(t('hero.linkCopied', '¡Enlace copiado!')))
        .catch(() => {});
    }
  };

  // Projects hold the format (chosen in the editor) that drives the media-type
  // icons next to the hero date; fetch them once so we can map project_id.
  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  // Media icons next to the date: a base set from the project's format, plus
  // whatever the story actually contains (a comic with audio panels or an
  // embedded video also gets those icons). `media` comes from the API.
  const getFormatMedia = (format, media = {}) => {
    const f = (format || '').toLowerCase();
    let set;
    if (f === 'podcast') set = ['audio'];
    else if (f === 'video') set = ['video'];
    else if (f === 'multimedia') set = ['text', 'image', 'audio'];
    else if (f) set = ['text', 'image'];
    else set = [...(media.has_text ? ['text'] : []), ...(media.has_images ? ['image'] : [])];
    if (media.has_audio && !set.includes('audio')) set.push('audio');
    if (media.has_video && !set.includes('video')) set.push('video');
    return set;
  };
  // Staggered fade-up of the hero content (project label → title → description/
  // date/authors), in sync with the create-button slide-in.
  // The cover image fades in slowly starting as soon as the hero is visible; the
  // fade finishes around when the description text slides up.
  const [heroBgIn, setHeroBgIn] = useState(false);
  useEffect(() => {
    if (ready) setHeroBgIn(true);
  }, [ready]);

  // Parallax: the hero cover drifts slower than the page as the user scrolls
  // down (wheel/keyboard/touch), so the section previews slide up over it.
  const [parallaxY, setParallaxY] = useState(0);
  useEffect(() => {
    let raf = 0;
    const readScroll = () =>
      (document.scrollingElement && document.scrollingElement.scrollTop) ||
      document.documentElement.scrollTop ||
      document.body.scrollTop ||
      window.scrollY ||
      0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setParallaxY(readScroll());
      });
    };
    // The page scrolls on <body> here (overflow-x:hidden makes body the
    // scroller), and that scroll event doesn't reach window — so listen broadly.
    const targets = [window, document, document.body, document.documentElement];
    targets.forEach((t) => t.addEventListener('scroll', onScroll, { passive: true }));
    return () => {
      targets.forEach((t) => t.removeEventListener('scroll', onScroll));
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const [heroIn, setHeroIn] = useState(heroEntrancePlayed);
  useEffect(() => {
    if (!ready || heroEntrancePlayed) return;
    const timer = setTimeout(() => {
      heroEntrancePlayed = true;
      setHeroIn(true);
    }, 850);
    return () => clearTimeout(timer);
  }, [ready]);

  // Scroll-hint overlay: after the whole entrance sequence, show a centered
  // scroll message over a darkened, blurred backdrop. Auto-hides and is
  // dismissed by any scroll intent. Once, the first time (see above).
  const [scrollOverlay, setScrollOverlay] = useState(false);
  const [overlayClosing, setOverlayClosing] = useState(false);
  // Play the reverse (fade + slide down) exit, then unmount.
  const hideOverlay = useCallback(() => {
    setOverlayClosing(true);
    setTimeout(() => {
      setScrollOverlay(false);
      setOverlayClosing(false);
    }, 320);
  }, []);
  useEffect(() => {
    if (!heroIn || scrollOverlayShown) return;
    markScrollOverlayShown();
    let hideT;
    const showT = setTimeout(() => {
      setScrollOverlay(true);
      const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
      // On screen 2.5 s on a computer, 3 s on a phone.
      hideT = setTimeout(hideOverlay, isDesktop ? 2500 : 3000);
    }, 1500);
    const dismiss = () => { clearTimeout(hideT); hideOverlay(); };
    window.addEventListener('wheel', dismiss, { passive: true });
    window.addEventListener('touchmove', dismiss, { passive: true });
    window.addEventListener('scroll', dismiss, { passive: true });
    return () => {
      clearTimeout(showT);
      clearTimeout(hideT);
      window.removeEventListener('wheel', dismiss);
      window.removeEventListener('touchmove', dismiss);
      window.removeEventListener('scroll', dismiss);
    };
  }, [heroIn]);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [brokenImages, setBrokenImages] = useState({});
  // Touch swipe support for the hero (it advances by state, not native scroll,
  // so it needs explicit touch handling to pan sideways with a finger). The
  // slide tracks the finger via a react-spring x offset so the content feels
  // like it's being dragged; on release it either advances (new slide slides in
  // from the swipe direction) or snaps back.
  const touchStartX = useRef(null);
  const touchDeltaX = useRef(0);
  const didDrag = useRef(false);
  const [{ x }, springApi] = useSpring(() => ({ x: 0, config: { tension: 300, friction: 32 } }));
  // Opacity spring for cross-fading between featured stories (arrows + auto).
  const [{ op }, opApi] = useSpring(() => ({ op: 1 }));
  const transitioning = useRef(false);
  // While the slide fades out, the title band fades + drifts upward (the story
  // is about to be replaced); once swapped, the new title rises back in.
  const [titleLeaving, setTitleLeaving] = useState(false);

  const slideCount = featuredArticles?.length || 0;

  // Raw change (used by the touch swipe, which has its own slide animation).
  const advanceRaw = (dir) => {
    if (slideCount > 0) setCurrentSlide((prev) => (prev + dir + slideCount) % slideCount);
  };

  // Fade-out of the current story (title drifting up), swap, fade-in of the next.
  const fadeTo = (getIndex) => {
    if (slideCount <= 1 || transitioning.current) return;
    transitioning.current = true;
    setTitleLeaving(true);
    opApi.start({
      op: 0,
      config: { duration: 320 },
      onRest: () => {
        setCurrentSlide(getIndex);
        setTitleLeaving(false);
        opApi.start({
          op: 1,
          config: { duration: 220 },
          onRest: () => { transitioning.current = false; },
        });
      },
    });
  };

  // Desktop: vertically center the arrows on the project image beside the text.
  // offsetTop is used (not getBoundingClientRect) so entrance/slide transforms
  // don't skew the measurement. Mobile keeps the CSS position.
  const sliderRef = useRef(null);
  const [arrowTop, setArrowTop] = useState(null);
  useEffect(() => {
    const slider = sliderRef.current;
    if (!slider) return undefined;
    const measure = () => {
      if (!window.matchMedia('(min-width: 768px)').matches) { setArrowTop(null); return; }
      const img = slider.querySelector('.hero-desc-image');
      if (!img || !img.offsetHeight) { setArrowTop(null); return; }
      let y = 0;
      let el = img;
      while (el && el !== slider) { y += el.offsetTop; el = el.offsetParent; }
      if (el !== slider) { setArrowTop(null); return; }
      setArrowTop(Math.round(y + img.offsetHeight / 2));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    const content = slider.querySelector('.hero-content');
    if (ro) { ro.observe(slider); if (content) ro.observe(content); }
    window.addEventListener('resize', measure);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [currentSlide, featuredArticles]);

  const nextSlide = () => fadeTo((prev) => (prev + 1) % slideCount);
  const prevSlide = () => fadeTo((prev) => (prev - 1 + slideCount) % slideCount);
  const goToSlide = (index) => fadeTo(() => index);

  // Auto-advance slides (with the same cross-fade).
  useEffect(() => {
    if (!featuredArticles || featuredArticles.length <= 1) return;
    const interval = setInterval(() => {
      fadeTo((prev) => (prev + 1) % featuredArticles.length);
    }, 14000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [featuredArticles]);

  // Left/right arrow keys move the hero slider (unless the user is typing).
  useEffect(() => {
    const count = featuredArticles?.length || 0;
    if (count <= 1) return;
    const handleKey = (e) => {
      const tag = e.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
      if (typing) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        fadeTo((prev) => (prev + 1) % count);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        fadeTo((prev) => (prev - 1 + count) % count);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [featuredArticles]);

  // Swipe to change slides on touch devices — the slide follows the finger.
  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
    didDrag.current = false;
    springApi.stop();
  };
  const handleTouchMove = (e) => {
    if (touchStartX.current == null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    touchDeltaX.current = dx;
    if (Math.abs(dx) > 6) didDrag.current = true;
    springApi.start({ x: dx, immediate: true }); // track the finger 1:1
  };
  const handleTouchEnd = () => {
    const dx = touchDeltaX.current;
    touchStartX.current = null;
    touchDeltaX.current = 0;
    const width = window.innerWidth || 400;
    const multiple = featuredArticles && featuredArticles.length > 1;
    if (multiple && Math.abs(dx) > 50) {
      const dir = dx < 0 ? 1 : -1; // swipe left → next, right → prev
      // The new slide enters from the side the finger came from (raw change, the
      // x spring provides the slide animation here — no cross-fade on swipe).
      advanceRaw(dir);
      springApi.set({ x: dir * width });
      springApi.start({ x: 0 });
    } else {
      springApi.start({ x: 0 }); // snap back
    }
  };

  const handleArticleClick = async (article) => {
    // A Galería exhibition in the hero opens its exhibition.
    if (isExhibitionSlide(article)) {
      navigateToExhibition(article.id_exhibition);
      return;
    }
    // Load the full, canonical article by id (same path as an article card /
    // deep link) so the detail always has the complete data — the featured
    // object alone was leaving the description empty in the detail view.
    setSelectedArticle(article); // instant paint with what we have
    if (article?.id_article && fetchArticleById) {
      await fetchArticleById(article.id_article);
    }
    navigateToArticle();
  };

  // API dates are UTC without a zone («2026-12-18 23:15:25»): localDate reads
  // them as such (new Date() took them as local time — a day off near midnight).
  const formatDate = (dateString) => {
    if (!dateString) return '';
    return localDate(dateString, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  // Their author profile's photo first (as in «Autoras/es»), else the account image.
  const getAuthorImageUrl = useAuthorPhoto();

  // A story's cover or an exhibition's first illustration (utils/heroItems.js).
  const getCoverImageUrl = (item) => heroImageUrl(item) || '/logoFondoNegro.jpg';

  const currentArticle = featuredArticles?.[currentSlide];
  // A Galería exhibition (Admin › Portada mixes them with the stories).
  const isExhibition = isExhibitionSlide(currentArticle);
  const slideKey = currentArticle ? heroKey(currentArticle) : null;
  // The story's category, translated when it's one of the known ones
  // ("general" isn't shown)…
  const category = isExhibition ? null : currentArticle?.category_article;
  const heroCategory = category && category.toLowerCase() !== 'general' && !HERO_SECTIONS.some((key) => sameKey(key, category))
    ? categoryLabel(category, t)
    : null;
  // …and the sections of HERO_SECTIONS it's in (older stories: as their
  // category), named as in the header menu.
  const heroSections = currentArticle && !isExhibition
    ? HERO_SECTIONS
      .filter((key) => inSection(currentArticle, key))
      .map((key) => sectionCatalog.find((s) => sameKey(s.key, key))?.label || categoryLabel(key, t))
    : [];
  // Title, excerpt and project in the language chosen in the header (or the
  // original when there's no version in it — utils/contentLang.js).
  const lang = i18n.language;
  // An exhibition: its title (the artist's name when it has none), its text
  // shortened, a «Galería» badge on the image and its artist.
  const slideTitle = isExhibition ? exhibitionTitle(currentArticle) : (currentArticle ? articleTitle(currentArticle, lang) : '');
  const slideExcerpt = isExhibition ? shortStatement(exhibitionStatement(currentArticle)) : (currentArticle?.excerpt_article ? articleExcerpt(currentArticle, lang) : '');
  const slideBadges = isExhibition
    ? [t('gallery.title', 'Galería')]
    : [...(heroCategory ? [heroCategory] : []), ...heroSections];
  const slidePeople = isExhibition
    ? (currentArticle.artist ? [currentArticle.artist] : [])
    : (currentArticle?.authors || []);

  return (
    <div className="home-page">
      {/* Hero Section with Featured Articles Slider */}
      <section className="hero-section">
        {currentArticle ? (
          <div
            ref={sliderRef}
            className={`hero-slider hero-anim ${heroIn ? 'hero-in' : ''}`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            <animated.div
              className={`hero-slide ${heroBgIn ? 'bg-in' : ''}`}
              style={{
                opacity: op,
                transform: x.to((v) => `translate3d(${v}px, 0, 0)`),
              }}
              onClick={() => { if (didDrag.current) { didDrag.current = false; return; } handleArticleClick(currentArticle); }}
            >
              {/* Cover image on its own layer so it can fade in slowly + parallax. */}
              <div
                className="hero-slide__bg"
                style={{
                  backgroundImage: `url(${brokenImages[slideKey] ? '/logoFondoNegro.jpg' : getCoverImageUrl(currentArticle)})`,
                  transform: `translate3d(0, ${parallaxY * 0.4}px, 0)`,
                }}
              />
              {/* Hidden img to detect broken cover images and fall back to logo */}
              <img
                src={getCoverImageUrl(currentArticle)}
                alt=""
                style={{ display: 'none' }}
                onError={() => setBrokenImages(prev => ({ ...prev, [slideKey]: true }))}
              />
              <div className={`hero-content hero-anim ${heroIn ? 'hero-in' : ''}`}>
                <div className={`hero-headline ${titleLeaving ? 'is-leaving' : ''}`}>
                  {!isExhibition && currentArticle.project_title && (
                    <span className="hero-project-label">
                      {t('article.projectLabel', { title: articleProjectTitle(currentArticle, lang), defaultValue: 'Proyecto: {{title}}' })}
                    </span>
                  )}
                  <h1 className="hero-title">{slideTitle}</h1>
                  {!isExhibition && articleSubtitle(currentArticle, lang) && (
                    <p className="hero-subtitle">{articleSubtitle(currentArticle, lang)}</p>
                  )}
                </div>
                {/* An exhibition: when it was published (like a story's date)
                    and how many obras it has. */}
                {isExhibition && (
                  <span className="hero-date">
                    {currentArticle.published_at && (
                      <>
                        <Calendar size={18} />
                        {formatDate(currentArticle.published_at)}
                      </>
                    )}
                    <span className="hero-format hero-format--count">
                      <ImageIcon size={19} />
                      {t('gallery.worksCount', { count: currentArticle.pieces_count })}
                    </span>
                  </span>
                )}
                {!isExhibition && currentArticle.date_published && (
                  <span className="hero-date">
                    <Calendar size={18} />
                    {formatDate(currentArticle.date_published)}
                    {(() => {
                      const proj = (projects || []).find((p) => String(p.id_project) === String(currentArticle.project_id));
                      const format = currentArticle.project_format || proj?.format_project || '';
                      const media = getFormatMedia(format, currentArticle.media || {});
                      if (media.length === 0) return null;
                      return (
                        <span className="hero-format" title={format || undefined}>
                          {media.includes('text') && <FileText size={19} />}
                          {media.includes('image') && <ImageIcon size={19} />}
                          {media.includes('audio') && <Music size={19} />}
                          {media.includes('video') && <Video size={19} />}
                        </span>
                      );
                    })()}
                  </span>
                )}
                <div className="hero-desc-row">
                  {slideExcerpt && (
                    <p className="hero-excerpt">{slideExcerpt}</p>
                  )}
                  <div className="hero-media">
                    {/* The story's image, with its category (and Internacional)
                        on top, like the badges of the article cards — or the
                        exhibition's first illustration, with «Galería». */}
                    <div className="hero-desc-figure">
                      <div
                        className="hero-desc-image"
                        style={{ backgroundImage: `url(${brokenImages[slideKey] ? '/logoFondoNegro.jpg' : getCoverImageUrl(currentArticle)})` }}
                        role="img"
                        aria-label={slideTitle}
                      />
                      {slideBadges.length > 0 && (
                        <div className="hero-badges">
                          {slideBadges.map((label) => <span key={label} className="hero-category">{label}</span>)}
                        </div>
                      )}
                    </div>
                    <div className="hero-actions">
                      <button
                        type="button"
                        className="hero-share-btn"
                        onClick={(e) => handleShare(e, currentArticle)}
                        title={t('hero.share', 'Compartir')}
                      >
                        <Share2 size={18} />
                        <RollText text={t('hero.share', 'Compartir')} />
                      </button>
                      <button
                        type="button"
                        className="hero-enter-btn"
                        onClick={(e) => { e.stopPropagation(); handleArticleClick(currentArticle); }}
                      >
                        <RollText text={t('hero.enter', 'Entrar')} />
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>
                  {/* Authors: inside the row so on desktop they share a grid row
                      with the Share/Entrar buttons (horizontally aligned). */}
                  <div className="hero-meta">
                    {(slidePeople.length > 0 || (!isExhibition && currentArticle.author_name)) && (
                      <span className="hero-authors-label">
                        {isExhibition ? t('hero.artist', 'Artista') : t('project.collaborators')}
                      </span>
                    )}
                    <div className="hero-meta-row">
                      {(slidePeople.length > 0 || (!isExhibition && currentArticle.author_name)) && (
                        <span className="meta-item hero-authors">
                          {slidePeople.length > 0
                            ? slidePeople.map((author) => (
                                <span
                                  key={author.id_user}
                                  className="hero-author hero-author--clickable"
                                  onClick={(e) => { e.stopPropagation(); openAuthorCard(author); }}
                                  role="button"
                                  tabIndex={0}
                                >
                                  <AuthorAvatar author={author} getUrl={getAuthorImageUrl} />
                                  <span className="hero-author-name">{author.name_user}</span>
                                </span>
                              ))
                            : <span className="hero-author-name">{currentArticle.author_name}</span>
                          }
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </animated.div>

            {/* Navigation Arrows */}
            {featuredArticles && featuredArticles.length > 1 && (
              <>
                <button
                  className="hero-nav prev"
                  style={arrowTop != null ? { top: `${arrowTop}px` } : undefined}
                  onClick={(e) => { e.stopPropagation(); prevSlide(); }}
                >
                  <ChevronLeft size={32} />
                </button>
                <button
                  className="hero-nav next"
                  style={arrowTop != null ? { top: `${arrowTop}px` } : undefined}
                  onClick={(e) => { e.stopPropagation(); nextSlide(); }}
                >
                  <ChevronRight size={32} />
                </button>

                {/* Slide Indicators */}
                <div className="hero-indicators">
                  {featuredArticles.map((_, index) => (
                    <button
                      key={index}
                      className={`indicator ${index === currentSlide ? 'active' : ''}`}
                      onClick={(e) => { e.stopPropagation(); goToSlide(index); }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="hero-slide hero-default">
            <div className="hero-content">
              <img
                src="/LogoLaRabiaWhite.png"
                alt="La Rabia"
                className="hero-logo"
              />
            </div>
          </div>
        )}

      </section>

      {/* Section previews: full-width slideshows per header-bar button */}
      <SectionPreviews />

      {/* Scroll-hint overlay: centered message over a darkened, blurred backdrop,
          shown once after the entrance sequence. */}
      {scrollOverlay && createPortal(
        <div className={`scroll-hint-overlay ${overlayClosing ? 'is-closing' : ''}`} onClick={hideOverlay}>
          <ScrollHint dual visible label={t('hero.scrollHintMobile')} labelDesktop={t('hero.scrollHintDesktop')} />
        </div>,
        document.body
      )}
    </div>
  );
}

export default HomePage;
