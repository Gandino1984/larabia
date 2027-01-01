// front-end/src/hooks/useBackGuard.js
//
// The browser's «back» (and «Volver») with something in the way: the reader
// stays on the page, and what's in the way is dealt with first
// (utils/viewMemory.js).
import { useEffect, useRef } from 'react';
import { addGuard } from '../utils/viewMemory';

/**
 * `guard()`: null when the page can be left; otherwise what to do instead —
 * a function, that returns true (or a promise of it) to leave after all.
 */
export default function useBackGuard(guard, { onTop = false } = {}) {
  const latest = useRef(guard);
  latest.current = guard;
  useEffect(() => addGuard(() => latest.current(), { onTop }), [onTop]);
}

/** A window over the page: «back» closes it. (`open`: if it can be closed.) */
export function useBackCloses(close, open = true) {
  useBackGuard(() => (open ? () => { close(); } : null), { onTop: true });
}

/**
 * Inside an editor, that goes from one of its views to another (the steps,
 * the list): { before, goBack(name) } — the one it came from, or null once
 * it's back from there.
 */
export function useViewBefore(view, setView) {
  const shown = useRef(view);
  const before = useRef(null);
  const returning = useRef(false);
  useEffect(() => {
    if (shown.current === view) return;
    before.current = returning.current ? null : shown.current;
    returning.current = false;
    shown.current = view;
  }, [view]);
  return { before, goBack: () => { returning.current = true; setView(before.current); } };
}
