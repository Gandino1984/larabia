// front-end/src/hooks/useMediaQuery.js
//
// Whether a CSS media query matches, kept up to date (resizes, rotating the
// phone). For layouts that render a piece in a different place by width —
// CSS alone can only hide it.
import { useEffect, useState } from 'react';

export function useMediaQuery(query) {
  const read = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}
