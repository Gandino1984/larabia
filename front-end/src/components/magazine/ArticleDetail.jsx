// magazine-front/src/components/magazine/ArticleDetail.jsx
import { useEffect, useMemo, useState, Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { safeHtml, safeUrl } from '../../utils/safeHtml';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useAuthor } from '../../app_context/AuthorContext';
import { useEngagement } from '../../app_context/EngagementContext';
import { Calendar, Eye, X, Trash2, Minimize, Edit, Share2, ThumbsUp, Bookmark, MessageCircle, Globe, Instagram } from 'lucide-react';
import HScrollViewer from './HScrollViewer';
import { useCallVoting, CallVoteButton, CallVoteEnd } from '../workshops/CallVoting';
import CommentsModal from './CommentsModal';
import RelatedArticles from './RelatedArticles';
import JointTexts from '../editorial/JointTexts';
import { isEditorial, jointTitle } from '../../utils/editorials';
import OptionsReveal from './OptionsReveal';
import PodcastSeries from '../podcast/PodcastSeries';
import { podcastLine } from '../podcast/podcastData';
import AuthorChip from '../common/AuthorChip';
import LoadFailBoundary from '../common/LoadFailBoundary';
import LangSwitch from '../common/LangSwitch';
import BackButton from '../common/BackButton';
import { useBackCloses } from '../../hooks/useBackGuard';
import { replaceNext } from '../../utils/viewMemory';
import { articleLabelNames } from '../../utils/articleFilters';
import { localDate } from '../../utils/locale';
import {
  articleLangs, articleTitle, articleSubtitle, articleExcerpt, articleProjectTitle,
  blockText, blockCaption, blockAlt, blockAudioCaption, baseLang
} from '../../utils/contentLang';
import './ArticleDetail.css';
// A podcast's player and transcript (wavesurfer.js): loaded on demand too.
const PodcastPiece = lazy(() => import('../podcast/PodcastPiece'));
// Paisaje sonoro article format (engine by Cristian Vergara): loaded on demand.
const PaisajePiece = lazy(() => import('../../paisaje/integration/PaisajePiece'));

