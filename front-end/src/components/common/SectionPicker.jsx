// magazine-front/src/components/common/SectionPicker.jsx
//
// Pick the magazine sections (header buttons) a publication also appears in
// (utils/sections.js). A dropdown lists every section of the catalogue not
// chosen yet, with where it sits in the menu («Más › Distrito 02 ›
// Micro-perfiles»); the chosen ones show underneath, each with ✕ to take it
// out — like the authors of the same step (2026-12-27: they were toggle chips,
// and people looked for a dropdown, as with the category). Sections the value
// holds that are no longer in the menu are still shown, so they can be taken
// out.
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { sameKey } from '../../utils/sections';
import './SectionPicker.css';

const where = ({ label, path = [] }) => [...path, label].join(' › ');

function SectionPicker({ catalog, value = [], onChange, disabled = false, idPrefix = 'section' }) {
  const { t } = useTranslation();
  const extra = value
    .filter((key) => !catalog.some((s) => sameKey(s.key, key)))
    .map((key) => ({ key, label: key, path: [] }));
  const options = [...catalog, ...extra];
  const isOn = (key) => value.some((k) => sameKey(k, key));
  const chosen = value.map((key) => options.find((s) => sameKey(s.key, key))).filter(Boolean);
  const left = catalog.filter((s) => !isOn(s.key));

  const add = (key) => { if (key && !isOn(key)) onChange([...value, key]); };
  const remove = (key) => onChange(value.filter((k) => !sameKey(k, key)));

  return (
    <div className="section-picker">
      <select
        id={`${idPrefix}-add`}
        className="section-picker__select"
        value=""
        onChange={(e) => add(e.target.value)}
        disabled={disabled || left.length === 0}
        aria-label={t('sections.picker.add', '+ Añadir una sección…')}
      >
        <option value="">
          {left.length ? t('sections.picker.add', '+ Añadir una sección…') : t('sections.picker.allChosen', 'Ya está en todas las secciones')}
        </option>
        {left.map((s) => <option key={s.key} value={s.key}>{where(s)}</option>)}
      </select>
      {chosen.length > 0 && (
        <ul className="section-picker__chosen">
          {chosen.map((s) => (
            <li key={s.key} className="section-chip is-on" title={where(s)}>
              <span>{s.label}</span>
              <button
                type="button"
                className="section-chip__remove"
                onClick={() => remove(s.key)}
                disabled={disabled}
                aria-label={t('sections.picker.remove', { name: s.label, defaultValue: 'Quitar «{{name}}»' })}
                title={t('sections.picker.remove', { name: s.label, defaultValue: 'Quitar «{{name}}»' })}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default SectionPicker;
