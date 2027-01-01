// magazine-front/src/components/magazine/ArticlesList.jsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMagazine } from '../../app_context/MagazineContext';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useAuthorPhoto } from '../../app_context/AuthorContext';
import { Calendar, User, ArrowLeft, ChevronLeft, ChevronRight, LayoutGrid, GalleryHorizontal, Library, Search, X } from 'lucide-react';
import ArticleEngagementBar from './ArticleEngagementBar';
import { useDragScroll } from '../../hooks/useDragScroll';
import useKeptPart from '../../hooks/useKeptPart';
import ArticleFilters from '../common/ArticleFilters';
import SubscriberMark from '../common/SubscriberMark';
import { EMPTY_ARTICLE_FILTERS, applyArticleFilters, countActiveFilters, articleLabels, articleLabelNames } from '../../utils/articleFilters';
import { inSection, sectionLabel } from '../../utils/sections';
import { partAtLoad } from '../../utils/viewMemory';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import SectionProjects from './SectionProjects';
import PodcastLine from '../podcast/PodcastLine';
import { articleTitle, articleSubtitle, articleExcerpt, articleProjectTitle } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import './ArticlesList.css';
import './ArticlesCarousel.css';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';

const ARTICLES_PER_PAGE = 9;

const normalize = (s) => s?.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') ?? '';

function AuthorAvatar({ author }) {
  const [imgError, setImgError] = useState(false);
  // Their author profile's photo first (as in «Autoras/es»), else the account image.
  const url = useAuthorPhoto()(author);
  const avatar = (!url || imgError) ? (
    <span className="list-author-avatar list-author-avatar--fallback">
      {author.name_user?.charAt(0)?.toUpperCase() || '?'}
    </span>
  ) : (
    <img
      src={url}
      alt={author.name_user}
      className="list-author-avatar"
      onError={() => setImgError(true)}
    />
  );
  return <SubscriberMark userId={author.id_user}>{avatar}</SubscriberMark>;
}

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [];
  pages.push(1);
  if (currentPage > 3) pages.push('...');
  for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
    pages.push(i);
  }
  if (currentPage < totalPages - 2) pages.push('...');
  pages.push(totalPages);
  return pages;
}

