// front-end/src/utils/viewMemory.js
//
// The reader's way through the magazine, kept in the browser's own history
// (2027-01-01). Every page opened is an entry of it, so the browser's «back»
// and «forward» — and «Volver», that does the same — go from page to page
// instead of out of the magazine, and reloading stays on the page that was
// open instead of going to the landing page. The address is always `/`: an
// entry says what it shows in history.state.larabia, that survives a reload
// and coming back from another site. A new visit — typing the address,
// opening a link — starts with none, in the same tab too. Only ids and names
// of pages: what they show is asked for with the permissions of whoever is
// signed in now.
//
//   n      how many pages of the magazine are behind it
//   place  the page (UIContext `place` + the ids of what's open) —
//          hooks/useViewMemory.js keeps it and goes back to it
//   parts  what a page wants back besides: its tab, its step… —
//          hooks/useKeptPart.js
//   from   the page before: { view, key, title } — «Volver a …»
//
// How far down each one was goes in sessionStorage, by its `n`: it's written
// as the page is left.

const KEY = 'larabia';
const SCROLL_KEY = 'larabia_scroll';
// Links that say themselves where to go (App.jsx).
const LINKS = ['article', 'exhibition', 'workshop', 'legal', 'author_invitation', 'newsletter_unsubscribe', 'join', 'contacto'];
// Of them, the ones that open a page: it takes the landing page's place in
// the history («back» leaves the magazine, for where the link was).
const PAGE_LINKS = ['article', 'exhibition', 'workshop', 'legal'];

const stored = () => {
  try { return window.history.state?.[KEY] || {}; } catch { return {}; }
};
let written = {}; // what was last kept, whatever entry is open now
const store = (next, { push = false } = {}) => {
  written = next;
  try {
    if (push) window.history.pushState({ [KEY]: next }, '');
    else window.history.replaceState({ ...window.history.state, [KEY]: next }, '');
  } catch { /* not kept */ }
};

const has = (names, search) => {
  const params = new URLSearchParams(search || '');
  return names.some((name) => params.has(name));
};
/** Whether an address (its `?…`) is one of the magazine's links. */
export const isLink = (search) => has(LINKS, search);
export const isPageLink = (search) => has(PAGE_LINKS, search);
/** The link, once followed, out of the address bar (the entry stays). */
export const cleanAddress = (address = '/') => {
  try { window.history.replaceState(window.history.state, '', address); } catch { /* it stays */ }
};

// ── How far down ──
const scrolls = () => {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(SCROLL_KEY));
    return kept && typeof kept === 'object' ? kept : {};
  } catch { return {}; }
};
/** `n`: which page (the one open), `y`: how far down. */
export const keepScroll = (n = stored().n || 0, y = window.scrollY) => {
  try { window.sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ ...scrolls(), [n]: Math.round(y) })); } catch { /* not kept */ }
};

// ── The entry being opened: on loading the magazine, by «back» or «forward» ──

// A visit, not a reload nor the browser's «back». Going to the address the
// tab already had keeps its history entry, memory included: this tells them
// apart. (Not every browser says it: then, what was kept counts.)
const isVisit = () => window.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'navigate';

const read = ({ n, place, parts } = {}) => {
  if (!place || typeof place.view !== 'string') return {};
  const y = Number(scrolls()[n || 0]);
  return { place, parts: { ...parts }, y: y > 0 ? y : 0 };
};
// As it was when the page was loaded, before anything else writes on it.
const readAtLoad = () => {
  try {
    // Each page's height is put back by useScrollMemory, once it's there.
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    if (isVisit() || isLink(window.location.search)) { store({}); return {}; }
    return read(stored());
  } catch { return {}; }
};
let opening = readAtLoad();

/** «Back» or «forward» to an entry: what its page reads as it opens. */
export const openEntry = (entry) => { opening = read(entry); };
/** The page to go back to, or null (a new visit). */
export const placeAtLoad = () => opening.place || null;
export const scrollAtLoad = () => opening.y || 0;
export const partAtLoad = (name) => opening.parts?.[name] || null;
/** It wasn't possible to go back there: nor to its parts. */
export const forgetAtLoad = () => { opening.parts = {}; opening.y = 0; };

// ── The entry that's open ──
export const entryOf = (state) => state?.[KEY] || null;
export const entryNow = () => stored();
/** Whether there's a page of the magazine behind this one. */
export const hasPageBehind = () => (stored().n || 0) > 0;
/** It's still the same entry, showing `place`. */
export const keepPlace = (place, more = {}) => store({ ...stored(), ...more, place });
/** The parts of the page on screen, also just after leaving its entry. */
export const partsOnScreen = () => written.parts;
/** Another page: a new entry (the browser drops the ones ahead). */
export const pushPlace = (place, from = null) => store({ n: (stored().n || 0) + 1, place, from }, { push: true });

