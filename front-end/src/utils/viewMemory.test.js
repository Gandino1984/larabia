import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowedView, isLink, isPageLink, pageAbove, pageKey, pagesBehind, samePage, stepTo, withoutMissing } from './viewMemory';

// A tab: its history entry, its address and its sessionStorage.
const tab = ({ state = null, search = '', y = null, type = null } = {}) => {
  const kept = new Map(y === null ? [] : [['larabia_scroll', String(y)]]);
  const entries = [state];
  const history = {
    entries,
    get state() { return entries.at(-1); },
    replaceState: (next) => { entries[entries.length - 1] = next; },
    pushState: (next) => { entries.push(next); }
  };
  globalThis.window = {
    history, location: { search }, scrollY: 0,
    performance: { getEntriesByType: () => (type ? [{ type }] : []) },
    sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  };
  return { history, kept };
};
const load = async () => { vi.resetModules(); return import('./viewMemory'); };

describe('the page kept with the tab', () => {
  beforeEach(() => { delete globalThis.window; });

  it('a new visit has none', async () => {
    tab({ y: 500 });
    const m = await load();
    expect(m.placeAtLoad()).toBe(null);
    expect(m.scrollAtLoad()).toBe(0);
  });

  it('is there after a reload, with its parts and how far down it was', async () => {
    const { history } = tab();
    const before = await load();
    before.keepPlace({ view: 'talleres' });
    before.keepPart('talleres', { tab: 'contests' });
    window.scrollY = 812.4;
    before.keepScroll();
    const after = await load();
    expect(after.placeAtLoad()).toEqual({ view: 'talleres' });
    expect(after.partAtLoad('talleres')).toEqual({ tab: 'contests' });
    expect(after.scrollAtLoad()).toBe(812);
    expect(history.state.larabia.place.view).toBe('talleres');
  });

  it('leaves alone what others keep in the same entry', async () => {
    const { history } = tab({ state: { other: 1 } });
    (await load()).keepPlace({ view: 'about' });
    expect(history.state.other).toBe(1);
  });

  it('typing the address again is a new visit; reloading and going back are not', async () => {
    const state = { other: 1, larabia: { place: { view: 'about' }, parts: { talleres: { tab: 'contests' } } } };
    for (const type of ['reload', 'back_forward']) {
      tab({ state, type });
      expect((await load()).placeAtLoad()).toEqual({ view: 'about' });
    }
    const { history } = tab({ state, y: 300, type: 'navigate' });
    const m = await load();
    expect([m.placeAtLoad(), m.partAtLoad('talleres'), m.scrollAtLoad()]).toEqual([null, null, 0]);
    expect(history.state).toEqual({ other: 1, larabia: {} });
  });

  it('a link of the magazine wins; other parameters do not', async () => {
    const state = { larabia: { place: { view: 'about' } } };
    tab({ state, search: '?article=80' });
    expect((await load()).placeAtLoad()).toBe(null);
    tab({ state, search: '?fbclid=abc' });
    expect((await load()).placeAtLoad()).toEqual({ view: 'about' });
    expect(isLink('?legal=aviso')).toBe(true);
    expect(isLink('')).toBe(false);
  });

  it('a page that closes takes its parts with it', async () => {
    const { history } = tab({ state: { larabia: { place: { view: 'talleres' }, parts: { talleres: { tab: 'contests' }, other: 1 } } } });
    const m = await load();
    m.forgetPart('talleres');
    expect(m.partAtLoad('talleres')).toBe(null);
    expect(history.state.larabia.parts).toEqual({ other: 1 });
  });

  it('broken or odd memory counts as none', async () => {
    tab({ state: { larabia: { place: { view: 7 } } } });
    expect((await load()).placeAtLoad()).toBe(null);
    globalThis.window = { location: { search: '' }, get history() { throw new Error('no'); } };
    const m = await load();
    expect(m.placeAtLoad()).toBe(null);
    expect(() => { m.keepPlace({ view: 'home' }); m.keepScroll(); }).not.toThrow();
  });
});

