// magazine-front/src/utils/articleFilters.js
//
// Shared filtering + sorting for article lists (the Artículos section and the
// creator's "Mis publicaciones"): tag (category), project, author, year / month,
// and the sort order. Pure functions — the UI lives in ArticleFilters.jsx.

export const EMPTY_ARTICLE_FILTERS = {
  category: '',
  project: '',
  author: '',
  year: '',
  month: '',
  sort: ''
};

// Every label an article can carry: [value, i18n key]. Most are TAGS, which
// the author picks in the creator (ARTICLE_TAGS); three aren't: «Editorial»
// and «Micro-perfiles» come from the publication's type, and «Espacio abierto»
// is a section. Those are kept in category_article — as is the only label of
// articles from before the tags (2026-12-28).
export const CATEGORIES = [
  ['reportaje', 'editor.category.reportage'], ['multimedia', 'editor.category.multimedia'],
  ['cultura', 'editor.category.culture'], ['sociedad', 'editor.category.society'],
  ['opinion', 'editor.category.opinion'], ['crónica', 'editor.category.cronica'],
  ['entrevista', 'editor.category.entrevista'], ['editorial', 'editor.category.editorial'],
  ['fotoreportaje', 'editor.category.fotoreportaje'], ['video reportaje', 'editor.category.videoreportaje'],
  ['podcast', 'editor.category.podcast'], ['cómic multimedia', 'editor.category.comic'],
  ['crítica', 'editor.category.critica'], ['ensayo', 'editor.category.ensayo'],
  ['terrenito en pluton', 'editor.category.microAbierto'],
  ['micro-perfiles', 'editor.category.microperfiles'], ['talleres', 'editor.category.talleres'],
  ['humor', 'editor.category.humor'],
  ['política', 'tags.name.politica'],
  ['barrio', 'tags.name.barrio'],
  ['memoria', 'tags.name.memoria'],
  ['historia', 'tags.name.historia'],
  ['feminismos', 'tags.name.feminismos'],
  ['lgtbiq+', 'tags.name.lgtbiq'],
  ['migraciones', 'tags.name.migraciones'],
  ['antirracismo', 'tags.name.antirracismo'],
  ['derechos', 'tags.name.derechos'],
  ['vivienda', 'tags.name.vivienda'],
  ['trabajo', 'tags.name.trabajo'],
  ['economía', 'tags.name.economia'],
  ['educación', 'tags.name.educacion'],
  ['salud', 'tags.name.salud'],
  ['cuidados', 'tags.name.cuidados'],
  ['infancia', 'tags.name.infancia'],
  ['medio ambiente', 'tags.name.medioambiente'],
  ['tecnología', 'tags.name.tecnologia'],
  ['euskera', 'tags.name.euskera'],
  ['fiestas', 'tags.name.fiestas'],
  ['gastronomía', 'tags.name.gastronomia'],
  ['deporte', 'tags.name.deporte'],
  ['arte', 'tags.name.arte'],
  ['música', 'tags.name.musica'],
  ['literatura', 'tags.name.literatura'],
  ['poesía', 'tags.name.poesia'],
  ['cine', 'tags.name.cine'],
  ['teatro', 'tags.name.teatro'],
  ['danza', 'tags.name.danza'],
  ['fotografía', 'tags.name.fotografia'],
  ['ilustración', 'tags.name.ilustracion'],
  ['relato', 'tags.name.relato']
];
// The tags, as the creator's picker groups them (common/TagPicker.jsx). To add
// one: here, in CATEGORIES and its name in the three locales.
export const TAG_GROUPS = [
  {
    key: 'topics', label: 'tags.group.topics', tags: [
      'sociedad', 'política', 'barrio', 'memoria', 'historia', 'feminismos', 'lgtbiq+',
      'migraciones', 'antirracismo', 'derechos', 'vivienda', 'trabajo', 'economía',
      'educación', 'salud', 'cuidados', 'infancia', 'medio ambiente', 'tecnología', 'euskera',
      'fiestas', 'gastronomía', 'deporte'
    ]
  },
  {
    key: 'arts', label: 'tags.group.arts', tags: [
      'cultura', 'arte', 'música', 'literatura', 'poesía', 'cine', 'teatro', 'danza',
      'fotografía', 'ilustración', 'talleres'
    ]
  },
  {
    key: 'formats', label: 'tags.group.formats', tags: [
      'reportaje', 'crónica', 'entrevista', 'opinion', 'crítica', 'ensayo', 'relato', 'humor',
      'fotoreportaje', 'video reportaje', 'podcast', 'multimedia', 'cómic multimedia'
    ]
  }
];
export const ARTICLE_TAGS = TAG_GROUPS.flatMap((group) => group.tags);
// How many an article carries (the maximum is the server's too: utils/tags.js).
export const TAGS_MIN = 2;
export const TAGS_MAX = 3;
// Former categories that are magazine SECTIONS now (header buttons, chosen
// apart — utils/sections.js). Older publications may still carry them.
const SECTION_CATEGORIES = [
  ['internacional', 'editor.category.internacional'], ['no-ficcion', 'editor.category.noficcion'],
  ['ficcion', 'editor.category.ficcion'], ['infantil', 'editor.category.infantil']
];
// 'editorial abierta': an editorial of Espacio abierto (utils/editorials.js).
const CATEGORY_KEYS = Object.fromEntries([['general', 'editor.category.general'], ['editorial abierta', 'editor.category.editorial'], ...CATEGORIES, ...SECTION_CATEGORIES]);

