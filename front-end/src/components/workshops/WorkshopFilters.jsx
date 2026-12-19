// magazine-front/src/components/workshops/WorkshopFilters.jsx
//
// The workshops page's filters, all in one dropdown menu with the look of
// the header's «Más» (dark, items with a line on the left, spring
// animation): a «Filtros» button (with how many are set) opens it under
// itself. Inside: the search box; Tallerista / Organiza, Público (the
// children's workshops), Plazas, Acceso, Ordenar and Calendario as
// accordions (one open at a time; the calendar — WorkshopCalendar, passed as
// `calendar` — opens inside); Vista (grid / carousel, `viewToggle`; not on
// phones, which always get the list); the finished ones (a switch, when the
// tab has some); then «Mis talleres y convocatorias» (`onMine`, whoever
// manages one) and «Limpiar filtros». In the contests tab (`contests`): no
// Público, Plazas or Acceso (anyone with an account signs up), and
// «Organiza». A click outside or Escape closes it. Logic:
// utils/workshopFilters.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal, X, Search, CalendarDays, ChevronDown, Check, History, LayoutGrid } from 'lucide-react';
import SpringDropdown from '../layout/SpringDropdown';
import {
  EMPTY_WORKSHOP_FILTERS,
  buildWorkshopFilterOptions,
  countActiveWorkshopFilters
} from '../../utils/workshopFilters';
import './WorkshopFilters.css';

/** An accordion of the menu: its name and current value; open, its options
 *  (or whatever it holds — the calendar). */
