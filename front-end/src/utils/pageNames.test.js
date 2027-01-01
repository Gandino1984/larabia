import { describe, expect, it, vi } from 'vitest';
import { backLabel, tabTitle } from './pageNames';
import es from '../i18n/locales/es.json';
import en from '../i18n/locales/en.json';
import eu from '../i18n/locales/eu.json';

vi.mock('../i18n/config', () => ({ default: { language: 'es' } }));

const into = (texts) => (key, options) => {
  const text = texts[key] ?? (typeof options === 'string' ? options : options?.defaultValue) ?? key;
  return text.replace(/{{(\w+)}}/g, (_, name) => options[name]);
};

describe('what each page is called', () => {
  it('«Volver a …»: a page, an article, a section', () => {
    const t = into(es);
    expect(backLabel({ view: 'home' }, t)).toBe('Volver a la portada');
    expect(backLabel({ view: 'articleDetail', title: 'Marea baja' }, t)).toBe('Volver a «Marea baja»');
    expect(backLabel({ view: 'articlesList', title: 'Internacional' }, t)).toBe('Volver a Internacional');
    expect(backLabel(null, t)).toBe('Volver');
    expect(backLabel({ view: 'gallery' }, into(en))).toBe('Back to the Gallery');
    expect(backLabel({ view: 'articlesList' }, into(eu))).toBe('Itzuli hona: Artikuluak');
  });
  it('the tab', () => {
    const t = into(es);
    expect(tabTitle('home', '', t)).toBe('Revista La Rabia');
    expect(tabTitle('gallery', '', t)).toBe('La Galería · Revista La Rabia');
    expect(tabTitle('articleDetail', 'Marea baja', t)).toBe('Marea baja · Revista La Rabia');
  });
  it('every page has its name in the three languages', () => {
    const names = Object.keys(es).filter((k) => k.startsWith('pages.'));
    expect(names.length).toBe(27);
    names.forEach((k) => { expect(en[k]).toBeTruthy(); expect(eu[k]).toBeTruthy(); });
  });
});
