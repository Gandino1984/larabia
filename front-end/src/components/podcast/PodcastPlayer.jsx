// front-end/src/components/podcast/PodcastPlayer.jsx
//
// The podcast's player: its wave (wavesurfer.js, BSD-3) to go to any point of
// it, play, back 15 s / forward 30 s, speed and volume. The wave comes worked
// out by the server (`peaks`): the audio is only downloaded as it's listened
// to. It remembers where each one was left, and the speed and volume chosen;
// the phone's own controls (lock screen, headphones) work too.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import WaveSurfer from 'wavesurfer.js';
import { announceAudioStart, onOtherAudioStart } from '../../paisaje/integration/exclusiveAudio';
import { clock } from './podcastData';
import './PodcastPlayer.css';

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const BACK = 15;
const FORWARD = 30;
const STEP = 5; // arrow keys

const memory = {
  get: (key) => { try { return localStorage.getItem(`larabia_podcast_${key}`); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(`larabia_podcast_${key}`, value); } catch { /* private window */ } },
  drop: (key) => { try { localStorage.removeItem(`larabia_podcast_${key}`); } catch { /* private window */ } }
};
const startingRate = () => (RATES.includes(Number(memory.get('rate'))) ? Number(memory.get('rate')) : 1);
const startingVolume = () => {
  const v = memory.get('volume');
  return v !== null && Number(v) >= 0 && Number(v) <= 1 ? Number(v) : 1;
};

/**
 * @param id        the audio's (where it was left is kept under it)
 * @param remember  keep and use where it was left (not in the creator)
 * @param onTime    (seconds, playing) a few times a second
 * ref: { playFrom(seconds) }
 */
