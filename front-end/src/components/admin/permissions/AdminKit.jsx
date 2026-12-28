// front-end/src/components/admin/permissions/AdminKit.jsx
//
// The pieces every section of Administración is made of (AdminCine.css): the
// head, the filters, the rows that unfold, the switches, the bar that shows
// up while there are unsaved changes, and what a review needs (who has
// approved it, the decision, sending it back).
import { createContext, useContext, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Eye, Undo2 } from 'lucide-react';

const apiUrl = import.meta.env.VITE_API_URL || 'https://api.larabiamag.com';

/** A stored image path → its URL (null if there's none). */
export const adminImageUrl = (path) => {
  if (!path) return null;
  return /^https?:/.test(path) ? path : `${apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
};

/** Search without accents or capitals. */
export const foldText = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** What AdminPage gives its sections: `go(section)`, and `setUnsaved`. */
export const AdminFrame = createContext({ go: () => {}, setUnsaved: () => {} });
export const useAdminFrame = () => useContext(AdminFrame);

/** The section's name, what it's for and what can be started from it.
 *  `help`: the long explanation, folded. */
export function Head({ title, note, help, children }) {
  const { t } = useTranslation();
  return (
    <header className="adm-head adm-in">
      <div className="adm-head__line">
        <h1 className="adm-title" id="adm-title" tabIndex={-1}>{title}</h1>
        {children && <div className="adm-head__actions">{children}</div>}
      </div>
      {note && <p className="adm-note">{note}</p>}
      {help && (
        <details className="adm-help">
          <summary><ChevronDown size={16} aria-hidden="true" /> {t('admin.page.howItWorks', 'Cómo funciona')}</summary>
          <p>{help}</p>
        </details>
      )}
    </header>
  );
}

/** One of several, with how many each holds. options: [{ key, label, count }] */
export function Filters({ options, value, onChange, label, big = false }) {
  return (
    <div className={`adm-filters adm-in ${big ? 'adm-filters--big' : ''}`} role="group" aria-label={label} style={{ '--i': 1 }}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          className={`adm-filter ${value === o.key ? 'is-on' : ''} ${o.count === 0 ? 'is-empty' : ''}`}
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
        >
          {o.label}
          {o.count !== undefined && <span className="adm-filter__count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="adm-empty adm-in" style={{ '--i': 2 }}>{children}</p>;
}

/** A picture's place in a row — with none (or one that doesn't load), the
 *  initial of what it is. */
export function Thumb({ src, round = false, of = '' }) {
  const [failed, setFailed] = useState(null);
  const letter = (String(of || '').match(/[\p{L}\p{N}]/u) || [''])[0].toUpperCase();
  return (
    <span className={`adm-thumb ${round ? 'adm-thumb--round' : ''}`} aria-hidden="true">
      {src && failed !== src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : letter}
    </span>
  );
}

/** A row that unfolds. `summary`: what's always seen (inline elements). */
export function Fold({ open, onToggle, summary, children, i = 0, className = '' }) {
  const id = useId();
  return (
    <li className={`adm-item adm-in ${open ? 'is-open' : ''} ${className}`} style={{ '--i': Math.min(i, 7) + 2 }}>
      <button type="button" className="adm-item__summary" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        {summary}
        <ChevronDown size={20} className="adm-item__chevron" aria-hidden="true" />
      </button>
      <div className="adm-item__body" id={id} hidden={!open}>{open && children}</div>
    </li>
  );
}

/** On / off, with what it means written next to it. */
export function Switch({ on, onChange, label, help, disabled = false, busy = false }) {
  return (
    <label className={`adm-switch ${on ? 'is-on' : ''} ${disabled ? 'is-off-limits' : ''}`}>
      <span className="adm-switch__text">
        <span className="adm-switch__label">{label}{busy ? '…' : ''}</span>
        {help && <span className="adm-switch__help">{help}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled || busy} onChange={onChange} />
      <span className="adm-switch__track" aria-hidden="true" />
    </label>
  );
}

/** Sticks to the bottom of the screen while something isn't saved; leaving
 *  the section then asks first (AdminPage). */
export function SaveBar({ dirty, saving = false, onSave, onUndo, label }) {
  const { t } = useTranslation();
  const { setUnsaved } = useAdminFrame();
  useEffect(() => {
    setUnsaved(dirty);
    return () => setUnsaved(false);
  }, [dirty, setUnsaved]);
  return (
    <div className="adm-save" role="status">
      {(dirty || saving) && (
        <div className="adm-save__bar">
          <span className="adm-save__text">{t('admin.hero.unsaved', 'Hay cambios sin guardar')}</span>
          <button type="button" className="adm-btn" onClick={onUndo} disabled={saving}>
            <Undo2 size={16} aria-hidden="true" /> {t('admin.page.undo', 'Deshacer')}
          </button>
          <button type="button" className="adm-btn adm-btn--main" onClick={onSave} disabled={saving}>
            {saving ? t('common.states.saving', 'Guardando') : (label || t('common.buttons.save', 'Guardar'))}
          </button>
        </div>
      )}
    </div>
  );
}

/** The picture of what's open, behind everything, as a trace. */
export function Backdrop({ src }) {
  if (!src) return null;
  return (
    <div className="adm-backdrop" aria-hidden="true">
      <div key={src} className="adm-backdrop__img" style={{ backgroundImage: `url("${src}")` }} />
    </div>
  );
}

/** One mark per super admin, the approvals filled in. */
export function Approvals({ review }) {
  const { t } = useTranslation();
  if (!review?.total) return null;
  return (
    <span className="adm-approvals">
      <span className="adm-approvals__marks" aria-hidden="true">
        {Array.from({ length: review.total }, (_, n) => <span key={n} className={n < review.count ? 'is-on' : ''} />)}
      </span>
      {t('admin.pending.approvals', { count: review.count, total: review.total, defaultValue: '{{count}} de {{total}} aprobaciones' })}
    </span>
  );
}

/** Who has approved it and who hasn't. */
export function Approvers({ review }) {
  const { t } = useTranslation();
  if (!review?.approvers?.length) return null;
  return (
    <ul className="adm-approvers" aria-label={t('editorial.review.approversLabel', 'Super admins')}>
      {review.approvers.map((a) => (
        <li key={a.id_user} className={a.approved ? 'is-on' : ''}>
          {a.approved ? <Check size={15} aria-hidden="true" /> : <span className="adm-approvers__dot" aria-hidden="true" />}
          {a.name_user}
          <span className="adm-approvers__state">{a.approved ? t('editorial.review.approved', 'ha aprobado') : t('editorial.review.waiting', 'falta')}</span>
        </li>
      ))}
    </ul>
  );
}

/** A super admin's decision: look at it, approve it (the last approval
 *  needed publishes it), the president's «Publicar ya», or send it back with
 *  a reason. onApprove({ now }), onReturn(reason). */
export function ReviewActions({
  review, busy, isPresident, onPreview, onApprove, onReturn,
  previewLabel, returnLabel, confirmLabel, reasonLabel, reasonPlaceholder, approvedLabel
}) {
  const { t } = useTranslation();
  const id = useId();
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');
  const mine = !!review?.approved_by_me;
  const last = !review || review.total - review.count <= 1;

  if (returning) {
    return (
      <form className="adm-return" onSubmit={(e) => { e.preventDefault(); onReturn(reason.trim()); }}>
        <label className="adm-label" htmlFor={id}>{reasonLabel || t('admin.pending.reasonLabel', 'Motivo (opcional, lo verá el autor):')}</label>
        <textarea
          id={id}
          className="adm-input"
          rows={3}
          maxLength={500}
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={reasonPlaceholder || t('admin.pending.reasonPlaceholder', 'Explica qué debe corregir el autor antes de reenviarlo…')}
        />
        <div className="adm-actions">
          <button type="submit" className="adm-btn adm-btn--line" disabled={busy}>{confirmLabel || returnLabel}</button>
          <button type="button" className="adm-btn" onClick={() => setReturning(false)} disabled={busy}>{t('common.buttons.cancel', 'Cancelar')}</button>
        </div>
      </form>
    );
  }
  return (
    <div className="adm-actions">
      <button type="button" className="adm-btn adm-btn--line" onClick={onPreview}>
        <Eye size={16} aria-hidden="true" /> {previewLabel || t('admin.pending.preview', 'Vista previa')}
      </button>
      {mine ? (
        <span className="adm-done" role="status"><Check size={16} aria-hidden="true" /> {approvedLabel || t('review.youApproved', 'Ya lo has aprobado')}</span>
      ) : (
        <button type="button" className="adm-btn adm-btn--main" onClick={() => onApprove({})} disabled={busy}>
          {last ? t('admin.pending.approvePublish', 'Aprobar y publicar') : t('editorial.review.approve', 'Aprobar')}
        </button>
      )}
      {isPresident && review && !(last && !mine) && (
        <button
          type="button"
          className="adm-btn adm-btn--line"
          onClick={() => onApprove({ now: true })}
          disabled={busy}
          title={t('review.publishNowHint', 'Como presidencia: se publica sin esperar a los demás super admins')}
        >
          {t('review.publishNow', 'Publicar ya')}
        </button>
      )}
      <button type="button" className="adm-btn adm-btn--end" onClick={() => setReturning(true)} disabled={busy}>{returnLabel}</button>
    </div>
  );
}
