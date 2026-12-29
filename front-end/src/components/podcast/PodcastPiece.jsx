// front-end/src/components/podcast/PodcastPiece.jsx
//
// A podcast as readers have it: the player and, under it, its transcript.
// Loaded on demand (wavesurfer.js comes with it).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PodcastPlayer from './PodcastPlayer';
import PodcastTranscript from './PodcastTranscript';
import { audioSrc, parsePodcast } from './podcastData';

export default function PodcastPiece({ block, article, title, artist, artwork }) {
  const { t } = useTranslation();
  const player = useRef(null);
  const [at, setAt] = useState({ time: 0, playing: false });
  const audio = block.podcast;
  if (!audio) return <p className="podcast-text__coming" role="alert">{t('podcast.noAudio', 'El audio de este podcast no está disponible ahora mismo.')}</p>;
  return (
    <div className="podcast-piece">
      <PodcastPlayer
        ref={player}
        id={parsePodcast(block.podcast_data)?.audioId}
        src={audioSrc(audio.audioUrl)}
        duration={audio.duration}
        peaks={audio.peaks}
        article={article}
        title={title}
        artist={artist}
        artwork={artwork}
        onTime={(time, playing) => setAt({ time, playing })}
      />
      <PodcastTranscript
        idBlock={block.id_block}
        info={audio.transcript}
        time={at.time}
        playing={at.playing}
        onGo={(seconds) => player.current?.playFrom(seconds)}
      />
    </div>
  );
}
