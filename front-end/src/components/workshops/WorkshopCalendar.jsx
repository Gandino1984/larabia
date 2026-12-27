// front-end/src/components/workshops/WorkshopCalendar.jsx
//
// The month calendar of the workshops page's filters. In the workshops tabs
// each day with a workshop has a dot in its card's colour (places left,
// full, finished); in the convocatorias tab, a band marks the days their
// sign-ups are open, and dots their last day and their results day. Picking
// one or several days shows what's on them (pick again to drop one);
// «Todo el mes» shows the whole month on screen (and follows the arrows).
// `items`: the tab's workshops with the other filters applied, so the
// calendar shows where the matching ones are. The days and the month live in
// `filters` (utils/workshopFilters.js; the days of each item:
// utils/workshopCalendar.js).
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { localDate } from '../../utils/locale';
import { isContest } from '../../utils/contests';
import { isPastWorkshop } from '../../utils/workshopFilters';
import { dayKey, eventsOn, firstDayFrom, monthGrid } from '../../utils/workshopCalendar';
import './WorkshopCalendar.css';
import { workshopTitle, workshopDescription } from '../../utils/contentLang';

const monthOf = (day) => {
  const [y, m] = day.split('-').map(Number);
  return { y, m: m - 1 };
};
const monthKey = ({ y, m }) => `${y}-${String(m + 1).padStart(2, '0')}`;
const shift = ({ y, m }, delta) => {
  const d = new Date(y, m + delta, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
};

// A workshop's dot: its card's colour.
const workshopTone = (w) => (isPastWorkshop(w) ? 'past' : w.is_full ? 'full' : 'open');
const hasSignup = (cell) => !!cell?.entries.some((e) => e.ev.includes('signup'));

function WorkshopCalendar({ items, filters, onChange, contests = false }) {
  const { t } = useTranslation();
  const today = dayKey(new Date());
  const days = filters.days || [];

  // The month on screen: the one reached with the arrows; until then the
  // filter's month, the first day picked, or the next with something on it.
  const [reached, setReached] = useState(null);
  const shown = reached
    || (filters.month ? monthOf(`${filters.month}-01`) : null)
    || (days.length ? monthOf(days[0]) : null)
    || monthOf(firstDayFrom(items, today) || today);
  const shownKey = monthKey(shown);
  const wholeMonth = filters.month === shownKey;

  const grid = useMemo(() => monthGrid(shown.y, shown.m).map((cell) => {
    const entries = [];
    if (cell.inMonth) {
      for (const w of items) {
        const ev = eventsOn(w, cell.day);
        if (ev) entries.push({ w, ev });
      }
    }
    return { ...cell, entries };
  }), [shown.y, shown.m, items]);
  const monthHasEvents = grid.some((c) => c.entries.length > 0);

  const go = (target) => {
    setReached(target);
    if (filters.month) onChange({ ...filters, month: monthKey(target) });
  };
  // Picking keeps the month on screen (it no longer follows the first day).
  const toggleDay = (day) => {
    setReached(shown);
    onChange({
      ...filters,
      month: '',
      days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort()
    });
  };
  const toggleMonth = () => {
    setReached(shown);
    onChange({ ...filters, days: [], month: wholeMonth ? '' : shownKey });
  };

  const monthName = localDate(new Date(shown.y, shown.m, 1), { month: 'long', year: 'numeric' });
  const title = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const weekdays = t('workshops.calendar.weekdays', 'L,M,X,J,V,S,D').split(',');

  const eventLabel = {
    signup: t('workshops.calendar.event.signup', 'inscripciones abiertas'),
    deadline: t('workshops.calendar.event.deadline', 'último día para participar'),
    jury: t('workshops.calendar.event.jury', 'resultados')
  };
  // «sábado, 9 de enero de 2027: Taller de cerámica; Micro-relatos (inscripciones abiertas)».
  const describe = (cell) => {
    const date = localDate(cell.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!cell.entries.length) return date;
    const what = cell.entries
      .map(({ w, ev }) => (isContest(w)
        ? `${workshopTitle(w)} (${ev.map((e) => eventLabel[e]).join(', ')})`
        : workshopTitle(w)))
      .join('; ');
    return `${date}: ${what}`;
  };

  // Workshops: one dot each (three at most), in its card's colour.
  // Convocatorias: their last day and results day (the band is the rest).
  const dotsOf = (entries) => {
    const workshopDots = entries.filter((e) => !isContest(e.w)).map((e) => workshopTone(e.w));
    const callDots = [...new Set(entries.filter((e) => isContest(e.w)).flatMap((e) => e.ev.filter((x) => x !== 'signup')))];
    return [...workshopDots, ...callDots].slice(0, 3)
      .map((tone, i) => <span key={i} className={`ws-cal__dot ws-cal__dot--${tone}`} />);
  };

  const status = days.length
    ? t('workshops.calendar.picked', { count: days.length, defaultValue: '{{count}} días elegidos' })
    : wholeMonth
      ? t('workshops.calendar.pickedMonth', 'Se muestra todo el mes')
      : monthHasEvents
        ? (contests
          ? t('workshops.calendar.hintCalls', 'Elige uno o varios días para ver qué convocatorias hay.')
          : t('workshops.calendar.hint', 'Elige uno o varios días para ver qué talleres hay.'))
        : (contests
          ? t('workshops.calendar.emptyCalls', 'No hay convocatorias este mes.')
          : t('workshops.calendar.empty', 'No hay talleres este mes.'));

  return (
    <section className={`ws-cal ${contests ? 'ws-cal--calls' : ''}`} aria-label={t('workshops.calendar.title', 'Calendario')}>
      <div className="ws-cal__head">
        <button type="button" className="ws-cal__nav" onClick={() => go(shift(shown, -1))} aria-label={t('workshops.calendar.prev', 'Mes anterior')}>
          <ChevronLeft size={18} />
        </button>
        <h3 className="ws-cal__title" aria-live="polite">{title}</h3>
        <button type="button" className="ws-cal__nav" onClick={() => go(shift(shown, 1))} aria-label={t('workshops.calendar.next', 'Mes siguiente')}>
          <ChevronRight size={18} />
        </button>
      </div>
      <p className={`ws-cal__status ${days.length || wholeMonth ? 'is-on' : ''}`} role="status">{status}</p>

      <div className="ws-cal__grid">
        {weekdays.map((d, i) => <span key={i} className="ws-cal__wd" aria-hidden="true">{d}</span>)}
        {grid.map((cell, i) => {
          const col = i % 7;
          const band = hasSignup(cell);
          const cellClass = [
            'ws-cal__cell',
            !cell.inMonth && 'is-out',
            band && 'has-band',
            band && (col === 0 || !hasSignup(grid[i - 1])) && 'band-start',
            band && (col === 6 || !hasSignup(grid[i + 1])) && 'band-end'
          ].filter(Boolean).join(' ');
          const selected = days.includes(cell.day);
          const dayClass = ['ws-cal__day', cell.day === today && 'is-today', selected && 'is-selected'].filter(Boolean).join(' ');
          return (
            <div key={cell.day} className={cellClass}>
              {/* A day picked in another tab stays a button: it shows, and unpicks. */}
              {cell.entries.length > 0 || (selected && cell.inMonth) ? (
                <button
                  type="button"
                  className={dayClass}
                  onClick={() => toggleDay(cell.day)}
                  aria-pressed={selected}
                  aria-label={describe(cell)}
                  title={describe(cell)}
                >
                  <span className="ws-cal__num">{cell.date.getDate()}</span>
                  {cell.entries.length > 0 && <span className="ws-cal__dots" aria-hidden="true">{dotsOf(cell.entries)}</span>}
                </button>
              ) : (
                <span className={dayClass} aria-hidden={!cell.inMonth || undefined}>
                  <span className="ws-cal__num">{cell.date.getDate()}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <ul className="ws-cal__legend">
        {contests ? (
          <>
            <li><span className="ws-cal__swatch" aria-hidden="true" />{t('workshops.calendar.legend.signup', 'Inscripciones abiertas')}</li>
            <li><span className="ws-cal__dot ws-cal__dot--deadline" aria-hidden="true" />{t('workshops.calendar.legend.deadline', 'Último día')}</li>
            <li><span className="ws-cal__dot ws-cal__dot--jury" aria-hidden="true" />{t('workshops.calendar.legend.jury', 'Resultados')}</li>
          </>
        ) : (
          <>
            <li><span className="ws-cal__dot ws-cal__dot--open" aria-hidden="true" />{t('workshops.calendar.legend.open', 'Con plazas')}</li>
            <li><span className="ws-cal__dot ws-cal__dot--full" aria-hidden="true" />{t('workshops.calendar.legend.full', 'Completo')}</li>
            <li><span className="ws-cal__dot ws-cal__dot--past" aria-hidden="true" />{t('workshops.calendar.legend.past', 'Finalizado')}</li>
          </>
        )}
      </ul>

      <div className="ws-cal__actions">
        <button
          type="button"
          className={`ws-cal__btn ${wholeMonth ? 'is-on' : ''}`}
          onClick={toggleMonth}
          aria-pressed={wholeMonth}
          disabled={!monthHasEvents && !wholeMonth}
        >
          {t('workshops.calendar.wholeMonth', 'Todo el mes')}
        </button>
        {shownKey !== today.slice(0, 7) && (
          <button type="button" className="ws-cal__btn" onClick={() => go(monthOf(today))}>
            {t('workshops.calendar.today', 'Hoy')}
          </button>
        )}
        {days.length > 0 && (
          <button type="button" className="ws-cal__btn ws-cal__btn--clear" onClick={() => onChange({ ...filters, days: [] })}>
            <X size={14} aria-hidden="true" />
            {t('workshops.calendar.clearDays', 'Quitar días')}
          </button>
        )}
      </div>
    </section>
  );
}

export default WorkshopCalendar;
