// front-end/src/components/podcast/PodcastSeries.jsx
//
// At the foot of an episode: the others of its series, with this one marked.
// A long series shows the ones around it, and the way to all of them.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { articleProjectTitle } from '../../utils/contentLang';
import EpisodeList from './EpisodeList';
import { inOrder } from './podcastData';
import './PodcastSeries.css';

const SHOWN = 5;

/** `preview`: to look at only. */
export default function PodcastSeries({ article, preview = false }) {
  const { t, i18n } = useTranslation();
  const { setSelectedProject } = useMagazine();
  const { navigateToProjectDetail } = useUI();
  const [series, setSeries] = useState({ of: null, list: [] });
  const project = article?.project_id;
  const isPodcast = !!article?.podcast || article?.blocks?.some((b) => b.block_type === 'podcast');

  useEffect(() => {
    if (!project || !isPodcast) return undefined;
    let here = true;
    axiosInstance.get('/magazine-article', { params: { project_id: project } })
      .then(({ data }) => { if (here) setSeries({ of: project, list: inOrder((data.data || []).filter((a) => a.podcast)) }); })
      .catch(() => { /* it's heard the same without them */ });
    return () => { here = false; };
  }, [project, isPodcast]);

  const list = isPodcast && series.of === project ? series.list : [];
  const others = list.filter((a) => a.id_article !== article.id_article);
  if (!others.length) return null;

  const at = Math.max(0, list.findIndex((a) => a.id_article === article.id_article));
  const from = Math.min(Math.max(0, at - 2), Math.max(0, list.length - SHOWN));
  const shown = list.slice(from, from + SHOWN);
  const seeAll = async () => {
    const { data } = await axiosInstance.get(`/magazine-project/by-id/${project}`);
    if (!data?.data) return;
    setSelectedProject(data.data);
    navigateToProjectDetail();
  };

  return (
    <section className="podcast-series" aria-labelledby="podcast-series-title">
      <h2 className="podcast-series__title" id="podcast-series-title">{articleProjectTitle(article, i18n.language) || t('podcast.episodes', 'Episodios')}</h2>
      <EpisodeList articles={shown} current={article.id_article} disabled={preview} />
      {list.length > shown.length && !preview && (
        <button type="button" className="podcast-series__all" onClick={seeAll}>
          {t('podcast.seeAll', { count: list.length, defaultValue: 'Ver los {{count}} episodios' })}
        </button>
      )}
    </section>
  );
}
