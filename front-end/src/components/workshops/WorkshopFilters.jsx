// magazine-front/src/components/workshops/WorkshopFilters.jsx
//
// Filter bar for the workshops page: Buscar · Tallerista · Público (the
// children's workshops) · Plazas · Acceso · Ordenar · Fecha (the «Calendario»
// button: the calendar slides open under the bar — WorkshopCalendar, passed
// as `calendar`) · Vista (grid / carousel, `viewToggle`; not on phones, which
// always get the list) + "Limpiar filtros". In the contests tab (`contests`):
// no Público, Plazas or Acceso (anyone with an account signs up), and
// «Organiza». Same look as the article filters (ArticleFilters.css); folds
// behind "Filtros" on small screens, with «Calendario» beside it. Logic:
// utils/workshopFilters.js.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal, X, Search, CalendarDays, ChevronDown } from 'lucide-react';
import {
  EMPTY_WORKSHOP_FILTERS,
  buildWorkshopFilterOptions,
  countActiveWorkshopFilters
} from '../../utils/workshopFilters';
import '../common/ArticleFilters.css';
import './WorkshopFilters.css';

function WorkshopFilters({ workshops, filters, onChange, contests = false, calendar = null, viewToggle = null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const options = useMemo(() => buildWorkshopFilterOptions(workshops), [workshops]);
  const active = countActiveWorkshopFilters(filters);
  // The calendar's own count (its days, or its whole month); «Filtros», the rest.
  const calendarActive = filters.days?.length || (filters.month ? 1 : 0);
  const barActive = active - (calendarActive ? 1 : 0);
  const set = (key, value) => onChange({ ...filters, [key]: value });

  return (
    <div className={`article-filters article-filters--light workshop-filters ${open ? 'is-open' : ''}`}>
      <div className="workshop-filters__toggles">
        <button type="button" className="article-filters__toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          <SlidersHorizontal size={16} />
          <span>{t('filters.toggle', 'Filtros')}</span>
          {barActive > 0 && <span className="article-filters__badge">{barActive}</span>}
        </button>
        {calendar && (
          <button
            type="button"
            className={`article-filters__toggle workshop-filters__calendar-toggle ${calendarOpen ? 'is-on' : ''}`}
            onClick={() => setCalendarOpen(o => !o)}
            aria-expanded={calendarOpen}
            aria-controls="ws-calendar-panel"
          >
            <CalendarDays size={16} />
            <span>{t('workshops.calendar.title', 'Calendario')}</span>
            {calendarActive > 0 && <span className="article-filters__badge">{calendarActive}</span>}
          </button>
        )}
      </div>

      <div className="article-filters__bar">
        <label className="article-filters__field workshop-filters__search">
          <span>{t('workshops.filters.search', 'Buscar')}</span>
          <span className="workshop-filters__search-box">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => set('q', e.target.value)}
              placeholder={contests
                ? t('contests.searchPlaceholder', 'Título, bases, organización…')
                : t('workshops.filters.searchPlaceholder', 'Título, lugar, tallerista…')}
            />
          </span>
        </label>

        <label className="article-filters__field">
          <span>{contests ? t('contests.organizer', 'Organiza') : t('workshops.filters.instructor', 'Tallerista')}</span>
          <select value={filters.author} onChange={(e) => set('author', e.target.value)}>
            <option value="">{t('filters.allAuthors', 'Todas/os')}</option>
            {options.authors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>

        {!contests && (<>
        <label className="article-filters__field">
          <span>{t('workshops.filters.audience', 'Público')}</span>
          <select value={filters.audience || ''} onChange={(e) => set('audience', e.target.value)}>
            <option value="">{t('workshops.filters.anyAudience', 'Todos')}</option>
            <option value="general">{t('workshops.filters.audienceGeneral', 'Generales')}</option>
            <option value="infantil">{t('workshops.filters.audienceKids', 'Infantiles')}</option>
          </select>
        </label>

        <label className="article-filters__field">
          <span>{t('workshops.filters.spots', 'Plazas')}</span>
          <select value={filters.availability} onChange={(e) => set('availability', e.target.value)}>
            <option value="">{t('workshops.filters.anySpots', 'Todas')}</option>
            <option value="free">{t('workshops.filters.freeSpots', 'Con plazas libres')}</option>
          </select>
        </label>

        <label className="article-filters__field">
          <span>{t('workshops.filters.access', 'Acceso')}</span>
          <select value={filters.access || ''} onChange={(e) => set('access', e.target.value)}>
            <option value="">{t('workshops.filters.anyAccess', 'Todos')}</option>
            <option value="free">{t('workshops.filters.accessFree', 'Gratuitos')}</option>
            <option value="members">{t('workshops.filters.accessMembers', 'Para socios/as')}</option>
          </select>
        </label>
        </>)}

        <label className="article-filters__field">
          <span>{t('filters.sort.label', 'Ordenar')}</span>
          <select value={filters.sort} onChange={(e) => set('sort', e.target.value)}>
            <option value="date">{t('workshops.filters.sortDate', 'Por fecha')}</option>
            <option value="recent">{t('workshops.filters.sortRecent', 'Recién añadidos')}</option>
            <option value="title">{t('filters.sort.title', 'Título A–Z')}</option>
          </select>
        </label>

        {/* The calendar, folded (wide screens: here, with the rest; phones:
            the «Calendario» button beside «Filtros»). */}
        {calendar && (
          <div className="article-filters__field workshop-filters__date">
            <span>{t('workshops.calendar.field', 'Fecha')}</span>
            <button
              type="button"
              className={`workshop-filters__calendar-btn ${calendarOpen ? 'is-on' : ''}`}
              onClick={() => setCalendarOpen(o => !o)}
              aria-expanded={calendarOpen}
              aria-controls="ws-calendar-panel"
            >
              <CalendarDays size={16} aria-hidden="true" />
              <span>{t('workshops.calendar.title', 'Calendario')}</span>
              {calendarActive > 0 && <span className="article-filters__badge">{calendarActive}</span>}
              <ChevronDown size={15} className="workshop-filters__chevron" aria-hidden="true" />
            </button>
          </div>
        )}

        {viewToggle && (
          <div className="article-filters__field article-filters__field--short workshop-filters__view">
            <span>{t('workshops.filters.view', 'Vista')}</span>
            {viewToggle}
          </div>
        )}

        {active > 0 && (
          <button
            type="button"
            className="article-filters__clear"
            onClick={() => onChange({ ...EMPTY_WORKSHOP_FILTERS, sort: filters.sort, when: filters.when })}
          >
            <X size={15} />
            <span>{t('filters.clear', 'Limpiar filtros')}</span>
          </button>
        )}
      </div>

      {/* The calendar slides open under the bar (and folds back). */}
      {calendar && (
        <div
          id="ws-calendar-panel"
          className={`workshop-filters__calendar-panel ${calendarOpen ? 'is-open' : ''}`}
          aria-hidden={!calendarOpen}
          {...(!calendarOpen ? { inert: '' } : {})}
        >
          <div className="workshop-filters__calendar-inner">{calendar}</div>
        </div>
      )}
    </div>
  );
}

export default WorkshopFilters;
