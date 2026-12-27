// magazine-front/src/components/common/TranslateBar.jsx
//
// The language bar of the editors that aren't the publication creator — the
// workshop / call editor and «Mi galería» (2026-12-28): ES · EN · EU, what the
// tab means, and La Rabia's own translator (utils/machineTranslate.js):
// «Traducir del castellano» on EN / EU, «Traducir al castellano desde …» on
// ES when a version exists. The parent builds and applies the translation:
// onTranslate(source, target, onProgress) — it fills only EMPTY fields.
// `made`: that language's version was just translated (the review note).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';
import LangSwitch from './LangSwitch';
import { LANG_NAMES } from '../../utils/contentLang';
import './TranslateBar.css';

function TranslateBar({ value, onChange, filled = [], onTranslate, made = false, hint, idPrefix = 'tr' }) {
  const { t } = useTranslation();
  const [pct, setPct] = useState(null);
  const sources = value === 'es' ? filled.filter((l) => l !== 'es') : (filled.includes('es') ? ['es'] : []);

  const run = async (source) => {
    if (pct !== null) return;
    setPct(0);
    try {
      await onTranslate(source, value, (done, total) => setPct(Math.round((done / Math.max(1, total)) * 100)));
    } finally {
      setPct(null);
    }
  };

  return (
    <div className="tr-bar" id={`${idPrefix}-bar`}>
      <span className="tr-bar__label">{t('contentLang.writing', 'Idioma en el que escribes')}</span>
      <LangSwitch value={value} onChange={onChange} filled={filled} label={t('contentLang.writing', 'Idioma en el que escribes')} />
      <p className="tr-bar__hint">
        {hint || (value === 'es'
          ? t('contentLang.originalHint', 'El original, en castellano. Si quieres, añade la versión en inglés o en euskera: lo que dejes vacío se leerá en castellano.')
          : t('contentLang.translatingHint', { lang: LANG_NAMES[value], defaultValue: 'Escribes la versión en {{lang}}. Lo que dejes vacío se leerá en el original.' }))}
      </p>
      {onTranslate && sources.length > 0 && (
        <div className="tr-bar__mt">
          {sources.map((src) => (
            <button key={src} type="button" className="tr-bar__btn" onClick={() => run(src)} disabled={pct !== null}>
              <Languages size={16} aria-hidden="true" />
              <span>
                {pct !== null
                  ? t('mt.busy', { pct, defaultValue: 'Traduciendo… {{pct}} %' })
                  : value === 'es'
                    ? t('mt.toSpanish', { lang: LANG_NAMES[src], defaultValue: 'Traducir al castellano desde {{lang}}' })
                    : t('mt.fromSpanish', 'Traducir del castellano')}
              </span>
            </button>
          ))}
          <p className="tr-bar__mt-hint">
            {made
              ? <strong>{t('mt.review', 'Traducción automática: léela y corrígela antes de publicar.')}</strong>
              : t('mt.onlyEmpty', 'Con el traductor propio de La Rabia. Solo rellena los campos vacíos.')}
          </p>
        </div>
      )}
    </div>
  );
}

export default TranslateBar;
