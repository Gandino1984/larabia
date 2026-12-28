// magazine-front/src/components/gallery/ExhibitionPage.jsx
//
// One exhibition of the Galería: its title (the artist's name when it has
// none), the artist, the short text and its obras — each with its title and
// its approved illustrations (title, «Sin título» if none; description; size
// in pixels), opened large in WorkViewer, which goes through the obra. In the
// landing's look; the illustrations hang in rows, whole and in their order.
// «Charlar»: socios/as ask the artist to chat (the magazine's chat,
// ChatButton / ChatPanel). «Compartir», for everyone: the exhibition, an obra
// or an illustration (?exhibition=<id>[&piece=<id>|&work=<id>], opened by
// App: scrolled to that obra / that illustration opened large) — the phone's
// share sheet on touch screens, copied to the clipboard elsewhere.
// Readers with an account like obras and illustrations and comment on
// illustrations (GalleryActions, CommentsModal); the artist and super admins
// delete comments. At its foot, the next one (NextExhibition) — not in what's
// looked at from Admin or «Mi galería», whose way out is back there.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Images, Share2, EyeOff, Pencil } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useAuthor } from '../../app_context/AuthorContext';
import ChatButton from '../chat/ChatButton';
import CommentsModal from '../magazine/CommentsModal';
import WorkViewer from './WorkViewer';
import GalleryActions from './GalleryActions';
import GalleryHero from './GalleryHero';
import ArtistPhoto from './ArtistPhoto';
import NextExhibition from './NextExhibition';
import useRise from './useRise';
import {
  workImageUrl, workTitle, workDescription, workSize, exhibitionTitle, exhibitionStatement, pieceTitle, protectedImage,
  exhibitionLink, pieceLink, workLink, shareLink
} from './galleryUtils';
import './Gallery.css';

const flip = (x) => ({ ...x, liked: !x.liked, likes: Math.max(0, (x.likes || 0) + (x.liked ? -1 : 1)) });

// From this many illustrations on, they hang two by two on a phone.
const MANY = 7;

// An illustration on the wall. Its proportions keep its place while it loads
// (and make its row: Gallery.css); one saved without its size says them then.
function HungWork({ work, onOpen, children }) {
  const { t } = useTranslation();
  const [natural, setNatural] = useState(null);
  const ratio = work.width_px && work.height_px ? work.width_px / work.height_px : natural || 1;
  const title = workTitle(work, t);
  return (
    <figure className="gallery-work rise" style={{ '--r': ratio.toFixed(3) }}>
      <button type="button" className="gallery-work__open" id={`work-${work.id_work}`} onClick={onOpen} aria-label={t('gallery.viewer.open', { title, defaultValue: 'Ver «{{title}}» en grande' })}>
        <img
          {...protectedImage}
          src={workImageUrl(work.image)}
          alt={title}
          loading="lazy"
          onLoad={work.width_px ? undefined : (e) => setNatural(e.target.naturalWidth / e.target.naturalHeight)}
        />
      </button>
      <figcaption>
        <strong>{title}</strong>
        {workDescription(work) && <p>{workDescription(work)}</p>}
        <div className="gallery-work__foot">
          <span className="gallery-work__size">{workSize(work, t)}</span>
          {children}
        </div>
      </figcaption>
    </figure>
  );
}

