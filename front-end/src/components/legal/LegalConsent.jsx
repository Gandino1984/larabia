// front-end/src/components/legal/LegalConsent.jsx
//
// A sentence with links to the legal pages, e.g. «Al continuar aceptas las
// condiciones de la cuota y la política de privacidad». The sentence is one
// translation with {{placeholders}} (word order differs between languages);
// each placeholder becomes a link to its page (legal.inline.<doc> is its
// text). Hidden until the association's details are filled in (LEGAL_READY).
import { useTranslation } from 'react-i18next';
import { useUI } from '../../app_context/UIContext';
import { LEGAL_READY } from '../../legal/legalEntity';
import './LegalPage.css';

const MARK = '\u0000';

function LegalConsent({ i18nKey, defaultValue, docs, onNavigate, className = 'legal-consent' }) {
  const { t } = useTranslation();
  const { navigateToLegal } = useUI();
  if (!LEGAL_READY) return null;

  const names = Object.keys(docs);
  const marked = t(i18nKey, {
    ...Object.fromEntries(names.map((n, i) => [n, `${MARK}${i}${MARK}`])),
    defaultValue
  });
  const parts = String(marked).split(new RegExp(`${MARK}(\\d+)${MARK}`));

  const open = (doc) => {
    onNavigate?.();
    navigateToLegal(doc);
  };

  return (
    <p className={className}>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const doc = docs[names[Number(part)]];
        return (
          <button key={i} type="button" className="legal-consent__link" onClick={() => open(doc)}>
            {t(`legal.inline.${doc}`)}
          </button>
        );
      })}
    </p>
  );
}

export default LegalConsent;
