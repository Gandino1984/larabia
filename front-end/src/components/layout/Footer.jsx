// magazine-front/src/components/layout/Footer.jsx
import { useTranslation } from 'react-i18next';
import { useUI } from '../../app_context/UIContext';
import { useMetadata } from '../../app_context/MetadataContext';
import { LEGAL_DOCS, LEGAL_READY } from '../../legal/legalEntity';
import './Footer.css';

function Footer() {
  const { t } = useTranslation();
  const { openContactModal, openNewsletterModal, navigateToLegal } = useUI();
  const { metadata, resolveLogoUrl } = useMetadata();
  const logoSrc = resolveLogoUrl(metadata.logo_light) || '/LogoLaRabiaWhite.png';

  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-content">
          <div className="footer-section">
            <img src={logoSrc} alt={metadata.name || 'La Rabia'} className="footer-logo" />
            <p>{t('footer.description')}</p>
          </div>

          <div className="footer-section footer-info">
            <div className="footer-subsection">
              <h4>{t('footer.contact')}</h4>
              <p>{t('footer.location')}</p>
              <div className="footer-btns">
                <button className="footer-contact-btn" onClick={openContactModal}>
                  {t('footer.writeUs', 'Escríbenos un correo')}
                </button>
                <button className="footer-contact-btn" onClick={openNewsletterModal}>
                  {t('footer.newsletter')}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          {LEGAL_READY && (
            <nav className="footer-legal" aria-label={t('legal.navLabel', 'Textos legales')}>
              {LEGAL_DOCS.map((d) => (
                <button key={d} type="button" className="footer-legal-link" onClick={() => navigateToLegal(d)}>
                  {t(`legal.tabs.${d}`)}
                </button>
              ))}
            </nav>
          )}
          <p>{t('footer.copyright')}</p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
