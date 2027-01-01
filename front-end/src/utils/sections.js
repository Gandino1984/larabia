// magazine-front/src/utils/sections.js
//
// Magazine sections: every place of the magazine that shows publications — the
// nav builder's «Categoría de artículos» items (Internacional, Ficción…), the
// pages that list them (LISTING_SECTIONS) and «Distrito 02», a row of the home
// page. An article or a project ALSO appears in the sections it belongs to,
// besides «Artículos» / «Proyectos» — and the ones that go with its type
// (alwaysIn). The catalogue comes from the nav config, so a button added in
// Admin → Menú becomes a section at once. Editorial isn't one: it's a type of
// publication, for the magazine's own voice.
//
// Each publication carries the APPROVED sections (sections_article /
// sections_project: what readers see) and, while a super admin hasn't
// decided, the ones its author REQUESTED (sections_requested_*; null =
// nothing pending). See back-end utils/sections.js.
import { DEFAULT_NAV, navLabel } from '../app_context/navConfig';

// Nav 'section' items whose page lists publications → the section's key.
const LISTING_SECTIONS = { openmic: 'openmic', microperfiles: 'microperfiles', podcasts: 'podcasts', gallery: 'galeria' };
// The group of the menu that is also a row of the home page (SectionPreviews).
const HOME_ROW = 'barrio';
// Categories a page shows by themselves: before sections existed each had one.
const LEGACY_CATEGORIES = {
  // 'editorial abierta': an editorial by the team (utils/editorials.js).
  openmic: ['terrenito en pluton', 'micro abierto', 'editorial abierta'],
  microperfiles: ['micro-perfiles']
};

const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const sameKey = (a, b) => norm(a) === norm(b);

/** [{ key, label, path, homeRow }] in menu order; `path` = the groups it sits
 *  in; `homeRow`: not a page, a row of the home page. */
export function sectionCatalog(navConfig, lang) {
  const out = [];
  const walk = (items, path) => (items || []).forEach((item) => {
    if (!item || item.visible === false) return;
    const label = navLabel(item, lang);
    if (item.kind === 'group') {
      if (item.id === HOME_ROW) out.push({ key: HOME_ROW, label, path, homeRow: true });
      walk(item.children, [...path, label]);
      return;
    }
    const a = item.action;
    const key = a?.type === 'category' ? a.value
      : a?.type === 'section' ? LISTING_SECTIONS[a.value] || null
        : null;
    if (key && !out.some((s) => sameKey(s.key, key))) out.push({ key, label, path });
  });
  walk(navConfig, []);
  return out;
}

// The menu's own words for a page (the menu's default ones if it's not in it).
function pageLabel(navConfig, isIt, lang) {
  const find = (items) => (items || []).reduce((found, it) => found || (isIt(it) ? it : find(it.children)), null);
  const item = find(navConfig) || find(DEFAULT_NAV);
  return item ? navLabel(item, lang) : '';
}

/** Where a publication appears whatever its author chooses: [{ key, label }].
 *  `type`: the creator's kind of content ('podcast', 'microperfil'…;
 *  'openEditorial': an editorial that goes to Espacio abierto). */
export function alwaysIn({ project = false, type = null }, navConfig, lang) {
  const page = (value) => (it) => it.action?.type === 'section' && it.action.value === value;
  if (project) return [{ key: 'projects', label: pageLabel(navConfig, (it) => it.kind === 'projects', lang) }];
  return [
    { key: 'articles', label: pageLabel(navConfig, page('articles'), lang) },
    ...(type === 'podcast' ? [{ key: 'podcasts', label: pageLabel(navConfig, page('podcasts'), lang) }] : []),
    ...(type === 'openEditorial' ? [{ key: 'openmic', label: pageLabel(navConfig, page('openmic'), lang) }] : []),
    ...(type === 'microperfil' ? [{ key: 'microperfiles', label: pageLabel(navConfig, page('microperfiles'), lang) }] : [])
  ];
}

/** Every place it's seen in, in a line: «Artículos, Podcasts, Ficción». */
export const placesList = (always, keys, catalog) => [
  ...always.map((s) => s.label),
  ...(keys || []).filter((k) => !always.some((s) => sameKey(s.key, k))).map((k) => sectionLabel(k, catalog))
].join(', ');

export function parseSections(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Approved sections of an article or a project. */
export const sectionsOf = (pub) => parseSections(pub?.sections_article ?? pub?.sections_project);

/** Sections its author asked for, or null if nothing is pending. */
export function requestedSectionsOf(pub) {
  const value = pub?.sections_requested_article !== undefined
    ? pub.sections_requested_article
    : pub?.sections_requested_project;
  return value === null || value === undefined ? null : parseSections(value);
}

/** What a section picker starts with: its author goes on with what they asked
 *  for while it's pending; a super admin, with the approved ones. */
export function startingSections(pub, isSuperAdmin) {
  const asked = requestedSectionsOf(pub);
  return !isSuperAdmin && asked !== null ? asked : sectionsOf(pub);
}

export const sameSections = (a, b) => a.length === b.length && a.every((k) => b.some((x) => sameKey(x, k)));

/** Does this publication appear in section `key`? */
export function inSection(pub, key) {
  if (!key) return false;
  if (sectionsOf(pub).some((s) => sameKey(s, key))) return true;
  const category = norm(pub?.category_article);
  if (!category) return false;
  return category === norm(key) || (LEGACY_CATEGORIES[key] || []).some((c) => norm(c) === category);
}

export const sectionLabel = (key, catalog) => catalog.find((s) => sameKey(s.key, key))?.label || key;

/** "Internacional, Ficción" — or `none` when empty. */
export const sectionList = (keys, catalog, none = '—') =>
  (keys && keys.length ? keys.map((k) => sectionLabel(k, catalog)).join(', ') : none);
