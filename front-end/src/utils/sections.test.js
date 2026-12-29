// What the section picker offers and where a publication always is.
import { describe, expect, it } from 'vitest';
import { DEFAULT_NAV } from '../app_context/navConfig';
import { alwaysIn, inSection, placesList, sectionCatalog } from './sections';

const keys = (nav) => sectionCatalog(nav, 'es').map((s) => s.key);

describe('sectionCatalog', () => {
  it('has every place that shows publications, not only the categories', () => {
    expect(keys(DEFAULT_NAV)).toEqual(['podcasts', 'no-ficcion', 'ficcion', 'barrio', 'microperfiles', 'openmic', 'galeria', 'internacional']);
  });
  it('leaves out what isn’t for publications, and what the menu hides', () => {
    const nav = [
      { id: 'a', kind: 'link', label: { es: 'Autoras' }, action: { type: 'section', value: 'authors' } },
      { id: 'e', kind: 'link', label: { es: 'Editorial' }, action: { type: 'section', value: 'editorial' } },
      { id: 'f', kind: 'link', visible: false, label: { es: 'Ficción' }, action: { type: 'category', value: 'ficcion' } },
      { id: 'i', kind: 'link', label: { es: 'Infantil' }, action: { type: 'category', value: 'infantil' } }
    ];
    expect(keys(nav)).toEqual(['infantil']);
  });
  it('says which one is a row of the home page', () => {
    expect(sectionCatalog(DEFAULT_NAV, 'eu').filter((s) => s.homeRow)).toEqual([{ key: 'barrio', label: '02 Barrutia', path: ['Gehiago'], homeRow: true }]);
  });
});

describe('alwaysIn', () => {
  const at = (what, lang = 'es') => alwaysIn(what, DEFAULT_NAV, lang).map((s) => s.label);
  it('goes with the type', () => {
    expect(at({ type: 'regular' })).toEqual(['Artículos']);
    expect(at({ type: 'podcast' })).toEqual(['Artículos', 'Podcasts']);
    expect(at({ type: 'microperfil' }, 'en')).toEqual(['Articles', 'Micro-profiles']);
    expect(at({ project: true, type: 'podcast' })).toEqual(['Proyectos']);
  });
  it('is said once, first', () => {
    const catalog = sectionCatalog(DEFAULT_NAV, 'es');
    expect(placesList(alwaysIn({ type: 'podcast' }, DEFAULT_NAV, 'es'), ['podcasts', 'ficcion'], catalog)).toBe('Artículos, Podcasts, Ficción');
  });
});

describe('inSection', () => {
  it('knows the new ones by their key', () => {
    const article = { sections_article: ['podcasts', 'galeria', 'barrio'], category_article: 'general' };
    expect(['podcasts', 'galeria', 'barrio'].every((k) => inSection(article, k))).toBe(true);
    expect(inSection(article, 'ficcion')).toBe(false);
  });
});