const PodcastPlayer = forwardRef(function PodcastPlayer({ id, src, duration, peaks, title, artist, artwork, remember = true, onTime }, ref) {
  const { t, i18n } = useTranslation();
  const box = useRef(null);
  const audio = useRef(null);
  const wave = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false); // for the audio to come
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(startingRate);
  const [volume, setVolume] = useState(startingVolume);
  const [muted, setMuted] = useState(false);
  const total = duration || 0;
  const used = useRef(false); // listened to or moved: only then is its place kept
  const start = useRef(null); // where to, while the audio hasn't come yet
  const tell = useRef(onTime);
  tell.current = onTime;

  // The wave, on its own <audio>.
  useEffect(() => {
    const el = audio.current;
    if (!box.current || !el) return undefined;
    const colors = getComputedStyle(box.current);
    const ws = WaveSurfer.create({
      container: box.current,
      media: el,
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
    wave.current = ws;
    const left = remember ? Number(memory.get(id)) : 0;
    const from = left > 5 && left < total - 20 ? left : 0;
    used.current = false;
    start.current = from || null;
    if (from) ws.setTime(from);
    setTime(from);
    setFailed(false);
    const off = ws.on('interaction', (to) => {
      used.current = true;
      if (!el.readyState) start.current = to;
      setTime(to);
    });
    return () => {
      off();
      ws.destroy();
      wave.current = null;
    };
    // `peaks` come with the audio: the same id, the same wave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, src]);

  useEffect(() => {
    if (audio.current) {
      audio.current.playbackRate = rate;
      audio.current.defaultPlaybackRate = rate;
    }
    memory.set('rate', rate);
  }, [rate, id]);
  useEffect(() => {
    if (audio.current) {
      audio.current.volume = volume;
      audio.current.muted = muted;
    }
    memory.set('volume', volume);
  }, [volume, muted, id]);

  const keep = useCallback(() => {
    if (!remember || !used.current || !audio.current) return;
    const at = start.current ?? audio.current.currentTime;
    if (at > 5 && at < total - 20) memory.set(id, Math.floor(at));
    else memory.drop(id);
  }, [id, remember, total]);

  const play = useCallback(() => {
    setFailed(false);
    audio.current?.play().catch((err) => {
      if (err?.name !== 'AbortError') setFailed(true);
    });
  }, []);
  const pause = useCallback(() => audio.current?.pause(), []);
  const go = useCallback((to) => {
    const at = Math.min(Math.max(0, to), Math.max(0, total - 0.5));
    used.current = true;
    if (!audio.current?.readyState) start.current = at;
    wave.current?.setTime(at);
    setTime(at);
    tell.current?.(at, !audio.current?.paused);
  }, [total]);
  const by = useCallback((seconds) => go((start.current ?? audio.current?.currentTime ?? 0) + seconds), [go]);
  useImperativeHandle(ref, () => ({ playFrom: (at) => { go(at); play(); } }), [go, play]);

  // One sound at a time on the page.
  const source = useRef({});
  useEffect(() => onOtherAudioStart(source.current, pause), [pause]);

  // The phone's lock screen, the headphones' buttons.
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!playing || !ms || typeof MediaMetadata === 'undefined') return undefined;
    ms.metadata = new MediaMetadata({ title: title || '', artist: artist || 'La Rabia', artwork: artwork ? [{ src: artwork }] : [] });
    const handlers = {
      play, pause,
      seekbackward: () => by(-BACK), seekforward: () => by(FORWARD),
      seekto: (e) => go(e.seekTime)
    };
    for (const [action, fn] of Object.entries(handlers)) {
      try { ms.setActionHandler(action, fn); } catch { /* not in this browser */ }
    }
    return undefined;
  }, [playing, title, artist, artwork, play, pause, by, go]);
  useEffect(() => () => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    ms.metadata = null;
    for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto']) {
      try { ms.setActionHandler(action, null); } catch { /* not in this browser */ }
    }
  }, []);
  // On leaving, where it was.
  useEffect(() => {
    window.addEventListener('pagehide', keep);
    return () => {
      window.removeEventListener('pagehide', keep);
      keep();
    };
  }, [keep]);

  const kept = useRef(0);
  const onTimeUpdate = () => {
    const at = audio.current.currentTime;
    setTime(at);
    tell.current?.(at, !audio.current.paused);
    if (Date.now() - kept.current > 5000) {
      kept.current = Date.now();
      if (!audio.current.paused) keep();
    }
  };

  const onWaveKey = (e) => {
    const move = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP, PageDown: -FORWARD, PageUp: FORWARD }[e.key];
    if (move) by(move);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(total);
    else if (e.key === ' ' || e.key === 'Enter') (playing ? pause : play)();
    else return;
    e.preventDefault();
  };

  const playLabel = playing ? t('podcast.pause', 'Pausar') : t('podcast.play', 'Escuchar');
  return (
    <div className={`podcast-player ${playing ? 'is-playing' : ''} ${waiting ? 'is-waiting' : ''}`} role="group" aria-label={t('podcast.player', 'Reproductor del podcast')}>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onLoadedMetadata={() => {
          // Safari forgets the point asked for before the audio came.
          const to = start.current;
          start.current = null;
          if (to !== null && Math.abs(audio.current.currentTime - to) > 1) audio.current.currentTime = to;
        }}
        onPlay={() => { used.current = true; announceAudioStart(source.current); setPlaying(true); }}
        onPause={() => { setPlaying(false); setWaiting(false); keep(); }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onEnded={() => { setPlaying(false); keep(); }}
        onTimeUpdate={onTimeUpdate}
        onError={() => { if (playing || waiting) setFailed(true); }}
      />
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
            <button type="button" className="podcast-player__mute" onClick={() => setMuted((m) => !m)} aria-pressed={muted}
              aria-label={muted ? t('podcast.unmute', 'Activar el sonido') : t('podcast.mute', 'Silenciar')}
              title={muted ? t('podcast.unmute', 'Activar el sonido') : t('podcast.mute', 'Silenciar')}>
              {muted || volume === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
            </button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume}
              style={{ '--level': `${(muted ? 0 : volume) * 100}%` }}
              onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }}
              aria-label={t('podcast.volume', 'Volumen')} />
          </span>
        </span>
      </div>
      {failed && <p className="podcast-player__error" role="alert">{t('podcast.failed', 'No se ha podido reproducir el audio. Comprueba tu conexión y vuelve a intentarlo.')}</p>}
    </div>
  );
});

export default PodcastPlayer;
