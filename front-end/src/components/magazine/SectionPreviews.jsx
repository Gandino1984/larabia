// magazine-front/src/components/magazine/SectionPreviews.jsx
//
// "Section previews": a full-width area shown on the home page between the hero
// and the footer. Each entry mirrors one header-bar button and shows a
// horizontal slideshow of the works that belong to it.
//
// Items can come from projects, articles and workshops. A section either matches
// a single tag/type or combines several (e.g. "Barrio").
//
// Extensible: add more entries to PREVIEW_SECTIONS as we build out the buttons.
import { useEffect, useMemo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMagazine } from '../../app_context/MagazineContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import { useUI } from '../../app_context/UIContext';
import { useNav } from '../../app_context/NavContext';
import { DEFAULT_NAV, navLabel, navCycleLabel } from '../../app_context/navConfig';
import SectionPreviewRow from './SectionPreviewRow';
import axiosInstance from '../../utils/axiosConfig';
import { exhibitionTitle, exhibitionStatement } from '../gallery/galleryUtils';
import { workshopTitle, workshopDescription } from '../../utils/contentLang';
import { inSection } from '../../utils/sections';
import { editorialEntries, jointSigners, jointTitle } from '../../utils/editorials';
import { isPastWorkshop } from '../../utils/workshopFilters';
import './SectionPreviews.css';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const FALLBACK_IMAGE = '/logoFondoNegro.jpg';

