// magazine-front/src/components/workshops/WorkshopParticipantsPanel.jsx
//
// The workshop's participants, for its managers only (super admins, or an
// admin who created or teaches it — the server sends the lists to nobody
// else): remove someone; invite someone (search by name — subscribers and
// the magazine team; they answer from their notifications, and a pending
// invitation holds a place); withdraw an invitation; block someone for this
// workshop (they lose their place / invitation and can't book it) and unblock.
// A contest: its sign-ups — no invitations (each person signs up), but
// removing and blocking work the same.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isContest } from '../../utils/contests';
import { Users, UserPlus, UserMinus, Ban, LockOpen, Search, Send, Undo2, Hourglass, Check, X, Mail } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import SubscriberMark from '../common/SubscriberMark';
import { getAuthorImageUrl } from '../common/AuthorChip';
import { isFreeWorkshop } from './WorkshopAccessTag';

// Photo (or initial) + name (+ an optional second line). Also on the cards'
// list of requests for a place (WorkshopsList).
export function Person({ person, you, sub }) {
  const { t } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const url = getAuthorImageUrl(person);
  return (
    <span className="workshop-person">
      <SubscriberMark userId={person.id_user}>
        {url && !imgError
          ? <img src={url} alt="" className="workshop-person__avatar" onError={() => setImgError(true)} />
          : <span className="workshop-person__avatar workshop-person__avatar--fallback" aria-hidden="true">
              {(person.name_user || '?').charAt(0).toUpperCase()}
            </span>}
      </SubscriberMark>
      <span className="workshop-person__name">
        {person.name_user}
        {you && <span className="workshop-person__you"> {t('workshops.manage.you', '(tú)')}</span>}
        {sub && <span className="workshop-person__sub">{sub}</span>}
      </span>
    </span>
  );
}

