// front-end/src/components/admin/permissions/DeleteUser.jsx
//
// Deleting someone's account (back-end user_deletion_controller.js):
//   DeleteUser      in Administración › Usuarios, on their row: what it means,
//                   and the deed — or, for a paying member, asking the other
//                   super admins for it (it ends their fee in Stripe);
//   DeletionReview  that request, in Administración › Pendientes: approve it
//                   (the last approval deletes the account), turn it down or
//                   withdraw it.
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Trash2 } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { formatPrice } from '../../../utils/price';
import { localDate, serverDate } from '../../../utils/locale';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { Approvals, Approvers, useAdminFrame } from './AdminKit';

// The membership levels' monthly fee (back-end utils/membershipTiers.js).
export const LEVEL_EUROS = { m3: '3 €', m5: '5 €', m10: '10 €', monthly: '5 €' };

const url = (id) => `/user/deletions/${id}`;

/** The request to the server, busy meanwhile, and what it says shown. */
function useDecision(id) {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const { showSuccess, showError } = useUI();
  const { refresh } = usePendingReview();
  const [busy, setBusy] = useState(false);
  const headers = { 'x-user-id': currentUser?.id_user };
  const decide = async (method, path = '', data = {}) => {
    setBusy(true);
    try {
      const res = await axiosInstance.request({ method, url: `${url(id)}${path}`, data, headers });
      showSuccess(res.data?.success);
      return res.data?.data || {};
    } catch (err) {
      showError(err.response?.data?.error || t('admin.userDelete.error', 'No se ha podido borrar la cuenta'));
      return { error: err.response?.data?.code || 'failed' };
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return { busy, decide, headers };
}

/** What deleting the account means, line by line. */
function Effects({ effects, member }) {
  const { t } = useTranslation();
  const { credits, places, exhibition } = effects;
  const back = places.reduce((sum, p) => sum + p.paid_cents, 0);
  return (
    <ul className="adm-effects">
      {member.paid && (
        <li className="is-strong">{t('admin.userDelete.fee', { fee: LEVEL_EUROS[member.plan] || '—', defaultValue: 'Es socio/a de pago ({{fee}} al mes): su cuota se cancela en Stripe en el acto. Lo que ya ha pagado no se devuelve automáticamente: si hace falta, se hace a mano en Stripe.' })}</li>
      )}
      {!member.paid && member.complimentary && <li>{t('admin.userDelete.complimentary', 'Deja de ser socio/a de cortesía.')}</li>}
      <li>{t('admin.userDelete.data', 'Se borran su perfil, sus comentarios, sus conversaciones y sus propuestas.')}</li>
      {credits.total > 0 && (
        <li>
          {t('admin.userDelete.credits', { count: credits.total, defaultValue: 'Sus publicaciones y sus borradores se quedan en la revista ({{count}}).' })}
          {credits.alone > 0 && ` ${t('admin.userDelete.creditsAlone', { count: credits.alone, defaultValue: 'Lo que firma sin nadie más pasa a firmarlo La Rabia ({{count}}).' })}`}
        </li>
      )}
      {exhibition && <li>{t('admin.userDelete.exhibition', { count: exhibition.pieces, defaultValue: 'Su exposición desaparece de la Galería, con sus obras ({{count}}).' })}</li>}
      {places.length > 0 && (
        <li>
          {t('admin.userDelete.places', { list: places.map((p) => `«${p.title}»`).join(', '), defaultValue: 'Pierde su plaza en {{list}}.' })}
          {back > 0 && ` ${t('admin.userDelete.refund', { money: formatPrice(back / 100), defaultValue: 'Se le devuelve lo que pagó: {{money}}.' })}`}
        </li>
      )}
      <li>{t('admin.userDelete.again', 'No se puede deshacer. Si vuelve a entrar con Google, empezará con una cuenta nueva.')}</li>
    </ul>
  );
}

function Reason({ value, onChange, label }) {
  const id = useId();
  return (
    <div className="adm-field">
      <label className="adm-label" htmlFor={id}>{label}</label>
      <textarea id={id} className="adm-input" rows={2} maxLength={500} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** `request`: the one waiting for this account, if there is.
 *  `others`: the rest of the row's buttons. `onDeleted()`. */
export function DeleteUser({ user, request, others, onDeleted }) {
  const { t } = useTranslation();
  const { go } = useAdminFrame();
  const { busy, decide, headers } = useDecision(user.id_user);
  const { showError } = useUI();
  const [asking, setAsking] = useState(false);
  const [about, setAbout] = useState(null); // what it means, from the server
  const [reason, setReason] = useState('');
  const question = useRef(null);
  useEffect(() => { if (about) question.current?.focus({ preventScroll: true }); }, [about]);

  useEffect(() => {
    if (!asking) return undefined;
    let here = true;
    setAbout(null);
    axiosInstance.get(url(user.id_user), { headers })
      .then((res) => { if (here) setAbout(res.data.data); })
      .catch((err) => {
        if (!here) return;
        showError(err.response?.data?.error || t('admin.userDelete.error', 'No se ha podido borrar la cuenta'));
        setAsking(false);
      });
    return () => { here = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking, user.id_user]);

  if (request) {
    return (
      <>
        <p className="adm-text">
          {t('admin.userDelete.waiting', { name: request.requested_by?.name_user || '—', defaultValue: '{{name}} ha pedido borrar esta cuenta.' })}{' '}
          <Approvals review={request.review_state} />
        </p>
        <div className="adm-actions">
          {others}
          <button type="button" className="adm-btn adm-btn--line" onClick={() => go('pending')}>{t('admin.userDelete.seeRequest', 'Ver la petición')}</button>
        </div>
      </>
    );
  }
  if (!asking) {
    return (
      <div className="adm-actions">
        {others}
        <button type="button" className="adm-btn adm-btn--danger" onClick={() => setAsking(true)}>
          <Trash2 size={16} aria-hidden="true" /> {t('admin.userDelete.button', 'Borrar usuario')}
        </button>
      </div>
    );
  }
  if (!about) return <p className="adm-text" role="status">{t('common.states.loading', 'Cargando')}…</p>;

  const paying = about.needs_approval;
  const send = async (e) => {
    e.preventDefault();
    const done = await decide('post', '', { expect: paying ? 'approval' : 'delete', reason: reason.trim() || null });
    if (done.deleted) onDeleted();
    else if (done.error !== 'failed') setAsking(false);
  };
  return (
    <form className="adm-return adm-delete" onSubmit={send}>
      <p className="adm-delete__question" tabIndex={-1} ref={question}>
        {t('admin.userDelete.title', { name: user.name_user, defaultValue: '¿Borrar la cuenta de {{name}}?' })}
      </p>
      <Effects effects={about.effects} member={about.member} />
      {paying && (
        <>
          <p className="adm-text">{t('admin.userDelete.needsAll', 'Por ser socio/a de pago, tienen que aprobarlo todos los super admins. Hasta entonces, su cuenta y su cuota siguen igual.')}</p>
          <Reason value={reason} onChange={setReason} label={t('admin.userDelete.reason', 'Por qué (opcional, lo leerán los demás super admins):')} />
        </>
      )}
      <div className="adm-actions">
        <button type="submit" className={`adm-btn ${paying ? 'adm-btn--main' : 'adm-btn--line adm-btn--danger'}`} disabled={busy}>
          {busy ? `${t('admin.userDelete.busy', 'Un momento')}…`
            : paying ? t('admin.userDelete.ask', 'Pedir que se borre') : t('admin.userDelete.confirm', 'Borrar para siempre')}
        </button>
        <button type="button" className="adm-btn" onClick={() => setAsking(false)} disabled={busy}>{t('common.buttons.cancel', 'Cancelar')}</button>
      </div>
    </form>
  );
}

/** A request in Pendientes. `onDecided()`: whatever was decided. */
export function DeletionReview({ item, onDecided }) {
  const { t } = useTranslation();
  const { currentUser } = useAuth();
  const { busy, decide } = useDecision(item.id_user);
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const review = item.review_state;
  const mine = Number(item.requested_by?.id_user) === Number(currentUser?.id_user);
  // This approval is the one that deletes the account.
  const last = item.ready || review.total - review.count <= (review.approved_by_me ? 0 : 1);

  const approve = async () => {
    if (last && !window.confirm(t('admin.userDelete.lastConfirm', { name: item.name_user, defaultValue: 'Se borrará ya la cuenta de {{name}}. No se puede deshacer. ¿Seguir?' }))) return;
    const done = await decide('patch', '/approve');
    if (done.error !== 'failed') onDecided();
  };
  const refuse = async (e) => {
    e?.preventDefault();
    const done = await decide('delete', '', { reason: reason.trim() || null });
    if (done.error !== 'failed') onDecided();
  };

  return (
    <>
      <p className="adm-meta">
        {item.email_user} · {t('admin.userDelete.askedOn', { name: item.requested_by?.name_user || '—', day: localDate(serverDate(item.created_at), { day: 'numeric', month: 'long' }), defaultValue: 'lo pide {{name}}, {{day}}' })}
      </p>
      {item.reason && <p className="adm-text">«{item.reason}»</p>}
      <Effects effects={item.effects} member={item.member} />
      <Approvers review={review} />
      {!item.member.paid && <p className="adm-text">{t('admin.userDelete.noLonger', 'Ya no paga cuota: puedes borrar su cuenta sin esperar a los demás.')}</p>}
      {item.member.paid && item.ready && <p className="adm-text">{t('admin.userDelete.readyNote', 'Lo han aprobado todos: solo falta borrarla.')}</p>}
      {refusing ? (
        <form className="adm-return" onSubmit={refuse}>
          <Reason value={reason} onChange={setReason} label={t('admin.userDelete.refuseReason', 'Motivo (opcional, lo leerá quien lo ha pedido):')} />
          <div className="adm-actions">
            <button type="submit" className="adm-btn adm-btn--line" disabled={busy}>{t('admin.userDelete.refuse', 'No borrarla')}</button>
            <button type="button" className="adm-btn" onClick={() => setRefusing(false)} disabled={busy}>{t('common.buttons.cancel', 'Cancelar')}</button>
          </div>
        </form>
      ) : (
        <div className="adm-actions">
          {review.approved_by_me && !item.ready ? (
            <span className="adm-done" role="status"><Check size={16} aria-hidden="true" /> {t('review.youApproved', 'Ya lo has aprobado')}</span>
          ) : (
            <button type="button" className="adm-btn adm-btn--main" onClick={approve} disabled={busy}>
              {busy ? `${t('admin.userDelete.busy', 'Un momento')}…`
                : item.ready ? t('admin.userDelete.now', 'Borrar ahora')
                  : last ? t('admin.userDelete.approveLast', 'Aprobar y borrar') : t('editorial.review.approve', 'Aprobar')}
            </button>
          )}
          {mine
            ? <button type="button" className="adm-btn adm-btn--line" onClick={refuse} disabled={busy}>{t('admin.userDelete.withdraw', 'Retirar la petición')}</button>
            : <button type="button" className="adm-btn adm-btn--line" onClick={() => setRefusing(true)} disabled={busy}>{t('admin.userDelete.refuse', 'No borrarla')}</button>}
        </div>
      )}
    </>
  );
}
