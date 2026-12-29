// magazine-front/src/app_context/useSectionCatalog.js
//
// The magazine's sections (utils/sections.js) from the live nav config, in
// the reader's language.
import { useMemo } from 'react';
import { useNav } from './NavContext';
import { useUI } from './UIContext';
import { alwaysIn, sectionCatalog } from '../utils/sections';

export function useSectionCatalog() {
  const { navConfig } = useNav();
  const { currentLanguage } = useUI();
  return useMemo(() => sectionCatalog(navConfig, currentLanguage), [navConfig, currentLanguage]);
}

/** Where it appears whatever is chosen (utils/sections.js alwaysIn). */
export function useAlwaysIn({ project = false, type = null } = {}) {
  const { navConfig } = useNav();
  const { currentLanguage } = useUI();
  return useMemo(() => alwaysIn({ project, type }, navConfig, currentLanguage), [project, type, navConfig, currentLanguage]);
}
