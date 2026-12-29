// front-end/src/components/podcast/playback.js
//
// A podcast's sound, apart from what's on screen: that's why it goes on while
// the reader moves around the magazine. The big player (PodcastPlayer.jsx, on
// the article) and the small one (MiniPlayer.jsx, on every page) are two sets
// of controls for the same Playback. There's one «now»: the last one that was
// started; whoever wants to know what sounds, asks useNow() / useSounding().
import { useSyncExternalStore } from 'react';
import { announceAudioStart, onOtherAudioStart } from '../../paisaje/integration/exclusiveAudio';
import { audioSrc } from './podcastData';

export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const BACK = 15;
export const FORWARD = 30;

// Kept on the device: where each one was left, the speed and the volume.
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

let now = null;
const watchers = new Set(); // of `now` and of what happens to it
const tellWatchers = () => watchers.forEach((f) => f());
const setNow = (playback) => { now = playback; tellWatchers(); };

const onScreen = new Set(); // the ones with a big player
let phoneControls = null; // whose the lock screen's are

export class Playback {
  /**
   * @param id        the audio's (where it was left is kept under it)
   * @param remember  keep and use where it was left, and go on sounding on
   *                  other pages (not in the creator)
   */
  constructor({ id, src, duration, remember = true }) {
    this.id = id;
    this.src = src;
    this.total = duration || 0;
    this.remember = remember;
    this.piece = {}; // { article, title, artist, artwork }
    this.used = false; // listened to or moved: only then is its place kept
    this.kept = 0;
    this.off = null; // what it listens to while it's awake
    this.onGo = null; // the wave's way of moving, while there's one
    this.listeners = new Set();

    const left = remember ? Number(memory.get(id)) : 0;
    const from = left > 5 && left < this.total - 20 ? left : 0;
    this.start = from || null; // where to, while the audio hasn't come yet
    this.state = {
      playing: false,
      waiting: false, // for the audio to come
      failed: false,
      time: from,
      rate: startingRate(),
      volume: startingVolume(),
      muted: false,
      seen: false // its big player is in view
    };

    const audio = document.createElement('audio');
    audio.preload = 'none';
    audio.src = src;
    audio.defaultPlaybackRate = this.state.rate;
    audio.playbackRate = this.state.rate;
    audio.volume = this.state.volume;
    if (from) audio.currentTime = from;
    audio.addEventListener('loadedmetadata', () => {
      // Safari forgets the point asked for before the audio came.
      const to = this.start;
      this.start = null;
      if (to !== null && Math.abs(audio.currentTime - to) > 1) audio.currentTime = to;
    });
    audio.addEventListener('play', () => this.started());
    audio.addEventListener('pause', () => { this.set({ playing: false, waiting: false }); this.keep(); });
    audio.addEventListener('waiting', () => this.set({ waiting: true }));
    audio.addEventListener('playing', () => this.set({ waiting: false }));
    audio.addEventListener('ended', () => { this.set({ playing: false }); this.keep(); if (this === now) leave(this); });
    audio.addEventListener('error', () => {
      // Asked for again from here when it's played (a phone in a tunnel).
      if (!this.state.playing && !this.state.waiting) return;
      this.start = this.state.time;
      this.set({ failed: true, playing: false, waiting: false });
    });
    audio.addEventListener('timeupdate', () => {
      if (this.start !== null) return; // still on its way to where it was
      this.set({ time: audio.currentTime });
      if (!audio.paused && Date.now() - this.kept > 5000) { this.kept = Date.now(); this.keep(); }
    });
    this.audio = audio;
  }

