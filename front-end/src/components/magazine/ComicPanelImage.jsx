// magazine-front/src/components/magazine/ComicPanelImage.jsx
//
// A comic panel's image. When its size is known (`sized`) the panel already
// has its place: the image is asked for when the reader is near (`load`) and
// fades in; if they get there first, the logo waits with them. A download
// that fails (a train tunnel) is tried again by itself — not in a panel of
// unknown size (its file is missing, or elsewhere): it would shrink and grow
// with each try, moving the whole strip.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const RETRY_MS = [1500, 4000, 10000];

function ComicPanelImage({ src, alt, sized, load }) {
  const imgRef = useRef(null);
  const [attempt, setAttempt] = useState(0);
  // waiting → ready (or failed: the browser shows the description)
  const [state, setState] = useState('waiting');
  const asked = load || !sized;
  const waiting = state === 'waiting' || (state === 'failed' && attempt < RETRY_MS.length);
  const retry = sized && state === 'failed';

  // Already here (the viewer fetched the first ones): shown at once.
  useLayoutEffect(() => {
    if (asked && imgRef.current?.complete && imgRef.current.naturalWidth > 0) setState('ready');
  }, [asked, attempt]);

  useEffect(() => {
    if (!retry) return undefined;
    const again = () => { setState('waiting'); setAttempt((n) => n + 1); };
    const timer = attempt < RETRY_MS.length ? setTimeout(again, RETRY_MS[attempt]) : null;
    window.addEventListener('online', again);
    return () => { clearTimeout(timer); window.removeEventListener('online', again); };
  }, [retry, attempt]);

  return (
    <>
      {sized && waiting && (
        <span className="viewer-panel-wait" aria-hidden="true">
          <span className="viewer-panel-wait__logo" />
        </span>
      )}
      <img
        key={attempt}
        ref={imgRef}
        src={asked ? src : undefined}
        alt={alt}
        className="viewer-panel-image"
        data-state={sized ? (waiting ? 'waiting' : state) : undefined}
        decoding="async"
        draggable={false}
        onLoad={() => setState('ready')}
        onError={() => setState('failed')}
      />
    </>
  );
}

export default ComicPanelImage;
