// front-end/src/components/gallery/GalleryHero.jsx
//
// The top of the Galería's pages, as on the landing: a picture behind, in the
// dark, and the title on its band. Once it's out of sight the picture goes
// too: the works hang on a plain wall.
import { useEffect, useRef, useState } from 'react';

export default function GalleryHero({ image, title, before, children }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(true);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { rootMargin: '-25% 0px 0px' });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return (
    <header className="gallery-hero" ref={ref}>
      {image && (
        <div className={`gallery-backdrop ${loaded && seen ? 'is-on' : ''}`} aria-hidden="true">
          <img src={image} alt="" draggable={false} onLoad={() => setLoaded(true)} />
        </div>
      )}
      {before}
      <div className="gallery-band gallery-in">
        <h1>{title}</h1>
      </div>
      {children}
    </header>
  );
}
