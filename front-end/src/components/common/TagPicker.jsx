// magazine-front/src/components/common/TagPicker.jsx
//
// An article's tags in the creator: all of them in view, one tap to add or
// take out, up to TAGS_MAX (utils/articleFilters.js). With the maximum chosen
// the others can't be tapped until one is taken out.
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { ARTICLE_TAGS, TAGS_MAX, categoryLabel } from '../../utils/articleFilters';
import './TagPicker.css';

function TagPicker({ id, value = [], onChange, invalid = false }) {
  const { t } = useTranslation();
  const full = value.length >= TAGS_MAX;
  // Tags no longer offered that the article still has: shown, to be taken out.
  const all = [...ARTICLE_TAGS, ...value.filter((tag) => !ARTICLE_TAGS.includes(tag))];
  const toggle = (tag) => onChange(value.includes(tag) ? value.filter((v) => v !== tag) : [...value, tag]);

  return (
    <div className="tag-picker">
      <div id={id} className={`tag-picker__list ${invalid ? 'has-error' : ''}`} role="group" tabIndex={-1} aria-label={t('tags.label', 'Etiquetas')}>
        {all.map((tag) => {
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
      <p className="tag-picker__count" role="status">
        {t('tags.chosen', { n: value.length, max: TAGS_MAX, defaultValue: '{{n}} de {{max}} elegidas' })}
      </p>
    </div>
  );
}

export default TagPicker;
