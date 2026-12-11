// magazine-front/src/components/layout/LoginPage.jsx
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import GoogleSignIn from '../google-auth/GoogleSignIn';
import LegalConsent from '../legal/LegalConsent';
import './LoginPage.css';

function LoginPage() {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const { navigateToHome, showSuccess, showError } = useUI();

  // code (from the server): what happened — the message comes translated.
  const handleGoogleSuccess = async (userData, message, code) => {
    setUser(userData);

    if (code === 'account_created') {
      // New accounts get the recommendations (the newsletter) — say so.
      showSuccess(t('messages.success.accountCreatedNewsletter', { name: userData.name_user }));
    } else {
      showSuccess(t('messages.success.accountWelcomeBack', { name: userData.name_user }));
    }

    navigateToHome();
  };

  const handleGoogleError = (error) => {
    showError(error);
  };

  return (
    <div className="login-page">
      <div className="login-container">
        <div className="login-header">
          <h2>{t('auth.login.accessTitle')}</h2>
          <p>{t('auth.login.subtitle')}</p>
        </div>

        <div className="google-auth-section">
          <GoogleSignIn
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
            isRegisterMode={false}
          />
          {/* New accounts get the recommendations by email (the server); one
              click in any of them, or «Recomendaciones», stops them. */}
          <p className="login-newsletter-note">
            {t('auth.login.newsletterNote', 'Si aún no tienes cuenta, al crearla te apuntamos a las recomendaciones de la revista por correo. Puedes darte de baja cuando quieras, con un clic desde cualquier correo.')}
          </p>
          <LegalConsent
            i18nKey="auth.login.legalConsent"
            defaultValue="Al entrar aceptas el {{notice}} y la {{privacy}}."
            docs={{ notice: 'aviso', privacy: 'privacidad' }}
            className="legal-consent login-newsletter-note"
          />
        </div>

        <div className="login-footer">
          <button className="back-link" onClick={navigateToHome}>
            {t('common.buttons.backToHome')}
          </button>
        </div>
      </div>

    </div>
  );
}

export default LoginPage;
