// front-end/src/components/workshops/WorkshopSpotlight.jsx
//
// The workshops page's spotlight: the next workshop on the calendar and the
// next convocatoria (utils/workshopSpotlight.js), each on its own card, taking
// turns every 10 seconds with a cross-fade. The workshop card says whether
// places are left and books one («Reservar plaza»; full: «Solicitar plaza»
// when the reader may ask for an extra one). The convocatoria card gives its
// days and takes the reader to where the works are sent — its page, at
// «Participar». Hovering it, focusing it, the dialog to ask for a place or the
// pause button stop the turns; the tabs underneath (with the 10 s progress)
// switch cards, and so does a swipe on phones. With a single card, no turns.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Calendar, MapPin, Users, Megaphone, Trophy, BookOpen, Send, Eye,
  CheckCircle2, Hourglass, HandHelping, Pause, Play, Ticket, CreditCard
} from 'lucide-react';
import { localDate } from '../../utils/locale';
import { isContest, contestPhase, awardList, awardLabel, dayOf } from '../../utils/contests';
import { daysUntil } from '../../utils/workshopSpotlight';
import { workshopDay, dayKey } from '../../utils/workshopCalendar';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { sectionLabel } from '../../utils/sections';
import AuthorChip from '../common/AuthorChip';
import WorkshopAccessTag, { WorkshopPriceTag } from './WorkshopAccessTag';
import { workshopPrice, formatPrice } from '../../utils/price';
import WorkshopKindTag from './WorkshopKindTag';
import { ContestDates } from './ContestInfo';
import './WorkshopSpotlight.css';

const TURN_MS = 10000;
const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const resolveImg = (img) => {
  if (!img) return null;
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  return `${apiUrl}/${img.startsWith('/') ? img.slice(1) : img}`;
};

/** The cover: the poster whole, over a blurred copy filling the frame (the
 *  slide's --cover, which also tints the whole card). */
function SlideMedia({ item, cover }) {
  const [broken, setBroken] = useState(false);
  const Icon = isContest(item) ? Megaphone : Users;
  return (
    <div className="ws-spot__media">
      {cover && !broken
        ? <img src={cover} alt="" onError={() => setBroken(true)} />
        : <span className="ws-spot__media-empty" aria-hidden="true"><Icon size={44} /></span>}
    </div>
  );
}