// Lowercase + strip accents so "No-ficción" / "no-ficcion" / "Periodístico"
// all match regardless of how they were typed.
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const resolveImage = (path) => {
  if (!path) return FALLBACK_IMAGE;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${apiUrl}${path.startsWith('/') ? path : '/' + path}`;
};

// Article categories that make up the "Barrio" section (neighbourhood content:
// micro-perfiles, espacio abierto, talleres).
const BARRIO_CATEGORIES = ['micro-perfiles', 'terrenito en pluton', 'micro abierto', 'talleres'];
// …and the publications placed in this row itself ('barrio') or in the
// sections under «Barrio» in the menu (utils/sections.js), projects included.
const BARRIO_SECTIONS = ['barrio', 'microperfiles', 'openmic', 'galeria'];
const inAnySection = (pub, keys) => keys.some((key) => inSection(pub, key));

// Which part of Barrio a card comes from (its grey badge): the menu section
// ('openmic', 'microperfiles', 'gallery', 'talleres') or 'contests'.
function barrioSectionOf(kind, raw) {
  if (kind === 'editorial') return 'editorial';
  if (kind === 'workshop') return 'talleres';
  if (kind === 'contest') return 'contests';
  if (kind === 'exhibition') return 'gallery';
  if (inSection(raw, 'openmic')) return 'openmic';
  if (inSection(raw, 'microperfiles')) return 'microperfiles';
  if (inSection(raw, 'galeria')) return 'gallery';
  if (norm(raw?.category_article) === 'talleres') return 'talleres';
  return null;
}

// The menu button that opens a section ({ type: 'section', value }), in the
// live menu or else the default one.
function findSectionItem(items, value) {
  for (const item of items || []) {
    if (item?.action?.type === 'section' && item.action.value === value) return item;
    const found = findSectionItem(item?.children, value);
    if (found) return found;
  }
  return null;
}

// Each section declares which projects/articles belong to it, and whether it
// also pulls in workshops.
const PREVIEW_SECTIONS = [
  {
    id: 'barrio',
    titleKey: 'sectionPreviews.barrio',
    matchProject: (p) => inAnySection(p, BARRIO_SECTIONS),
    matchArticle: (a) => BARRIO_CATEGORIES.includes(norm(a.category_article)) || inAnySection(a, BARRIO_SECTIONS),
    // Barrio gathers several sections: each card says which it comes from.
    sectionOf: barrioSectionOf,
    includeWorkshops: true,
    // The Galería's exhibitions (Galería is under Barrio in the menu).
    includeExhibitions: true,
    // The magazine's editorials (Más › Editorial; the association's decision,
    // 2026-12-25).
    includeEditorials: true,
  },
  {
    id: 'no-ficcion',
    titleKey: 'editor.category.noficcion',
    matchProject: (p) => ['no-ficcion', 'periodistico'].includes(norm(p.type_project)) || inSection(p, 'no-ficcion'),
    matchArticle: (a) => inSection(a, 'no-ficcion'),
  },
  // Ficción is temporarily hidden from the landing (only Barrio + No-ficción).
];

function SectionPreviews() {
  const { t, i18n } = useTranslation();
  const { navConfig } = useNav();
  const lang = i18n.language;
  // A section's name as its menu button says it (Concursos: the alternate
  // text of the Talleres button).
  const sectionName = useCallback((key) => {
    if (!key) return null;
    if (key === 'contests') {
      const talleres = findSectionItem(navConfig, 'talleres') || findSectionItem(DEFAULT_NAV, 'talleres');
      return (talleres && navCycleLabel(talleres, lang)) || t('contests.tab', 'Convocatorias');
    }
    const item = findSectionItem(navConfig, key) || findSectionItem(DEFAULT_NAV, key);
    return item ? navLabel(item, lang) : null;
  }, [navConfig, lang, t]);
  const { projects, allArticles, fetchProjects, setSelectedArticle, fetchArticleById, setSelectedProject } = useMagazine();
  const { workshops, fetchWorkshops, setSelectedWorkshop } = useWorkshop();
  const { navigateToArticle, navigateToProjectDetail, navigateToWorkshopDetail, navigateToExhibition } = useUI();
  const [exhibitions, setExhibitions] = useState([]);
  // Editorials aren't among the articles: asked by their category.
  const [editorials, setEditorials] = useState([]);

  // Projects and workshops aren't loaded by default on the home page; fetch once.
  useEffect(() => {
    fetchProjects();
    fetchWorkshops();
    axiosInstance.get('/gallery').then((res) => setExhibitions(res.data?.data || [])).catch(() => setExhibitions([]));
    axiosInstance.get('/magazine-article/', { params: { category: 'editorial' } })
      .then((res) => setEditorials((res.data?.data || []).filter((a) => a.status_article === 'published')))
      .catch(() => setEditorials([]));
  }, [fetchProjects, fetchWorkshops]);

  const handleItemClick = useCallback(async (item) => {
    if (item.kind === 'project') {
      setSelectedProject(item.raw);
      navigateToProjectDetail();
      return;
    }
    if (item.kind === 'workshop' || item.kind === 'contest') {
      setSelectedWorkshop(item.raw);
      navigateToWorkshopDetail();
      return;
    }
    if (item.kind === 'exhibition') {
      navigateToExhibition(item.raw.id_exhibition);
      return;
    }
    // Article (an editorial too): mirror the hero/card open path so the detail
    // has full data.
    setSelectedArticle(item.raw);
    if (item.raw?.id_article && fetchArticleById) {
      await fetchArticleById(item.raw.id_article);
    }
    navigateToArticle();
  }, [setSelectedProject, navigateToProjectDetail, setSelectedWorkshop, navigateToWorkshopDetail, navigateToExhibition, setSelectedArticle, fetchArticleById, navigateToArticle]);

  const sections = useMemo(() => {
    return PREVIEW_SECTIONS.map((sec) => {
      const projectItems = (projects || [])
        .filter(sec.matchProject)
        .map((p) => ({
          key: `project-${p.id_project}`,
          kind: 'project',
          title: p.title_project,
          description: p.description_project,
          image: resolveImage(p.cover_image_project),
          raw: p,
        }));

      const articleItems = (allArticles || [])
        .filter(sec.matchArticle)
        .map((a) => ({
          key: `article-${a.id_article}`,
          kind: 'article',
          title: a.title_article,
          description: a.excerpt_article,
          image: resolveImage(a.cover_image_article),
          raw: a,
        }));

      // Workshops and contests: published (a super admin's list also brings
      // those waiting for review) and not finished — those stay in Talleres,
      // marked «Finalizado».
      const workshopItems = sec.includeWorkshops
        ? (workshops || []).filter((w) => (w.review_status_workshop || 'approved') === 'approved' && !isPastWorkshop(w)).map((w) => ({
            key: `workshop-${w.id_workshop}`,
            kind: w.kind_workshop === 'contest' ? 'contest' : 'workshop',
            title: workshopTitle(w, lang),
            description: workshopDescription(w, lang),
            image: resolveImage(w.cover_image_workshop),
            raw: w,
          }))
        : [];

      const editorialItems = sec.includeEditorials
        // A joint one is a single card: it opens its latest text, with the
        // others at its foot.
        ? editorialEntries(editorials).map(({ key, joint, texts }) => {
            const a = texts[0];
            return {
              key: `editorial-${key}`,
              kind: 'editorial',
              title: joint ? jointTitle(joint, lang) : a.title_article,
              description: joint && texts.length > 1
                ? t('editorial.joint.by', { count: texts.length, names: jointSigners(texts, lang), defaultValue: 'Textos de {{names}}' })
                : a.excerpt_article,
              image: resolveImage(a.cover_image_article || texts.find((x) => x.cover_image_article)?.cover_image_article),
              raw: a,
            };
          })
        : [];

      const exhibitionItems = sec.includeExhibitions
        ? exhibitions.map((ex) => ({
            key: `exhibition-${ex.id_exhibition}`,
            kind: 'exhibition',
            title: exhibitionTitle(ex),
            description: exhibitionStatement(ex),
            image: resolveImage(ex.cover?.image),
            raw: ex,
          }))
        : [];

      // Where each card comes from (Barrio); a workshop's, contest's or
      // editorial's kind badge would only repeat it.
      const items = [...projectItems, ...articleItems, ...editorialItems, ...workshopItems, ...exhibitionItems].map((item) => {
        const section = !sec.sectionOf ? null
          : item.kind === 'editorial' && item.raw.joint_editorial ? t('editorial.joint.name', 'Editorial conjunta')
          : sectionName(sec.sectionOf(item.kind, item.raw));
        return section ? { ...item, section, hideKind: ['workshop', 'contest', 'editorial'].includes(item.kind) } : item;
      });
      return { id: sec.id, title: t(sec.titleKey), items };
    });
  }, [projects, allArticles, workshops, exhibitions, editorials, t, lang, sectionName]);

  const visibleSections = sections.filter((s) => s.items.length > 0);
  if (visibleSections.length === 0) return null;

  // Put the single sideways-swipe hint on the first carousel that actually has
  // something to swipe (more than one item).
  const swipeHintIndex = visibleSections.findIndex((s) => s.items.length > 1);

  return (
    <div className="section-previews">
      {visibleSections.map((sec, index) => (
        <SectionPreviewRow
          key={sec.id}
          title={sec.title}
          items={sec.items}
          onItemClick={handleItemClick}
          /* A single sideways-swipe hint, on the first carousel that overflows. */
          enableSwipeHint={index === swipeHintIndex}
        />
      ))}
    </div>
  );
}

export default SectionPreviews;
