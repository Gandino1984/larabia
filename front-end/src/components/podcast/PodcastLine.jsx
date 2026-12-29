// front-end/src/components/podcast/PodcastLine.jsx
//
// A podcast's line on its card: «Episodio 3 · 42 min». Nothing for the rest.
import { useTranslation } from 'react-i18next';
import { Headphones } from 'lucide-react';
import { podcastLine } from './podcastData';
import './PodcastLine.css';

export default function PodcastLine({ article }) {
  const { t } = useTranslation();
  const line = podcastLine(article, t);
  return line ? (
    <span className="podcast-line">
      <Headphones size={16} aria-hidden="true" />
      {line}
    </span>
  ) : null;
}
