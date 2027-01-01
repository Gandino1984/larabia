// magazine-front/src/components/layout/SubscribeModal.jsx
//
// Level picker for the membership (back-end utils/membershipTiers.js): 3 €,
// 5 € or 10 € a month — 2, 5 or every workshop a month (prices from Stripe),
// then «Continuar al pago» sends the reader to Stripe Checkout.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, Lock, Check, Flame } from 'lucide-react';
import StripeLogo from '../common/StripeLogo';
import BrandLogo from '../common/BrandLogo';
import { useSubscription } from '../../app_context/SubscriptionContext';
import LegalConsent from '../legal/LegalConsent';
import { useBackCloses } from '../../hooks/useBackGuard';
import './SubscribeButton.css';

// Where the logo goes in the translated title.
const LOGO_MARK = '\u0000';

// The membership levels, cheapest first.
const LEVELS = ['m3', 'm5', 'm10'];

function SubscribeModal({ onClose }) {
  const { t, i18n } = useTranslation();
  const { enabled, prices, startCheckout, busy, modalReason } = useSubscription();
  // Preview (Stripe not configured): the three levels, without prices.
  const plans = enabled ? LEVELS.filter((p) => prices[p]) : LEVELS;
  const [plan, setPlan] = useState(plans.includes('m5') ? 'm5' : plans[0]);

  useBackCloses(onClose); // the browser's «back»
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const money = (p) => new Intl.NumberFormat(i18n.language || 'es', {
    style: 'currency',
    currency: (p.currency || 'eur').toUpperCase(),
    minimumFractionDigits: p.amount % 100 === 0 ? 0 : 2
  }).format(p.amount / 100);

  // What each level gives: workshops a month without paying (null = all).
  const WORKSHOPS = { m3: 2, m5: 5, m10: null };
  const benefit = (p) => {
    const n = prices[p]?.workshops !== undefined ? prices[p].workshops : WORKSHOPS[p];
    return n === null
      ? t('subscription.level.all', 'Todos los talleres')
      : t('subscription.level.count', { count: n, defaultValue: '{{count}} talleres al mes' });
  };
  const FALLBACK_AMOUNT = { m3: 300, m5: 500, m10: 1000 };

  return createPortal(
    <div className="subscribe-modal-overlay" onClick={onClose}>
      <div
        className="subscribe-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="subscribe-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="subscribe-modal__close"
          onClick={onClose}
          title={t('engagement.label.close', 'Cerrar')}
          aria-label={t('engagement.label.close', 'Cerrar')}
        >
          <X size={22} />
        </button>

        <span className="subscribe-modal__icon" aria-hidden="true"><Flame size={28} /></span>
        {/* «Hazte socio/a de [logo]»: the magazine's logo in place of its
            name ({{logo}} — in Basque it sits mid-sentence). */}
        <h2 id="subscribe-modal-title" className="subscribe-modal__title">
          {String(t('subscription.titleWithLogo', { logo: LOGO_MARK, defaultValue: 'Hazte socio/a de {{logo}}' }))
            .split(LOGO_MARK)
            .flatMap((part, i) => (i === 0 ? [part] : [<BrandLogo key="logo" variant="dark" className="subscribe-modal__logo" />, part]))
            .map((part, i) => (typeof part === 'string' ? (part.trim() ? <span key={i}>{part.trim()}</span> : null) : part))}
        </h2>
        {modalReason === 'chat' && (
          <p className="subscribe-modal__reason">
            {t('subscription.reasonChat', 'Charlar con las autoras/es y artistas de la revista es exclusivo para socios/as. Hazte socio/a para pedirles una charla.')}
          </p>
        )}
        {modalReason === 'workshops' && (
          <p className="subscribe-modal__reason">
            {t('subscription.reasonWorkshops', 'Con la cuota de La Rabia reservas plaza en los talleres para socios/as sin pagarla: 2, 5 o todos los talleres al mes, según tu cuota.')}
          </p>
        )}
        <p className="subscribe-modal__lead">
          {t('subscription.lead', 'La Rabia se sostiene gracias a sus lectoras y lectores. Haciéndote socio/a apoyas el periodismo independiente y la creación de la revista, y luces la insignia de socio/a en tu perfil.')}
        </p>

        {!enabled && (
          <p className="subscribe-modal__preview" role="status">
            {t('subscription.preview', 'Vista previa (solo super admins): los pagos se activarán cuando Stripe esté conectado en el servidor.')}
          </p>
        )}

        <div className="subscribe-plans" role="radiogroup" aria-label={t('subscription.choosePlan', 'Elige tu plan')}>
          {plans.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={plan === p}
              className={`subscribe-plan ${plan === p ? 'is-selected' : ''}`}
              onClick={() => setPlan(p)}
            >
              <span className="subscribe-plan__check" aria-hidden="true">{plan === p && <Check size={14} />}</span>
              <span className="subscribe-plan__price">
                {money(prices[p] || { amount: FALLBACK_AMOUNT[p], currency: 'eur' })}<small>{t('subscription.perMonth', '/mes')}</small>
              </span>
              <span className="subscribe-plan__title">{benefit(p)}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="subscribe-modal__cta"
          onClick={() => startCheckout(plan)}
          disabled={!enabled || !plan || busy}
        >
          {busy ? t('subscription.redirecting', 'Abriendo el pago…') : t('subscription.continue', 'Continuar al pago')}
        </button>
        {/* «Pago seguro con» + Stripe's logo (in place of its name: in
            Basque the name takes a suffix, so the sentence is split). */}
        <div className="subscribe-modal__note">
          <p className="subscribe-modal__secure">
            <Lock size={14} aria-hidden="true" />
            <span>{t('subscription.securePrefix', 'Pago seguro con')}</span>
            <StripeLogo height={17} className="subscribe-modal__stripe" />
          </p>
          <p className="subscribe-modal__cancel">{t('subscription.cancelAnytime', 'Puedes darte de baja cuando quieras.')}</p>
        </div>
        <LegalConsent
          i18nKey="subscription.consent"
          defaultValue="Al continuar aceptas las {{terms}} y la {{privacy}}."
          docs={{ terms: 'cuota', privacy: 'privacidad' }}
          onNavigate={onClose}
          className="legal-consent subscribe-modal__consent"
        />
      </div>
    </div>,
    document.body
  );
}

export default SubscribeModal;
