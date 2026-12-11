// front-end/src/components/legal/LegalPage.jsx
//
// The legal pages: Aviso legal, Política de privacidad and Condiciones de la
// cuota de socia/o (texts: src/legal/legalTexts.js; who and where:
// src/legal/legalEntity.js), in the reader's language. Reached from the
// footer, «Hazte socio/a», the sign-in page and their own links
// (?legal=aviso|privacidad|cuota — Stripe's customer portal links to them).
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Scale } from 'lucide-react';
import { useUI } from '../../app_context/UIContext';
import { LEGAL_ENTITY, LEGAL_DOCS } from '../../legal/legalEntity';
import { LEGAL_TEXTS } from '../../legal/legalTexts';
import { localDate } from '../../utils/locale';
import './LegalPage.css';

const NIF_NOTE = { es: ' (provisional)', en: ' (provisional)', eu: ' (behin-behinekoa)' };

// {name}, {email}… from LEGAL_ENTITY; a missing value shows as «—».
export function fillLegal(text, lang) {
  const values = {
    ...LEGAL_ENTITY,
    fee: LEGAL_ENTITY.fee?.[lang] || LEGAL_ENTITY.fee?.es || '',
    nifNote: LEGAL_ENTITY.nifProvisional ? (NIF_NOTE[lang] || NIF_NOTE.es) : ''
  };
  return String(text).replace(/\{(\w+)\}/g, (m, key) => (key in values ? (values[key] || '—') : m));
}

const shows = (item) => typeof item === 'string' || !item.needs || !!LEGAL_ENTITY[item.needs];
const textOf = (item) => (typeof item === 'string' ? item : item.text);

function LegalPage() {
  const { t, i18n } = useTranslation();
  const { legalDoc, navigateToLegal } = useUI();
  const lang = ['es', 'en', 'eu'].includes(String(i18n.language).slice(0, 2)) ? String(i18n.language).slice(0, 2) : 'es';
  const texts = LEGAL_TEXTS[lang];
  const doc = LEGAL_DOCS.includes(legalDoc) ? legalDoc : 'aviso';
  const content = texts[doc];

  useEffect(() => { window.scrollTo(0, 0); }, [doc]);

  return (
    <div className="legal-page">
      <div className="legal-container">
        <nav className="legal-tabs" aria-label={t('legal.navLabel', 'Textos legales')}>
          {LEGAL_DOCS.map((d) => (
            <button
              key={d}
              type="button"
              className={`legal-tab ${d === doc ? 'is-active' : ''}`}
              aria-current={d === doc ? 'page' : undefined}
              onClick={() => navigateToLegal(d)}
            >
              {t(`legal.tabs.${d}`)}
            </button>
          ))}
        </nav>

        <article className="legal-doc" lang={lang}>
          <header className="legal-header">
            <h1><Scale size={26} aria-hidden="true" /> {content.title}</h1>
            <p className="legal-updated">
              {t('legal.updated', { date: localDate(new Date(`${LEGAL_ENTITY.updated}T12:00:00`), { day: 'numeric', month: 'long', year: 'numeric' }), defaultValue: 'Última actualización: {{date}}' })}
            </p>
            {content.intro && <p className="legal-intro">{fillLegal(content.intro, lang)}</p>}
          </header>

          {content.sections.map((s, i) => (
            <section key={i} className="legal-section">
              <h2>{fillLegal(s.h, lang)}</h2>
              {(s.p || []).filter(shows).map((para, j) => <p key={j}>{fillLegal(textOf(para), lang)}</p>)}
              {s.ul && (
                <ul>
                  {s.ul.filter(shows).map((item, j) => <li key={j}>{fillLegal(textOf(item), lang)}</li>)}
                </ul>
              )}
            </section>
          ))}

          <p className="legal-prevails">{texts.prevails}</p>
        </article>
      </div>
    </div>
  );
}

export default LegalPage;
