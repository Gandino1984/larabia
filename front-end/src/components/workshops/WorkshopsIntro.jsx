// front-end/src/components/workshops/WorkshopsIntro.jsx
//
// Under the title of Talleres y convocatorias: how they work and how to get
// in (user, 2026-12-19). Folded: the (i) button beside the title (`open`,
// WorkshopsList) slides it open where it is, and back. Workshops: book a place with a Google account; free
// ones for anyone, ones for socios/as (non-members pay online — said only
// while payments are open to this reader); full: ask for an extra place,
// once. Open calls: send the work while sign-ups are open, the team reviews
// it, the accepted ones are published and voted (or judged, with prizes).
import { useTranslation } from 'react-i18next';
import { Users, Megaphone } from 'lucide-react';
import { useSubscription } from '../../app_context/SubscriptionContext';
import './WorkshopsIntro.css';

function WorkshopsIntro({ open = false }) {
  const { t } = useTranslation();
  const subscription = useSubscription();
  // Non-members can pay a place online (Stripe on, open to this reader).
  const paymentsOpen = !!(subscription?.enabled && subscription?.canJoin);

  return (
    <div
      id="ws-intro"
      className={`ws-intro-fold ${open ? 'is-open' : ''}`}
      aria-hidden={!open}
      {...(!open ? { inert: '' } : {})}
    >
    <div className="ws-intro-fold__inner">
    <section className="ws-intro" aria-label={t('workshops.intro.label', 'Cómo funcionan')}>
      <div className="ws-intro__col">
        <h2 className="ws-intro__title"><Users size={18} aria-hidden="true" /> {t('workshops.tabGeneral', 'Talleres')}</h2>
        <ul className="ws-intro__list">
          <li>{t('workshops.intro.book', 'Las plazas son limitadas: para ir, reserva la tuya entrando con tu cuenta de Google.')}</li>
          <li><strong>{t('workshops.access.free', 'Gratis')}:</strong> {t('workshops.intro.free', 'puede reservar cualquier persona con cuenta en la revista.')}</li>
          <li>
            <strong>{t('workshops.access.members', 'Gratis para socios/as')}:</strong> {t('workshops.intro.members', 'los socios/as de La Rabia reservan sin pagar, según su cuota: 2 talleres al mes con la de 3 €, 5 con la de 5 € y todos con la de 10 €.')}
            {paymentsOpen && <> {t('workshops.intro.membersPay', 'Si no lo eres, puedes pagar tu plaza online (el precio está en la página del taller) o hacerte socio/a.')}</>}
          </li>
          <li>{t('workshops.intro.full', '¿Está completo? Pide una plaza extra (una sola vez por taller) y el equipo decidirá si abre más plazas.')}</li>
        </ul>
      </div>
      <div className="ws-intro__col">
        <h2 className="ws-intro__title"><Megaphone size={18} aria-hidden="true" /> {t('contests.tab', 'Convocatorias')}</h2>
        <ul className="ws-intro__list">
          <li>{t('contests.intro.send', 'Mientras la inscripción está abierta, envía tu obra desde la página de la convocatoria; solo necesitas una cuenta.')}</li>
          <li>{t('contests.intro.review', 'El equipo revisa las obras y las aceptadas se publican en la sección de la revista que indica la convocatoria.')}</li>
          <li>{t('contests.intro.vote', 'Las obras publicadas se votan; en las convocatorias con premios decide un jurado.')}</li>
          <li>{t('contests.intro.dates', 'Las fechas de inscripción y de resultados están en cada tarjeta y en el calendario de los filtros.')}</li>
        </ul>
      </div>
    </section>
    </div>
    </div>
  );
}

export default WorkshopsIntro;
