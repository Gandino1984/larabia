// front-end/src/utils/workshopCalendar.js
//
// The days of the workshops page's calendar (WorkshopCalendar, in its
// filters). A workshop is on its day. A convocatoria (kind 'contest') is on
// every day its sign-ups are open, from the first to the last, and on the
// day of its results (the jury's). Days are 'YYYY-MM-DD' strings: a
// workshop's date comes from the API in UTC (serverDate) and is shown in the
// reader's time; a convocatoria's are plain days already. Pure functions.
import { serverDate } from './locale';
import { isContest, dayOf } from './contests';

const pad = (n) => String(n).padStart(2, '0');

/** A Date as its local day, 'YYYY-MM-DD'. */
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'YYYY-MM-DD' → a local Date (midnight). */
export const dayToDate = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const utcOf = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Whole days from one day to another ('YYYY-MM-DD'; negative if earlier). */
export const daysBetween = (from, to) => Math.round((utcOf(to) - utcOf(from)) / 86400000);

/** A workshop's day ('YYYY-MM-DD' in the reader's time), or null when it has no date. */
export const workshopDay = (w) => {
  const d = w?.date_workshop ? serverDate(w.date_workshop) : null;
  return d ? dayKey(d) : null;
};

/** A convocatoria's days: { start, end, jury } (each 'YYYY-MM-DD' or null). */
export const callDays = (w) => ({
  start: dayOf(w?.registration_start_workshop),
  end: dayOf(w?.registration_end_workshop),
  jury: dayOf(w?.resolution_date_workshop)
});

/**
 * What a workshop or convocatoria has on `day`: null, or a list of
 * 'workshop' | 'signup' (its sign-ups are open) | 'deadline' (their last day)
 * | 'jury' (results).
 */
export function eventsOn(w, day) {
  if (!isContest(w)) return workshopDay(w) === day ? ['workshop'] : null;
  const { start, end, jury } = callDays(w);
  const out = [];
  if (start && end && day >= start && day <= end) out.push('signup');
  if (day === end) out.push('deadline');
  if (day === jury) out.push('jury');
  return out.length ? out : null;
}

/** On one of the chosen days. */
export const isOnDays = (w, days) => days.some((day) => eventsOn(w, day));

/** On some day of the month ('YYYY-MM'): a workshop that day; a convocatoria
 *  whose sign-ups overlap it, or whose results are that month. */
export function isInMonth(w, month) {
  if (!isContest(w)) return workshopDay(w)?.slice(0, 7) === month;
  const { start, end, jury } = callDays(w);
  if (jury?.slice(0, 7) === month) return true;
  // 'YYYY-MM-31' sorts after every day of the month, whatever its length.
  if (start && end) return start <= `${month}-31` && end >= `${month}-01`;
  return [start, end].some((d) => d?.slice(0, 7) === month);
}

/** The first day, from `today` on, with something on it (to open the
 *  calendar on its month), or null. */
export function firstDayFrom(items, today) {
  let best = null;
  const consider = (d) => { if (d && d >= today && (!best || d < best)) best = d; };
  for (const w of items) {
    if (!isContest(w)) { consider(workshopDay(w)); continue; }
    const { start, end, jury } = callDays(w);
    if (start && end && start <= today && today <= end) consider(today);
    [start, end, jury].forEach(consider);
  }
  return best;
}

/** The 42 days (six weeks, Monday first) a month's page shows:
 *  [{ day, date, inMonth }]. `month`: 0–11. */
export function monthGrid(year, month) {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(year, month, 1 - offset + i);
    return { day: dayKey(date), date, inMonth: date.getMonth() === month };
  });
}
