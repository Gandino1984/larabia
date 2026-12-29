// magazine-front/src/components/magazine/comicPanels.js
//
// Which panels of a comic have to be there before it's shown. The rest load
// as they're read (usePanelsNearby): a comic is easily 40 MB of long strips.

/** Its image's width / height, when the server sent it (utils/imageSize.js):
 *  the panel keeps its place with it before the image arrives. */
export const panelRatio = (panel) => {
  const { width, height } = panel?.image_size || {};
  return width > 0 && height > 0 ? width / height : null;
};

/** Panels drawn by their own means (an embed, a paisaje sonoro). */
export const hasImage = (panel) => !!(panel?.image_url && panel.interaction_type !== 'iframe' && !panel.soundscape_data);

/**
 * The panels (in order) to wait for: from the one the reading starts at,
 * enough to fill a screen of `screenRatio` (width / height of what's seen);
 * and those of unknown size, wherever they are — arriving later they would
 * move everything after them.
 */
export function panelsToWaitFor(panels, startIndex, screenRatio) {
  const from = startIndex > 0 && startIndex < panels.length ? startIndex : 0;
  let filled = 0;
  return panels.filter((panel, i) => {
    const onScreen = i >= from && filled < screenRatio;
    if (onScreen) filled += panelRatio(panel) || 1;
    return hasImage(panel) && (onScreen || !panelRatio(panel));
  });
}
