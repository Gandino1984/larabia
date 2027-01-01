// magazine-front/src/components/authors/InviteAuthorModal.jsx
//
// Super admins sign up an author who has no account yet (or is only a
// reader), from «Autoras/es»: InviteAuthorForm.jsx in a dialog. They answer
// from the e-mail (InvitationAnswer.jsx) or when they sign in
// (AuthorInvitationModal.jsx); meanwhile the super admin can write their
// profile and credit them on publications.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, UserPlus } from 'lucide-react';
import InviteAuthorForm from './InviteAuthorForm';
import { useBackCloses } from '../../hooks/useBackGuard';
import './AuthorInvitationModal.css';

// onInvited(response, typedName): the server's { data, emailSent, success }.
function InviteAuthorModal({ onClose, onInvited }) {
  const { t } = useTranslation();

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

  return createPortal(
    <div className="author-invite-overlay" onClick={onClose}>
      <div
        className="author-invite-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-author-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="author-invite-modal__close"
          onClick={onClose}
          title={t('common.buttons.close', 'Cerrar')}
          aria-label={t('common.buttons.close', 'Cerrar')}
        >
          <X size={22} />
        </button>

        <span className="author-invite-modal__icon" aria-hidden="true"><UserPlus size={26} /></span>
        <h2 id="invite-author-title">{t('authors.invite.title', 'Nueva autora o autor')}</h2>
        <p className="author-invite-modal__text">
          {t('authors.invite.lead', 'Para alguien que aún no está en la revista. Le enviaremos un correo que cuenta qué es La Rabia, con dos botones: participar o no.')}
        </p>
        <InviteAuthorForm onInvited={onInvited} onCancel={onClose} />
      </div>
    </div>,
    document.body
  );
}

export default InviteAuthorModal;