describe('a page after another', () => {
  beforeEach(() => { delete globalThis.window; });

  it('each is an entry, that knows how many are behind and which', async () => {
    const { history } = tab();
    const m = await load();
    m.keepPlace({ view: 'articlesList' });
    m.keepPart('articles', { page: 2 });
    expect(m.hasPageBehind()).toBe(false);
    m.pushPlace({ view: 'articleDetail', article: 8 }, { view: 'articlesList', key: 'articlesList:', title: '' });
    expect(m.hasPageBehind()).toBe(true);
    expect(history.entries.map((e) => e.larabia.n || 0)).toEqual([0, 1]);
    expect(history.entries[0].larabia.parts).toEqual({ articles: { page: 2 } });
    expect(m.entryNow()).toMatchObject({ n: 1, from: { view: 'articlesList' } });
    expect(m.entryNow().parts).toBeUndefined();
  });

  it('going back, its page reads what it had: its parts and how far down', async () => {
    const { history } = tab();
    const m = await load();
    m.keepPlace({ view: 'articlesList' });
    m.keepPart('articles', { page: 2 });
    m.keepScroll(0, 640.6);
    m.pushPlace({ view: 'about' });
    m.keepScroll(1, 90);
    m.openEntry(m.entryOf(history.entries[0]));
    expect([m.partAtLoad('articles'), m.scrollAtLoad()]).toEqual([{ page: 2 }, 641]);
    m.openEntry(m.entryOf(history.entries[1]));
    expect([m.partAtLoad('articles'), m.scrollAtLoad()]).toEqual([null, 90]);
  });

  it('a link, once followed, leaves the address but not the entry', async () => {
    const { history } = tab({ search: '?article=3', type: 'navigate' });
    const m = await load();
    m.keepPlace({ view: 'articleDetail', article: 3 });
    m.cleanAddress();
    expect(history.state.larabia.place.article).toBe(3);
    expect([isPageLink('?article=3'), isPageLink('?join=1')]).toEqual([true, false]);
    expect([isLink('?contacto'), isPageLink('?contacto')]).toEqual([true, false]);
  });

  it('before leaving, windows first and then pages, the last one to open first', async () => {
    tab();
    const m = await load();
    expect(m.whatBeforeLeaving()).toBe(null);
    let dirty = true;
    const window1 = m.addGuard(() => 'window 1', { onTop: true });
    const window2 = m.addGuard(() => 'window 2', { onTop: true });
    m.addGuard(() => (dirty ? 'ask' : null));
    expect(m.whatBeforeLeaving()).toBe('window 2');
    window2();
    expect(m.whatBeforeLeaving()).toBe('window 1');
    window1();
    expect(m.whatBeforeLeaving()).toBe('ask');
    dirty = false;
    expect(m.whatBeforeLeaving()).toBe(null);
  });
});

describe('stepTo', () => {
  const list = { view: 'articlesList' };
  const article = (id) => ({ view: 'articleDetail', article: id, previousView: 'articlesList' });
  it('another page is a new one; the same, no', () => {
    expect(stepTo(null, list)).toBe('keep');
    expect(stepTo(list, article(1))).toBe('push');
    expect(stepTo(article(1), article(2))).toBe('push');
    expect(stepTo(article(1), { ...article(1), previousView: 'home' })).toBe('keep');
    expect(stepTo({ view: 'articlesList', articlesSection: null }, { view: 'articlesList', articlesSection: 'internacional' })).toBe('push');
    expect(stepTo({ view: 'admin', adminTab: 'users' }, { view: 'admin', adminTab: 'hero' })).toBe('push');
  });
  it('an article on its way is still that page', () => {
    expect(samePage(article(null), article(4))).toBe(true);
    expect(pageKey({ view: 'exhibition', gallery: { exhibitionId: 7 } })).toBe('exhibition:7');
  });
  it('an editor or the sign-in page, once over, are not left behind', () => {
    const editor = { view: 'editor', editorReturnTo: 'home' };
    expect(stepTo(editor, list, { key: 'home:' })).toBe('replace');
    expect(stepTo(editor, { view: 'home' }, { key: 'home:' })).toBe('return');
    expect(stepTo({ view: 'login' }, { view: 'home' }, null)).toBe('replace');
  });
  it('but what is looked at from an editor comes back to it', () => {
    expect(stepTo({ view: 'editor' }, { ...article(1), previousView: 'editor' })).toBe('push');
    expect(stepTo({ view: 'myGallery' }, { view: 'exhibition', gallery: { exhibitionId: 7, from: 'mine' } })).toBe('push');
  });
  it('the page each one belongs to', () => {
    expect(pageAbove(article(1))).toBe('articlesList');
    expect(pageAbove({ view: 'exhibition', gallery: {} })).toBe('gallery');
    expect(pageAbove({ view: 'workshopDetail', previousView: 'home' })).toBe('talleres');
    expect(pageAbove({ view: 'about' })).toBe('home');
  });
});

describe('pagesBehind', () => {
  it('follows «Volver»', () => {
    expect(pagesBehind({ view: 'articleDetail', previousView: 'projectDetail', projectBackView: 'articlesList' }))
      .toEqual(['articleDetail', 'projectDetail', 'articlesList']);
    expect(pagesBehind({ view: 'editor', editorReturnTo: 'project', projectBackView: 'podcasts' }))
      .toEqual(['editor', 'projectDetail', 'podcasts']);
    expect(pagesBehind({ view: 'gallery', previousView: 'articleDetail' })).toEqual(['gallery']);
  });
  it('does not go round in circles', () => {
    expect(pagesBehind({ view: 'articleDetail', previousView: 'projectDetail', projectBackView: 'articleDetail' }))
      .toEqual(['articleDetail', 'projectDetail']);
  });
});

describe('what can be opened now', () => {
  it('signed out: the nearest public page', () => {
    expect(allowedView('workshopDetail', false)).toBe('talleres');
    expect(allowedView('admin', false)).toBe('home');
    expect(allowedView('articleDetail', false)).toBe('articleDetail');
  });
  it('signed in, the sign-in page is over', () => {
    expect(allowedView('login', true)).toBe('home');
    expect(allowedView('login', false)).toBe('login');
  });
  it('without what is gone: its list; or «Volver» to the landing page', () => {
    expect(withoutMissing({ view: 'projectDetail', projectBackView: 'authors' }, ['projectDetail']).view).toBe('projectsList');
    expect(withoutMissing({ view: 'articleDetail', previousView: 'projectDetail', projectBackView: 'home' }, ['projectDetail']))
      .toEqual({ view: 'articleDetail', previousView: 'home', projectBackView: 'home' });
  });
});
