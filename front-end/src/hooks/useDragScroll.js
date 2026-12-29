// magazine-front/src/hooks/useDragScroll.js
//
// Click/drag-to-scroll for a horizontal container (the article/project
// carousels). Touch devices already pan natively via overflow-x, so this only
// handles mouse pointers. A real drag suppresses the card click that would
// otherwise fire on release.
import { useEffect, useState } from 'react';

export function useDragScroll(ref, enabled = true) {
  // The track itself, looked up after every render: it appears later than the
  // page, once its cards have loaded (and goes when the view changes).
  const [el, setEl] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setEl(enabled ? ref.current : null); });

  useEffect(() => {
    if (!el) return undefined;

    let isDown = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;

    const onPointerDown = (e) => {
      if (e.pointerType !== 'mouse') return; // touch pans natively
      isDown = true;
      moved = false;
      startX = e.clientX;
      startScroll = el.scrollLeft;
    };

    const onPointerMove = (e) => {
      if (!isDown) return;
      const dx = e.clientX - startX;
      // Only a real drag switches the cards off (.is-dragging): on a plain
      // press they'd miss the click.
      if (!moved && Math.abs(dx) > 10) {
        moved = true;
        el.classList.add('is-dragging');
        window.getSelection()?.removeAllRanges();
      }
      if (moved) el.scrollLeft = startScroll - dx;
    };

    const endDrag = () => {
      if (!isDown) return;
      isDown = false;
      el.classList.remove('is-dragging');
    };

    // The browser's own dragging of a cover would take over.
    const onDragStart = (e) => e.preventDefault();

    // Swallow the click that follows a drag so a card doesn't open.
    const onClickCapture = (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    el.addEventListener('dragstart', onDragStart);
    el.addEventListener('click', onClickCapture, true);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      el.removeEventListener('dragstart', onDragStart);
      el.removeEventListener('click', onClickCapture, true);
    };
  }, [el]);
}

export default useDragScroll;
