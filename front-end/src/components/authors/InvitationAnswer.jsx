// front-end/src/components/authors/InvitationAnswer.jsx
//
// What the e-mail to somebody invited to be an author opens
// (?author_invitation=<token>&answer=yes|no&lang=…; back-end
// author_invitation_controller.js byLink): they say whether they take part,
// without an account. It takes the whole screen, instead of the magazine.
// The link alone answers nothing — some mail programs open every link by
// themselves —: it takes a click here. A «no» can become a «yes» with the
// same links; a «yes», a «no» until they've signed in.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../utils/axiosConfig';
import { useAuth } from '../../app_context/AuthContext';
import { useAuthorInvitation } from '../../app_context/AuthorInvitationContext';
import { useMetadata } from '../../app_context/MetadataContext';
import { useUI } from '../../app_context/UIContext';
import BrandLogo from '../common/BrandLogo';
import LangSwitch from '../common/LangSwitch';
import './InvitationAnswer.css';

/** What the e-mail's link says, or null. Read once, before the URL is cleaned. */
export function invitationInUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('author_invitation');
  return token ? { token, answer: params.get('answer') === 'no' ? 'no' : 'yes', lang: params.get('lang') } : null;
}

export default function InvitationAnswer({ link, onClose }) {
  const { t } = useTranslation();
  const { currentUser, setUser } = useAuth();
  const { refresh } = useAuthorInvitation();
  const { currentLanguage, changeLanguage, navigateToLogin } = useUI();
  const brand = useMetadata()?.metadata?.name || 'La Rabia';
  const [invitation, setInvitation] = useState(null);
  const [asking, setAsking] = useState(link.answer);
  // 'loading' | 'ask' | 'done' | 'invalid' | 'failed'
  const [stage, setStage] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = useRef(null);
  const url = `/user/author-invitation/link/${encodeURIComponent(link.token)}`;

  // In the language of the e-mail they come from.
  useEffect(() => {
    if (link.lang && link.lang !== currentLanguage && ['es', 'en', 'eu'].includes(link.lang)) changeLanguage(link.lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    setStage('loading');
    try {
      const { data } = (await axiosInstance.get(url)).data;
      setInvitation(data);
      // Answered before, the same: nothing to ask.
      const same = data.status === (link.answer === 'yes' ? 'accepted' : 'declined');
      // In the team already: only they can leave it, writing to the magazine.
      setStage(same || (data.status === 'accepted' && data.has_signed_in) ? 'done' : 'ask');
    } catch (err) {
      setStage(err.response?.status === 404 ? 'invalid' : 'failed');
    }
  }, [url, link.answer]);
  useEffect(() => { load(); }, [load]);

  // Each step is read out, and the keyboard goes on from it.
  useEffect(() => { if (stage !== 'loading') title.current?.focus({ preventScroll: true }); }, [stage, asking]);

  const answer = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = (await axiosInstance.post(url, { response: asking === 'yes' ? 'accept' : 'decline' })).data;
      setInvitation((prev) => ({ ...prev, status: data.status }));
      setStage('done');
      // Theirs is the session open here.
      if (currentUser && currentUser.email_user === invitation.email) {
        if (data.status === 'accepted') setUser({ ...currentUser, is_editor: true });
        refresh();
      }
    } catch (err) {
      setError(err.response?.data?.error || t('authorInvitation.error', 'No se pudo guardar tu respuesta. Inténtalo de nuevo.'));
    } finally {
      setBusy(false);
    }
  };
  const ask = (what) => { setError(''); setAsking(what); setStage('ask'); };

  const titles = (invitation?.signs || []).map((p) => p.title).filter(Boolean);
  const inviter = invitation?.inviter;
  const theirs = !!currentUser && currentUser.email_user === invitation?.email;
  const yes = stage === 'ask' ? asking === 'yes' : invitation?.status === 'accepted';

  const signList = titles.length > 0 && (
    <ul className="invitation-answer__titles">
      {titles.map((text, i) => <li key={i}>«{text}»</li>)}
    </ul>
  );
  const toMagazine = (main) => (
    <button type="button" className={`invitation-answer__btn ${main ? 'is-main' : ''}`} onClick={onClose}>
      {t('answerPage.toMagazine', 'Ver la revista')}
    </button>
  );
  const heading = (text) => <h1 ref={title} tabIndex={-1}>{text}</h1>;

  let body;
  if (stage === 'loading') {
    body = <p className="invitation-answer__text" role="status">{t('answerPage.loading', 'Abriendo tu invitación…')}</p>;
  } else if (stage === 'invalid' || stage === 'failed') {
    body = (
      <>
        {heading(stage === 'invalid' ? t('answerPage.invalidTitle', 'Este enlace no es válido') : t('answerPage.failedTitle', 'No hemos podido abrir tu invitación'))}
        <p className="invitation-answer__text">
          {stage === 'invalid'
            ? t('answerPage.invalidText', 'Puede que esté incompleto o que la invitación ya no exista. Prueba a abrirlo otra vez desde el correo, o respóndenos a ese mismo correo.')
            : t('answerPage.failedText', 'Comprueba tu conexión e inténtalo de nuevo.')}
        </p>
        <div className="invitation-answer__actions">
          {stage === 'failed' && <button type="button" className="invitation-answer__btn is-main" onClick={load}>{t('answerPage.retry', 'Intentar de nuevo')}</button>}
          {toMagazine(stage === 'invalid')}
        </div>
      </>
    );
  } else if (stage === 'ask') {
    body = (
      <>
        <p className="invitation-answer__hello">{t('answerPage.hello', { name: invitation.name, defaultValue: 'Hola, {{name}}' })}</p>
        {heading(yes
          ? t('answerPage.yesTitle', { brand, defaultValue: '¿Quieres participar en {{brand}}?' })
          : t('answerPage.noTitle', '¿Prefieres no participar?'))}
        <p className="invitation-answer__text">
          {yes
            ? inviter
              ? t('answerPage.yesTextBy', { name: inviter, defaultValue: '{{name}} te invita como autora o autor. Si aceptas, tu nombre saldrá en lo que firmes, y podrás tener tu perfil y publicar en la revista.' })
              : t('answerPage.yesText', 'Te invitamos como autora o autor. Si aceptas, tu nombre saldrá en lo que firmes, y podrás tener tu perfil y publicar en la revista.')
            : titles.length > 0
              ? t('answerPage.noTextTitles', 'Quitaremos tu nombre de estas publicaciones y no volveremos a usarlo:')
              : t('answerPage.noText', 'No usaremos tu nombre en la revista.')}
        </p>
        {yes && titles.length > 0 && <p className="invitation-answer__text">{t('answerPage.yesTitles', 'Tu nombre está en:')}</p>}
        {signList}
        {!yes && inviter && <p className="invitation-answer__text">{t('answerPage.noTell', { name: inviter, defaultValue: 'Avisaremos a {{name}} para que lo sepa.' })}</p>}
        {error && <p className="invitation-answer__error" role="alert">{error}</p>}
        <div className="invitation-answer__actions">
          <button type="button" className="invitation-answer__btn is-main" onClick={answer} disabled={busy}>
            {busy ? t('answerPage.saving', 'Guardando…') : yes ? t('answerPage.yes', 'Sí, quiero participar') : t('answerPage.no', 'No quiero participar')}
          </button>
          <button type="button" className="invitation-answer__btn" onClick={() => ask(yes ? 'no' : 'yes')} disabled={busy}>
            {yes ? t('answerPage.no', 'No quiero participar') : t('answerPage.ratherYes', 'Mejor sí: quiero participar')}
          </button>
        </div>
      </>
    );
  } else if (yes) {
    body = (
      <>
        {heading(t('answerPage.acceptedTitle', { brand, defaultValue: 'Ya formas parte de {{brand}}' }))}
        <p className="invitation-answer__text">
          {link.answer === 'no' && invitation.has_signed_in
            ? t('answerPage.inTeamText', 'Si quieres dejarla o que quitemos tu nombre de algo, respóndenos al correo de la invitación.')
            : theirs
              ? t('answerPage.acceptedHere', 'Gracias por sumarte. Ya puedes escribir tu perfil y publicar.')
              : t('answerPage.acceptedText', { email: invitation.email, defaultValue: 'Gracias por sumarte. No tienes que hacer nada más. Cuando quieras escribir tu perfil o publicar, entra con Google y este correo: {{email}}.' })}
        </p>
        <div className="invitation-answer__actions">
          {toMagazine(true)}
          {!currentUser && (
            <button type="button" className="invitation-answer__btn" onClick={() => { onClose(); navigateToLogin(); }}>
              {t('answerPage.signIn', 'Entrar con Google')}
            </button>
          )}
        </div>
        {!invitation.has_signed_in && (
          <button type="button" className="invitation-answer__change" onClick={() => ask('no')}>
            {t('answerPage.changeToNo', 'He cambiado de idea: no quiero participar')}
          </button>
        )}
      </>
    );
  } else {
    body = (
      <>
        {heading(t('answerPage.declinedTitle', 'De acuerdo: no usaremos tu nombre'))}
        <p className="invitation-answer__text">
          {inviter
            ? t('answerPage.declinedTextBy', { name: inviter, defaultValue: 'Lo hemos quitado de la revista y se lo hemos dicho a {{name}}. No tienes que hacer nada más.' })
            : t('answerPage.declinedText', 'Lo hemos quitado de la revista. No tienes que hacer nada más.')}
        </p>
        <div className="invitation-answer__actions">{toMagazine(true)}</div>
        <button type="button" className="invitation-answer__change" onClick={() => ask('yes')}>
          {t('answerPage.changeToYes', 'He cambiado de idea: quiero participar')}
        </button>
      </>
    );
  }

  return (
    <main className="invitation-answer" aria-busy={stage === 'loading'}>
      <BrandLogo variant="light" className="invitation-answer__logo" />
      <div className="invitation-answer__body" key={`${stage}-${yes}`}>{body}</div>
      <LangSwitch
        value={currentLanguage}
        onChange={changeLanguage}
        label={t('answerPage.lang', 'Idioma de esta página')}
        className="invitation-answer__lang"
      />
    </main>
  );
}
