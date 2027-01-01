// front-end/src/utils/viewMemory.js
//
// Where the reader is, kept with the tab, so reloading stays there instead of
// going back to the landing page (2027-01-01). It's in the browser's own
// history entry (history.state): it survives a reload and coming back from
// another site. A new visit — typing the address, opening a link — starts at
// the landing page as always, in the same tab too. Only ids and names of
// pages: what they show is asked for again, with the permissions of whoever
// is signed in now.
//
//   place  the page (UIContext `place` + the ids of what's open) —
//          hooks/useViewMemory.js keeps it and goes back to it
//   parts  what a page wants back besides: its tab, its step… —
//          hooks/useKeptPart.js
//
// How far down it was goes in sessionStorage: it's written as the page closes.

const KEY = 'larabia';
const SCROLL_KEY = 'larabia_scroll';
// Links that say themselves where to go (App.jsx).
const LINKS = ['article', 'exhibition', 'workshop', 'legal', 'author_invitation', 'newsletter_unsubscribe', 'join'];

const stored = () => {
  try { return window.history.state?.[KEY] || {}; } catch { return {}; }
};
const store = (next) => {
  try { window.history.replaceState({ ...window.history.state, [KEY]: next }, ''); } catch { /* not kept */ }
};

/** Whether an address (its `?…`) is one of the magazine's links. */
export const isLink = (search) => {
  const params = new URLSearchParams(search || '');
  return LINKS.some((name) => params.has(name));
};

// A visit, not a reload nor the browser's «back». Going to the address the
// tab already had keeps its history entry, memory included: this tells them
// apart. (Not every browser says it: then, what was kept counts.)
const isVisit = () => window.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'navigate';

// As it was when the page was loaded, before anything else writes on it.
const readAtLoad = () => {
  try {
    if (isVisit() || isLink(window.location.search)) { store({}); return {}; }
    const { place, parts } = stored();
    if (!place || typeof place.view !== 'string') return {};
    const y = Number(window.sessionStorage.getItem(SCROLL_KEY));
    return { place, parts: { ...parts }, y: y > 0 ? y : 0 };
  } catch { return {}; }
};
const atLoad = readAtLoad();

/** The page to go back to, or null (a new visit). */
export const placeAtLoad = () => atLoad.place || null;
export const scrollAtLoad = () => atLoad.y || 0;
export const keepPlace = (place) => store({ ...stored(), place });
export const keepScroll = () => {
  try { window.sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY))); } catch { /* not kept */ }
};

export const partAtLoad = (name) => atLoad.parts?.[name] || null;
export const keepPart = (name, value) => {
  const now = stored();
  store({ ...now, parts: { ...now.parts, [name]: value } });
};
/** The page that kept it has closed: next time it opens as usual. */
export const forgetPart = (name) => {
  if (atLoad.parts) delete atLoad.parts[name];
  const { parts, ...now } = stored();
  if (!parts || !(name in parts)) return;
  const { [name]: gone, ...rest } = parts;
  store({ ...now, parts: rest });
};
/** It wasn't possible to go back there: nor to its parts. */
export const forgetAtLoad = () => { atLoad.parts = {}; atLoad.y = 0; };

// ── Where each page's «Volver» leads ──
const BACK = {
  articleDetail: (p) => p.previousView,
  authorProfile: (p) => p.previousView,
  authorPublications: (p) => p.previousView,
  authorEditor: (p) => p.previousView,
  projectDetail: (p) => p.projectBackView,
  editor: (p) => (p.editorReturnTo === 'project' ? 'projectDetail' : null)
};
/** The page and the ones behind it: what they show has to be there too. */
export const pagesBehind = (place) => {
  const pages = [];
  let view = place?.view;
  while (view && !pages.includes(view)) {
    pages.push(view);
    view = BACK[view]?.(place);
  }
  return pages;
};

// Signed out meanwhile, or what it showed is gone: the nearest page.
const SIGNED_IN_ONLY = { workshopDetail: 'talleres', workshopEditor: 'talleres', authorEditor: 'authors', myGallery: 'gallery', editor: 'home', admin: 'home' };
const INSTEAD = { articleDetail: 'articlesList', projectDetail: 'projectsList', workshopDetail: 'talleres', authorProfile: 'authors', authorEditor: 'authors' };

/** The page that can be opened now (`signedIn`), for the one that was. */
export const allowedView = (view, signedIn) => {
  if (signedIn) return view === 'login' ? 'home' : view;
  return SIGNED_IN_ONLY[view] || view;
};

/**
 * The place, without what couldn't be loaded (`missing`: pages whose
 * article, project… didn't come).
 */
export const withoutMissing = (place, missing) => {
  if (missing.includes(place.view)) {
    return { ...place, view: INSTEAD[place.view] || 'home', previousView: 'home', projectBackView: 'home' };
  }
  const still = (view) => (missing.includes(view) ? 'home' : view);
  return { ...place, previousView: still(place.previousView), projectBackView: still(place.projectBackView) };
};
