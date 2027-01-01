import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useSpring, animated } from '@react-spring/web';
import { X, User, Camera, Eye, Upload, Loader, LogOut, MessagesSquare } from 'lucide-react';
import MedalIcon from '../common/MedalIcon';
import { useTranslation } from 'react-i18next';
import { UserInfoCardUtils } from './UserInfoCardUtils.jsx';
import axiosInstance from '../../utils/axiosConfig';
import { useSubscription } from '../../app_context/SubscriptionContext';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useChat } from '../../app_context/ChatContext';
import ChatButton from '../chat/ChatButton';
import { useBackCloses } from '../../hooks/useBackGuard';
import '../common/SubscriberMark.css';
import PhotoChooser from './PhotoChooser';
import { userPhotoUrl } from '../../utils/userPhoto';
import './UserInfoCard.css';

// imageUrl: the photo to show instead of the account image (an author's
// profile photo — App, the author card). chatHost: an author one can ask to
// chat («Charlar»); one's own card has «Mis charlas».
// The membership levels' monthly fee (back-end utils/membershipTiers.js).
const LEVEL_EUROS = { m3: '3 €', m5: '5 €', m10: '10 €', monthly: '5 €' };

const UserInfoCard = ({ user, imageUrl: photoUrl, bioText, chatHost, onClose, isOwner, onLogout }) => {
  const { t } = useTranslation();
  const chat = useChat();
  const [showActionsPopup, setShowActionsPopup] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const fileInputRef = useRef(null);

  // Paid-subscriber badge: own card from the subscription context, anyone
  // else's from the public status endpoint.
  const subscription = useSubscription();
  const [otherIsSubscriber, setOtherIsSubscriber] = useState(false);
  useBackCloses(onClose); // the browser's «back»
  useEffect(() => {
    if (isOwner || !user?.id_user) return undefined;
    let cancelled = false;
    axiosInstance.get(`/subscription/status/${user.id_user}`)
      .then((res) => { if (!cancelled) setOtherIsSubscriber(!!res.data?.data?.active); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isOwner, user?.id_user]);
  const isSubscriber = isOwner ? !!subscription?.isSubscriber : otherIsSubscriber;

  // «Cerrar sesión en los demás dispositivos»: every other session of theirs
  // ends (a phone left signed in somewhere…); this one gets a new token.
  const { currentUser, setUser } = useAuth();
  const { showSuccess, showError } = useUI();
  const [endingOthers, setEndingOthers] = useState(false);
  const endOtherSessions = async () => {
    if (!window.confirm(t('user.card.endOthersConfirm', '¿Cerrar tu sesión en todos los demás dispositivos? En este seguirás dentro.'))) return;
    setEndingOthers(true);
    try {
      const res = await axiosInstance.post('/user/sessions/end-others', {});
      if (res.data?.token && currentUser) setUser({ ...currentUser, token: res.data.token });
      showSuccess(res.data?.message || t('user.card.endOthersDone', 'Sesión cerrada en los demás dispositivos'));
    } catch (err) {
      showError(err.response?.data?.error || t('user.card.endOthersError', 'No se han podido cerrar las demás sesiones'));
    } finally {
      setEndingOthers(false);
    }
  };

  const {
    handleImageUpload,
    uploadProgress,
    localImageUrl
  } = UserInfoCardUtils();

  // Slide-in animation
  const cardAnimation = useSpring({
    from: { opacity: 0, transform: 'translate(-50%, -50%) scale(0.9)' },
    to: { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
    config: { tension: 280, friction: 30 }
  });

  const backdropAnimation = useSpring({
    from: { opacity: 0 },
    to: { opacity: 1 },
    config: { tension: 280, friction: 30 }
  });

  const handleImageClick = () => {
    if (isOwner) {
      setShowActionsPopup(!showActionsPopup);
    } else if (displayImageUrl) {
      setShowImageModal(true);
    }
  };

  const handleViewImage = () => {
    setShowActionsPopup(false);
    setShowImageModal(true);
  };

  const handleUploadClick = () => {
    setShowActionsPopup(false);
    fileInputRef.current?.click();
  };

  const [choosingPhoto, setChoosingPhoto] = useState(false);
  // Their photo (utils/userPhoto.js); a new stamp each time it changes, so an
  // upload under the same name isn't served from the cache.
  const photoStamp = useMemo(() => Date.now(), [user?.image_user]); // eslint-disable-line react-hooks/exhaustive-deps
  const imageUrl = photoUrl || userPhotoUrl(user?.image_user, /^https?:/.test(user?.image_user || '') ? null : photoStamp);
  const displayImageUrl = localImageUrl || imageUrl;

  return createPortal(
    <>
      <animated.div
        className="user-card-backdrop"
        style={backdropAnimation}
        onClick={onClose}
      />
      <animated.div className="user-info-card" style={cardAnimation}>
        <button className="user-card-close-button" onClick={onClose} type="button">
          <X size={20} />
        </button>

        <div className="card-content">
          {/* Profile Section */}
          <div className="profile-section">
            <div
              className="profile-image-container"
              onClick={handleImageClick}
            >
              {uploadProgress > 0 && uploadProgress < 100 && (
                <div className="loader">
                  <Loader className="loader-icon" />
                  <div className="progress-container">
                    <div
                      className="progress-bar"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <span className="progress-text">{uploadProgress}%</span>
                </div>
              )}

              {isSubscriber && (
                <span
                  className="subscriber-avatar__mark subscriber-avatar__mark--framed"
                  role="img"
                  aria-label={t('subscription.markTitle', 'Socio/a de La Rabia')}
                >
                  <MedalIcon />
                </span>
              )}
              {displayImageUrl ? (
                <img
                  src={displayImageUrl}
                  alt={user?.name_user}
                  className="profile-image"
                />
              ) : (
                <div className="placeholder-image">
                  <User className="placeholder-icon" />
                </div>
              )}

              {isOwner && (
                <div className="edit-overlay">
                  <Camera className="edit-icon" />
                </div>
              )}
            </div>

            {/* Actions Popup */}
            {showActionsPopup && (
              <div className="actions-popup">
                {user?.image_user && (
                  <button
                    className="action-button"
                    onClick={handleViewImage}
                    type="button"
                  >
                    <Eye className="action-icon" />
                    <span className="action-text">{t('user.card.viewImage', 'Ver imagen')}</span>
                  </button>
                )}
                {/* Which photo is theirs everywhere — Google, their profile's
                    or a new one (PhotoChooser). */}
                <button
                  className="action-button"
                  onClick={() => { setShowActionsPopup(false); setChoosingPhoto(true); }}
                  type="button"
                >
                  <Upload className="action-icon" />
                  <span className="action-text">{t('photo.change', 'Cambiar foto')}</span>
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              style={{ display: 'none' }}
            />
          </div>

          {/* User Info */}
          <div className="user-card-info">
            <div className="user-info-header">
              <div className="user-name-container">
                <div className="user-name-row">
                  <h2 className="user-name">{user?.name_user}</h2>
                  {isSubscriber && (
                    <span className="user-subscriber-badge">
                      <MedalIcon size={14} />
                      {t('subscription.badge', 'Socio/a')}
                    </span>
                  )}
                </div>
                <p className="user-type">
                  {(() => {
                    const on = (v) => v === true || v === 1;
                    if (on(user?.is_super_admin)) return t('user.role.superAdmin', 'Editor general');
                    if (on(user?.is_admin)) return t('user.role.admin', 'Admin');
                    if (on(user?.is_editor)) return t('user.role.editor', 'Productor multimedia y editor');
                    return t('user.role.reader', 'Lector/a');
                  })()}
                </p>
                {/* Their level: «Cuota de 5 € al mes · 5 talleres al mes»
                    (or complimentary: every workshop). */}
                {isOwner && subscription?.mine?.active && (
                  <p className="user-subscription-level">
                    {subscription.mine.paid && LEVEL_EUROS[subscription.mine.plan]
                      ? t('subscription.levelLine', {
                        price: LEVEL_EUROS[subscription.mine.plan],
                        benefit: subscription.mine.workshops === null
                          ? t('subscription.level.all', 'Todos los talleres').toLowerCase()
                          : t('subscription.level.count', { count: subscription.mine.workshops, defaultValue: '{{count}} talleres al mes' }),
                        defaultValue: 'Cuota de {{price}} al mes · {{benefit}}'
                      })
                      : t('subscription.levelComplimentary', 'Socio/a de cortesía · todos los talleres')}
                  </p>
                )}
                {isOwner && subscription?.mine?.status && (
                  <button
                    type="button"
                    className="user-subscription-manage"
                    onClick={subscription.openPortal}
                    disabled={subscription.busy}
                  >
                    {t('subscription.manage', 'Gestionar mi cuota')}
                  </button>
                )}
              </div>
            </div>

            {/* No email here: the card is seen by other people too. */}

            {user?.phone_user && (
              <p className="user-phone">
                {t('user.card.phone', 'Teléfono')}: {user.phone_user}
              </p>
            )}

            {user?.location_user && user.location_user !== 'No especificada' && (
              <p className="user-location">
                {t('user.card.location', 'Ubicación')}: {user.location_user}
              </p>
            )}

            {bioText && bioText.trim() && (
              <p className="user-bio">{bioText}</p>
            )}
          </div>

          {!isOwner && chatHost && (
            <ChatButton host={chatHost} origin="authors" className="user-card-chat" />
          )}
          {isOwner && chat && (
            <button
              className="user-card-chat user-card-chat--mine"
              type="button"
              onClick={() => { onClose?.(); chat.openChats(); }}
            >
              <MessagesSquare size={18} aria-hidden="true" />
              <span>{t('chat.title', 'Mis charlas')}</span>
              {chat.unreadTotal > 0 && <span className="user-card-chat__badge">{chat.unreadTotal}</span>}
            </button>
          )}
          {isOwner && onLogout && (
            <button
              className="user-card-logout"
              type="button"
              onClick={() => { onClose?.(); onLogout(); }}
            >
              <LogOut size={18} />
              <span>{t('common.buttons.logout')}</span>
            </button>
          )}
          {isOwner && onLogout && (
            <button
              className="user-card-end-others"
              type="button"
              onClick={endOtherSessions}
              disabled={endingOthers}
            >
              {t('user.card.endOthers', 'Cerrar sesión en los demás dispositivos')}
            </button>
          )}
        </div>

        {/* Image Modal */}
        {showImageModal && displayImageUrl && createPortal(
          <>
            <div
              className="image-modal-backdrop"
              onClick={() => setShowImageModal(false)}
            />
            <div className="image-modal">
              <button
                className="image-modal-close"
                onClick={() => setShowImageModal(false)}
                type="button"
              >
                <X size={24} />
              </button>
              <img
                src={displayImageUrl}
                alt={user?.name_user}
                className="image-modal-img"
              />
            </div>
          </>,
          document.body
        )}
      </animated.div>
      {choosingPhoto && <PhotoChooser onClose={() => setChoosingPhoto(false)} />}
    </>,
    document.body
  );
};

export default UserInfoCard;
