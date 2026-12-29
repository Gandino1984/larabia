// front-end/src/components/podcast/PodcastsPage.jsx
//
// «Podcasts» (Más › Podcasts), for everyone, in the landing's look (the
// Galería's top and wall): the newest one large, ready to be listened to; then
// each series with its last episodes, and the ones that are in no series.
// Playing one doesn't leave the page: it sounds in the small player
// (MiniPlayer.jsx). The team uploads one from here.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Mic, Pause, Play } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import {
  articleExcerpt, articleProjectTitle, articleSubtitle, articleTitle, projectSubtitle, projectTitle
} from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import { adminImageUrl } from '../admin/permissions/AdminKit';
import GalleryHero from '../gallery/GalleryHero';
import PlacedPublications from '../magazine/PlacedPublications';
import useRise from '../gallery/useRise';
import EpisodeList from './EpisodeList';
import { listen, useSounding } from './playback';
import { inOrder, lasts, podcastShelves, whoMade } from './podcastData';
import '../gallery/Gallery.css';
import './PodcastsPage.css';

const SHOWN = 4; // of each series
const isPodcast = (article) => !!article.podcast;

export default function PodcastsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { canCreateContent } = useAuth();
  const { allArticles, fetchAllArticles, projects, setSelectedArticle, setSelectedProject } = useMagazine();
  const { navigateToArticle, navigateToProjectDetail, navigateToNewPodcast } = useUI();
  const sounding = useSounding();
  const [fresh, setFresh] = useState(false); // asked again on coming in
  useEffect(() => {
    window.scrollTo(0, 0);
    let here = true;
    fetchAllArticles().finally(() => { if (here) setFresh(true); });
    return () => { here = false; };
  }, [fetchAllArticles]);

  const shelves = useMemo(() => podcastShelves(allArticles, projects), [allArticles, projects]);
  const { latest, series, loose } = shelves;
  const rising = useRise(shelves);
  const openArticle = (article) => { setSelectedArticle(article); navigateToArticle(); };
  const openProject = (project) => { setSelectedProject(project); navigateToProjectDetail(); };

  const cover = adminImageUrl(latest?.cover_image_article);
  const title = latest && articleTitle(latest, lang);
  const on = !!sounding && latest?.podcast.audioId === sounding;
  const kicker = latest && [
    latest.project_id && articleProjectTitle(latest, lang),
    latest.project_id && latest.podcast.episode !== null && t('podcast.episode', { n: latest.podcast.episode, defaultValue: 'Episodio {{n}}' })
  ].filter(Boolean).join(' · ');

  return (
    <div className="gallery-page podcasts-page" ref={rising}>
      <GalleryHero image={cover} title={t('podcasts.title', 'Podcasts')}>
        <p className="gallery-hero__text gallery-in">
          {t('podcasts.intro', 'Para escuchar mientras sigues leyendo: el sonido te acompaña por toda la revista.')}
        </p>
        {canCreateContent && (
          <div className="gallery-tools gallery-in">
            <button type="button" className="gallery-tool" onClick={navigateToNewPodcast}>
              <Mic size={18} aria-hidden="true" />
              {t('podcasts.new', 'Subir un podcast')}
            </button>
          </div>
        )}
      </GalleryHero>

      {!latest ? (
        <p className="gallery-page__empty" role="status">
          {fresh ? t('podcasts.empty', 'Todavía no hay podcasts: el primero está por llegar.') : t('common.states.loading', 'Cargando…')}
        </p>
      ) : (
        <article className="podcasts-latest rise">
          <div className="podcasts-latest__cover">
            <img src={cover || '/logoFondoNegro.jpg'} alt=""
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/logoFondoNegro.jpg'; }} />
          </div>
          <div className="podcasts-latest__text">
            <p className="podcasts-latest__new">{t('podcasts.latest', 'Lo último')}</p>
            <h2>{title}</h2>
            {kicker && <p className="podcasts-latest__series">{kicker}</p>}
            {articleSubtitle(latest, lang) && <p className="podcasts-latest__subtitle">{articleSubtitle(latest, lang)}</p>}
            {articleExcerpt(latest, lang) && <p className="podcasts-latest__excerpt">{articleExcerpt(latest, lang)}</p>}
            <p className="podcasts-latest__facts">
              {[
                whoMade(latest),
                latest.date_published && localDate(latest.date_published, { day: 'numeric', month: 'long', year: 'numeric' }),
                latest.podcast.duration > 0 && lasts(latest.podcast.duration, t)
              ].filter(Boolean).join(' · ')}
            </p>
            <div className="podcasts-latest__actions">
              {latest.podcast.audio && (
                <button type="button" className="gallery-btn gallery-btn--main" onClick={() => listen(latest, { title, artist: whoMade(latest), artwork: cover })}>
                  {on ? <Pause size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
                  {on ? t('podcast.pause', 'Pausar') : t('podcast.play', 'Escuchar')}
                </button>
              )}
              <button type="button" className="gallery-btn" onClick={() => openArticle(latest)}>
                {t('podcasts.open', 'Ir a su página')} <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>
      )}

      {series.map(({ id, project, episodes }) => (
        <section key={id} className="podcasts-shelf rise" aria-labelledby={`podcasts-series-${id}`}>
          <div className="podcasts-shelf__head">
            <h2 id={`podcasts-series-${id}`}>{(project && projectTitle(project, lang)) || articleProjectTitle(episodes[0], lang)}</h2>
            {project && projectSubtitle(project, lang) && <p>{projectSubtitle(project, lang)}</p>}
          </div>
          <EpisodeList articles={inOrder(episodes).slice(-SHOWN)} newestFirst />
          {project && (
            <button type="button" className="podcasts-shelf__all" onClick={() => openProject(project)}>
              {episodes.length > SHOWN
                ? t('podcast.seeAll', { count: episodes.length, defaultValue: 'Ver los {{count}} episodios' })
                : t('podcasts.series', 'Ver la serie')}
            </button>
          )}
        </section>
      ))}

      {loose.length > 0 && (
        <section className="podcasts-shelf rise" aria-labelledby="podcasts-loose">
          <div className="podcasts-shelf__head">
            <h2 id="podcasts-loose">{t('podcasts.loose', 'Otros podcasts')}</h2>
          </div>
          <EpisodeList articles={loose} loose />
        </section>
      )}

      {/* Without audio, but placed here by its author (utils/sections.js). */}
      <PlacedPublications sectionKey="podcasts" title={t('podcasts.placed', 'También en Podcasts')} except={isPodcast} />
    </div>
  );
}
