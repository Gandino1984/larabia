// front-end/src/utils/workshopSpotlight.js
//
// What the workshops page promotes in its spotlight (WorkshopSpotlight):
// the next workshop on the calendar and the next convocatoria. Pure functions.
import { serverDate } from './locale';
import { isContest, contestPhase, reviewStateOf, todayDay, dayOf } from './contests';
import { isPastWorkshop } from './workshopFilters';
import { daysBetween } from './workshopCalendar';

/** The next workshop: dated, not finished, the soonest still to start (if
 *  every one left starts today and has started, the soonest of those). */
export function nextWorkshop(list, now = new Date()) {
  const dated = list
    // Published only (a manager's list also brings the ones in review).
    .filter((w) => !isContest(w) && reviewStateOf(w) === 'approved' && w.date_workshop && !isPastWorkshop(w, now))
    .map((w) => ({ w, time: serverDate(w.date_workshop)?.getTime() }))
    .filter((x) => x.time != null)
    .sort((a, b) => a.time - b.time);
  return (dated.find((x) => x.time >= now.getTime()) || dated[0])?.w || null;
}

const byDay = (field) => (a, b) => (dayOf(a[field]) || '9999').localeCompare(dayOf(b[field]) || '9999');

/** The next convocatoria: published and open — the one whose sign-ups close
 *  first; else the one that opens first. null when none is open or coming. */
export function nextCall(list, today = todayDay()) {
  const calls = list.filter((w) => isContest(w) && reviewStateOf(w) === 'approved' && !isPastWorkshop(w));
  const open = calls.filter((w) => contestPhase(w, today) === 'open').sort(byDay('registration_end_workshop'));
  if (open.length) return open[0];
  return calls.filter((w) => contestPhase(w, today) === 'soon').sort(byDay('registration_start_workshop'))[0] || null;
}

/** The spotlight's cards, in order: [next workshop, next convocatoria]
 *  (the ones there are). */
export const spotlightItems = (list) => [nextWorkshop(list), nextCall(list)].filter(Boolean);

/** Days from today to a day ('YYYY-MM-DD'), in the magazine's time zone. */
export const daysUntil = (day, today = todayDay()) => (day ? daysBetween(today, day) : null);
