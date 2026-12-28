// magazine-front/src/components/common/TagPicker.jsx
//
// An article's tags in the creator: grouped in tabs (utils/articleFilters.js,
// TAG_GROUPS), one tap to add or take out, up to TAGS_MAX. The chosen ones are
// always in view underneath, whatever the tab, each with ✕. With the maximum
// chosen the others can't be tapped until one is taken out.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { TAG_GROUPS, TAGS_MAX, categoryLabel } from '../../utils/articleFilters';
import './TagPicker.css';

function TagPicker({ id, value = [], onChange, invalid = false }) {
  const { t } = useTranslation();
  const [group, setGroup] = useState(TAG_GROUPS[0].key);
  const full = value.length >= TAGS_MAX;
  const toggle = (tag) => onChange(value.includes(tag) ? value.filter((v) => v !== tag) : [...value, tag]);
  const shown = TAG_GROUPS.find((g) => g.key === group);

  return (
    <div id={id} className={`tag-picker ${invalid ? 'has-error' : ''}`} role="group" tabIndex={-1} aria-label={t('tags.label', 'Etiquetas')}>
      <div className="tag-picker__groups">
        {TAG_GROUPS.map(({ key, label }) => (
          <button key={key} type="button" className={`tag-picker__group ${key === group ? 'is-active' : ''}`}
            aria-pressed={key === group} onClick={() => setGroup(key)}>
            {t(label)}
          </button>
        ))}
      </div>
      <div className="tag-picker__list">
        {shown.tags.map((tag) => {
          const on = value.includes(tag);
          return (
            <button key={tag} type="button" className={`tag-picker__tag ${on ? 'is-on' : ''}`}
              aria-pressed={on} disabled={!on && full} onClick={() => toggle(tag)}>
              {on && <Check size={14} aria-hidden="true" />}
              {categoryLabel(tag, t)}
            </button>
          );
        })}
      </div>
      <div className="tag-picker__chosen">
        <span role="status">{t('tags.chosen', { n: value.length, max: TAGS_MAX, defaultValue: '{{n}} de {{max}} elegidas' })}</span>
        {value.map((tag) => {
          const name = categoryLabel(tag, t);
          const remove = t('tags.remove', { name, defaultValue: 'Quitar «{{name}}»' });
          return (
            <button key={tag} type="button" className="tag-picker__tag is-on" onClick={() => toggle(tag)} aria-label={remove} title={remove}>
              {name}<X size={14} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default TagPicker;
