// magazine-front/src/components/gallery/GalleryPage.jsx
//
// The Galería: the exhibitions of the neighbourhood's visual artists, each
// with its works approved by the team (anyone sees them), in the landing's
// look: the newest one large, the rest hung after it, each picture whole.
// Artists get «Mi galería»; super admins invite artists, create galleries on
// an artist's behalf (theirs once they accept) and review the works (Admin ›
// Galería, with the count of works waiting). A search bar finds an artist (or
// an exhibition by its title) — no case, no accents.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Images, UserPlus, ClipboardCheck, ImagePlus, Search, X } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useGallery } from '../../app_context/GalleryContext';
import { shortStatement } from '../../utils/heroItems';
import { partAtLoad } from '../../utils/viewMemory';
import useKeptPart from '../../hooks/useKeptPart';
import GalleryHero from './GalleryHero';
import PlacedPublications from '../magazine/PlacedPublications';
import InviteArtistModal from './InviteArtistModal';
import ArtistPhoto from './ArtistPhoto';
import ExhibitionLink from './ExhibitionLink';
import useRise from './useRise';
import { workImageUrl, exhibitionTitle, exhibitionStatement, protectedImage } from './galleryUtils';
import './Gallery.css';

// For searching: no case, no accents («lucia» finds «Lucía»).
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function GalleryPage() {
  const { t } = useTranslation();
  const { navigateToMyGallery, navigateToAdmin, showSuccess, showInfo } = useUI();
  const { isSuperAdmin } = useAuth();
  const { isArtist, feed } = useGallery();
  const { fetchAllArticles } = useMagazine();
  const [exhibitions, setExhibitions] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState(() => partAtLoad('gallery')?.search || '');
  useKeptPart('gallery', { search });
  const query = fold(search).trim();
  const shown = useMemo(() => (!query || !exhibitions
    ? exhibitions
    : exhibitions.filter((ex) => fold(ex.artist?.name_user).includes(query) || fold(exhibitionTitle(ex)).includes(query))
  ), [exhibitions, query]);
  const rising = useRise(shown);

  useEffect(() => {
    window.scrollTo(0, 0);
    axiosInstance.get('/gallery')
      .then((res) => setExhibitions(res.data?.data || []))
      .catch(() => setExhibitions([]));
    fetchAllArticles();
  }, [fetchAllArticles]);

  const onInvited = (res) => {
    setInviting(false);
    if (res?.emailSent === false) showInfo(res.success);
    else showSuccess(res?.success);
  };
  // A gallery prepared on the artist's behalf: open it to hang the works.
  const onCreated = (res) => {
    onInvited(res);
    setCreating(false);
    if (res?.data) navigateToMyGallery({ forUser: { id_user: res.data.id_user, name_user: res.data.name_user } });
  };

  return (
    <div className="gallery-page" ref={rising}>
      <GalleryHero image={workImageUrl(exhibitions?.[0]?.cover?.image)} title={t('gallery.title', 'Galería')}>
        <p className="gallery-hero__text gallery-in">
          {t('gallery.intro', 'Bienvenida/o a la galería de obras digitales de La Rabia. Aquí puedes explorar la actividad creativa de las/los artistas del barrio.')}
        </p>
        {(isArtist || isSuperAdmin) && (
          <div className="gallery-tools gallery-in">
            {isArtist && (
              <button type="button" className="gallery-tool" onClick={() => navigateToMyGallery()}>
                <Images size={18} aria-hidden="true" />
                {t('gallery.mine.button', 'Mi galería')}
              </button>
            )}
            {isSuperAdmin && (
              <>
                <button type="button" className="gallery-tool" onClick={() => setInviting(true)}>
                  <UserPlus size={18} aria-hidden="true" />
                  {t('gallery.invite.button', 'Invitar artista')}
                </button>
                <button type="button" className="gallery-tool" onClick={() => setCreating(true)}>
                  <ImagePlus size={18} aria-hidden="true" />
                  {t('gallery.create.button', 'Crear una galería')}
                </button>
                <button type="button" className="gallery-tool" onClick={() => navigateToAdmin('gallery')}>
                  <ClipboardCheck size={18} aria-hidden="true" />
                  {t('gallery.review.button', 'Revisar obras')}
                  {feed.pending_review > 0 && <span className="gallery-badge">{feed.pending_review}</span>}
                </button>
              </>
            )}
          </div>
        )}
      </GalleryHero>

      {exhibitions === null ? (
        <p className="gallery-page__empty" role="status">{t('common.states.loading', 'Cargando…')}</p>
      ) : exhibitions.length === 0 ? (
        <p className="gallery-page__empty">{t('gallery.empty', 'Todavía no hay exposiciones en la galería.')}</p>
      ) : (
        <>
          <div className="gallery-search gallery-in" role="search">
            <Search size={20} className="gallery-search__icon" aria-hidden="true" />
            <input
              type="search"
              className="gallery-search__input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('gallery.search.placeholder', 'Busca una artista o una exposición…')}
              aria-label={t('gallery.search.label', 'Buscar en la galería')}
              autoComplete="off"
              enterKeyHint="search"
            />
            {search && (
              <button
                type="button"
                className="gallery-search__clear"
                onClick={() => setSearch('')}
                aria-label={t('authors.search.clear', 'Borrar la búsqueda')}
                title={t('authors.search.clear', 'Borrar la búsqueda')}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <p className="gallery-search__count" aria-live="polite">
            {query && (shown.length > 0
              ? t('gallery.search.results', { count: shown.length })
              : t('gallery.search.none', { q: search.trim(), defaultValue: 'Ninguna artista ni exposición coincide con «{{q}}».' }))}
          </p>
          <div className="gallery-rooms">
            {shown.map((ex, i) => {
              const first = i === 0 && !query;
              const title = exhibitionTitle(ex);
              const statement = first && exhibitionStatement(ex);
              return (
                <article key={ex.id_exhibition} className={`gallery-room rise ${first ? 'is-first' : ''}`}>
                  <div className="gallery-room__image">
                    {ex.cover?.image && <img src={workImageUrl(ex.cover.image)} alt="" loading={first ? 'eager' : 'lazy'} {...protectedImage} />}
                  </div>
                  <div className="gallery-room__text">
                    <h2 className="gallery-room__title"><ExhibitionLink exhibition={ex} /></h2>
                    {/* One with no title of its own is called like its artist. */}
                    {title !== ex.artist?.name_user && (
                      <p className="gallery-artist"><ArtistPhoto artist={ex.artist} /> {ex.artist?.name_user}</p>
                    )}
                    {statement && <p className="gallery-room__statement">{shortStatement(statement)}</p>}
                    <p className="gallery-room__count">
                      {t('gallery.worksCount', { count: ex.pieces_count })} · {t('gallery.illustrationsCount', { count: ex.works_count })}
                    </p>
                    {first && (
                      <span className="gallery-btn gallery-btn--main" aria-hidden="true">
                        {t('hero.enter', 'Entrar')} <ArrowRight size={18} />
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      {/* Articles and projects placed in this section (utils/sections.js). */}
      {!query && <PlacedPublications sectionKey="galeria" title={t('gallery.placed', 'En la revista')} />}
      <p className="gallery-page__join">
        {t('gallery.join', 'Para convertirte en un artista visual en nuestra plataforma debes tener tu cuenta en la revista (Google Mail) y hacerte socia/o.')}
      </p>

      {inviting && <InviteArtistModal onClose={() => setInviting(false)} onInvited={onInvited} />}
      {creating && <InviteArtistModal withGallery onClose={() => setCreating(false)} onInvited={onCreated} />}
    </div>
  );
}

export default GalleryPage;
