// front-end/src/utils/articleBlocks.js
//
// The blocks of an article in the creator: who each one is, when it counts as
// content and what is stored of it. Shared by the creator's «save» and by the
// drafts that save themselves (components/admin/useDraftAutosave.js).
import { isPieceComplete, parseSoundscape, pieceForSave } from '../paisaje/integration/soundscape';
import { isPodcastComplete, podcastForSave } from '../components/podcast/podcastData';

/**
 * A block's name while it's being edited: the one it was given here when it
 * was added (`tempId`, kept after it's saved, so that saving never remounts
 * the field someone is writing in) or, if it came from the server, its id.
 */
export const blockKey = (block) => block?.tempId || block?.id_block;

/** It counts as content once it has something in it (empty ones aren't saved). */
export const isBlockComplete = (block) => {
  const filled = (text) => !!(text && text.trim() !== '');
  if (block.block_type === 'text') return filled(block.content);
  if (block.block_type === 'image') return filled(block.image_url);
  if (block.block_type === 'iframe') return filled(block.iframe_url);
  if (block.block_type === 'paisaje') return isPieceComplete(block.soundscape_data);
  if (block.block_type === 'podcast') return isPodcastComplete(block.podcast_data);
  if (block.block_type === 'comic_panel') {
    if (block.interaction_type === 'iframe') return filled(block.interaction_data);
    if (block.soundscape_data) return isPieceComplete(block.soundscape_data);
    return filled(block.image_url);
  }
  return false;
};

/** What is stored of a block (all but its article and its place in it). */
export const blockFields = (block) => ({
  block_type: block.block_type,
  content: block.content,
  image_alt: block.image_alt,
  image_caption: block.image_caption,
  iframe_url: block.iframe_url,
  iframe_width: block.iframe_width,
  iframe_height: block.iframe_height,
  // Interactive panel fields
  is_interactive: block.is_interactive || false,
  interaction_type: block.interaction_type || null,
  interaction_data: block.interaction_data || null,
  // Audio configuration fields
  audio_stop_panel: block.audio_stop_panel || null,
  audio_mode: block.audio_mode || null,
  // Text / caption / alt in other languages.
  translations_block: block.translations_block || null,
  // Micro-perfiles: the audio's caption, the person's web and Instagram.
  ...(block.block_type === 'image' && {
    audio_caption: block.audio_caption ?? null,
    profile_website: block.profile_website ?? null,
    profile_instagram: block.profile_instagram ?? null
  }),
  // A podcast; its transcript only once it's been corrected here (what was
  // corrected before stays on the server).
  ...(block.block_type === 'podcast' && {
    podcast_data: podcastForSave(block.podcast_data),
    ...(block.podcast_transcript !== undefined && { podcast_transcript: block.podcast_transcript })
  }),
  // Paisaje sonoro (article format / comic panel): the server checks and
  // normalises it, and sets image_url to its reference image.
  ...(block.soundscape_data
    ? { soundscape_data: JSON.stringify(pieceForSave(parseSoundscape(block.soundscape_data))) }
    : { image_url: block.image_url })
});

const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The fields of `now` that differ from `before` (null: none). */
export const changedFields = (now, before) => {
  const out = {};
  for (const key of new Set([...Object.keys(now), ...Object.keys(before)])) {
    if (!same(now[key], before[key])) out[key] = now[key] ?? null;
  }
  return Object.keys(out).length ? out : null;
};