/** «Quedan 4 de 12 plazas» with a bar of the places taken; full; or no limit. */
function Spots({ workshop: w }) {
  const { t } = useTranslation();
  if (w.capacity_workshop == null) {
    return (
      <div className="ws-spot__spots ws-spot__spots--open">
        <span className="ws-spot__spots-text"><Ticket size={16} aria-hidden="true" /> {t('workshops.spotlight.unlimited', 'Plazas sin límite')}</span>
      </div>
    );
  }
  const total = Number(w.capacity_workshop) || 0;
  const left = Math.max(0, Number(w.spots_left ?? total));
  const full = !!w.is_full || left === 0;
  const few = !full && left <= Math.max(2, Math.ceil(total * 0.2));
  const tone = full ? 'full' : few ? 'few' : 'open';
  const taken = total > 0 ? Math.min(100, Math.round(((total - left) / total) * 100)) : 100;
  return (
    <div className={`ws-spot__spots ws-spot__spots--${tone}`}>
      <span className="ws-spot__spots-text">
        <Ticket size={16} aria-hidden="true" />
        {full
          ? t('workshops.spotlight.full', 'Completo: no quedan plazas')
          : t('workshops.spotlight.spotsLeft', { count: left, total, defaultValue: 'Quedan {{count}} de {{total}} plazas' })}
        {few && <span className="ws-spot__few">{t('workshops.spotlight.lastSpots', '¡Últimas plazas!')}</span>}
      </span>
      <span
        className="ws-spot__meter"
        role="meter"
        aria-label={t('workshops.spotlight.taken', 'Plazas ocupadas')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={total - left}
      >
        <span style={{ '--taken': `${taken}%` }} />
      </span>
    </div>
  );
}

function WorkshopSlide({ workshop: w, onBook, onAskSpot, onOpen, onPay, busy }) {
  const { t } = useTranslation();
  // «Sábado, 9 de enero, 18:00».
  const longDate = w.date_workshop
    ? localDate(w.date_workshop, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    : '';
  const date = longDate ? longDate.charAt(0).toUpperCase() + longDate.slice(1) : null;
  const inDays = daysUntil(workshopDay(w), dayKey(new Date()));
  const when = inDays === 0 ? t('workshops.spotlight.today', 'Hoy')
    : inDays === 1 ? t('workshops.spotlight.tomorrow', 'Mañana')
      : inDays > 1 ? t('workshops.spotlight.inDays', { count: inDays, defaultValue: 'Dentro de {{count}} días' }) : null;
  const full = !!w.is_full;
  // Not a socio/a: the place is paid (its price for non-members).
  const price = workshopPrice(w);
  const pays = !!w.can_pay && price > 0;
  const openedForMe = w.my_spot_request?.status === 'accepted' && w.my_spot_request.awaiting_payment && !w.reserved_by_me;

  return (
    <>
      {/* How soon (the tabs underneath say which card is which). */}
      <div className="ws-spot__top">
        {when && <span className="ws-spot__when">{when}</span>}
      </div>
      <h3 className="ws-spot__title">{w.title_workshop}</h3>
      {w.description_workshop && <p className="ws-spot__desc">{w.description_workshop}</p>}
      <ul className="ws-spot__facts">
        {date && <li><Calendar size={16} aria-hidden="true" /><span>{date}</span></li>}
        <li><MapPin size={16} aria-hidden="true" /><span>{w.location_workshop || t('workshops.map.defaultPlace', 'Matiko, Uribarri')}</span></li>
      </ul>
      <div className="ws-spot__tags">
        <WorkshopKindTag workshop={w} />
        <WorkshopAccessTag workshop={w} />
        <WorkshopPriceTag workshop={w} />
        {w.authors?.slice(0, 2).map((a) => (
          <AuthorChip key={a.id_user || a.name_user} author={a.id_user ? a : null} name={a.name_user} tone="dark" />
        ))}
      </div>
      <Spots workshop={w} />
      <div className="ws-spot__actions">
        {w.reserved_by_me ? (
          <span className="ws-spot__chip ws-spot__chip--ok"><CheckCircle2 size={16} aria-hidden="true" /> {t('workshops.spotlight.reserved', 'Ya tienes plaza')}</span>
        ) : openedForMe ? (
          <button type="button" className="ws-spot__cta" onClick={() => onPay(w)} disabled={busy}>
            <CreditCard size={17} aria-hidden="true" /> {t('workshops.pay.payOpened', { price: formatPrice(price), defaultValue: 'Pagar {{price}} y reservar' })}
          </button>
        ) : full ? (
          w.my_spot_request?.status === 'pending' ? (
            <span className="ws-spot__chip"><Hourglass size={16} aria-hidden="true" /> {t('workshops.extra.cardPending', 'Plaza solicitada')}</span>
          ) : w.can_request_spot ? (
            <button type="button" className="ws-spot__cta ws-spot__cta--full" onClick={() => onAskSpot(w)}>
              <HandHelping size={17} aria-hidden="true" /> {t('workshops.extra.cardAsk', 'Solicitar plaza')}
            </button>
          ) : null
        ) : (
          <button type="button" className="ws-spot__cta" onClick={() => onBook(w)} disabled={busy}>
            {pays
              ? <><CreditCard size={17} aria-hidden="true" /> {t('workshops.pay.reserve', { price: formatPrice(price), defaultValue: 'Reservar plaza · {{price}}' })}</>
              : <><Ticket size={17} aria-hidden="true" /> {t('workshops.reserve', 'Reservar plaza')}</>}
          </button>
        )}
        <button type="button" className="ws-spot__ghost" onClick={() => onOpen(w)}>
          <Eye size={17} aria-hidden="true" /> {t('workshops.spotlight.view', 'Ver taller')}
        </button>
      </div>
    </>
  );
}

function CallSlide({ call: w, onParticipate }) {
  const { t } = useTranslation();
  const sectionCatalog = useSectionCatalog();
  const phase = contestPhase(w);
  const open = phase === 'open';
  const left = open ? daysUntil(dayOf(w.registration_end_workshop)) : daysUntil(dayOf(w.registration_start_workshop));
  const when = open
    ? (left === 0 ? t('workshops.spotlight.lastDay', '¡Hoy es el último día!')
      : left > 0 ? t('workshops.spotlight.daysLeft', { count: left, defaultValue: 'Quedan {{count}} días para participar' }) : null)
    : (left === 1 ? t('workshops.spotlight.opensTomorrow', 'Se abre mañana')
      : left > 1 ? t('workshops.spotlight.opensIn', { count: left, defaultValue: 'Se abre dentro de {{count}} días' }) : null);
  const prize = w.with_prizes_workshop ? awardList(w).find((a) => a.prize) : null;

  return (
    <>
      <div className="ws-spot__top">
        {when && <span className="ws-spot__when">{when}</span>}
      </div>
      <h3 className="ws-spot__title">{w.title_workshop}</h3>
      {w.description_workshop && <p className="ws-spot__desc">{w.description_workshop}</p>}
      <div className="ws-spot__facts ws-spot__facts--call">
        <ContestDates workshop={w} />
        {w.section_workshop && (
          <p className="workshop-meta">
            <BookOpen size={15} aria-hidden="true" />
            {t('workshops.spotlight.publishedIn', { section: sectionLabel(w.section_workshop, sectionCatalog), defaultValue: 'Las obras se publican en {{section}}' })}
          </p>
        )}
        {prize && (
          <p className="workshop-meta">
            <Trophy size={15} aria-hidden="true" />
            {awardLabel(prize.place, t)}: {prize.prize}
          </p>
        )}
      </div>
      <div className="ws-spot__tags">
        <WorkshopKindTag workshop={w} />
        <span className="ws-spot__count"><Users size={14} aria-hidden="true" /> {t('contests.signedUp', { count: w.reservation_count || 0 })}</span>
      </div>
      <div className="ws-spot__actions">
        <button type="button" className="ws-spot__cta" onClick={() => onParticipate(w)}>
          {open
            ? <><Send size={17} aria-hidden="true" /> {t('workshops.spotlight.send', 'Enviar mi propuesta')}</>
            : <><Eye size={17} aria-hidden="true" /> {t('workshops.spotlight.viewCall', 'Ver convocatoria')}</>}
        </button>
      </div>
    </>
  );
}

function WorkshopSpotlight({ items, onBook, onAskSpot, onOpen, onParticipate, onPay, busyId = null, hold = false }) {
  const { t } = useTranslation();
  const count = items.length;
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const elapsed = useRef(0);
  const fill = useRef(null);
  const paused = hovered || focused || stopped || hold;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const active = Math.min(index, Math.max(0, count - 1));
  const activeRef = useRef(active);
  activeRef.current = active;
  // The card going out slides away while the next one comes in.
  const show = useCallback((next) => {
    elapsed.current = 0;
    if (next === activeRef.current) return;
    setLeaving(activeRef.current);
    setIndex(next);
  }, []);

  // The 10-second turn, drawn on the active tab's bar (a frame loop: it
  // stops by itself while the browser tab is hidden).
  useEffect(() => {
    if (count < 2) return undefined;
    let frame;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(now - last, 100);
      last = now;
      if (!pausedRef.current) elapsed.current += dt;
      const done = Math.min(elapsed.current / TURN_MS, 1);
      if (fill.current) fill.current.style.transform = `scaleX(${done})`;
      if (done >= 1) show((activeRef.current + 1) % count);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [count, show]);

  // A swipe on phones: the next / previous card.
  const touch = useRef(null);
  const onTouchStart = (e) => { touch.current = e.touches[0]?.clientX ?? null; };
  const onTouchEnd = (e) => {
    if (touch.current == null || count < 2) return;
    const dx = (e.changedTouches[0]?.clientX ?? touch.current) - touch.current;
    touch.current = null;
    if (Math.abs(dx) > 45) show((active + (dx < 0 ? 1 : count - 1)) % count);
  };

  if (count === 0) return null;

  const labelOf = (item) => (isContest(item)
    ? t('contests.kind', 'Convocatoria')
    : t('workshops.form.audienceGeneral', 'Taller'));

  return (
    <section
      className={`ws-spot ${paused ? 'is-paused' : ''}`}
      aria-roledescription={t('workshops.spotlight.carousel', 'carrusel')}
      aria-label={t('workshops.spotlight.label', 'Próximo taller y próxima convocatoria')}
      // A mouse over it, or the keyboard inside it, holds the turns (a tap on
      // a phone doesn't: it would leave the card held until the next tap).
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => { if (e.target.matches?.(':focus-visible')) setFocused(true); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
    >
      <div className="ws-spot__stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {items.map((item, i) => {
          const isActive = i === active;
          const state = isActive ? 'is-active' : i === leaving ? 'is-leaving' : '';
          const cover = resolveImg(item.cover_image_workshop);
          return (
            <article
              key={isContest(item) ? `call-${item.id_workshop}` : `workshop-${item.id_workshop}`}
              className={`ws-spot__slide ws-spot__slide--${isContest(item) ? 'call' : 'workshop'} ${state}`}
              style={cover ? { '--cover': `url("${cover}")` } : undefined}
              role="group"
              aria-roledescription={t('workshops.spotlight.slide', 'tarjeta')}
              aria-label={`${i + 1} / ${count}: ${item.title_workshop}`}
              aria-hidden={!isActive}
              {...(!isActive ? { inert: '' } : {})}
            >
              <SlideMedia item={item} cover={cover} />
              <div className="ws-spot__body">
                {isContest(item)
                  ? <CallSlide call={item} onParticipate={onParticipate} />
                  : <WorkshopSlide workshop={item} onBook={onBook} onAskSpot={onAskSpot} onOpen={onOpen} onPay={onPay} busy={busyId === item.id_workshop} />}
              </div>
            </article>
          );
        })}
      </div>

      {count > 1 && (
        <div className="ws-spot__nav">
          {items.map((item, i) => (
            <button
              key={i}
              type="button"
              className={`ws-spot__tab ${i === active ? 'is-active' : ''}`}
              onClick={() => show(i)}
              aria-current={i === active ? 'true' : undefined}
              aria-label={`${labelOf(item)}: ${item.title_workshop}`}
            >
              <span className="ws-spot__tab-label">{labelOf(item)}</span>
              <span className="ws-spot__bar" aria-hidden="true">
                <span
                  className="ws-spot__fill"
                  ref={i === active ? fill : undefined}
                  style={i === active ? undefined : { transform: 'scaleX(0)' }}
                />
              </span>
            </button>
          ))}
          <button
            type="button"
            className="ws-spot__pause"
            onClick={() => setStopped((s) => !s)}
            aria-pressed={stopped}
            aria-label={stopped ? t('workshops.spotlight.play', 'Reanudar') : t('workshops.spotlight.pause', 'Pausar')}
            title={stopped ? t('workshops.spotlight.play', 'Reanudar') : t('workshops.spotlight.pause', 'Pausar')}
          >
            {stopped ? <Play size={15} /> : <Pause size={15} />}
          </button>
        </div>
      )}
    </section>
  );
}

export default WorkshopSpotlight;
