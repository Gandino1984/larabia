// front-end/src/components/workshops/WorkshopSpotlight.jsx
//
// The workshops page's spotlight: the next workshop on the calendar and the
// next convocatoria (utils/workshopSpotlight.js), each on its own card, taking
// turns every 13 seconds with a cross-fade. What each card is («Próximo
// taller», «Convocatoria abierta») is written upwards on its left, fading in
// half a second after the card. The workshop card shows «Gratis» / «Gratis
// para socios/as» on its image, says whether places are left and books one
// («Reservar plaza»; full: «Solicitar plaza» when the reader may ask for an
// extra one). The convocatoria card gives its days and takes the reader to
// where the works are sent — its page, at «Participar». Both have
// «Recomienda el taller / la convocatoria» (copies its link), for everyone. The time left of a
// card is its outline, drawn little by little; small dots switch cards, and
// so does a swipe on phones. A mouse over it, the keyboard inside it or the
// dialog to ask for a place hold the turns. With a single card, no turns.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Calendar, MapPin, Users, Megaphone, Trophy, BookOpen, Send, Eye,
  CheckCircle2, Hourglass, HandHelping, Ticket, CreditCard
} from 'lucide-react';
import { localDate } from '../../utils/locale';
import { isContest, contestPhase, awardList, awardLabel, dayOf } from '../../utils/contests';
import { daysUntil } from '../../utils/workshopSpotlight';
import { workshopDay, dayKey } from '../../utils/workshopCalendar';
import { useSectionCatalog } from '../../app_context/useSectionCatalog';
import { sectionLabel } from '../../utils/sections';
import RollText from '../common/RollText';
import WorkshopAccessTag from './WorkshopAccessTag';
import { workshopPrice, formatPrice } from '../../utils/price';
import { ContestDates } from './ContestInfo';
import WorkshopShareButton from './WorkshopShareButton';
import './WorkshopSpotlight.css';
import { workshopTitle, workshopDescription } from '../../utils/contentLang';

const TURN_MS = 13000;
const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';
const resolveImg = (img) => {
  if (!img) return null;
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  return `${apiUrl}/${img.startsWith('/') ? img.slice(1) : img}`;
};

/** What the card is: «Próximo taller (infantil)», «Convocatoria abierta» (its
 *  sign-ups are open) or «Próxima convocatoria» (they open soon). */
const slideLabel = (item, t) => {
  if (isContest(item)) {
    return contestPhase(item) === 'open'
      ? t('workshops.spotlight.labelCallOpen', 'Convocatoria abierta')
      : t('workshops.spotlight.labelCall', 'Próxima convocatoria');
  }
  return item.audience_workshop === 'infantil'
    ? t('workshops.spotlight.labelKids', 'Próximo taller infantil')
    : t('workshops.spotlight.labelWorkshop', 'Próximo taller');
};

/** The cover: the poster whole, over a blurred copy filling the frame (the
 *  slide's --cover, which also tints the whole card); on wide cards, a
 *  workshop's «Gratis» / «Gratis para socios/as» on its top left. */