  subscribe = (f) => { this.listeners.add(f); return () => this.listeners.delete(f); };
  get = () => this.state;
  set(patch) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((f) => f());
    if (this === now) tellWatchers();
  }

  play = () => {
    this.wake();
    this.set({ failed: false });
    if (!this.audio.getAttribute('src')) this.audio.src = this.src;
    else if (this.audio.error) this.audio.load();
    this.audio.play().catch((err) => {
      if (err?.name !== 'AbortError') this.set({ failed: true, playing: false, waiting: false });
    });
  };
  pause = () => this.audio.pause();
  toggle = () => (this.state.playing ? this.pause() : this.play());

  go = (to) => {
    const at = Math.min(Math.max(0, to), Math.max(0, this.total - 0.5));
    this.moved(at);
    if (this.onGo) this.onGo(at);
    else this.audio.currentTime = at;
  };
  by = (seconds) => this.go((this.start ?? this.audio.currentTime) + seconds);
  /** It's been moved (by the wave itself, or by go). */
  moved(at) {
    this.wake();
    this.used = true;
    if (!this.audio.readyState) this.start = at;
    this.set({ time: at });
  }

  setRate = (rate) => {
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
    memory.set('rate', rate);
    this.set({ rate });
  };
  setVolume = (volume) => {
    this.audio.volume = volume;
    this.audio.muted = false;
    memory.set('volume', volume);
    this.set({ volume, muted: false });
  };
  setMuted = (muted) => {
    this.audio.muted = muted;
    this.set({ muted });
  };

  keep = () => {
    if (!this.remember || !this.used) return;
    const at = this.start ?? this.audio.currentTime;
    if (at > 5 && at < this.total - 20) memory.set(this.id, Math.floor(at));
    else memory.drop(this.id);
  };

  started() {
    this.used = true;
    this.set({ playing: true });
    if (this.remember && now !== this) {
      const before = now;
      setNow(this);
      if (before) {
        before.pause();
        if (!onScreen.has(before)) before.rest();
      }
    }
    announceAudioStart(this);
    // The page's plain players (a micro-perfil's audio, a video) don't hear that.
    document.querySelectorAll('audio, video').forEach((el) => { if (!el.paused && !el.muted) el.pause(); });
    this.takePhoneControls();
  }

  // The phone's lock screen, the headphones' buttons.
  takePhoneControls() {
    const ms = navigator.mediaSession;
    if (!ms || typeof MediaMetadata === 'undefined') return;
    phoneControls = this;
    const { title, artist, artwork } = this.piece;
    ms.metadata = new MediaMetadata({ title: title || '', artist: artist || 'La Rabia', artwork: artwork ? [{ src: artwork }] : [] });
    const handlers = {
      play: this.play, pause: this.pause,
      seekbackward: () => this.by(-BACK), seekforward: () => this.by(FORWARD),
      seekto: (e) => this.go(e.seekTime)
    };
    for (const [action, fn] of Object.entries(handlers)) {
      try { ms.setActionHandler(action, fn); } catch { /* not in this browser */ }
    }
  }
  leavePhoneControls() {
    if (phoneControls !== this) return;
    phoneControls = null;
    const ms = navigator.mediaSession;
    ms.metadata = null;
    for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto']) {
      try { ms.setActionHandler(action, null); } catch { /* not in this browser */ }
    }
  }

  /** From the first time it's touched: one sound at a time, and its place kept
   *  if the page is closed. */
  wake() {
    if (this.off) return;
    const other = onOtherAudioStart(this, this.pause);
    const plain = (e) => { if (e.target !== this.audio && !e.target.muted) this.pause(); };
    document.addEventListener('play', plain, true);
    window.addEventListener('pagehide', this.keep);
    this.off = () => {
      other();
      document.removeEventListener('play', plain, true);
      window.removeEventListener('pagehide', this.keep);
    };
  }
  /** Nobody has it any more: it stops, and stops downloading. */
  rest() {
    this.keep();
    const at = this.start ?? this.audio.currentTime;
    this.used = false;
    this.pause();
    this.off?.();
    this.off = null;
    this.leavePhoneControls();
    if (this.audio.networkState === 1 || this.audio.networkState === 2) {
      this.start = at;
      this.audio.removeAttribute('src');
      this.audio.load();
    }
  }

  /** A big player takes it. Returns how to leave it: what was started goes on. */
  attach() {
    onScreen.add(this);
    this.set({ seen: true });
    return () => {
      onScreen.delete(this);
      this.onGo = null;
      this.set({ seen: false });
      if (this !== now) this.rest();
    };
  }
  get attached() { return onScreen.has(this); }
}

/** «Dejar de escuchar», or it's over. */
export function leave(playback) {
  if (now !== playback) return;
  setNow(null);
  playback.pause();
  if (onScreen.has(playback)) playback.leavePhoneControls();
  else playback.rest();
}

/** The one there is of this audio, or a new one. */
export function playbackOf(options) {
  if (options.remember !== false) {
    if (now?.id === options.id) return now;
    for (const p of onScreen) if (p.remember && p.id === options.id) return p;
  }
  return new Playback(options);
}

/** Play (or pause) an article's podcast from a list, without opening it.
 *  `about`: { title, artist, artwork } */
export function listen(article, about) {
  const { audioId, audio, duration } = article.podcast;
  const playback = playbackOf({ id: audioId, src: audioSrc(audio), duration });
  playback.piece = { ...about, article };
  playback.toggle();
}

const watch = (f) => { watchers.add(f); return () => watchers.delete(f); };
/** The last podcast that was started, or null. */
export const useNow = () => useSyncExternalStore(watch, () => now);
/** The audio that's sounding this moment (its id), or null. */
export const useSounding = () => useSyncExternalStore(watch, () => (now?.state.playing ? now.id : null));
export const usePlayback = (playback) => useSyncExternalStore(playback.subscribe, playback.get);
