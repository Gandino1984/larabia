// Editorials as the section shows them: single ones and joint ones.
import { describe, expect, it, vi } from 'vitest';
import { editorialEntries, isAnyEditorial, isEditorial, jointForm, jointSigners, jointTitle } from './editorials';
import { inSection, alwaysIn } from './sections';
import { articleLabelNames, articleLabels } from './articleFilters';
import { DEFAULT_NAV } from '../app_context/navConfig';

// (contentLang.js reads the language from it)
vi.mock('../i18n/config', () => ({ default: { language: 'es' } }));

const text = (id, day, joint = null, more = {}) => ({
  id_article: id, category_article: 'editorial', status_article: day ? 'published' : 'draft',
  date_published: day ? `2027-01-${day}T10:00:00Z` : null, joint_editorial: joint, authors: [{ id_user: id, name_user: `P${id}` }], ...more
});
const J = { id: 7, title: 'Voces', translations: '{"en":{"title":"Voices"}}', lang: 'es' };

describe('editorialEntries', () => {
  it('a joint one counts once, where its latest text puts it, its texts the newest first too', () => {
    const entries = editorialEntries([text(1, '02', J), text(2, '05'), text(3, '09', J), text(4, null, J), text(5, null)]);
    expect(entries.map((e) => e.key)).toEqual(['joint-7', 'article-2']);
    expect(entries[0].texts.map((a) => a.id_article)).toEqual([3, 1]);
    expect(entries[0].waiting.map((a) => a.id_article)).toEqual([4]);
  });
  it('one with nothing published comes with no date, last', () => {
    const entries = editorialEntries([text(4, null, J), text(2, '05')]);
    expect(entries.map((e) => [e.key, !!e.date])).toEqual([['article-2', true], ['joint-7', false]]);
  });
});

describe('where an editorial goes', () => {
  const open = { category_article: 'editorial abierta' };
  it('the team’s, to Espacio abierto', () => {
    expect([isEditorial(open), isAnyEditorial(open), inSection(open, 'openmic')]).toEqual([false, true, true]);
    expect(inSection({ category_article: 'editorial' }, 'openmic')).toBe(false);
    expect(alwaysIn({ type: 'openEditorial' }, DEFAULT_NAV, 'es').map((s) => s.label)).toEqual(['Artículos', 'Espacio abierto']);
  });
});

it('titles and signers in the reader’s language', () => {
  expect([jointTitle(J, 'en'), jointTitle(J, 'eu')]).toEqual(['Voices', 'Voces']);
  expect(jointSigners([text(1, '01'), text(2, '02'), text(1, '03')], 'es')).toBe('P1 y P2');
  expect(jointForm({ joint_editorial: J }).translations.en.title).toBe('Voices');
  expect(jointForm({})).toBe(null);
});

describe('their label', () => {
  const t = (key) => key;
  it('says whether it is a joint one', () => {
    expect(articleLabelNames({ category_article: 'editorial', joint_editorial: { id: 1, title: 'X' } }, t)).toEqual(['editorial.joint.name']);
    expect(articleLabelNames({ category_article: 'editorial', joint_editorial: null }, t)).toEqual(['editor.category.editorial']);
    expect(articleLabels({ category_article: 'editorial', joint_editorial: { id: 1, title: 'X' } })).toEqual(['editorial']); // as the filters know it
  });
});