export const keepPart = (name, value) => {
  const now = stored();
  store({ ...now, parts: { ...now.parts, [name]: value } });
};
/** The page that kept it has closed: next time it opens as usual. */
export const forgetPart = (name) => {
  if (opening.parts) delete opening.parts[name];
  const { parts, ...now } = stored();
  if (!parts || !(name in parts)) return;
  const { [name]: gone, ...rest } = parts;
  store({ ...now, parts: rest });
};

// What opens next takes this page's place in the history: it's not behind it
// («Volver» with nothing behind, something deleted).
let replacing = false;
export const replaceNext = () => {
  replacing = true;
  setTimeout(() => { replacing = false; }, 0);
};
export const isReplacing = () => replacing;

// ── Who has a say before the page is left: a window on top closes first, an
// editor asks about what isn't saved (hooks/useBackGuard.js). Windows before
// pages and, of each, the last one to open first. ──
let asked = false; // it has been asked already
const guards = [];
export const addGuard = (guard, { onTop = false } = {}) => {
  const mine = { guard, onTop };
  guards.push(mine);
  return () => { guards.splice(guards.indexOf(mine), 1); };
};
/** What to do instead of leaving (a function), or null: nothing in the way. */
export const whatBeforeLeaving = () => {
  const inOrder = [...guards].reverse().sort((a, b) => b.onTop - a.onTop);
  for (const { guard } of inOrder) {
    const instead = guard();
    if (instead) return instead;
  }
  return null;
};

/** As many pages on (or back: -1), without asking again. */
export const leaveSteps = (steps = -1) => { asked = true; window.history.go(steps); };
export const wasAsked = () => { const was = asked; asked = false; return was; };

// ── Pages ──

// What makes two pages of the same kind different.
const ITEM = {
  articleDetail: (p) => p.article,
  projectDetail: (p) => p.project,
  workshopDetail: (p) => p.workshop,
  exhibition: (p) => p.gallery?.exhibitionId,
  authorProfile: (p) => p.profile,
  authorPublications: (p) => p.author,
  authorEditor: (p) => p.editingProfile,
  myGallery: (p) => p.gallery?.forUser?.id_user,
  articlesList: (p) => p.articlesSection,
  admin: (p) => p.adminTab,
  legal: (p) => p.legalDoc
};
export const pageKey = (place) => `${place?.view || 'home'}:${ITEM[place?.view]?.(place) || ''}`;
// An article or a project that hasn't come yet: still that page.
const WAITS = ['articleDetail', 'projectDetail', 'workshopDetail', 'authorProfile'];
export const samePage = (a, b) => pageKey(a) === pageKey(b)
  || (a?.view === b?.view && WAITS.includes(a?.view) && (!ITEM[a.view](a) || !ITEM[b.view](b)));

// Where each page belongs: where «Volver» leads with no page behind (a link,
// a new tab). The rest: the landing page.
const BACK = {
  articleDetail: (p) => p.previousView,
  authorProfile: (p) => p.previousView,
  authorPublications: (p) => p.previousView,
  authorEditor: (p) => p.previousView,
  projectDetail: (p) => p.projectBackView,
  workshopDetail: (p) => (p.previousView === 'admin' ? 'admin' : 'talleres'),
  exhibition: (p) => ({ admin: 'admin', mine: 'myGallery' }[p.gallery?.from] || 'gallery'),
  editor: (p) => (p.editorReturnTo === 'project' ? 'projectDetail' : null)
};
export const pageAbove = (place) => BACK[place?.view]?.(place) || 'home';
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

// Pages one finishes with: signed in, published, closed. What opens next
// takes their place in the history, so «back» doesn't reopen them — unless
// it's something looked at from there, to come back.
const DONE_WITH = ['login', 'editor', 'workshopEditor', 'authorEditor', 'myGallery'];

/**
 * What the history does when the page on screen goes from `before` to `next`:
 * 'keep' (the same one), 'replace' (it takes its place), 'push' (a new one) or
 * 'return' (it's the one behind).
 */
export const stepTo = (before, next, from = null) => {
  if (!before || samePage(before, next)) return 'keep';
  if (!DONE_WITH.includes(before.view) || pageAbove(next) === before.view) return 'push';
  return from?.key === pageKey(next) ? 'return' : 'replace';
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
