// front-end/src/utils/heroItems.js
//
// The home hero's slides: featured stories and Galería exhibitions, mixed in
// one order chosen in Admin › Portada (GET /magazine-article/featured?gallery=1
// gives each a `kind`: 'article' or 'exhibition').
const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';

export const isExhibitionSlide = (item) => item?.kind === 'exhibition';

/** A key that's unique across stories and exhibitions (their ids overlap). */
export const heroKey = (item) => (isExhibitionSlide(item)
  ? `exhibition-${item.id_exhibition}`
  : `article-${item?.id_article}`);

/** The slide's image as a full URL: the story's cover, or the exhibition's
 *  first illustration. null when it has none. */
export const heroImageUrl = (item) => {
  const path = isExhibitionSlide(item) ? item.cover?.image : item?.cover_image_article;
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
};

/** An exhibition's statement, shortened at a word for the slide («…»). */
export const shortStatement = (text, max = 320) => {
  const clean = String(text || '').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
};