function ArticleDetail({ previewMode = false }) {
  const { t, i18n } = useTranslation();
  const { selectedArticle, setSelectedArticle, deleteArticle, fetchBlocksByArticleId, trackArticleView } = useMagazine();
  const { goBack, showSuccess, showError, navigateToHome, navigateToEditorForEdit, isFullscreen, setIsFullscreen, getCurrentLocale, navigateToAuthorProfile } = useUI();
  const { canCreateContent, isArticleAuthor, isSuperAdmin, canDeleteArticle } = useAuth();
  const { authorProfiles, fetchAllProfiles } = useAuthor();
  const { isLiked, isFavorited, toggleLike, toggleFavorite } = useEngagement();
  const [showComments, setShowComments] = useState(false);
  const [brokenCover, setBrokenCover] = useState(null); // a cover whose file doesn't load
  // A work published from a convocatoria: its vote, next to the title and at the end.
  const callVoting = useCallVoting(selectedArticle?.call_id_article || null);

  // The language the article is read in (utils/contentLang.js): the one chosen
  // in the header when the article has a version in it, else the original. The
  // reader's own ES · EN · EU switch changes only the article.
  const uiLang = baseLang(i18n.language);
  const readLangs = articleLangs(selectedArticle);
  const readLangsKey = readLangs.join(',');
  const [readLang, setReadLang] = useState(uiLang);
  useEffect(() => {
    setReadLang(readLangsKey.split(',').includes(uiLang) ? uiLang : baseLang(selectedArticle?.lang_article));
  }, [selectedArticle?.id_article, selectedArticle?.lang_article, uiLang, readLangsKey]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selectedArticle]);

  // Track view: once per navigation to this article (not on refresh)
  useEffect(() => {
    const id = selectedArticle?.id_article;
    if (!id) return;

    const key = `article_view_${id}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      trackArticleView(id);
    }

    return () => {
      sessionStorage.removeItem(key);
    };
  }, [selectedArticle?.id_article]);

  // Load author profiles if not yet fetched (needed for clickable author links)
  useEffect(() => {
    if (authorProfiles.length === 0) fetchAllProfiles();
  }, []);

  // Fetch blocks when article loads — always fetch fresh to ensure latest images/content
  useEffect(() => {
    const loadBlocks = async () => {
      if (!selectedArticle?.id_article) return;

      const result = await fetchBlocksByArticleId(selectedArticle.id_article);
      if (result.success && result.data) {
        setSelectedArticle(prev => ({ ...prev, blocks: result.data }));
      }
    };

    loadBlocks();
  }, [selectedArticle?.id_article]);

  // The browser's «back» leaves the full screen first.
  useBackCloses(() => setIsFullscreen(false), isFullscreen);

  const handleDeleteClick = async () => {
    if (!selectedArticle) return;

    if (!confirm(t('article.detail.confirmDelete', { title: selectedArticle.title_article }))) {
      return;
    }

    const result = await deleteArticle(selectedArticle.id_article);
    if (!result.error) {
      showSuccess(t('messages.success.articleDeleted'));
      replaceNext(); // «back» doesn't lead to it
      navigateToHome();
    } else {
      showError(result.error || t('messages.error.deleteArticle'));
    }
  };

  const handleEditClick = () => {
    // The selectedArticle is already set, just navigate to editor
    // navigateToEditorForEdit signals that the editor should load selectedArticle
    navigateToEditorForEdit();
  };

  const handleShareClick = () => {
    const url = `${window.location.origin}?article=${selectedArticle.id_article}`;
    navigator.clipboard.writeText(url).then(() => {
      showSuccess(t('hero.linkCopied', '¡Enlace copiado!'));
    });
  };

  if (!selectedArticle) {
    return (
      <div className="article-detail-error">
        <p>{t('article.detail.notFound')}</p>
        <BackButton label />
      </div>
    );
  }

  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return localDate(date, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const getCoverImageUrl = () => {
    if (selectedArticle.cover_image_article) {
      // A public folder image ('/…'), or one from another site
      if (/^(\/|https?:)/.test(selectedArticle.cover_image_article)) {
        return selectedArticle.cover_image_article;
      }
      // Otherwise, it's a backend-served image
      const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
      return `${apiUrl}/${selectedArticle.cover_image_article}`;
    }
    return null;
  };

  const liked = isLiked(selectedArticle.id_article);
  const favorited = isFavorited(selectedArticle.id_article);
  const detailActions = [
    {
      key: 'like',
      className: liked ? 'engagement-btn--active' : '',
      onClick: () => toggleLike(selectedArticle.id_article),
      title: t('engagement.like'),
      label: t('engagement.label.like', 'Me gusta'),
      pressed: liked,
      icon: <ThumbsUp size={22} fill={liked ? 'currentColor' : 'none'} />,
    },
    {
      key: 'favorite',
      className: favorited ? 'engagement-btn--active' : '',
      onClick: () => toggleFavorite(selectedArticle.id_article),
      title: t('engagement.favorite'),
      label: t('engagement.label.favorite', 'Favoritos'),
      pressed: favorited,
      icon: <Bookmark size={22} fill={favorited ? 'currentColor' : 'none'} />,
    },
    {
      key: 'comments',
      className: showComments ? 'engagement-btn--active' : '',
      onClick: () => setShowComments(true),
      title: t('engagement.comments'),
      label: t('engagement.label.comments', 'Comentarios'),
      icon: <MessageCircle size={22} fill={showComments ? 'currentColor' : 'none'} />,
    },
    {
      key: 'share',
      onClick: handleShareClick,
      title: t('common.buttons.share'),
      label: t('engagement.label.share', 'Compartir'),
      icon: <Share2 size={22} />,
    },
  ];
  if (canCreateContent && (isSuperAdmin || isArticleAuthor(selectedArticle))) {
    detailActions.push(
      {
        key: 'edit',
        onClick: handleEditClick,
        title: t('article.detail.editArticle'),
        label: t('engagement.label.edit', 'Editar'),
        icon: <Edit size={22} />,
      },
    );
    // One of several authors edits it, but doesn't delete it.
    if (canDeleteArticle(selectedArticle)) detailActions.push({
      key: 'delete',
      className: 'engagement-btn--danger',
      onClick: handleDeleteClick,
      title: t('article.detail.deleteArticle'),
      label: t('engagement.label.delete', 'Eliminar'),
      icon: <Trash2 size={22} />,
    });
  }

  const authorHasProfile = (author) => !!authorProfiles?.find(p => p.user_id === author.id_user);

  // A micro-perfil: one portrait (always whole on screen), its caption, its
  // audio with its own caption, and the person's web and Instagram.
  const isMicroPerfil = (selectedArticle.category_article || '').toLowerCase() === 'micro-perfiles';

  // Detect if this is a comic article
  const isComicArticle = useMemo(() => {
    return selectedArticle.blocks?.some(block => block.block_type === 'comic_panel') || false;
  }, [selectedArticle.blocks]);

  // Get comic panels for HScrollViewer
  const comicPanels = useMemo(() => {
    if (!isComicArticle) return [];
    return selectedArticle.blocks
      .filter(block => block.block_type === 'comic_panel')
      .sort((a, b) => (a.block_order || 0) - (b.block_order || 0));
  }, [isComicArticle, selectedArticle.blocks]);

  // Fullscreen mode for comics
  if (isFullscreen && isComicArticle) {
    return (
      <div className="article-fullscreen">
        <div className="fullscreen-controls">
          <button
            className="fullscreen-btn"
            onClick={() => setIsFullscreen(false)}
            title={t('article.detail.exitFullscreen')}
            aria-label={t('article.detail.exitFullscreen')}
          >
            <Minimize size={24} />
          </button>
          {!previewMode && (
            <button
              className="fullscreen-close-btn"
              onClick={() => { setIsFullscreen(false); goBack(); }}
              title={t('article.detail.closeArticle')}
              aria-label={t('article.detail.closeArticle')}
            >
              <X size={24} />
            </button>
          )}
        </div>
        <div className="fullscreen-viewer">
          <HScrollViewer panels={comicPanels} articleId={selectedArticle.id_article} title={articleTitle(selectedArticle, readLang)} />
        </div>
      </div>
    );
  }

  const coverUrl = getCoverImageUrl();
  const hasCover = Boolean(coverUrl) && coverUrl !== brokenCover;

  // Editorials (Más › Editorial) lay their header out a little differently.
  const isEditorialArticle = isEditorial(selectedArticle);
  const publishedDate = selectedArticle.date_published ? (
    <span className={`article-detail-date${isEditorialArticle ? ' article-detail-date--under-title' : ''}`}>
      <Calendar size={18} />
      {formatDate(selectedArticle.date_published)}
    </span>
  ) : null;

  return (
    <div className={`article-detail ${isComicArticle ? 'article-detail--comic' : ''} ${isMicroPerfil ? 'article-detail--microperfil' : ''}`}>
      <article className={`article-detail-container ${isComicArticle ? 'article-detail-container--comic' : ''} ${!previewMode && !hasCover ? 'article-detail-container--bare' : ''}`}>
        {/* On the cover: «Volver» on the left and, on the right, a ⋯ button
            grouping the engagement actions, share and (authors/admins) edit +
            delete — same reveal as the article cards; each shows its word on
            hover. Hidden in preview (a draft isn't public; use the preview banner). */}
        {!previewMode && (
          <div className="article-detail-top-controls">
            <BackButton className="back-button--image" size={24} />
            <OptionsReveal actions={detailActions} align="end" className="article-detail-options" />
          </div>
        )}

        {hasCover && (
          <div className="article-detail-cover">
            <img
              src={coverUrl}
              alt={articleTitle(selectedArticle, readLang)}
              onError={() => setBrokenCover(coverUrl)}
            />
          </div>
        )}

        <div className="article-detail-header">
          {!isEditorialArticle && publishedDate}

          {articleLabelNames(selectedArticle, t).length > 0 && (
            <div className="article-detail-labels">
              {articleLabelNames(selectedArticle, t).map((label) => <span key={label} className="article-detail-category">{label}</span>)}
            </div>
          )}

          {podcastLine(selectedArticle, t) && <p className="article-detail-podcast">{podcastLine(selectedArticle, t)}</p>}

          <div className="article-detail-heading" lang={readLang}>
            {selectedArticle.project_title && (
              <span className="article-project-label">
                {t('article.projectLabel', { title: articleProjectTitle(selectedArticle, readLang), defaultValue: 'Proyecto: {{title}}' })}
              </span>
            )}
            {/* One of the texts of a joint editorial. */}
            {selectedArticle.joint_editorial && (
              <span className="article-project-label">
                {t('editorial.joint.label', { title: jointTitle(selectedArticle.joint_editorial, readLang), defaultValue: 'Editorial conjunta: {{title}}' })}
              </span>
            )}
            {callVoting.state ? (
              <div className="article-detail-title-row">
                <h1 className="article-detail-title">{articleTitle(selectedArticle, readLang)}</h1>
                <CallVoteButton voting={callVoting} articleId={selectedArticle.id_article} />
              </div>
            ) : (
              <h1 className="article-detail-title">{articleTitle(selectedArticle, readLang)}</h1>
            )}
            {articleSubtitle(selectedArticle, readLang) && (
              <p className="article-detail-subtitle">{articleSubtitle(selectedArticle, readLang)}</p>
            )}

            {/* An editorial: its date under the title (and subtitle) — at the
                top it hid behind the ⋯ and close buttons — and no excerpt: it
                only teases the text on the cards, not right before it. */}
            {isEditorialArticle && publishedDate}
            {!isEditorialArticle && articleExcerpt(selectedArticle, readLang) && (
              <p className="article-detail-excerpt">{articleExcerpt(selectedArticle, readLang)}</p>
            )}
          </div>

          {/* Versions in other languages: read it in… */}
          {readLangs.length > 1 && (
            <div className="article-detail-langs">
              <span className="article-detail-langs__label">{t('contentLang.readIn', 'Leer en')}</span>
              <LangSwitch
                value={readLang}
                onChange={setReadLang}
                available={readLangs}
                label={t('contentLang.readIn', 'Leer en')}
              />
            </div>
          )}

          <div className="article-detail-meta">

            {(selectedArticle.authors?.length > 0 || selectedArticle.author_name) && (
              <div className="article-detail-authors">
                {/* "Autoras/es" label above the names, as in the hero and the
                    project page. */}
                <span className="article-detail-authors-label">{t('project.collaborators')}</span>
                <span className="meta-item meta-item-author">
                  {selectedArticle.authors?.length > 0
                    ? selectedArticle.authors.map((author) => (
                        <AuthorChip key={author.id_user} author={author} clickable={!previewMode} />
                      ))
                    : <AuthorChip name={selectedArticle.author_name} clickable={false} />}
                </span>
              </div>
            )}

            {/* In draft preview the engagement bar is hidden, so show views on
                their own; otherwise views live inside the engagement section. */}
            {previewMode && selectedArticle.view_count_article > 0 && (
              <span className="meta-item">
                <Eye size={24} />
                {selectedArticle.view_count_article} {t('article.detail.views')}
              </span>
            )}

            {!previewMode && (
              <span className="article-detail-views" title={t('article.detail.views')}>
                <Eye size={20} />
                {selectedArticle.view_count_article || 0}
              </span>
            )}
          </div>
        </div>

        {showComments && (
          <CommentsModal
            articleId={selectedArticle.id_article}
            articleTitle={selectedArticle.title_article}
            onClose={() => setShowComments(false)}
          />
        )}

        <div className="article-detail-content">
          {isComicArticle ? (
            <HScrollViewer panels={comicPanels} articleId={selectedArticle.id_article} title={articleTitle(selectedArticle, readLang)} onFullscreen={() => setIsFullscreen(true)} optionsActions={detailActions} />
          ) : (
            <>
              {selectedArticle.blocks && selectedArticle.blocks.length > 0 ? (
                selectedArticle.blocks.map((block) => {
                  const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
                  return (
                    <div key={block.id_block} className="article-content-block">
                      {block.block_type === 'text' && (
                        <div
                          className="text-content"
                          lang={readLang}
                          dangerouslySetInnerHTML={{ __html: safeHtml(blockText(block, readLang)) }}
                        />
                      )}
                      {block.block_type === 'image' && (
                        <div className="image-content">
                          <img
                            src={block.image_url.startsWith('http')
                              ? block.image_url
                              : `${apiUrl}/${block.image_url.startsWith('/') ? block.image_url.substring(1) : block.image_url}`}
                            alt={blockAlt(block, readLang) || ''}
                            className="article-image"
                          />
                          {blockCaption(block, readLang) && (
                            <p className="image-caption" lang={readLang}>{blockCaption(block, readLang)}</p>
                          )}
                          {block.interaction_type === 'audio' && block.interaction_data && (
                            <audio
                              className="image-audio"
                              controls
                              src={block.interaction_data.startsWith('http')
                                ? block.interaction_data
                                : `${apiUrl}/${block.interaction_data.startsWith('/') ? block.interaction_data.substring(1) : block.interaction_data}`}
                            />
                          )}
                          {/* Micro-perfiles: what the audio is, and where to find the person. */}
                          {block.interaction_type === 'audio' && block.interaction_data && blockAudioCaption(block, readLang) && (
                            <p className="image-audio-caption" lang={readLang}>{blockAudioCaption(block, readLang)}</p>
                          )}
                          {(block.profile_website || block.profile_instagram) && (
                            <div className="microperfil-links">
                              {block.profile_website && (
                                <a href={block.profile_website} target="_blank" rel="noopener noreferrer" className="microperfil-link">
                                  <Globe size={16} aria-hidden="true" />
                                  <span>{block.profile_website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}</span>
                                </a>
                              )}
                              {block.profile_instagram && (
                                <a href={`https://www.instagram.com/${block.profile_instagram}/`} target="_blank" rel="noopener noreferrer" className="microperfil-link">
                                  <Instagram size={16} aria-hidden="true" />
                                  <span>@{block.profile_instagram}</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      {block.block_type === 'podcast' && (
                        <LoadFailBoundary>
                          <Suspense fallback={<div className="article-detail-podcast-space" />}>
                            <PodcastPiece
                              block={block}
                              article={selectedArticle}
                              title={articleTitle(selectedArticle, readLang)}
                              artist={selectedArticle.authors?.map((a) => a.name_user).join(', ') || selectedArticle.author_name}
                              artwork={getCoverImageUrl()}
                            />
                          </Suspense>
                        </LoadFailBoundary>
                      )}
                      {block.block_type === 'paisaje' && (
                        <LoadFailBoundary>
                          <Suspense fallback={null}>
                            <PaisajePiece soundscape={block.soundscape_data} title={articleTitle(selectedArticle, readLang)} variant="minimal" />
                          </Suspense>
                        </LoadFailBoundary>
                      )}
                      {block.block_type === 'iframe' && safeUrl(block.iframe_url) && (
                        <div className="iframe-content">
                          <iframe
                            src={safeUrl(block.iframe_url)}
                            width={block.iframe_width}
                            height={block.iframe_height}
                            style={{ border: 'none' }}
                            allowFullScreen
                            title={t('article.detail.embedTitle', 'Contenido embebido')}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                // Only show content_article if it's not the placeholder text
                selectedArticle.content_article && selectedArticle.content_article !== 'Block-based content' && (
                  <div dangerouslySetInnerHTML={{ __html: safeHtml(selectedArticle.content_article) }} />
                )
              )}
            </>
          )}
          <CallVoteEnd voting={callVoting} articleId={selectedArticle.id_article} />
        </div>
      </article>
      <PodcastSeries article={selectedArticle} preview={previewMode} />
      <JointTexts article={selectedArticle} preview={previewMode} />
      <RelatedArticles articleId={selectedArticle.id_article} preview={previewMode} />
    </div>
  );
}

export default ArticleDetail;
