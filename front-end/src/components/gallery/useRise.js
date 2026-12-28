// front-end/src/components/gallery/useRise.js
//
// Things marked .rise come in as the reader gets to them, once, one after
// another when several arrive together (Gallery.css). `ref`: their container;
// `on`: what they're drawn from, to look for new ones when it changes.
import { useEffect, useRef } from 'react';

export default function useRise(on) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const watch = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }, i) => {
        target.style.setProperty('--i', i);
        target.dataset.in = '';
        watch.unobserve(target);
      });
    }, { threshold: 0.05 });
    ref.current.querySelectorAll('.rise:not([data-in])').forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, [on]);
  return ref;
}
