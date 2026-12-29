// front-end/src/components/podcast/EpisodeList.jsx
//
// A series' episodes, one per line: its number, its cover — press it and it
// sounds, without leaving the page (playback.js) —, its title, which opens it,
// when it came out and how long it is. On the project's page (`articles`: its
// podcasts), at the foot of an episode (`current`: the one on screen) and in
// «Podcasts» (`newestFirst`; `loose`: they're in no series, no numbers).
import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { articleSubtitle, articleTitle } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import { adminImageUrl } from '../admin/permissions/AdminKit';
import { listen, useSounding } from './playback';
import { inOrder, lasts, whoMade } from './podcastData';
import './EpisodeList.css';

export default function EpisodeList({ articles, current = null, disabled = false, newestFirst = false, loose = false }) {
  const { t, i18n } = useTranslation();
  const { setSelectedArticle } = useMagazine();
  const { navigateToArticle } = useUI();
  const sounding = useSounding();
  const open = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };
  const list = loose ? articles : inOrder(articles);
  return (
    <ol className={`episodes ${loose ? 'episodes--loose' : ''}`}>
      {(newestFirst && !loose ? [...list].reverse() : list).map((article, i) => {
        const here = article.id_article === current;
        const n = article.podcast?.episode;
        const title = articleTitle(article, i18n.language);
        const cover = adminImageUrl(article.cover_image_article);
        const on = !!sounding && article.podcast?.audioId === sounding;
        const playLabel = on
          ? t('podcast.pauseThis', { title, defaultValue: 'Pausar «{{title}}»' })
          : t('podcast.listenTo', { title, defaultValue: 'Escuchar «{{title}}»' });
        const picture = (
          <img src={cover || '/logoFondoNegro.jpg'} alt="" loading="lazy"
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/logoFondoNegro.jpg'; }} />
        );
        return (
          <li key={article.id_article} className={`episode ${here ? 'is-here' : ''} ${on ? 'is-on' : ''}`} style={{ '--i': Math.min(i, 8) }}>
            {!loose && (
              <span className="episode__n">
                {n !== null && n !== undefined ? <><span className="episode__hidden">{t('podcast.episode', { n: '', defaultValue: 'Episodio {{n}}' })}</span>{n}</> : '·'}
              </span>
            )}
            {here || disabled || !article.podcast?.audio ? <span className="episode__cover">{picture}</span> : (
              <button type="button" className="episode__cover" aria-label={playLabel} title={playLabel}
                onClick={() => listen(article, { title, artist: whoMade(article), artwork: cover })}>
                {picture}
                <span className="episode__play" aria-hidden="true">
                  {on ? <Pause size={18} fill="currentColor" strokeWidth={0} /> : <Play size={18} fill="currentColor" strokeWidth={0} />}
                </span>
              </button>
            )}
            <button type="button" className="episode__open" onClick={() => open(article)} disabled={here || disabled} aria-current={here ? 'true' : undefined}>
              <span className="episode__title">{title}</span>
              {articleSubtitle(article, i18n.language) && <span className="episode__subtitle">{articleSubtitle(article, i18n.language)}</span>}
              <span className="episode__when">
                {[
                  article.date_published && localDate(article.date_published, { year: 'numeric', month: 'long', day: 'numeric' }),
                  article.podcast?.duration > 0 && lasts(article.podcast.duration, t),
                  here && t('podcast.here', 'Es este')
                ].filter(Boolean).join(' · ')}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
