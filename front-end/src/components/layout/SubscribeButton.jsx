// magazine-front/src/components/layout/SubscribeButton.jsx
//
// "Suscríbete": a red button flanking the header bar on the LEFT (mirror of
// the "Publica" button on the right). Opens the plan picker (SubscribeModal);
// readers who aren't signed in are sent to log in first. Hidden for readers
// who already subscribe, wherever the header is hidden (editor, article
// reader) and in Admin (a work screen; on phones it covered the title).
// Only for whoever can become a member (SubscriptionContext canJoin): while
// it isn't open to the public, admins and super admins only; while Stripe
// isn't configured, super admins (preview).
import { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useSubscription } from '../../app_context/SubscriptionContext';
import { cleanAddress } from '../../utils/viewMemory';
import SubscribeModal from './SubscribeModal';
import './SubscribeButton.css';

// Slide in once per session, after the header entrance.
let slideInPlayed = false;

function SubscribeButton({ ready = true }) {
  const { t } = useTranslation();
  const { currentUser, loading: authLoading } = useAuth();
  const { navigateToLogin, changeLanguage, showInfo, showSuccess, showEditor, showWorkshopEditor, showAuthorEditor, showMyGallery, showArticleDetail, showAdmin } = useUI();
  const subscription = useSubscription();
  const [isIn, setIsIn] = useState(slideInPlayed);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!ready || slideInPlayed) return undefined;
    timerRef.current = setTimeout(() => {
      slideInPlayed = true;
      setIsIn(true);
    }, 950);
    return () => clearTimeout(timerRef.current);
  }, [ready]);

  // Back from Stripe Checkout: the thank-you / cancelled notice, once the page
  // has finished loading (so it isn't shown behind the loading screen).
  const notice = subscription?.checkoutNotice;
  const markNoticeShown = subscription?.markCheckoutNoticeShown;
  useEffect(() => {
    if (!ready || !notice) return undefined;
    const timer = setTimeout(() => {
      if (notice === 'success') showSuccess(t('subscription.thanks', '¡Gracias por hacerte socio/a de La Rabia!'));
      else if (notice === 'cancel') showInfo(t('subscription.cancelled', 'Pago cancelado. Puedes hacerte socio/a cuando quieras.'));
      markNoticeShown?.();
    }, 1200);
    return () => clearTimeout(timer);
  }, [ready, notice, markNoticeShown, showSuccess, showInfo, t]);

  // «Quiero hacerme socia o socio» in an e-mail (?join=1&lang=…): the plan
  // picker, after signing in if they haven't.
  const [joinAsked, setJoinAsked] = useState(() => new URLSearchParams(window.location.search).get('join') === '1');
  const sentToLogin = useRef(false);
  const { configReady, canJoin, mineReady, isSubscriber, openModal } = subscription || {};
  useEffect(() => {
    if (!joinAsked || !ready || authLoading || !configReady) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('join')) {
      cleanAddress();
      if (!currentUser && ['es', 'en', 'eu'].includes(params.get('lang'))) changeLanguage(params.get('lang'));
    }
    if (!currentUser && canJoin) {
      if (sentToLogin.current) return;
      sentToLogin.current = true;
      showInfo(t('subscription.loginFirst', 'Inicia sesión para hacerte socio/a de la revista'));
      navigateToLogin();
      return;
    }
    if (currentUser && !mineReady) return;
    setJoinAsked(false);
    if (isSubscriber) showInfo(t('subscription.already', 'Ya eres socio/a de la revista. ¡Gracias!'));
    else openModal(); // not open yet: it says so
  }, [joinAsked, ready, authLoading, configReady, canJoin, currentUser, mineReady, isSubscriber, openModal, changeLanguage, navigateToLogin, showInfo, t]);

  // While it's there, the pages leave it its place (--join-clear, in the CSS).
  const isHidden = showEditor || showWorkshopEditor || showAuthorEditor || showMyGallery || showArticleDetail || showAdmin;
  const isShown = !!subscription && !subscription.isSubscriber && !!subscription.canJoin && !isHidden;
  useEffect(() => {
    document.documentElement.classList.toggle('has-join-btn', isShown);
    return () => document.documentElement.classList.remove('has-join-btn');
  }, [isShown]);

  // The plan picker can also be opened from elsewhere (e.g. the Talleres
  // check), so it renders even while the button itself is hidden.
  const modal = subscription?.showModal ? <SubscribeModal onClose={subscription.closeModal} /> : null;
  if (!subscription || subscription.isSubscriber) return modal;
  if (!subscription.canJoin) return modal;

  const label = t('subscription.button', 'Hazte socio/a');

  const handleClick = () => {
    if (!currentUser) {
      showInfo(t('subscription.loginFirst', 'Inicia sesión para hacerte socio/a de la revista'));
      navigateToLogin();
      return;
    }
    subscription.openModal();
  };

  return (
    <>
      <button
        type="button"
        className={`subscribe-btn ${isIn ? 'is-in' : ''} ${isHidden ? 'hidden' : ''}`}
        onClick={handleClick}
        title={label}
        aria-label={label}
      >
        <Flame size={26} />
        <span className="subscribe-btn__text">{label}</span>
      </button>
      {modal}
    </>
  );
}

export default SubscribeButton;