function SlideMedia({ item, cover }) {
  const [broken, setBroken] = useState(false);
  const Icon = isContest(item) ? Megaphone : Users;
  return (
    <div className="ws-spot__media">
      {!isContest(item) && (
        <span className="ws-spot__media-badge"><WorkshopAccessTag workshop={item} /></span>
      )}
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
      {/* Who books (narrow cards; wide ones show it on the image) and how soon. */}
      <div className="ws-spot__top">
        <span className="ws-spot__access--top"><WorkshopAccessTag workshop={w} /></span>
        {when && <span className="ws-spot__when">{when}</span>}
      </div>
      <h3 className="ws-spot__title">{workshopTitle(w)}</h3>
      {workshopDescription(w) && <p className="ws-spot__desc">{workshopDescription(w)}</p>}
      <ul className="ws-spot__facts">
        {date && <li><Calendar size={16} aria-hidden="true" /><span>{date}</span></li>}
        <li><MapPin size={16} aria-hidden="true" /><span>{w.location_workshop || t('workshops.map.defaultPlace', 'Matiko, Uribarri')}</span></li>
      </ul>
      {/* No price here (the association's decision, 2026-12-23): it's on the
          workshop's page, and on Stripe's before paying. Who teaches it is
          on the workshop's own card. */}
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
            {/* Paid (not a socio/a): the card icon says so; the amount is
                on Stripe's page before paying. */}
            {pays ? <CreditCard size={17} aria-hidden="true" /> : <Ticket size={17} aria-hidden="true" />} {t('workshops.reserve', 'Reservar plaza')}
          </button>
        )}
        <span className="ws-spot__more">
          <WorkshopShareButton workshop={w} className="ws-spot__gray" roll size={17} />
          <button type="button" className="ws-spot__gray" onClick={() => onOpen(w)}>
            <Eye size={17} aria-hidden="true" /> <RollText text={t('workshops.spotlight.view', 'Ver taller')} />
          </button>
        </span>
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
      {when && (
        <div className="ws-spot__top">
          <span className="ws-spot__when">{when}</span>
        </div>
      )}
      <h3 className="ws-spot__title">{workshopTitle(w)}</h3>
      {workshopDescription(w) && <p className="ws-spot__desc">{workshopDescription(w)}</p>}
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
      <div className="ws-spot__tags ws-spot__tags--count">
        <span className="ws-spot__count"><Users size={14} aria-hidden="true" /> {t('contests.signedUp', { count: w.reservation_count || 0 })}</span>
      </div>
      <div className="ws-spot__actions">
        <span className="ws-spot__more">
          <WorkshopShareButton workshop={w} className="ws-spot__gray" roll size={17} />
          <button type="button" className="ws-spot__gray" onClick={() => onParticipate(w)}>
            {open
              ? <><Send size={17} aria-hidden="true" /> <RollText text={t('workshops.spotlight.send', 'Enviar mi propuesta')} /></>
              : <><Eye size={17} aria-hidden="true" /> <RollText text={t('workshops.spotlight.viewCall', 'Ver convocatoria')} /></>}
          </button>
        </span>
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
  const elapsed = useRef(0);
  const outline = useRef(null);
  const paused = hovered || focused || hold;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const active = Math.min(index, Math.max(0, count - 1));
  const activeRef = useRef(active);
  activeRef.current = active;
  // The card going out slides away while the next one comes in.
  const show = useCallback((next) => {
    elapsed.current = 0;
    if (outline.current) outline.current.style.strokeDashoffset = '100';
    if (next === activeRef.current) return;
    setLeaving(activeRef.current);
    setIndex(next);
  }, []);

  // The card's size, for its outline (an SVG rectangle as big as the card).
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  // The 13-second turn, drawn as the card's outline (a frame loop: it stops
  // by itself while the browser tab is hidden).
  useEffect(() => {
    if (count < 2) return undefined;
    let frame;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(now - last, 100);
      last = now;
      if (!pausedRef.current) elapsed.current += dt;
      const done = Math.min(elapsed.current / TURN_MS, 1);
      if (outline.current) outline.current.style.strokeDashoffset = String(100 * (1 - done));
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

  const labelOf = (item) => slideLabel(item, t);
  const kind = isContest(items[active]) ? 'call' : 'workshop';
  // The outline sits on the card's edge (rounded like it), 1px wide — the
  // site's border width (--border-w).
  const inset = 0.5;

  return (
    <div className="ws-spot-wrap">
    {/* What the card is, written upwards on its left: it fades in half a
        second after the card (re-keyed, so it does again at every turn). */}
    <div className="ws-spot__side" aria-hidden="true">
      <span key={`${active}-${labelOf(items[active])}`} className={`ws-spot__side-text ws-spot__side-text--${kind}`}>
        {labelOf(items[active])}
      </span>
    </div>
    <section
      ref={box}
      className={`ws-spot ws-spot--${kind} ${paused ? 'is-paused' : ''}`}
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
              aria-label={`${i + 1} / ${count}: ${labelOf(item)}: ${workshopTitle(item)}`}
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
        <>
          {/* The time left of this card: its outline, drawn little by little. */}
          {size.w > 0 && (
            <svg className="ws-spot__outline" width={size.w} height={size.h} aria-hidden="true">
              <rect
                ref={outline}
                x={inset}
                y={inset}
                width={Math.max(0, size.w - inset * 2)}
                height={Math.max(0, size.h - inset * 2)}
                rx={16 - inset}
                pathLength="100"
              />
            </svg>
          )}
          <div className="ws-spot__dots">
            {items.map((item, i) => (
              <button
                key={i}
                type="button"
                className={`ws-spot__dot ${i === active ? 'is-active' : ''}`}
                onClick={() => show(i)}
                aria-current={i === active ? 'true' : undefined}
                aria-label={`${labelOf(item)}: ${workshopTitle(item)}`}
                title={labelOf(item)}
              />
            ))}
          </div>
        </>
      )}
    </section>
    </div>
  );
}

export default WorkshopSpotlight;
