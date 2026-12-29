// magazine-front/src/components/magazine/usePanelsNearby.js
//
// The comic panels the reader is about to reach: those within three screens
// ahead (one behind), and the one after them — so on a long strip the next
// is already on its way. Once near, always near: nothing is unloaded.
// A «screen» is the viewer's longer side: on a phone held upright it's very
// narrow, and one swipe goes past several widths.
import { useEffect, useState } from 'react';

const SCREENS_AHEAD = 3;
const NONE = new Set();

/** → Set of panel numbers (data-panel-number). `ready`: the strip is drawn. */
export default function usePanelsNearby(boxRef, ready, panelsKey) {
  // Of this comic only (panelsKey): another one starts from nothing.
  const [near, setNear] = useState({ key: panelsKey, numbers: NONE });

  useEffect(() => {
    const box = boxRef.current;
    if (!ready || !box) return undefined;
    const els = [...box.querySelectorAll('.hscroll-viewer-panel')];
    const add = (numbers) => setNear((prev) => {
      const had = prev.key === panelsKey ? prev.numbers : NONE;
      return numbers.every((n) => had.has(n)) ? prev : { key: panelsKey, numbers: new Set([...had, ...numbers]) };
    });
    if (typeof IntersectionObserver === 'undefined') {
      add(els.map((_, i) => i + 1));
      return undefined;
    }
    const screen = Math.max(box.clientWidth, box.clientHeight);
    const io = new IntersectionObserver((entries) => {
      const reached = entries.filter((e) => e.isIntersecting).map((e) => e.target);
      reached.forEach((el) => io.unobserve(el));
      if (reached.length) add(reached.flatMap((el) => { const n = els.indexOf(el) + 1; return [n, n + 1]; }));
    }, { root: box, rootMargin: `0px ${screen * SCREENS_AHEAD}px 0px ${screen}px` });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [boxRef, ready, panelsKey]);

  return near.key === panelsKey ? near.numbers : NONE;
}