function FilterGroup({ id, label, value, icon: Icon, open, onToggle, children }) {
  return (
    <div className={`ws-filters__group ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="ws-filters__item ws-filters__group-btn"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`ws-filters-${id}`}
      >
        {Icon && <Icon size={16} aria-hidden="true" />}
        <span className="ws-filters__label">{label}</span>
        {value && <span className="ws-filters__value">{value}</span>}
        <ChevronDown size={15} className="ws-filters__chevron" aria-hidden="true" />
      </button>
      <div className="ws-filters__fold" id={`ws-filters-${id}`} {...(!open ? { inert: '' } : {})}>
        <div className="ws-filters__fold-inner">{children}</div>
      </div>
    </div>
  );
}

function WorkshopFilters({
  workshops, filters, onChange, contests = false, calendar = null, viewToggle = null,
  pastCount = 0, onMine = null
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(null);
  const ref = useRef(null);
  const options = useMemo(() => buildWorkshopFilterOptions(workshops), [workshops]);
  // What's set here (a contest has no audience, places or access).
  const active = countActiveWorkshopFilters(contests ? { ...filters, audience: '', availability: '', access: '' } : filters);
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const toggleGroup = (id) => setGroup((g) => (g === id ? null : id));

  // A click (or tap) outside, or Escape, closes it.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // The dropdowns: [key, label, [[value, text]…]].
  const selects = [
    ['author', contests ? t('contests.organizer', 'Organiza') : t('workshops.filters.instructor', 'Tallerista'),
      [['', t('filters.allAuthors', 'Todas/os')], ...options.authors]],
    ...(!contests ? [
      ['audience', t('workshops.filters.audience', 'Público'), [
        ['', t('workshops.filters.anyAudience', 'Todos')],
        ['general', t('workshops.filters.audienceGeneral', 'Generales')],
        ['infantil', t('workshops.filters.audienceKids', 'Infantiles')]
      ]],
      ['availability', t('workshops.filters.spots', 'Plazas'), [
        ['', t('workshops.filters.anySpots', 'Todas')],
        ['free', t('workshops.filters.freeSpots', 'Con plazas libres')]
      ]],
      ['access', t('workshops.filters.access', 'Acceso'), [
        ['', t('workshops.filters.anyAccess', 'Todos')],
        ['free', t('workshops.filters.accessFree', 'Gratuitos')],
        ['members', t('workshops.filters.accessMembers', 'Para socios/as')]
      ]]
    ] : []),
    ['sort', t('filters.sort.label', 'Ordenar'), [
      ['date', t('workshops.filters.sortDate', 'Por fecha')],
      ['recent', t('workshops.filters.sortRecent', 'Recién añadidos')],
      ['title', t('filters.sort.title', 'Título A–Z')]
    ]]
  ];

  const days = filters.days?.length || 0;
  const calendarValue = days
    ? t('workshops.calendar.picked', { count: days, defaultValue: '{{count}} días elegidos' })
    : filters.month ? t('workshops.calendar.wholeMonth', 'Todo el mes') : '';
  const showPast = filters.when !== 'upcoming';

  return (
    <div className={`ws-filters ${open ? 'is-open' : ''}`} ref={ref}>
      <button
        type="button"
        className="ws-filters__btn"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="ws-filters-menu"
      >
        <SlidersHorizontal size={17} aria-hidden="true" />
        <span>{t('filters.toggle', 'Filtros')}</span>
        {active > 0 && <span className="ws-filters__badge">{active}</span>}
        <ChevronDown size={16} className="ws-filters__chevron" aria-hidden="true" />
      </button>

      <SpringDropdown open={open} className="ws-filters__menu" id="ws-filters-menu">
        <label className="ws-filters__search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={filters.q}
            onChange={(e) => set('q', e.target.value)}
            aria-label={t('workshops.filters.search', 'Buscar')}
            placeholder={contests
              ? t('contests.searchPlaceholder', 'Título, bases, organización…')
              : t('workshops.filters.searchPlaceholder', 'Título, lugar, tallerista…')}
          />
        </label>

        {selects.map(([key, label, opts]) => {
          const current = opts.find(([v]) => v === (filters[key] || '')) || opts[0];
          return (
            <FilterGroup
              key={key}
              id={key}
              label={label}
              value={current?.[1]}
              open={group === key}
              onToggle={() => toggleGroup(key)}
            >
              <div className="ws-filters__options" role="radiogroup" aria-label={label}>
                {opts.map(([v, text]) => {
                  const on = v === (filters[key] || '');
                  return (
                    <button
                      key={v || 'all'}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`ws-filters__item ws-filters__option ${on ? 'is-on' : ''}`}
                      onClick={() => { set(key, v); setGroup(null); }}
                    >
                      <span>{text}</span>
                      {on && <Check size={15} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </FilterGroup>
          );
        })}

        {calendar && (
          <FilterGroup
            id="calendar"
            label={t('workshops.calendar.title', 'Calendario')}
            value={calendarValue}
            icon={CalendarDays}
            open={group === 'calendar'}
            onToggle={() => toggleGroup('calendar')}
          >
            <div className="ws-filters__calendar">{calendar}</div>
          </FilterGroup>
        )}

        {viewToggle && (
          <div className="ws-filters__row ws-filters__view">
            <LayoutGrid size={16} aria-hidden="true" />
            <span className="ws-filters__label">{t('workshops.filters.view', 'Vista')}</span>
            {viewToggle}
          </div>
        )}

        {/* The finished ones (shown by default, after the upcoming ones). */}
        {pastCount > 0 && (
          <div className="ws-filters__row">
            <History size={16} aria-hidden="true" />
            <span className="ws-filters__label" id="ws-filters-past">
              {contests
                ? t('contests.filters.finished', { count: pastCount, defaultValue: 'Convocatorias finalizadas ({{count}})' })
                : t('workshops.filters.finished', { count: pastCount, defaultValue: 'Talleres finalizados ({{count}})' })}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={showPast}
              aria-labelledby="ws-filters-past"
              className={`ws-filters__switch ${showPast ? 'is-on' : ''}`}
              onClick={() => set('when', showPast ? 'upcoming' : 'all')}
            >
              <span className="ws-filters__knob" />
            </button>
          </div>
        )}

        {(onMine || active > 0) && (
          <div className="ws-filters__actions">
            {onMine && (
              <button type="button" className="ws-filters__item ws-filters__action" onClick={() => { setOpen(false); onMine(); }}>
                <CalendarDays size={16} aria-hidden="true" />
                <span>{t('workshops.editor.mine.button', 'Mis talleres y convocatorias')}</span>
              </button>
            )}
            {active > 0 && (
              <button
                type="button"
                className="ws-filters__item ws-filters__action"
                onClick={() => onChange({ ...EMPTY_WORKSHOP_FILTERS, sort: filters.sort, when: filters.when })}
              >
                <X size={16} aria-hidden="true" />
                <span>{t('filters.clear', 'Limpiar filtros')}</span>
              </button>
            )}
          </div>
        )}
      </SpringDropdown>
    </div>
  );
}

export default WorkshopFilters;
