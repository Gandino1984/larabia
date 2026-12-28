// magazine-front/src/components/common/TranslateBar.jsx
//
// The language line of the editors that aren't the publication creator — the
// workshop / call editor, the project's and «Mi galería» (2026-12-28): ES · EN
// · EU, which only explains itself while a version is being written, and La
// Rabia's own translator (utils/machineTranslate.js): «Traducir del
// castellano» on EN / EU, «Traducir al castellano desde …» on ES when a version
// exists. `main`: the original's language, where it isn't always Spanish (a
// project's). Its styles: CreatorCine.css, .cine-lang.
// The parent builds and applies the translation:
// onTranslate(source, target, onProgress) — it fills only EMPTY fields.
// `made`: that language's version was just translated (the review note).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';
import LangSwitch from './LangSwitch';
import { LANG_NAMES } from '../../utils/contentLang';

function TranslateBar({ value, onChange, filled = [], onTranslate, made = false, idPrefix = 'tr', main = 'es' }) {
  const { t } = useTranslation();
  const [pct, setPct] = useState(null);
  const sources = value === main ? filled.filter((l) => l !== main) : (filled.includes(main) ? [main] : []);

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
    <div className="pub-lang-bar cine-lang" id={`${idPrefix}-bar`}>
      <LangSwitch value={value} onChange={onChange} filled={filled} label={t('contentLang.writing', 'Idioma en el que escribes')} />
      {value !== main && (
        <p className="pub-lang-bar__hint">
          {t('contentLang.translatingHint', { lang: LANG_NAMES[value], defaultValue: 'Escribes la versión en {{lang}}. Lo que dejes vacío se leerá en el original.' })}
        </p>
      )}
      {onTranslate && sources.length > 0 && (
        <div className="pub-mt">
          {sources.map((src) => (
            <button key={src} type="button" className="pub-mt__btn" onClick={() => run(src)} disabled={pct !== null}>
              <Languages size={16} aria-hidden="true" />
              <span>
                {pct !== null
                  ? t('mt.busy', { pct, defaultValue: 'Traduciendo… {{pct}} %' })
                  : value === 'es'
                    ? t('mt.toSpanish', { lang: LANG_NAMES[src], defaultValue: 'Traducir al castellano desde {{lang}}' })
                    : src === 'es'
                      ? t('mt.fromSpanish', 'Traducir del castellano')
                      : t('mt.from', { lang: LANG_NAMES[src], defaultValue: 'Traducir desde {{lang}}' })}
              </span>
            </button>
          ))}
          <p className="pub-mt__hint">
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