function ArticlesList() {
  const { t, i18n } = useTranslation();
  // Titles and excerpts in the header's language (or the original).
  const lang = i18n.language;
  const { articles, loading, fetchArticles, setSelectedArticle, deleteArticle, filters: navFilters, setFilters: setNavFilters } = useMagazine();
  const { canCreateContent, canDeleteArticle } = useAuth();
  const { navigateToHome, navigateToArticle, getCurrentLocale, showSuccess, showError, openAuthorCard, navigateToMyPublications, articlesSection, navigateToArticlesList } = useUI();
  // A magazine section (header button such as «Internacional»): this list
  // then shows its publications — its projects above, its articles below.
  const catalog = useSectionCatalog();
  const section = articlesSection;

  // Reloading leaves the list as it was (utils/viewMemory.js).
  const [kept] = useState(() => partAtLoad('articles'));
  const [currentPage, setCurrentPage] = useState(kept?.page || 1);
  const [searchTerm, setSearchTerm] = useState(kept?.search || '');
  // Category / project / author / date filters + sort (ArticleFilters).
  const [listFilters, setListFilters] = useState({ ...EMPTY_ARTICLE_FILTERS, ...kept?.filters });
  useKeptPart('articles', { page: currentPage, search: searchTerm, filters: listFilters });

  // Another section (or the whole list): start from its first page, unfiltered.
  const shownSection = useRef(section);
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    setListFilters(EMPTY_ARTICLE_FILTERS);
    setSearchTerm('');
    setCurrentPage(1);
  }, [section]);

  // A category picked in the header ("Más" → Internacional…) arrives as a
  // server-side filter; turn it into this list's category filter and fetch
  // everything, so it can be changed or cleared from the filter bar.
  useEffect(() => {
    if (navFilters?.category) {
      setListFilters({ ...EMPTY_ARTICLE_FILTERS, category: navFilters.category });
      setNavFilters(prev => ({ ...prev, category: null, searchTerm: '' }));
    }
  }, [navFilters?.category, setNavFilters]);
  // Grid vs horizontal carousel (desktop only; mobile is always vertical).
  const [viewMode, setViewMode] = useState(() => {
    try { return localStorage.getItem('larabia_articles_view') || 'grid'; } catch { return 'grid'; }
  });

  const changeViewMode = useCallback((mode) => {
    setViewMode(mode);
    try { localStorage.setItem('larabia_articles_view', mode); } catch { /* ignore */ }
  }, []);

  const carouselRef = useRef(null);
  const scrollCarousel = useCallback((dir) => {
    const track = carouselRef.current;
    if (!track) return;
    const card = track.querySelector('.article-card');
    const amount = card ? card.offsetWidth + 32 : track.clientWidth * 0.8;
    track.scrollBy({ left: dir * amount, behavior: 'smooth' });
  }, []);
  useDragScroll(carouselRef, viewMode === 'carousel');

  // Darken behind the slider (same effect as the project page): on hover on
  // desktop (CSS), and while the slider is on screen on mobile.
  const carouselWrapRef = useRef(null);
  const [carouselActive, setCarouselActive] = useState(false);
  useEffect(() => {
    const el = carouselWrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    if (!window.matchMedia('(max-width: 768px)').matches) return undefined;
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((entry) => setCarouselActive(entry.isIntersecting)),
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [viewMode, articles.length]);

  useEffect(() => {
    window.scrollTo(0, 0);
    fetchArticles();
  }, [fetchArticles]);

  // Another search or other filters: from page 1.
  const shownSearch = useRef({ searchTerm, listFilters });
  useEffect(() => {
    if (shownSearch.current.searchTerm === searchTerm && shownSearch.current.listFilters === listFilters) return;
    shownSearch.current = { searchTerm, listFilters };
    setCurrentPage(1);
  }, [searchTerm, listFilters]);

  const listArticles = section ? articles.filter((article) => inSection(article, section)) : articles;

  // Filters + order. By default, publication order: the first published
  // article first.
  const orderedArticles = applyArticleFilters(listArticles, listFilters, 'oldest');

  // Live in-page search across the same fields as the header search bar.
  const filteredArticles = searchTerm.trim()
    ? orderedArticles.filter((article) => {
        const q = normalize(searchTerm);
        return (
          normalize(article.title_article).includes(q) ||
          normalize(article.excerpt_article).includes(q) ||
          normalize(article.content_article).includes(q) ||
          normalize(article.author_name).includes(q) ||
          article.authors?.some((a) => normalize(a.name_user).includes(q)) ||
          [...articleLabels(article), ...articleLabelNames(article, t)].some((label) => normalize(label).includes(q))
        );
      })
    : orderedArticles;

  const totalPages = Math.ceil(filteredArticles.length / ARTICLES_PER_PAGE);
  // Fewer articles than before (one deleted, or gone since the reload).
  useEffect(() => {
    if (totalPages > 0 && currentPage > totalPages) setCurrentPage(totalPages);
  }, [totalPages, currentPage]);
  const paginatedArticles = filteredArticles.slice(
    (currentPage - 1) * ARTICLES_PER_PAGE,
    currentPage * ARTICLES_PER_PAGE
  );

  const goToPage = useCallback((page) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleArticleClick = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };


  const handleDelete = async (e, article) => {
    e.stopPropagation();
    if (!confirm(t('article.detail.confirmDelete', { title: article.title_article }))) return;
    const result = await deleteArticle(article.id_article);
    if (!result.error) {
      showSuccess(t('messages.success.articleDeleted'));
    } else {
      showError(result.error || t('messages.error.deleteArticle'));
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return localDate(date, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const getCoverImageUrl = (article) => {
    const cover = article?.cover_image_article;
    if (!cover) return '/logoFondoNegro.jpg';
    if (cover.startsWith('http://') || cover.startsWith('https://')) return cover;
    const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
    return `${apiUrl}${cover.startsWith('/') ? cover : '/' + cover}`;
  };

  const renderCard = (article) => (
    <article
      key={article.id_article}
      className="article-card"
      onClick={() => handleArticleClick(article)}
    >
      <div className="article-card-image">
        <img
          src={getCoverImageUrl(article)}
          alt={article.title_article}
          onError={(e) => { e.target.src = '/logoFondoNegro.jpg'; }}
        />
        <div className="list-badges">
          {articleLabelNames(article, t).map((label) => <span key={label} className="list-type-badge">{label}</span>)}
          {article.featured_article && (
            <span className="list-featured-badge">{t('article.detail.featured')}</span>
          )}
        </div>
      </div>

      <div className="article-card-content">
        {article.date_published && (
          <span className="article-card-date">
            <Calendar size={16} />
            {formatDate(article.date_published)}
          </span>
        )}
        {article.project_title && (
          <span className="article-project-label">
            {t('article.projectLabel', { title: articleProjectTitle(article, lang), defaultValue: 'Proyecto: {{title}}' })}
          </span>
        )}
        <PodcastLine article={article} />
        <h2 className="article-title">{articleTitle(article, lang)}</h2>
        {articleSubtitle(article, lang) && (
          <p className="article-subtitle">{articleSubtitle(article, lang)}</p>
        )}

        {articleExcerpt(article, lang) && (
          <p className="article-excerpt">{articleExcerpt(article, lang)}</p>
        )}

        <div className="article-meta">
          {(article.authors?.length > 0 || article.author_name) && (
            <span className="meta-item meta-item--authors">
              {article.authors?.length > 0 ? (
                article.authors.map(author => (
                  <span
                    key={author.id_user || author.name_user}
                    className="list-author list-author--clickable"
                    onClick={(e) => { e.stopPropagation(); openAuthorCard(author); }}
                    role="button"
                    tabIndex={0}
                  >
                    <AuthorAvatar author={author} />
                    <span className="list-author-name">{author.name_user}</span>
                  </span>
                ))
              ) : (
                <span className="list-author">
                  <User size={16} />
                  <span className="list-author-name">{article.author_name}</span>
                </span>
              )}
            </span>
          )}
        </div>
      </div>
      <ArticleEngagementBar
        article={article}
        onDelete={canCreateContent && canDeleteArticle(article) ? (e) => handleDelete(e, article) : undefined}
      />
    </article>
  );

  // Pagination is rendered twice in grid view: once above and once below the
  // grid. The top copy is mobile-only (see .pagination--top in the CSS) so that
  // on phones — where the toggle is hidden and the list scrolls vertically —
  // the page controls are reachable without scrolling to the very bottom.
  const renderPagination = (extraClass = '') =>
    totalPages > 1 ? (
      <nav className={`pagination${extraClass ? ` ${extraClass}` : ''}`}>
        <button
          className="pagination-btn pagination-prev"
          onClick={() => goToPage(currentPage - 1)}
          disabled={currentPage === 1}
          aria-label={t('common.pagination.previousPage', 'Página anterior')}
        >
          <ChevronLeft size={18} />
        </button>

        {getPageNumbers(currentPage, totalPages).map((page, i) =>
          page === '...' ? (
            <span key={`ellipsis-${i}`} className="pagination-ellipsis">…</span>
          ) : (
            <button
              key={page}
              className={`pagination-btn pagination-page${currentPage === page ? ' active' : ''}`}
              onClick={() => goToPage(page)}
              aria-current={currentPage === page ? 'page' : undefined}
            >
              {page}
            </button>
          )
        )}

        <button
          className="pagination-btn pagination-next"
          onClick={() => goToPage(currentPage + 1)}
          disabled={currentPage === totalPages}
          aria-label={t('common.pagination.nextPage', 'Página siguiente')}
        >
          <ChevronRight size={18} />
        </button>
      </nav>
    ) : null;

  if (loading) {
    return (
      <div className="articles-list-page">
        <div className="articles-list-loading">{t('article.list.loading')}</div>
      </div>
    );
  }

  return (
    <div className="articles-list-page">
      <div className="articles-list-header">
        <div className="header-title-row">
          <h1>{section ? sectionLabel(section, catalog) : t('article.list.title')}</h1>
          <div className="articles-view-toggle" data-mode={viewMode} role="group" aria-label={t('article.list.viewMode')}>
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'grid' ? 'view-toggle-btn--active' : ''}`}
              onClick={() => changeViewMode('grid')}
              title={t('article.list.viewGrid')}
              aria-pressed={viewMode === 'grid'}
            >
              <LayoutGrid size={18} />
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${viewMode === 'carousel' ? 'view-toggle-btn--active' : ''}`}
              onClick={() => changeViewMode('carousel')}
              title={t('article.list.viewCarousel')}
              aria-pressed={viewMode === 'carousel'}
            >
              <GalleryHorizontal size={18} />
            </button>
          </div>
          {/* Editors+: their own publications (edit / delete / status) in the
              publication creator. */}
          {canCreateContent && (
            <button
              type="button"
              className="articles-my-publications-btn"
              onClick={() => navigateToMyPublications('articlesList')}
            >
              <Library size={18} />
              <span>{t('editor.mine.button', 'Mis publicaciones')}</span>
            </button>
          )}
        </div>
        {section && (
          <div className="articles-section-intro">
            <p>{t('sections.page.subtitle', 'Artículos y proyectos de esta sección.')}</p>
            <button type="button" className="articles-section-all" onClick={() => navigateToArticlesList()}>
              {t('sections.page.allArticles', 'Ver todos los artículos')}
            </button>
          </div>
        )}
        {/* A section: its projects first, then its articles (with the filters). */}
        {section && <SectionProjects sectionKey={section} />}
        {section && <h2 className="articles-section-heading">{t('sections.page.articles', 'Artículos')}</h2>}
        <div className="articles-list-subheader">
          <div className="articles-search">
            <div className="search-input-wrapper">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                className="search-input"
                placeholder={t('header.search.placeholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button className="search-clear-btn" onClick={() => setSearchTerm('')} aria-label={t('header.search.clear', 'Borrar la búsqueda')}>
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
          <ArticleFilters
            articles={listArticles}
            filters={listFilters}
            onChange={setListFilters}
            defaultSort="oldest"
            tone="dark"
          />
          <p className="articles-count">{t('article.list.count', { count: filteredArticles.length })}</p>
        </div>
      </div>

      {listArticles.length === 0 ? (
        <div className="no-articles">
          <p>{section
            ? t('sections.page.noArticles', 'Todavía no hay artículos en esta sección.')
            : t('article.list.empty')}</p>
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="no-articles">
          <p>
            {searchTerm.trim()
              ? t('header.search.noResults', { query: searchTerm })
              : t('filters.noResults', 'Ninguna publicación coincide con los filtros.')}
          </p>
          {countActiveFilters(listFilters) > 0 && (
            <button
              type="button"
              className="articles-my-publications-btn"
              onClick={() => setListFilters(prev => ({ ...EMPTY_ARTICLE_FILTERS, sort: prev.sort }))}
            >
              <X size={16} />
              <span>{t('filters.clear', 'Limpiar filtros')}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {viewMode === 'carousel' ? (
            <div
              ref={carouselWrapRef}
              className={`articles-carousel-wrap ${carouselActive ? 'articles-carousel-wrap--active' : ''}`}
            >
              <button
                type="button"
                className="carousel-arrow carousel-arrow--prev"
                onClick={() => scrollCarousel(-1)}
                aria-label={t('common.buttons.previous', 'Anterior')}
              >
                <ChevronLeft size={24} />
              </button>
              <div className="articles-carousel" ref={carouselRef}>
                {filteredArticles.map(renderCard)}
              </div>
              <button
                type="button"
                className="carousel-arrow carousel-arrow--next"
                onClick={() => scrollCarousel(1)}
                aria-label={t('common.buttons.next', 'Siguiente')}
              >
                <ChevronRight size={24} />
              </button>
            </div>
          ) : (
            <>
              {renderPagination('pagination--top')}
              <div className="articles-grid">
                {paginatedArticles.map(renderCard)}
              </div>
              {renderPagination('pagination--bottom')}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default ArticlesList;
