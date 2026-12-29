// @vitest-environment jsdom
// front-end/src/components/podcast/playback.test.js
//
// The sound that outlives its page. jsdom doesn't play: its <audio> is told
// what a browser's would do.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { announceAudioStart } from '../../paisaje/integration/exclusiveAudio';
import { Playback, leave, listen, playbackOf } from './playback';

const proto = window.HTMLMediaElement.prototype;
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(proto, 'load').mockImplementation(() => {});
  vi.spyOn(proto, 'play').mockImplementation(function play() {
    this.sounding = true;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(proto, 'pause').mockImplementation(function pause() {
    if (!this.sounding) return;
    this.sounding = false;
    this.dispatchEvent(new Event('pause'));
  });
});
const make = (id, extra) => new Playback({ id, src: `http://x/${id}.m4a`, duration: 600, ...extra });
const heard = (p, at) => { p.start = null; Object.defineProperty(p.audio, 'currentTime', { value: at, writable: true, configurable: true }); };
const kept = (id) => localStorage.getItem(`larabia_podcast_${id}`);

describe('playback', () => {
  it('goes on when its page is left, and is found again', () => {
    const p = playbackOf({ id: 'a', src: 'http://x/a.m4a', duration: 600 });
    const off = p.attach();
    p.play();
    off();
    expect(p.state.playing).toBe(true);
    expect(playbackOf({ id: 'a' })).toBe(p);
    leave(p);
    expect(p.state.playing).toBe(false);
    expect(playbackOf({ id: 'a', src: 'http://x/a.m4a', duration: 600 })).not.toBe(p);
  });
  it('one that was never started goes with its page', () => {
    const p = make('b');
    p.attach()();
    expect(playbackOf({ id: 'b', src: 'x', duration: 600 })).not.toBe(p);
  });
  it('the creator’s stops with its page', () => {
    const p = make('c', { remember: false });
    const off = p.attach();
    p.play();
    heard(p, 90);
    off();
    expect(p.state.playing).toBe(false);
    expect(kept('c')).toBe(null);
  });
  it('one at a time: a new one takes the place of the one before, whose point is kept', () => {
    const [first, second] = [make('d'), make('e')];
    first.play();
    heard(first, 120);
    second.play();
    expect([first.state.playing, second.state.playing]).toEqual([false, true]);
    expect(kept('d')).toBe('120');
    expect(playbackOf({ id: 'e' })).toBe(second);
    announceAudioStart({}); // a soundscape
    expect(second.state.playing).toBe(false);
    leave(second);
  });
  it('starts where it was left, not at its very end', () => {
    localStorage.setItem('larabia_podcast_f', '200');
    localStorage.setItem('larabia_podcast_g', '590');
    expect(make('f').state.time).toBe(200);
    expect(make('g').state.time).toBe(0);
  });
  it('from a list: plays, and pauses', () => {
    const article = { id_article: 1, podcast: { audioId: 'h', audio: '/h.m4a', duration: 600 } };
    listen(article, { title: 'H' });
    const p = playbackOf({ id: 'h' });
    expect(p.state.playing).toBe(true);
    expect(p.piece.article).toBe(article);
    listen(article, { title: 'H' });
    expect(p.state.playing).toBe(false);
    leave(p);
  });
});
