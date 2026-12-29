// front-end/src/components/magazine/SignInvitationBar.jsx
//
// Asked to sign a publication (the bell: NotificationContext «sign-invite»;
// back-end utils/articleAuthors.js): it opens as its readers will see it,
// with this band at the foot of the screen to sign it or not. Until they
// answer they can read it, not edit it. Signed: the way to the creator.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import './SignInvitationBar.css';

export default function SignInvitationBar() {
  const { t } = useTranslation();
  const { selectedArticle, pendingInvitations, answerSignInvitation } = useMagazine();
  const { showArticleDetail, navigateBack, navigateToEditorForEdit } = useUI();
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState(null); // the one just signed here

  const id = showArticleDetail ? selectedArticle?.id_article : null;
  useEffect(() => { if (signed && signed !== id) setSigned(null); }, [id, signed]);
  const invitation = id && pendingInvitations.find((i) => i.article_id === id);
  if (!invitation && !(id && signed === id)) return null;

  const answer = async (accept) => {
    setBusy(true);
    const result = await answerSignInvitation(invitation, accept);
    setBusy(false);
    if (!result?.success) return;
    if (accept) setSigned(id);
    // A draft they said no to isn't theirs to read any more.
    else if (selectedArticle.status_article !== 'published') navigateBack();
  };
  const name = invitation?.inviter?.name_user;

  return (
    <section className="sign-bar" aria-label={t('signBar.label', 'Invitación a firmar')}>
      {invitation ? (
        <>
          <p className="sign-bar__text">
            <strong>
              {name
                ? t('signBar.ask', { name, defaultValue: '{{name}} te invita a firmar esta publicación' })
                : t('signBar.askNoName', 'Te invitan a firmar esta publicación')}
            </strong>
            <span>{t('signBar.note', 'Si la firmas, saldrá tu nombre y podrás editarla.')}</span>
          </p>
          <div className="sign-bar__actions">
            <button type="button" className="sign-bar__btn" disabled={busy} onClick={() => answer(false)}>{t('signBar.decline', 'No firmar')}</button>
            <button type="button" className="sign-bar__btn sign-bar__btn--main" disabled={busy} onClick={() => answer(true)}>{t('signBar.sign', 'Firmar')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="sign-bar__text" role="status">
            <strong>{t('signBar.signed', 'Ya firmas esta publicación')}</strong>
            <span>{t('signBar.signedNote', 'La tienes en «Mis publicaciones».')}</span>
          </p>
          <div className="sign-bar__actions">
            <button type="button" className="sign-bar__btn sign-bar__btn--main" onClick={navigateToEditorForEdit}>{t('signBar.edit', 'Editarla')}</button>
            <button type="button" className="sign-bar__close" onClick={() => setSigned(null)} title={t('engagement.label.close', 'Cerrar')} aria-label={t('engagement.label.close', 'Cerrar')}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
