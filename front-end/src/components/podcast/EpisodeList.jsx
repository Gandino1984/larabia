// front-end/src/components/podcast/EpisodeList.jsx
//
// A series' episodes, one per line: its number, its cover, its title, when it
// came out and how long it is. On the project's page (`articles`: its
// podcasts) and at the foot of an episode (`current`: the one on screen).
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { articleSubtitle, articleTitle } from '../../utils/contentLang';
import { localDate } from '../../utils/locale';
import { adminImageUrl } from '../admin/permissions/AdminKit';
import { inOrder, lasts } from './podcastData';
import './EpisodeList.css';

export default function EpisodeList({ articles, current = null, disabled = false }) {
  const { t, i18n } = useTranslation();
  const { setSelectedArticle } = useMagazine();
  const { navigateToArticle } = useUI();
  const open = (article) => {
    setSelectedArticle(article);
    navigateToArticle();
  };
  return (
    <ol className="episodes">
      {inOrder(articles).map((article, i) => {
        const here = article.id_article === current;
        const n = article.podcast?.episode;
        return (
          <li key={article.id_article} style={{ '--i': Math.min(i, 8) }}>
            <button type="button" className={`episode ${here ? 'is-here' : ''}`} onClick={() => open(article)} disabled={here || disabled} aria-current={here ? 'true' : undefined}>
              <span className="episode__n">
                {n !== null && n !== undefined ? <><span className="episode__hidden">{t('podcast.episode', { n: '', defaultValue: 'Episodio {{n}}' })}</span>{n}</> : '·'}
              </span>
              <span className="episode__cover">
                <img src={adminImageUrl(article.cover_image_article) || '/logoFondoNegro.jpg'} alt="" loading="lazy"
                  onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/logoFondoNegro.jpg'; }} />
                {!here && <span className="episode__play" aria-hidden="true"><Play size={18} fill="currentColor" strokeWidth={0} /></span>}
              </span>
              <span className="episode__text">
                <span className="episode__title">{articleTitle(article, i18n.language)}</span>
                {articleSubtitle(article, i18n.language) && <span className="episode__subtitle">{articleSubtitle(article, i18n.language)}</span>}
                <span className="episode__when">
                  {[
                    article.date_published && localDate(article.date_published, { year: 'numeric', month: 'long', day: 'numeric' }),
                    article.podcast?.duration > 0 && lasts(article.podcast.duration, t),
                    here && t('podcast.here', 'Es este')
                  ].filter(Boolean).join(' · ')}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
