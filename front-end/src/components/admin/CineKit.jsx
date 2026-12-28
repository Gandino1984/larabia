// front-end/src/components/admin/CineKit.jsx
//
// What the creators are made of — the publications' (ArticleEditorBlocks.jsx),
// the project's (ProjectEditor.jsx), the workshops' (workshops/WorkshopEditor.jsx)
// and «Mi galería» (gallery/MyGallery.jsx): text written in place, the folded
// parts, the cover's frame, the step that leaves before the next one comes in,
// and the fade to black once something is published or sent.
// Their styles: CreatorCine.css, under .is-cine.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Plus, X } from 'lucide-react';

const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Text written in place (it looks as it will be read): it grows with what's
 *  in it. `line`: a single line of text, however many rows it takes. */
export function GrowingText({ line = false, onChange, className = '', ...props }) {
  const ref = useRef(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  };
  useLayoutEffect(fit, [props.value, props.placeholder]);
  // The title's typeface arrives late the first time; and the width changes.
  useEffect(() => {
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`cine-write ${className}`}
      onKeyDown={line ? (e) => { if (e.key === 'Enter') e.preventDefault(); } : undefined}
      onChange={(e) => {
        if (line && /[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*[\r\n]+\s*/g, ' ');
        onChange(e);
      }}
      {...props}
    />
  );
}

/** A part that's usually left as it comes: folded, with what it holds in its
 *  heading. It opens by itself when `startOpen` turns true (an error). */
export function Fold({ title, summary, startOpen = false, invalid = false, children }) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => { if (startOpen) setOpen(true); }, [startOpen]);
  return (
    <details className={`pub-fold ${invalid ? 'has-error' : ''}`} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="pub-fold__title">{title}</span>
        <span className="pub-fold__summary">{summary}</span>
        <ChevronRight size={18} className="pub-fold__arrow" aria-hidden="true" />
      </summary>
      <div className="pub-fold__body">{children}</div>
    </details>
  );
}

/** A cover: a frame to fill, then the picture with «Cambiar» and ✕. The file
 *  input is always there, for the keyboard too. */
export function CoverFrame({ id, label, preview, onPick, onRemove }) {
  const { t } = useTranslation();
  return (
    <figure className="cine-figure">
      <input type="file" id={id} accept="image/*" onChange={onPick} className="cine-file cine-hidden" aria-label={label} />
      {preview ? (
        <>
          <img src={preview} alt={t('editor.coverImage.preview')} />
          <span className="cine-figure__actions">
            <label htmlFor={id} className="cine-figure__action">{t('editor.wizard.review.change', 'Cambiar')}</label>
            <button
              type="button"
              className="cine-figure__action cine-figure__action--icon btn-remove-preview-cine"
              aria-label={t('cine.coverRemove', 'Quitar la portada')}
              title={t('cine.coverRemove', 'Quitar la portada')}
              onClick={() => {
                onRemove();
                const input = document.getElementById(id);
                if (input) input.value = '';
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </span>
        </>
      ) : (
        <label htmlFor={id} className="cine-figure__empty">
          <Plus size={26} aria-hidden="true" />
          <span>{t('cine.coverAdd', 'Añade la portada')}</span>
        </label>
      )}
    </figure>
  );
}

/** The step on stage: it leaves before the next one comes in. `n`: the one
 *  seen; `leaving`: on its way out; `dir`: 1 moving on, -1 going back. */
export function useStage(step) {
  const [stage, setStage] = useState({ n: step, dir: 1 });
  useEffect(() => {
    if (stage.n === step) return undefined;
    const timer = setTimeout(() => {
      setStage({ n: step, dir: step > stage.n ? 1 : -1 });
      window.scrollTo(0, 0);
    }, calm() ? 0 : 300);
    return () => clearTimeout(timer);
  }, [step, stage.n]);
  const leaving = stage.n !== step;
  return { n: stage.n, leaving, dir: leaving ? Math.sign(step - stage.n) : stage.dir };
}

/** Published or sent: fade to black with the logo, and what comes next appears
 *  behind it. Not for people who prefer less motion. `curtain` goes last in
 *  the page; `lower(text)` waits until it has been read (false: there wasn't
 *  one, say it some other way). */
export function useCurtain() {
  const [state, setState] = useState(null); // { text, up }
  const lower = async (text) => {
    if (calm()) return false;
    setState({ text, up: false });
    await new Promise((resolve) => setTimeout(resolve, 2400));
    return true;
  };
  const raise = () => {
    setState((c) => c && { ...c, up: true });
    setTimeout(() => setState(null), 800);
  };
  const curtain = state && createPortal(
    <div className={`cine-curtain ${state.up ? 'is-up' : ''}`} role="status">
      <img src="/LogoLaRabiaWhite.png" alt="La Rabia" className="cine-curtain__logo" />
      <p className="cine-curtain__text">{state.text}</p>
    </div>,
    document.body
  );
  return { curtain, lower, raise };
}
