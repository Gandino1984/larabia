import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allowedView, isLink, pagesBehind, withoutMissing } from './viewMemory';

// A tab: its history entry, its address and its sessionStorage.
const tab = ({ state = null, search = '', y = null, type = null } = {}) => {
  const kept = new Map(y === null ? [] : [['larabia_scroll', String(y)]]);
  const history = { state, replaceState: (next) => { history.state = next; } };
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
