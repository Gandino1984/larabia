// front-end/src/components/workshops/WorkshopCardPeople.jsx
//
// On the card of a workshop or an open call, for the super admins only: how
// many have a place (or have signed up) and how many ask for an extra one,
// and, unfolded, who they are (user, 2027-01-01). The names are asked for as
// it opens — the list of workshops, that anyone gets, never carries them.
// Requests are answered on the workshop's page or in the bell.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Hourglass, Users } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import { isContest } from '../../utils/contests';
import { Person } from './WorkshopParticipantsPanel';
import './WorkshopCardPeople.css';

function WorkshopCardPeople({ workshop, past = false }) {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  const { fetchWorkshopPeople } = useWorkshop();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(null); // { participants, spot_requests }
  const [failed, setFailed] = useState(false);
  const id = workshop.id_workshop;
  const booked = workshop.reservation_count || 0;
  const asking = workshop.spot_request_count || 0;
  const nobody = !booked && !asking;
  const hidden = !isSuperAdmin || nobody;

  // As it opens, and again if the numbers change meanwhile.
  useEffect(() => {
    if (!open || hidden) return undefined;
    let cancelled = false;
    setFailed(false);
    fetchWorkshopPeople(id).then((found) => {
      if (cancelled) return;
      if (found) setPeople(found);
      else setFailed(true);
    });
    return () => { cancelled = true; };
  }, [open, hidden, id, booked, asking, fetchWorkshopPeople]);

  if (hidden) return null;

  const contest = isContest(workshop);
  const withPlace = people?.participants || [];
  const requests = people?.spot_requests || [];
  const pending = requests.some((r) => r.status === 'pending');
  const noteOf = (r) => [
    r.status === 'pending' && t('workshops.people.pending', 'Sin responder'),
    r.status === 'awaiting_payment' && t('workshops.people.awaitingPayment', 'Plaza abierta: falta que la pague'),
    r.status === 'declined' && t('workshops.people.declined', 'Solicitud rechazada'),
    r.message && `«${r.message}»`
  ].filter(Boolean).join(' · ') || null;
  const panelId = `workshop-people-${id}`;

  return (
    // The card opens the workshop: not from here.
    <div className={`card-people ${open ? 'is-open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="card-people__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId}>
        <Users size={16} aria-hidden="true" />
        <span className="card-people__counts">
          <span>
            {contest
              ? t('workshops.people.signedUp', { n: booked, defaultValue: 'Inscritas/os: {{n}}' })
              : t('workshops.people.booked', { n: booked, defaultValue: 'Con plaza: {{n}}' })}
          </span>
          {asking > 0 && (
            <span className="card-people__asking">
              <Hourglass size={14} aria-hidden="true" /> {t('workshops.extra.count', { count: asking })}
            </span>
          )}
        </span>
        <ChevronDown size={18} className="card-people__chevron" aria-hidden="true" />
      </button>
      <div className="card-people__fold" id={panelId} {...(!open ? { inert: '' } : {})}>
        <div className="card-people__inner">
          {failed ? (
            <p className="card-people__note" role="alert">{t('workshops.people.error', 'No se pudo cargar la lista. Ciérrala y vuelve a abrirla.')}</p>
          ) : !people ? (
            <p className="card-people__note">{t('common.states.loading', 'Cargando')}…</p>
          ) : (
            <>
              <div className="card-people__lists">
                {requests.length > 0 && (
                  <section>
                    <h4>{t('workshops.people.requests', { n: requests.length, defaultValue: 'Solicitudes de plaza extra ({{n}})' })}</h4>
                    <ul>
                      {requests.map((r) => <li key={r.id_spot_request}><Person person={r} sub={noteOf(r)} /></li>)}
                    </ul>
                  </section>
                )}
                {withPlace.length > 0 && (
                  <section>
                    {/* Alone, it's what the line that unfolds says. */}
                    {requests.length > 0 && <h4>{t('workshops.people.bookedTitle', { n: withPlace.length, defaultValue: 'Tienen plaza ({{n}})' })}</h4>}
                    <ul>
                      {withPlace.map((p) => (
                        <li key={p.id_user}>
                          <Person person={p} sub={p.extra_place ? t('workshops.people.extraPlace', 'Plaza extra') : null} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
              <p className="card-people__note">
                {pending && !past && `${t('workshops.extra.cardAnswerHint', 'Respóndelas desde la página del taller o la campana.')} `}
                {t('workshops.people.private', 'Esta lista solo la ven los super admins.')}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default WorkshopCardPeople;