/** i18n key for a category value (undefined for unknown values). */
export const categoryLabelKey = (value) => CATEGORY_KEYS[value];

const plainCategory = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const KEYS_BY_PLAIN = Object.fromEntries(Object.entries(CATEGORY_KEYS).map(([v, k]) => [plainCategory(v), k]));
// Older spellings of current categories.
const CATEGORY_ALIASES = { 'micro abierto': 'editor.category.microAbierto', noficcion: 'editor.category.noficcion' };

/** A category's label in the reader's language (unknown values as they are). */
export function categoryLabel(value, t) {
  if (!value) return '';
  const p = plainCategory(value);
  const key = CATEGORY_KEYS[value] || KEYS_BY_PLAIN[p] || CATEGORY_ALIASES[p]
    || (p.includes('terrenito') ? 'editor.category.microAbierto' : null);
  return key ? t(key) : value;
}

const asTag = (value) => ARTICLE_TAGS.find((tag) => plainCategory(tag) === plainCategory(value));
const storedTags = (article) => {
  let tags = article?.tags_article;
  if (typeof tags === 'string') { try { tags = JSON.parse(tags); } catch { tags = null; } }
  return Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string' && tag) : [];
};

/** Everything that labels an article: its category (unless «general») and its tags. */
export function articleLabels(article) {
  const category = article?.category_article;
  const all = [...(category && plainCategory(category) !== 'general' ? [category] : []), ...storedTags(article)];
  return all.filter((value, i) => all.findIndex((v) => plainCategory(v) === plainCategory(value)) === i);
}
/** One of them, as readers see it in their language: an editorial that's one
 *  of the texts of a joint one says so (utils/editorials.js). */
export const articleLabelName = (article, value, t) => (article?.joint_editorial && plainCategory(value) === 'editorial'
  ? t('editorial.joint.name', 'Editorial conjunta')
  : categoryLabel(value, t));
/** All of them. */
export const articleLabelNames = (article, t) => articleLabels(article).map((value) => articleLabelName(article, value, t));

/** For the creator: the article's tags (an older one's category, if it's a tag now)… */
export const startingTags = (article) => articleLabels(article)
  .map((value) => asTag(value) || (storedTags(article).includes(value) ? value : null))
  .filter(Boolean).slice(0, TAGS_MAX);
/** …and what stays as its category. */
export const startingCategory = (article) => (asTag(article?.category_article) ? 'general' : article?.category_article || 'general');

