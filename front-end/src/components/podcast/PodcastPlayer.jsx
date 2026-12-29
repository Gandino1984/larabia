// front-end/src/components/podcast/PodcastPlayer.jsx
//
// The podcast's player: its wave (wavesurfer.js, BSD-3) to go to any point of
// it, play, back 15 s / forward 30 s, speed and volume. The wave comes worked
// out by the server (`peaks`): the audio is only downloaded as it's listened
// to. The sound itself isn't here (playback.js): on leaving this page it goes
// on, and MiniPlayer.jsx has its controls.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import WaveSurfer from 'wavesurfer.js';
import { BACK, FORWARD, RATES, playbackOf, usePlayback } from './playback';
import { clock } from './podcastData';
import './PodcastPlayer.css';

const STEP = 5; // arrow keys

/**
 * @param id        the audio's (where it was left is kept under it)
 * @param article   the one it belongs to: the small player leads back to it
 * @param remember  keep and use where it was left, and go on sounding on
 *                  other pages (not in the creator)
 * @param onTime    (seconds, playing) a few times a second
 * ref: { playFrom(seconds) }
 */
const PodcastPlayer = forwardRef(function PodcastPlayer({ id, src, duration, peaks, article, title, artist, artwork, remember = true, onTime }, ref) {
  const { t, i18n } = useTranslation();
  const root = useRef(null);
  const box = useRef(null);
  // The one that's sounding, if it's this one's.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const playback = useMemo(() => playbackOf({ id, src, duration, remember }), [id, src]);
  const { playing, waiting, failed, time, rate, volume, muted } = usePlayback(playback);
  const { play, pause, go, by, setRate, setVolume, setMuted } = playback;
  const total = duration || 0;

  useEffect(() => { playback.piece = { article, title, artist, artwork }; }, [playback, article, title, artist, artwork]);
  useEffect(() => playback.attach(), [playback]);
  useEffect(() => { onTime?.(time, playing); }, [time, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({ playFrom: (at) => { go(at); play(); } }), [go, play]);

  // The wave, on that sound.
  useEffect(() => {
    if (!box.current) return undefined;
    const colors = getComputedStyle(box.current);
    const ws = WaveSurfer.create({
      container: box.current,
      media: playback.audio,
      peaks: [peaks?.length ? peaks : [0, 0]],
      duration: total || 1,
      height: 'auto',
      waveColor: colors.getPropertyValue('--podcast-wave').trim() || '#ffffff',
      progressColor: colors.getPropertyValue('--podcast-heard').trim() || '#c2410c',
      cursorColor: 'transparent',
      cursorWidth: 0,
      barWidth: 3,
      barGap: 2,
      barRadius: 2,
      barMinHeight: 2,
      normalize: true,
      dragToSeek: true,
      hideScrollbar: true
    });
    // Not heard yet: where it was left. (Being heard, the wave follows it.)
    if (!playback.audio.readyState && playback.state.time) ws.setTime(playback.state.time);
    playback.onGo = (at) => ws.setTime(at);
    const off = ws.on('interaction', (to) => playback.moved(to));
    return () => {
      off();
      playback.onGo = null;
      ws.destroy();
    };
    // `peaks` come with the audio: the same id, the same wave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback]);

  // Out of view (further down the text), the small one takes over.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const watch = new IntersectionObserver(([entry]) => playback.set({ seen: entry.intersectionRatio >= 0.5 }), { threshold: [0, 0.5, 1] });
    watch.observe(root.current);
    return () => watch.disconnect();
  }, [playback]);

  const onWaveKey = (e) => {
    const move = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP, PageDown: -FORWARD, PageUp: FORWARD }[e.key];
    if (move) by(move);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(total);
    else if (e.key === ' ' || e.key === 'Enter') playback.toggle();
    else return;
    e.preventDefault();
  };

  const playLabel = playing ? t('podcast.pause', 'Pausar') : t('podcast.play', 'Escuchar');
  return (
    <div ref={root} className={`podcast-player ${playing ? 'is-playing' : ''} ${waiting ? 'is-waiting' : ''}`} role="group" aria-label={t('podcast.player', 'Reproductor del podcast')}>
      <button type="button" className="podcast-player__play" onClick={playing ? pause : play} aria-label={playLabel} title={playLabel}>
        {playing ? <Pause size={26} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={26} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
      </button>
      <div
        ref={box}
        className="podcast-player__wave"
        role="slider"
        tabIndex={0}
        aria-label={t('podcast.position', 'Punto de la escucha')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={t('podcast.positionOf', { at: clock(time), total: clock(total), defaultValue: '{{at}} de {{total}}' })}
        onKeyDown={onWaveKey}
      />
      <div className="podcast-player__bar">
        <span className="podcast-player__time" aria-hidden="true">
          <strong>{clock(time)}</strong> / {clock(total)}
        </span>
        <span className="podcast-player__tools">
          <button type="button" className="podcast-player__jump" onClick={() => by(-BACK)}
            aria-label={t('podcast.back', { n: BACK, defaultValue: 'Atrás {{n}} segundos' })} title={t('podcast.back', { n: BACK, defaultValue: 'Atrás {{n}} segundos' })}>
            <RotateCcw size={18} aria-hidden="true" /><span aria-hidden="true">{BACK}</span>
          </button>
          <button type="button" className="podcast-player__jump" onClick={() => by(FORWARD)}
            aria-label={t('podcast.forward', { n: FORWARD, defaultValue: 'Adelante {{n}} segundos' })} title={t('podcast.forward', { n: FORWARD, defaultValue: 'Adelante {{n}} segundos' })}>
            <span aria-hidden="true">{FORWARD}</span><RotateCw size={18} aria-hidden="true" />
          </button>
          <select className="podcast-player__rate" value={rate} onChange={(e) => setRate(Number(e.target.value))}
            aria-label={t('podcast.speed', 'Velocidad')} title={t('podcast.speed', 'Velocidad')}>
            {RATES.map((r) => <option key={r} value={r}>{i18n.language?.startsWith('en') ? r : String(r).replace('.', ',')}×</option>)}
          </select>
          {/* A phone's volume is its own buttons'. */}
          <span className="podcast-player__volume">
            <button type="button" className="podcast-player__mute" onClick={() => setMuted(!muted)} aria-pressed={muted}
              aria-label={muted ? t('podcast.unmute', 'Activar el sonido') : t('podcast.mute', 'Silenciar')}
              title={muted ? t('podcast.unmute', 'Activar el sonido') : t('podcast.mute', 'Silenciar')}>
              {muted || volume === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
            </button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume}
              style={{ '--level': `${(muted ? 0 : volume) * 100}%` }}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label={t('podcast.volume', 'Volumen')} />
          </span>
        </span>
      </div>
      {failed && <p className="podcast-player__error" role="alert">{t('podcast.failed', 'No se ha podido reproducir el audio. Comprueba tu conexión y vuelve a intentarlo.')}</p>}
    </div>
  );
});

export default PodcastPlayer;
