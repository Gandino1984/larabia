// front-end/src/components/authors/InviteAuthorForm.jsx
//
// Super admins invite somebody who isn't in the magazine to be an author: a
// name, their e-mail and the language it's written in. In «Autoras/es»
// (InviteAuthorModal.jsx) and where a publication's authors are chosen
// (admin/AuthorPicker.jsx). They get an e-mail with two links, to say yes or
// no without an account (InvitationAnswer.jsx).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { useMetadata } from '../../app_context/MetadataContext';
import { useUI } from '../../app_context/UIContext';
import { CONTENT_LANGS, LANG_NAMES } from '../../utils/contentLang';
import './AuthorInvitationModal.css';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Which field a server error belongs to.
const FIELD_OF = { invalid_name: 'name', name_taken: 'name', invalid_email: 'email' };

/** `start`: what was typed in the search, a name or an e-mail.
 *  `publication`: the title of what they'd sign (the e-mail says it).
 *  `onInvited(response, typedName)`: the server's { data, emailSent, success };
 *  `onExisting(person)`: they're in the magazine already, or invited: offered
 *  as they are (none: it's only said). */
export default function InviteAuthorForm({ start = '', publication = '', submitLabel, onInvited, onExisting, onCancel }) {
  const { t, i18n } = useTranslation();
  const { currentUser } = useAuth();
  const { showSuccess, showError } = useUI();
  const brand = useMetadata()?.metadata?.name || 'La Rabia';
  const typedEmail = start.includes('@');
  const [name, setName] = useState(typedEmail ? '' : start);
  const [email, setEmail] = useState(typedEmail ? start : '');
  const [lang, setLang] = useState(CONTENT_LANGS.includes(i18n.language) ? i18n.language : 'es');
  // { field: 'name' | 'email' | null, message, code, person }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const form = useRef(null);

  // What's still to be written.
  useEffect(() => {
    (start && !typedEmail ? emailRef : nameRef).current?.focus();
    form.current?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (again = false) => {
    const cleanName = name.trim().replace(/\s+/g, ' ');
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setError({ field: 'name', message: t('authors.invite.nameRequired', 'Escribe su nombre (al menos 2 letras).') });
      nameRef.current?.focus();
      return;
    }
    if (!emailRegex.test(cleanEmail)) {
      setError({ field: 'email', message: t('authors.invite.emailInvalid', 'Escribe un email válido.') });
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await axiosInstance.post(
        '/user/invite-author',
        { name: cleanName, email: cleanEmail, lang: lang || null, publication: publication.trim(), ...(again ? { again: true } : {}) },
        { headers: { 'x-user-id': currentUser?.id_user } }
      );
      // They had said no: asked once more, but their name stays out until
      // they say yes. Nobody to add yet.
      if (res.data?.data?.author_invite_status === 'declined') {
        if (res.data.emailSent) {
          showSuccess(t('authors.invite.askedAgain', { name: res.data.data.name_user, defaultValue: 'Le hemos vuelto a escribir a {{name}}. Hasta que acepte, su nombre no se puede usar.' }));
        } else showError(res.data.success);
        onCancel();
        return;
      }
      onInvited(res.data, cleanName);
    } catch (err) {
      const data = err.response?.data;
      setError({
        field: FIELD_OF[data?.code] || null,
        code: data?.code,
        person: data?.data,
        message: data?.error || t('authors.invite.error', 'No se pudo enviar la invitación. Inténtalo de nuevo.')
      });
    } finally {
      setBusy(false);
    }
  };

  const errorFor = (field) => error?.field === field && <p className="author-invite-form__error" role="alert">{error.message}</p>;
  const exists = error?.code === 'already_team' || error?.code === 'already_invited';
  const change = (set) => (e) => { set(e.target.value); if (error) setError(null); };

  // Not a <form>: the creator's text can be inside one.
  return (
    <div
      ref={form}
      className="author-invite-form"
      role="group"
      aria-label={t('authors.invite.button', 'Invitar a una autora o autor')}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (!busy) send(); } }}
    >
      <div className="author-invite-form__field">
        <label htmlFor="invite-author-name">{t('authors.invite.name', 'Nombre')}</label>
        <input
          ref={nameRef}
          id="invite-author-name"
          type="text"
          value={name}
          maxLength={100}
          autoComplete="off"
          aria-invalid={error?.field === 'name' ? 'true' : 'false'}
          aria-describedby="invite-author-name-hint"
          onChange={change(setName)}
        />
        <p id="invite-author-name-hint" className="author-invite-form__hint">
          {t('authors.invite.nameHint', 'Como aparecerá en sus publicaciones.')}
        </p>
        {errorFor('name')}
      </div>

      <div className="author-invite-form__field">
        <label htmlFor="invite-author-email">{t('authors.invite.email', 'Email')}</label>
        <input
          ref={emailRef}
          id="invite-author-email"
          type="email"
          inputMode="email"
          value={email}
          maxLength={255}
          autoComplete="off"
          aria-invalid={error?.field === 'email' ? 'true' : 'false'}
          aria-describedby="invite-author-email-hint"
          onChange={change(setEmail)}
        />
        <p id="invite-author-email-hint" className="author-invite-form__hint">
          {t('authors.invite.emailHint', 'Podrá responder desde el correo, sin cuenta. Si es el de su cuenta de Google, luego entrará con él en la revista.')}
        </p>
        {errorFor('email')}
      </div>

      <div className="author-invite-form__field">
        <label htmlFor="invite-author-lang">{t('authors.invite.lang', 'Idioma del correo')}</label>
        <select id="invite-author-lang" value={lang} onChange={(e) => setLang(e.target.value)}>
          {CONTENT_LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
          <option value="">{t('authors.invite.langBoth', 'No lo sé: en castellano e inglés')}</option>
        </select>
      </div>

      <p className="author-invite-form__note">
        {t('authors.invite.note', { brand, defaultValue: 'Mientras no responda, ya puedes usar su nombre. Si dice que no, se quitará de todo lo que firme (si no firma nadie más, saldrá como «{{brand}}») y te avisaremos en la campana.' })}
      </p>

      {error && !error.field && (
        <div className="author-invite-form__error" role="alert">
          <p>{error.message}</p>
          {exists && onExisting && error.person && (
            <button type="button" className="author-invite-modal__btn" onClick={() => onExisting(error.person)}>
              {t('authors.invite.addExisting', { name: error.person.name_user, defaultValue: 'Añadir a {{name}}' })}
            </button>
          )}
          {error.code === 'declined' && (
            <button type="button" className="author-invite-modal__btn" onClick={() => send(true)} disabled={busy}>
              {t('authors.invite.askAgain', 'Volver a preguntarle por correo')}
            </button>
          )}
        </div>
      )}

      <div className="author-invite-modal__actions">
        <button type="button" className="author-invite-modal__btn author-invite-modal__btn--primary" onClick={() => send()} disabled={busy}>
          {busy ? t('authors.invite.sending', 'Enviando…') : submitLabel || t('authors.invite.submit', 'Enviar invitación')}
        </button>
        <button type="button" className="author-invite-modal__btn" onClick={onCancel} disabled={busy}>
          {t('common.buttons.cancel', 'Cancelar')}
        </button>
      </div>
    </div>
  );
}
