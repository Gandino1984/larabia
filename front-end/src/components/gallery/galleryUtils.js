// magazine-front/src/components/gallery/galleryUtils.js — small helpers
// shared by the Galería's components.
import i18n from '../../i18n/config';
import { localized } from '../../utils/contentLang';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
// Texts in the reader's language (the header's) when there's a version in it
// (utils/contentLang.js, 2026-12-28); «Mi galería» asks for 'es' (the original).
const uiLang = () => i18n.language;

/** A work's image (the API gives a path: /uploads/gallery/…). */
export const workImageUrl = (path) => (!path ? null : path.startsWith('http') ? path : `${apiUrl}${path.startsWith('/') ? path : `/${path}`}`);

/** An illustration's title (a "work" in the API) — «Sin título» when it has none. */
export const workTitle = (work, t, lang = uiLang()) => localized(work?.title_work, work?.translations_work, 'title', lang) || t('gallery.untitled', 'Sin título');

/** An illustration's description ('' when it has none). */
export const workDescription = (work, lang = uiLang()) => localized(work?.description_work, work?.translations_work, 'description', lang) || '';

/** An obra's title (a "piece" in the API) — «Sin título» when it has none. */
export const pieceTitle = (piece, t, lang = uiLang()) => localized(piece?.title_piece, piece?.translations_piece, 'title', lang) || t('gallery.untitled', 'Sin título');

/** «1200 × 800 px» (nothing if the size isn't known). */
export const workSize = (work, t) => (work?.width_px && work?.height_px
  ? t('gallery.sizePx', { w: work.width_px, h: work.height_px, defaultValue: '{{w}} × {{h}} px' })
  : '');

/**
 * Props for an artist's image shown to the public: no right-click menu (no
 * «Copiar / Guardar imagen»), no dragging it out; with the .gallery-protected
 * class, no long-press menu on phones. It only makes copying harder — a
 * screenshot or the browser's developer tools still get it.
 */
const blockEvent = (e) => e.preventDefault();
export const protectedImage = {
  className: 'gallery-protected',
  draggable: false,
  onContextMenu: blockEvent,
  onDragStart: blockEvent
};

/** An exhibition's title — the artist's name when it has none. */
export const exhibitionTitle = (exhibition, lang = uiLang()) => localized(exhibition?.title, exhibition?.translations_exhibition, 'title', lang) || exhibition?.artist?.name_user || '';

/** An exhibition's statement ('' when it has none). */
export const exhibitionStatement = (exhibition, lang = uiLang()) => localized(exhibition?.statement, exhibition?.translations_exhibition, 'statement', lang) || '';

/**
 * Links to share — for everyone, signed in or not (App opens them):
 * an exhibition, one of its obras (scrolled to), one illustration (opened large).
 */
export const exhibitionLink = (exhibitionId) => `${window.location.origin}/?exhibition=${exhibitionId}`;
export const pieceLink = (exhibitionId, pieceId) => `${exhibitionLink(exhibitionId)}&piece=${pieceId}`;
export const workLink = (exhibitionId, workId) => `${exhibitionLink(exhibitionId)}&work=${workId}`;

/**
 * Shares a link: the phone's share sheet on touch screens, copied to the
 * clipboard elsewhere — or, with no clipboard access, a prompt to copy it.
 * Resolves to 'shared' | 'copied' | 'prompted' | 'cancelled'.
 */
export async function shareLink({ url, title, text, promptLabel }) {
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'; // closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    // No clipboard access (old browser, permissions): let them copy it.
    window.prompt(promptLabel, url);
    return 'prompted';
  }
}
