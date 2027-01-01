// magazine-front/src/components/gallery/WorkViewer.jsx
//
// An illustration of the Galería, large: its image, title («Sin título»),
// size in pixels and description, with the others of the list — its obra —
// (arrows, ← →, or a swipe) and a close button (✕, Esc, or a click outside
// the picture). Used by the exhibitions and by Admin › Galería when reviewing.
// `actions(work)`: what goes under the caption (the exhibitions: likes,
// comments, share). `paused`: something is open on top (the comments) — the
// keys are theirs.
import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { workImageUrl, workTitle, workDescription, workSize, protectedImage } from './galleryUtils';
import { useBackCloses } from '../../hooks/useBackGuard';
import './Gallery.css';

const SWIPE = 45; // px, more across than up or down

function WorkViewer({ works, index, onIndex, onClose, actions, paused = false }) {
  const { t } = useTranslation();
  const work = works[index];
  const several = works.length > 1;
  const box = useRef(null);
  const go = useCallback((d) => onIndex((index + d + works.length) % works.length), [index, works.length, onIndex]);

  useBackCloses(onClose); // the browser's «back»
  useEffect(() => {
    const onKey = (e) => {
      if (paused || e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key !== 'Tab') return;
      // The keyboard stays in here while it's open.
      const buttons = [...box.current.querySelectorAll('button')].filter((b) => !b.disabled);
      const at = buttons.indexOf(document.activeElement);
      if (at === -1 || (e.shiftKey ? at === 0 : at === buttons.length - 1)) {
        e.preventDefault();
        buttons[e.shiftKey ? buttons.length - 1 : 0].focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [go, onClose, paused]);

  // The keyboard comes in here, and goes back to where it was.
  useEffect(() => {
    const from = document.activeElement;
    box.current.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, []);

  // The next one and the one before, ready to be seen.
  useEffect(() => {
    if (!several) return;
    [1, -1].forEach((d) => { new Image().src = workImageUrl(works[(index + d + works.length) % works.length].image); });
  }, [works, index, several]);

  // A swipe — not a pinch, nor moving about a picture that's been zoomed.
  const touch = useRef(null);
  const onTouchStart = (e) => {
    const zoomed = (window.visualViewport?.scale || 1) > 1.05;
    touch.current = e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e) => {
    const from = touch.current;
    touch.current = null;
    if (!from || !several || e.touches.length) return;
    const dx = e.changedTouches[0].clientX - from.x;
    const dy = e.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  };

  const step = (d, label, Arrow, side) => (
    <button type="button" className={`work-viewer__nav work-viewer__nav--${side}`} onClick={(e) => { e.stopPropagation(); go(d); }} aria-label={label} title={label}>
      <Arrow size={28} aria-hidden="true" />
    </button>
  );
  return createPortal(
    <div
      ref={box}
      tabIndex={-1}
      className="work-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={workTitle(work, t)}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="work-viewer__bar">
        {several && (
          <>
            {step(-1, t('gallery.viewer.prev', 'Ilustración anterior'), ChevronLeft, 'prev')}
            <span className="work-viewer__count" aria-live="polite">{index + 1} / {works.length}</span>
            {step(1, t('gallery.viewer.next', 'Ilustración siguiente'), ChevronRight, 'next')}
          </>
        )}
        <button type="button" className="work-viewer__close" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label={t('common.buttons.close', 'Cerrar')} title={t('common.buttons.close', 'Cerrar')}>
          <X size={24} aria-hidden="true" />
        </button>
      </div>
      <figure key={work.id_work} className="work-viewer__figure" onClick={(e) => e.stopPropagation()}>
        <img src={workImageUrl(work.image)} alt={workTitle(work, t)} {...protectedImage} />
        <figcaption>
          <p className="work-viewer__title">
            <strong>{workTitle(work, t)}</strong>
            {workSize(work, t) && <span>{workSize(work, t)}</span>}
          </p>
          {workDescription(work) && <p className="work-viewer__description">{workDescription(work)}</p>}
          {actions?.(work)}
        </figcaption>
      </figure>
    </div>,
    document.body
  );
}

export default WorkViewer;