function WorkshopParticipantsPanel({ workshop }) {
  const { t } = useTranslation();
  const { currentUser, isSuperAdmin } = useAuth();
  const { searchWorkshopUsers, manageWorkshopParticipant, respondExtraSpot } = useWorkshop();
  const id = workshop.id_workshop;
  const participants = workshop.participants || [];
  // Socios/as asking for an extra place (the workshop is full). Sent only to
  // its creator and the super admins: its other talleristas don't get them.
  const spotRequests = workshop.spot_requests || [];
  const invitations = workshop.invitations || [];
  const blocked = workshop.blocked_users || [];
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState(null);
  // Super admins: invite by e-mail — someone with no account yet, too.
  const [emailForm, setEmailForm] = useState({ open: false, email: '', name: '' });
  const [emailBusy, setEmailBusy] = useState(false);
  const me = currentUser?.id_user;
  const term = query.trim();

  // Search as the manager types (a short pause first).
  useEffect(() => {
    if (term.length < 2) { setResults(null); setSearching(false); return undefined; }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const found = await searchWorkshopUsers(id, term);
      if (cancelled) return;
      setResults(found);
      setSearching(false);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [term, id, searchWorkshopUsers]);

  const run = async (action, person) => {
    if (action === 'remove' && !confirm(t('workshops.manage.confirmRemove', { name: person.name_user }))) return;
    if (action === 'block' && !confirm(t('workshops.manage.confirmBlock', { name: person.name_user }))) return;
    if (action === 'withdraw' && !confirm(t('workshops.manage.confirmWithdraw', { name: person.name_user }))) return;
    setBusyId(person.id_user);
    const res = await manageWorkshopParticipant(id, action, person.id_user);
    setBusyId(null);
    // Keep the search results' marks in step.
    if (res.success && results) {
      setResults(prev => prev?.map(u => (u.id_user !== person.id_user ? u : {
        ...u,
        is_participant: (action === 'remove' || action === 'block') ? false : u.is_participant,
        is_blocked: action === 'block' ? true : action === 'unblock' ? false : u.is_blocked,
        invitation_status: action === 'invite' ? 'pending'
          : (action === 'withdraw' || action === 'block') ? null
          : u.invitation_status
      })));
    }
  };

  // An invitation by e-mail (super admins): with an account or not yet (one
  // is made, theirs on their first Google sign-in). They get the e-mail; in a
  // workshop for socios/as, someone who isn't one pays their place or becomes
  // a socio/a to accept it — the invitation doesn't give the place away.
  const sendEmailInvite = async (e) => {
    e.preventDefault();
    setEmailBusy(true);
    const res = await manageWorkshopParticipant(id, 'inviteEmail', { email: emailForm.email.trim(), name: emailForm.name.trim() });
    setEmailBusy(false);
    if (res.success) setEmailForm({ open: false, email: '', name: '' });
  };

  // Accept = open one more place (capacity + 1) and give it to them.
  const answerSpot = async (r, response) => {
    if (response === 'decline' && !confirm(t('workshops.extra.confirmDecline', { name: r.name_user, defaultValue: '¿Rechazar la solicitud de {{name}}? No se abrirá ninguna plaza.' }))) return;
    setBusyId(r.id_user);
    await respondExtraSpot(id, r.id_user, response);
    setBusyId(null);
  };

  const btn = (action, person, { icon: Icon, label, danger = false, disabled = false, title }) => (
    <button
      type="button"
      className={`workshop-people-btn${danger ? ' workshop-people-btn--danger' : ''}`}
      onClick={() => run(action, person)}
      disabled={disabled || busyId === person.id_user}
      title={title || label}
    >
      <Icon size={15} />
      <span>{label}</span>
    </button>
  );

  const contest = isContest(workshop);
  return (
    <section className="workshop-people" aria-labelledby="workshop-people-title">
      <header className="workshop-people__header">
        <h3 id="workshop-people-title">
          <Users size={18} /> {contest ? t('contests.manage.title', 'Inscritas/os') : t('workshops.manage.title', 'Participantes')} ({participants.length})
        </h3>
        <p className="workshop-people__hint">
          {contest ? t('contests.manage.subtitle', 'Solo lo ven quienes gestionan la convocatoria.') : t('workshops.manage.subtitle', 'Solo lo ven quienes gestionan el taller.')}
        </p>
      </header>

      {spotRequests.length > 0 && (
        <div className="workshop-people__section workshop-people__section--requests">
          <h4>
            <Hourglass size={16} /> {t('workshops.extra.requestsTitle', 'Piden una plaza extra')} ({spotRequests.length})
          </h4>
          <p className="workshop-people__hint">
            {t('workshops.extra.requestsHint', { capacity: workshop.capacity_workshop, defaultValue: 'Socios/as que quieren venir aunque está completo. Aceptar abre una plaza más (el aforo pasa de {{capacity}} a uno más) y se la da.' })}
          </p>
          <ul className="workshop-people__list">
            {spotRequests.map(r => (
              <li key={r.id_spot_request} className="workshop-people__row workshop-people__row--request">
                <Person person={r} sub={r.message ? `«${r.message}»` : null} />
                <div className="workshop-people__actions">
                  <button type="button" className="workshop-people-btn workshop-people-btn--accept" onClick={() => answerSpot(r, 'accept')} disabled={busyId === r.id_user}>
                    <Check size={15} /><span>{t('workshops.extra.accept', 'Abrir plaza y aceptar')}</span>
                  </button>
                  <button type="button" className="workshop-people-btn workshop-people-btn--danger" onClick={() => answerSpot(r, 'decline')} disabled={busyId === r.id_user}>
                    <X size={15} /><span>{t('workshops.extra.decline', 'Rechazar')}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {participants.length === 0 ? (
        <p className="workshop-people__empty">{contest ? t('contests.manage.empty', 'Todavía no se ha inscrito nadie.') : t('workshops.manage.empty', 'Todavía no se ha apuntado nadie.')}</p>
      ) : (
        <ul className="workshop-people__list">
          {participants.map(p => (
            <li key={p.id_user} className="workshop-people__row">
              <Person person={p} you={p.id_user === me} />
              <div className="workshop-people__actions">
                {btn('remove', p, { icon: UserMinus, label: t('workshops.manage.remove', 'Quitar') })}
                {p.id_user !== me && btn('block', p, { icon: Ban, label: t('workshops.manage.block', 'Bloquear'), danger: true })}
              </div>
            </li>
          ))}
        </ul>
      )}

      {invitations.length > 0 && (
        <div className="workshop-people__section">
          <h4>
            <Send size={16} /> {t('workshops.manage.invitationsTitle', 'Invitaciones')} ({invitations.length})
          </h4>
          <p className="workshop-people__hint">{t('workshops.manage.invitationsHint', 'Cada invitación pendiente guarda una plaza hasta que la persona responda.')}</p>
          <ul className="workshop-people__list">
            {invitations.map(inv => (
              <li key={inv.id_invitation} className="workshop-people__row">
                <Person
                  person={inv}
                  sub={inv.inviter_name ? t('workshops.manage.invitedBy', { name: inv.inviter_name, defaultValue: 'Invitó {{name}}' }) : null}
                />
                <div className="workshop-people__actions">
                  {inv.status === 'pending' ? (
                    <>
                      <span className="workshop-people__tag workshop-people__tag--pending">{t('workshops.manage.invited', 'Invitación pendiente')}</span>
                      {btn('withdraw', inv, { icon: Undo2, label: t('workshops.manage.withdraw', 'Retirar') })}
                    </>
                  ) : (
                    <>
                      <span className="workshop-people__tag workshop-people__tag--blocked">{t('workshops.manage.declined', 'Rechazó la invitación')}</span>
                      {btn('invite', inv, {
                        icon: Send,
                        label: t('workshops.manage.reinvite', 'Volver a invitar'),
                        disabled: workshop.is_full,
                        title: workshop.is_full ? t('workshops.manage.full', 'Taller completo: amplía el aforo para invitar a más personas.') : undefined
                      })}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Invite someone (or block them before they book). */}
      <div className="workshop-people__add">
        <label className="workshop-people__label" htmlFor="workshop-people-search">
          {contest ? t('contests.manage.blockTitle', 'Bloquear a alguien') : t('workshops.manage.addTitle', 'Invitar a alguien')}
        </label>
        <p className="workshop-people__hint workshop-people__hint--add">
          {contest
            ? t('contests.manage.blockHint', 'En las convocatorias no hay invitaciones: cada persona se inscribe. Busca a alguien por su nombre para impedir que se inscriba.')
            : isFreeWorkshop(workshop) && isSuperAdmin
            ? t('workshops.manage.inviteHintFreeSuperAdmin', 'Cualquier persona con cuenta en la revista: el taller es gratuito. También puedes invitar por email a quien aún no tiene cuenta: le escribimos, y con entrar con Google ya puede aceptar.')
            : isFreeWorkshop(workshop)
            ? t('workshops.manage.inviteHintFree', 'Cualquier persona con cuenta en la revista: el taller es gratuito. Recibirán una notificación para aceptar o rechazar.')
            : isSuperAdmin
            ? t('workshops.manage.inviteHintSuperAdmin2', 'Como super admin puedes invitar también a quien no es socio/a —con cuenta, o por email si aún no la tiene—. La invitación no regala la plaza: le escribimos y, para aceptarla, tendrá que entrar con Google y pagar su plaza o hacerse socio/a. Las socias y socios la aceptan directamente.')
            : t('workshops.manage.inviteHint', 'Solo socios/as de la revista (o del equipo). Recibirán una notificación para aceptar o rechazar.')}
        </p>
        <div className="workshop-people__search">
          <Search size={16} aria-hidden="true" />
          <input
            id="workshop-people-search"
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('workshops.manage.searchPlaceholder', 'Busca por nombre…')}
            autoComplete="off"
          />
        </div>
        {/* Super admins: invite by e-mail (no account needed yet). */}
        {!contest && isSuperAdmin && (
          emailForm.open ? (
            <form className="workshop-people__email" onSubmit={sendEmailInvite}>
              <label htmlFor="workshop-invite-email">{t('workshops.manage.emailLabel', 'Email')}</label>
              <input id="workshop-invite-email" type="email" required value={emailForm.email} maxLength={255}
                onChange={(e) => setEmailForm((f) => ({ ...f, email: e.target.value }))} autoComplete="off" />
              <label htmlFor="workshop-invite-name">{t('workshops.manage.emailName', 'Nombre (si aún no tiene cuenta)')}</label>
              <input id="workshop-invite-name" type="text" value={emailForm.name} maxLength={100}
                onChange={(e) => setEmailForm((f) => ({ ...f, name: e.target.value }))} autoComplete="off" />
              <div className="workshop-people__email-actions">
                <button type="submit" className="workshop-people-btn" disabled={emailBusy || workshop.is_full}>
                  <Send size={15} aria-hidden="true" /> {t('workshops.manage.emailSend', 'Enviar la invitación')}
                </button>
                <button type="button" className="workshop-people-btn" onClick={() => setEmailForm({ open: false, email: '', name: '' })} disabled={emailBusy}>
                  {t('common.buttons.cancel', 'Cancelar')}
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="workshop-people-btn workshop-people__email-open" onClick={() => setEmailForm((f) => ({ ...f, open: true }))} disabled={workshop.is_full}>
              <Mail size={15} aria-hidden="true" /> {t('workshops.manage.inviteByEmail', 'Invitar por email')}
            </button>
          )
        )}
        {!contest && workshop.is_full && (
          <p className="workshop-people__note">{t('workshops.manage.full', 'Taller completo: amplía el aforo para invitar a más personas.')}</p>
        )}
        {term.length > 0 && term.length < 2 && (
          <p className="workshop-people__note">{t('workshops.manage.searchHint', 'Escribe al menos 2 letras.')}</p>
        )}
        {searching && <p className="workshop-people__note">…</p>}
        {!searching && results && results.length === 0 && (
          <p className="workshop-people__note">{t('workshops.manage.noResults', 'No hay nadie con ese nombre.')}</p>
        )}
        {!searching && results && results.length > 0 && (
          <ul className="workshop-people__list workshop-people__list--results">
            {results.map(u => (
              <li key={u.id_user} className="workshop-people__row">
                <Person person={u} you={u.id_user === me} />
                <div className="workshop-people__actions">
                  {u.is_blocked ? (
                    <>
                      <span className="workshop-people__tag workshop-people__tag--blocked">{t('workshops.manage.isBlocked', 'Bloqueada/o')}</span>
                      {btn('unblock', u, { icon: LockOpen, label: t('workshops.manage.unblock', 'Desbloquear') })}
                    </>
                  ) : u.is_participant ? (
                    <span className="workshop-people__tag">{t('workshops.manage.isParticipant', 'Ya participa')}</span>
                  ) : u.invitation_status === 'pending' ? (
                    <>
                      <span className="workshop-people__tag workshop-people__tag--pending">{t('workshops.manage.invited', 'Invitación pendiente')}</span>
                      {btn('withdraw', u, { icon: Undo2, label: t('workshops.manage.withdraw', 'Retirar') })}
                    </>
                  ) : u.id_user === me || contest ? null : !u.can_book ? (
                    <span className="workshop-people__tag workshop-people__tag--muted">{t('workshops.manage.notSubscriber', 'No es socio/a')}</span>
                  ) : (
                    <>
                      {/* A super admin invites anyone (the place is held, not
                          given): who isn't a socio/a, said beside it. */}
                      {u.is_member === false && !workshop.free_workshop && (
                        <span className="workshop-people__tag workshop-people__tag--muted" title={t('workshops.manage.notSubscriberInviteHint2', 'Puedes invitarla: le escribimos, y para aceptar tendrá que pagar su plaza o hacerse socio/a.')}>
                          {t('workshops.manage.notSubscriber', 'No es socio/a')}
                        </span>
                      )}
                      {btn('invite', u, {
                        icon: UserPlus,
                        label: u.invitation_status === 'declined'
                          ? t('workshops.manage.reinvite', 'Volver a invitar')
                          : t('workshops.manage.invite', 'Invitar'),
                        disabled: workshop.is_full,
                        title: workshop.is_full ? t('workshops.manage.full', 'Taller completo: amplía el aforo para invitar a más personas.') : undefined
                      })}
                    </>
                  )}
                  {!u.is_blocked && u.id_user !== me && btn('block', u, { icon: Ban, label: t('workshops.manage.block', 'Bloquear'), danger: true })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {blocked.length > 0 && (
        <div className="workshop-people__blocked">
          <h4>
            <Ban size={16} /> {t('workshops.manage.blockedTitle', 'Bloqueadas/os')} ({blocked.length})
          </h4>
          <p className="workshop-people__hint">{contest ? t('contests.manage.blockedHint', 'No pueden inscribirse en esta convocatoria.') : t('workshops.manage.blockedHint', 'No pueden reservar plaza en este taller.')}</p>
          <ul className="workshop-people__list">
            {blocked.map(b => (
              <li key={b.id_user} className="workshop-people__row">
                <Person person={b} />
                <div className="workshop-people__actions">
                  {btn('unblock', b, { icon: LockOpen, label: t('workshops.manage.unblock', 'Desbloquear') })}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default WorkshopParticipantsPanel;