function ExhibitionPage() {
  const { t } = useTranslation();
  const { galleryView, navigateBackFromExhibition, navigateToMyGallery, navigateToAuthorProfile, showSuccess, showError } = useUI();
  const { currentUser, isSuperAdmin } = useAuth();
  const { authorProfiles } = useAuthor();
  // From a card of the Galería it opens with what the card knew; the works, once
  // loaded. (App gives each exhibition a page of its own: key.)
  const { card } = galleryView;
  const [exhibition, setExhibition] = useState(() => (card ? { ...card, pieces: [] } : null));
  const [loaded, setLoaded] = useState(false);
  const [missing, setMissing] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [commentsWorkId, setCommentsWorkId] = useState(null);
  const [focusedPiece, setFocusedPiece] = useState(null);
  const id = galleryView.exhibitionId;
  const userId = currentUser?.id_user;

  useEffect(() => {
    // At once: from the foot of another one the page would be seen going up.
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  // Again when someone signs in or out: the likes that are theirs.
  useEffect(() => {
    let active = true;
    axiosInstance.get(`/gallery/exhibition/${id}`, userId ? { headers: { 'x-user-id': userId } } : undefined)
      .then((res) => {
        if (!active) return;
        setExhibition(res.data?.data || null);
        setLoaded(true);
      })
      .catch(() => { if (active) setMissing(true); });
    return () => { active = false; };
  }, [id, userId]);

  // A shared link to an obra (scrolled to, marked a moment) or an
  // illustration (opened large; from the artist's bell, with its comments)
  // — once per link.
  const focusDone = useRef(null);
  useEffect(() => {
    const { focusPiece, focusWork, focusComments } = galleryView;
    if (!exhibition || (!focusPiece && !focusWork)) return;
    const key = `${exhibition.id_exhibition}:${focusPiece}:${focusWork}:${focusComments}`;
    if (focusDone.current === key) return;
    focusDone.current = key;
    if (focusWork) {
      exhibition.pieces.forEach((p, pi) => {
        const index = p.works.findIndex((w) => w.id_work === focusWork);
        if (index < 0) return;
        setViewing({ piece: pi, index });
        if (focusComments) setCommentsWorkId(focusWork);
      });
      return;
    }
    if (!exhibition.pieces.some((p) => p.id_piece === focusPiece)) return;
    setFocusedPiece(focusPiece);
    requestAnimationFrame(() => document.getElementById(`piece-${focusPiece}`)?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    const timer = setTimeout(() => setFocusedPiece(null), 2600);
    return () => clearTimeout(timer);
  }, [exhibition, galleryView]);

  const rising = useRise(loaded);
  const artist = exhibition?.artist;
  const own = currentUser && artist && currentUser.id_user === artist.id_user;
  const profile = artist ? authorProfiles.find((p) => p.user_id === artist.id_user) : null;

  const share = async ({ url, title, text }) => {
    const done = await shareLink({ url, title, text, promptLabel: t('gallery.exhibition.shareCopy', 'Copia el enlace de la exposición:') });
    if (done === 'copied') showSuccess(t('hero.linkCopied', '¡Enlace copiado!'));
  };
  const shareExhibition = () => share({
    url: exhibitionLink(exhibition.id_exhibition),
    title: exhibitionTitle(exhibition),
    text: t('gallery.exhibition.shareText', { name: artist?.name_user, defaultValue: 'La galería de {{name}} en La Rabia' })
  });
  const sharePiece = (piece) => share({
    url: pieceLink(exhibition.id_exhibition, piece.id_piece),
    title: pieceTitle(piece, t),
    text: t('gallery.share.text', { title: pieceTitle(piece, t), name: artist?.name_user, defaultValue: '«{{title}}», de {{name}}, en la Galería de La Rabia' })
  });
  const shareWork = (work) => share({
    url: workLink(exhibition.id_exhibition, work.id_work),
    title: workTitle(work, t),
    text: t('gallery.share.text', { title: workTitle(work, t), name: artist?.name_user, defaultValue: '«{{title}}», de {{name}}, en la Galería de La Rabia' })
  });

  // Likes: with an account; shown at once, then as the server counts them.
  const patchPiece = (pieceId, change) => setExhibition((ex) => ({
    ...ex, pieces: ex.pieces.map((p) => (p.id_piece === pieceId ? change(p) : p))
  }));
  const patchWork = (workId, change) => setExhibition((ex) => ({
    ...ex, pieces: ex.pieces.map((p) => ({ ...p, works: p.works.map((w) => (w.id_work === workId ? change(w) : w)) }))
  }));
  const like = async (path, patch) => {
    if (!currentUser) {
      showError(t('messages.error.loginToLike', 'Inicia sesión para dar me gusta'));
      return;
    }
    patch(flip);
    try {
      const res = await axiosInstance.post(path);
      const data = res.data?.data;
      if (data) patch((x) => ({ ...x, liked: data.liked, likes: data.likes }));
    } catch (err) {
      patch(flip);
      showError(err.response?.data?.error || t('gallery.likeError', 'No se pudo guardar el me gusta'));
    }
  };
  const likePiece = (piece) => like(`/gallery/pieces/${piece.id_piece}/like`, (change) => patchPiece(piece.id_piece, change));
  const likeWork = (work) => like(`/gallery/works/${work.id_work}/like`, (change) => patchWork(work.id_work, change));

  // An illustration's comments (CommentsModal): everyone reads, accounts write,
  // the artist and super admins delete.
  const commentsWork = commentsWorkId && exhibition
    ? exhibition.pieces.flatMap((p) => p.works).find((w) => w.id_work === commentsWorkId)
    : null;
  const commentsCall = useCallback(async (request, fallback) => {
    try {
      const res = await request();
      return { data: res.data?.data ?? true };
    } catch (err) {
      const error = err.response?.data?.error || fallback;
      showError(error);
      return { error };
    }
  }, [showError]);
  const commentsSource = commentsWork && {
    key: `work-${commentsWork.id_work}`,
    load: () => commentsCall(() => axiosInstance.get(`/gallery/works/${commentsWork.id_work}/comments`), t('messages.error.loadComments', 'Error al cargar los comentarios')),
    create: (content) => commentsCall(() => axiosInstance.post(`/gallery/works/${commentsWork.id_work}/comments`, { content_comment: content }), t('messages.error.postComment', 'Error al publicar el comentario')),
    remove: (commentId) => commentsCall(() => axiosInstance.delete(`/gallery/comments/${commentId}`), t('messages.error.deleteComment', 'Error al eliminar el comentario')),
    canDelete: !!(own || isSuperAdmin),
    onCountChange: (delta) => patchWork(commentsWork.id_work, (w) => ({ ...w, comments: Math.max(0, (w.comments || 0) + delta) }))
  };

  const workActions = (work) => (
    <GalleryActions
      item={work}
      kind="work"
      onLike={() => likeWork(work)}
      onComments={() => setCommentsWorkId(work.id_work)}
      onShare={() => shareWork(work)}
    />
  );

  const backLabel = galleryView.from === 'admin' ? t('admin.page.back', 'Volver a Administración')
    : galleryView.from === 'mine' ? t('gallery.exhibition.backToMine', 'Volver a la edición')
    : t('gallery.back', 'Volver a la galería');

  const back = (
    <button type="button" className="gallery-back" onClick={navigateBackFromExhibition}>
      <ArrowLeft size={18} aria-hidden="true" /> {backLabel}
    </button>
  );

  if (!exhibition || (missing && !loaded)) {
    return (
      <div className="gallery-page">
        {missing && <div className="gallery-hero">{back}</div>}
        <p className="gallery-page__empty" role="status">
          {missing ? t('gallery.exhibition.missing', 'Esta exposición no existe o ya no está en la galería.') : t('common.states.loading', 'Cargando…')}
        </p>
      </div>
    );
  }

  const statement = exhibitionStatement(exhibition);
  return (
    <div className="gallery-page exhibition-page" ref={rising}>
      <GalleryHero image={workImageUrl(exhibition.pieces[0]?.works[0]?.image || card?.cover?.image)} title={exhibitionTitle(exhibition)} before={back}>
        {/* Their published profile, if they have one: the name leads to it. */}
        <div className="gallery-artist gallery-artist--large gallery-in">
          <ArtistPhoto artist={artist} />
          {profile ? (
            <button
              type="button"
              className="gallery-artist__link"
              onClick={() => navigateToAuthorProfile(profile, { from: 'exhibition' })}
              title={t('gallery.exhibition.artistProfile', 'Ver el perfil de la artista o el artista')}
            >
              {artist?.name_user}
            </button>
          ) : artist?.name_user}
        </div>
        {/* A hidden one: only super admins see it (a preview). */}
        {exhibition.published === false && (
          <p className="exhibition-page__preview gallery-in" role="note">
            <EyeOff size={16} aria-hidden="true" />
            {t('gallery.exhibition.preview', 'Vista previa: esta galería está oculta y solo la veis las super admins.')}
          </p>
        )}
        {statement && (
          <div className="gallery-hero__text gallery-in">
            {statement.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}
          </div>
        )}
        <div className="gallery-hero__actions gallery-in">
          {own ? (
            <button type="button" className="gallery-btn gallery-btn--main" onClick={() => navigateToMyGallery()}>
              <Images size={18} aria-hidden="true" /> {t('gallery.exhibition.yours', 'Editarla en «Mi galería»')}
            </button>
          ) : (
            <ChatButton host={artist} origin="gallery" className="gallery-btn gallery-btn--main" />
          )}
          <button type="button" className="gallery-btn" onClick={shareExhibition} title={t('gallery.exhibition.shareTitle', 'Compartir esta exposición')}>
            <Share2 size={18} aria-hidden="true" /> {t('gallery.exhibition.share', 'Compartir')}
          </button>
          {/* Super admins edit any artist's gallery, like an article (it goes
              through the review of every super admin). */}
          {isSuperAdmin && !own && artist?.id_user && (
            <button type="button" className="gallery-btn" onClick={() => navigateToMyGallery({ forUser: { id_user: artist.id_user, name_user: artist.name_user } })}>
              <Pencil size={18} aria-hidden="true" /> {t('gallery.exhibition.editTheirs', 'Editar su galería')}
            </button>
          )}
        </div>
      </GalleryHero>

      {!loaded && <p className="gallery-page__empty is-late" role="status">{t('common.states.loading', 'Cargando…')}</p>}
      {exhibition.pieces.map((piece, pi) => (
        <section
          key={piece.id_piece}
          className={`exhibition-piece ${focusedPiece === piece.id_piece ? 'is-focused' : ''}`}
          aria-labelledby={`piece-${piece.id_piece}`}
        >
          <header className="exhibition-piece__head rise">
            <h2 id={`piece-${piece.id_piece}`}>{pieceTitle(piece, t)}</h2>
            <span>{t('gallery.illustrationsCount', { count: piece.works.length })}</span>
            <GalleryActions item={piece} kind="piece" onLike={() => likePiece(piece)} onShare={() => sharePiece(piece)} />
          </header>
          <div className={`gallery-works ${piece.works.length >= MANY ? 'is-many' : ''}`}>
            {piece.works.map((w, i) => (
              <HungWork key={w.id_work} work={w} onOpen={() => setViewing({ piece: pi, index: i })}>
                {workActions(w)}
              </HungWork>
            ))}
          </div>
        </section>
      ))}

      {loaded && !galleryView.from && exhibition.published !== false && <NextExhibition after={exhibition.id_exhibition} />}

      {viewing && (
        <WorkViewer
          works={exhibition.pieces[viewing.piece].works}
          index={viewing.index}
          onIndex={(index) => setViewing((v) => ({ ...v, index }))}
          onClose={() => setViewing(null)}
          actions={workActions}
          paused={!!commentsWork}
        />
      )}

      {/* Beside the viewer, not inside it: a click here mustn't close it. */}
      {commentsSource && (
        <CommentsModal
          source={commentsSource}
          subtitle={workTitle(commentsWork, t)}
          onClose={() => setCommentsWorkId(null)}
        />
      )}
    </div>
  );
}

export default ExhibitionPage;
