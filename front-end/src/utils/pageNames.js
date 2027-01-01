// front-end/src/utils/pageNames.js
//
// What each page is called: in «Volver a …» (BackButton) and in the tab, that
// is also what the browser lists when its «back» is held down.
import { articleTitle, projectTitle, workshopTitle } from './contentLang';

// Spanish, as the fallback of `pages.*`. To follow «Volver a …».
const NAMES = {
  home: 'la portada',
  articlesList: 'Artículos',
  projectsList: 'Proyectos',
  talleres: 'Talleres y convocatorias',
  editorial: 'Editorial',
  podcasts: 'Podcasts',
  authors: 'Autoras/es',
  microperfiles: 'Micro-perfiles',
  openmic: 'Espacio abierto',
  gallery: 'la Galería',
  activityProposals: 'Propón una actividad',
  about: 'Sobre La Rabia',
  legal: 'las páginas legales',
  admin: 'Administración',
  login: 'la entrada',
  articleDetail: 'la publicación',
  projectDetail: 'la página del proyecto',
  workshopDetail: 'la página del taller',
  exhibition: 'la exposición',
  authorProfile: 'la página de autoría',
  authorPublications: 'sus publicaciones',
  editor: 'tu publicación',
  workshopEditor: 'la edición del taller',
  authorEditor: 'la edición del perfil',
  myGallery: 'la edición de la galería'
};

/** The title of what a page shows (an article's, a project's… a section's
 *  name), or ''. */
export const pageTitle = (place, shows, lang) => {
  if (place.view === 'articlesList') return shows.section || '';
  if (place.view === 'articleDetail') return articleTitle(shows.article, lang) || '';
  if (place.view === 'projectDetail') return projectTitle(shows.project, lang) || '';
  if (place.view === 'workshopDetail') return workshopTitle(shows.workshop, lang) || '';
  return '';
};

const nameOf = (view, t) => t(`pages.${view}`, NAMES[view] || '');

/** «Volver a Artículos», «Volver a «Marea baja»»; only «Volver» if unknown. */
export const backLabel = (to, t) => {
  const page = !to?.view ? ''
    : !to.title ? nameOf(to.view, t)
    : to.view === 'articlesList' ? to.title
    : t('pages.titled', { title: to.title, defaultValue: '«{{title}}»' });
  return page ? t('pages.backTo', { page, defaultValue: 'Volver a {{page}}' }) : t('common.buttons.back', 'Volver');
};

/** The tab: «Marea baja · Revista La Rabia»; the landing page, the magazine. */
export const tabTitle = (view, title, t) => {
  const magazine = t('app.title', 'Revista La Rabia');
  const page = view === 'home' ? '' : title || nameOf(view, t);
  return page ? `${page[0].toUpperCase()}${page.slice(1)} · ${magazine}` : magazine;
};
