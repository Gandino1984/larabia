// magazine-front/src/components/common/SectionPicker.jsx
//
// Pick the magazine sections a publication also appears in (utils/sections.js).
// A dropdown lists every section of the catalogue not chosen yet, by its own
// name («Ficción», «Podcasts»…); those of a group within the menu, together
// under its name («Distrito 02»). (Until 2026-12-29 they said where they sit in
// the menu, «Más › Ficción»: it read as if only «Más» could be chosen.) The
// chosen ones show underneath, each with ✕ to take it out — like the authors
// of the same step — after the ones it's always in (`always`, with no ✕).
// Sections the value holds that are no longer in the menu are still shown, so
// they can be taken out.
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { sameKey } from '../../utils/sections';
import './SectionPicker.css';

/** The options of a <select> with these sections. */
export function SectionOptions({ sections }) {
  const { t } = useTranslation();
  const groupOf = (s) => (s.homeRow ? s.label : s.path?.length > 1 ? s.path.at(-1) : '');
  const option = (s) => (
    <option key={s.key} value={s.key}>
      {s.homeRow ? t('sections.picker.homeRow', { name: s.label, defaultValue: '{{name}} (fila de la portada)' }) : s.label}
    </option>
  );
  const groups = [...new Set(sections.map(groupOf))].filter(Boolean);
  return (
    <>
      {sections.filter((s) => !groupOf(s)).map(option)}
      {groups.map((name) => <optgroup key={name} label={name}>{sections.filter((s) => groupOf(s) === name).map(option)}</optgroup>)}
    </>
  );
}

function SectionPicker({ catalog, value = [], always = [], onChange, disabled = false, idPrefix = 'section' }) {
  const { t } = useTranslation();
  const isFixed = (key) => always.some((s) => sameKey(s.key, key));
  const extra = value
    .filter((key) => !catalog.some((s) => sameKey(s.key, key)))
    .map((key) => ({ key, label: key, path: [] }));
  const options = [...catalog, ...extra];
  const isOn = (key) => value.some((k) => sameKey(k, key));
  const chosen = value.filter((key) => !isFixed(key)).map((key) => options.find((s) => sameKey(s.key, key))).filter(Boolean);
  const left = catalog.filter((s) => !isOn(s.key) && !isFixed(s.key));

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
        <SectionOptions sections={left} />
      </select>
      {always.length + chosen.length > 0 && (
        <ul className="section-picker__chosen">
          {always.map((s) => (
            <li key={s.key} className="section-chip section-chip--always">
              <span>{s.label}</span>
              <span className="section-chip__always">{t('sections.picker.always', 'siempre')}</span>
            </li>
          ))}
          {chosen.map((s) => (
            <li key={s.key} className="section-chip is-on">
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