/** Value used for "articles without a project" in the project filter. */
export const NO_PROJECT = 'none';

/** The date an article is listed under: publication date, else creation. */
export function articleDate(article) {
  const raw = article?.date_published || article?.created_at;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The article's authors as { id, name } (falls back to the legacy author_name). */
export function articleAuthors(article) {
  if (article?.authors?.length) {
    return article.authors.map((a) => ({ id: String(a.id_user), name: a.name_user }));
  }
  return article?.author_name ? [{ id: `name:${article.author_name}`, name: article.author_name }] : [];
}

/** Dropdown options present in the given articles (plus any selected value). */
export function buildFilterOptions(articles, filters = EMPTY_ARTICLE_FILTERS) {
  const categories = new Set();
  const projects = new Map();
  const authors = new Map();
  const years = new Set();
  const months = new Set();
  let withoutProject = false;

  for (const a of articles) {
    articleLabels(a).forEach((label) => categories.add(label));
    if (a.project_id) projects.set(String(a.project_id), a.project_title || `#${a.project_id}`);
    else withoutProject = true;
    for (const au of articleAuthors(a)) if (!authors.has(au.id)) authors.set(au.id, au.name);
    const d = articleDate(a);
    if (d) {
      years.add(String(d.getFullYear()));
      if (filters.year && String(d.getFullYear()) === filters.year) months.add(String(d.getMonth() + 1));
    }
  }
  // Keep a selected value listed even if no article matches it any more.
  if (filters.category) categories.add(filters.category);
  if (filters.year) years.add(filters.year);
  if (filters.month) months.add(filters.month);

  const byName = (x, y) => x[1].localeCompare(y[1], 'es', { sensitivity: 'base' });
  return {
    categories: [...categories].sort((x, y) => x.localeCompare(y, 'es', { sensitivity: 'base' })),
    projects: [...projects.entries()].sort(byName),
    withoutProject,
    authors: [...authors.entries()].sort(byName),
    years: [...years].sort((x, y) => Number(y) - Number(x)),
    months: [...months].sort((x, y) => Number(x) - Number(y))
  };
}

/** How many filters (not the sort) are set. */
export const countActiveFilters = (f) =>
  ['category', 'project', 'author', 'year', 'month'].filter((k) => f[k]).length;

/** Filter + sort. `defaultSort` applies when the user hasn't picked one. */
export function applyArticleFilters(articles, f, defaultSort = 'newest') {
  const filtered = articles.filter((a) => {
    if (f.category && !articleLabels(a).some((label) => plainCategory(label) === plainCategory(f.category))) return false;
    if (f.project) {
      if (f.project === NO_PROJECT ? !!a.project_id : String(a.project_id) !== f.project) return false;
    }
    if (f.author && !articleAuthors(a).some((au) => au.id === f.author)) return false;
    if (f.year || f.month) {
      const d = articleDate(a);
      if (!d) return false;
      if (f.year && String(d.getFullYear()) !== f.year) return false;
      if (f.month && String(d.getMonth() + 1) !== f.month) return false;
    }
    return true;
  });

  const time = (a) => articleDate(a)?.getTime() ?? 0;
  const sort = f.sort || defaultSort;
  const sorted = [...filtered];
  if (sort === 'oldest') {
    sorted.sort((a, b) => (time(a) - time(b)) || ((a.id_article || 0) - (b.id_article || 0)));
  } else if (sort === 'views') {
    sorted.sort((a, b) => ((b.view_count_article || 0) - (a.view_count_article || 0)) || (time(b) - time(a)));
  } else if (sort === 'title') {
    sorted.sort((a, b) => (a.title_article || '').localeCompare(b.title_article || '', 'es', { sensitivity: 'base' }));
  } else {
    sorted.sort((a, b) => (time(b) - time(a)) || ((b.id_article || 0) - (a.id_article || 0)));
  }
  return sorted;
}
