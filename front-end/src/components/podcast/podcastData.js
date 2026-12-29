// front-end/src/components/podcast/podcastData.js
//
// Podcasts (back-end controllers/podcast/): the data of a 'podcast' block, its
// audio's address and what's asked to the server about them.
import axiosInstance from '../../utils/axiosConfig';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const audioSrc = (path) => (!path || /^https?:/.test(path) ? path || '' : `${API}${path}`);

/** `podcast_data` is a JSON string from the server, an object while editing. */
export function parsePodcast(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

/** It can be saved once its audio is processed. */
export const isPodcastComplete = (raw) => !!parsePodcast(raw)?.audioId;

/** What the server keeps of it (always written the same way: the drafts that
 *  save themselves compare it). */
export const podcastForSave = (raw) => {
  const p = parsePodcast(raw) || {};
  return JSON.stringify({ audioId: p.audioId || null, episode: p.episode ?? null, reviewed: p.reviewed === true });
};

/** 65 → 1:05 · 3725 → 1:02:05 */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** How long it is, in words: «42 min», «1 h 5 min». */
export function lasts(seconds, t) {
  const min = Math.max(1, Math.round((Number(seconds) || 0) / 60));
  return min < 60
    ? t('podcast.minutes', { min, defaultValue: '{{min}} min' })
    : t('podcast.hours', { h: Math.floor(min / 60), min: min % 60, defaultValue: '{{h}} h {{min}} min' });
}

/** Its line on a card: «Episodio 3 · 42 min» (the number, only in a series). */
export function podcastLine(article, t) {
  const p = article?.podcast;
  if (!p) return '';
  return [
    article.project_id && p.episode !== null && p.episode !== undefined
      ? t('podcast.episode', { n: p.episode, defaultValue: 'Episodio {{n}}' })
      : t('podcast.name', 'Podcast'),
    p.duration ? lasts(p.duration, t) : ''
  ].filter(Boolean).join(' · ');
}

/** A series in order: by its numbers; the ones without, as they came. */
export const inOrder = (articles) => [...articles].sort((a, b) => (
  (a.podcast?.episode ?? Infinity) - (b.podcast?.episode ?? Infinity) || a.id_article - b.id_article
) || 0);

// ---- The server ----
// Who's asking (axiosConfig.js only says it by itself on writes): the
// creator's questions are for the team, and a draft's transcript, for its own.
const me = () => {
  let id = null;
  try { id = JSON.parse(localStorage.getItem('currentUser') || 'null')?.id_user; } catch { /* nobody */ }
  return id ? { 'x-user-id': id } : {};
};
const ask = async (path, params = {}) => (await axiosInstance.get(`/podcast/${path}`, { params, headers: me() })).data.data;

export const getPodcastAudio = (audioId, { brief = false } = {}) => ask(`audio/${audioId}`, brief ? { brief: 1 } : {});
export const getTranscript = (idBlock) => ask(`transcript/${idBlock}`);
export const getNextEpisode = (projectId) => ask('next-episode', { project: projectId });
export const transcribeAgain = async (audioId, lang) => (
  await axiosInstance.post(`/podcast/audio/${audioId}/transcribe`, { lang })).data.data;
