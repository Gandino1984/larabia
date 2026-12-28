// front-end/src/components/workshops/MyWorkshops.jsx
//
// «Mis talleres y convocatorias»: the ones you run, inside the workshops'
// editor (WorkshopEditor.jsx, view 'mine'). The same list as «Mis
// publicaciones» (admin/MyPublications.jsx, and its styles), made of
// Administración's pieces: what was being edited first, then one line per
// workshop — opening it goes on editing it, and deleting it is behind «Más
// opciones».
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ExternalLink, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { localDate, serverDate } from '../../utils/locale';
import { isContest, reviewStateOf, signupRange } from '../../utils/contests';
import { isPastWorkshop, workshopDate } from '../../utils/workshopFilters';
import { isFreeWorkshop } from './WorkshopAccessTag';
import { Empty, Filters, Head, Thumb, adminImageUrl, foldText } from '../admin/permissions/AdminKit';
import '../admin/permissions/AdminCine.css';
import '../admin/MyPublications.css';

// With only a few, searching is in the way.
const FEW = 5;
/** How the list is being looked at. The editor keeps it, so it's still there
 *  after opening a workshop and coming back. */
export const SEE_COMING = { when: 'upcoming', text: '' };

/** `workshops`: the ones this person runs. `current`: what's open in the
 *  editor ({ title }) or null. `loaded`: the list has been asked for (an
 *  empty one is really empty). `everyone`: a super admin's, all of them. */
function MyWorkshops({
  workshops, loaded, current, everyone, canCreate, seeing, onSee,
  onContinue, onNew, onEdit, onView, onDelete
}) {
  const { t } = useTranslation();
  const { when, text } = seeing;
  const [moreId, setMoreId] = useState(null);

  // It comes in place of the editor's step: reading goes on from its title.
  useEffect(() => { document.getElementById('adm-title')?.focus({ preventScroll: true }); }, []);

  // What's coming first, by date; finished as on the page (a workshop's day /
  // a call's last day is over), the latest first.
  const lists = useMemo(() => {
    const words = foldText(text).split(/\s+/).filter(Boolean);
    const found = workshops.filter((w) => {
      const where = foldText([w.title_workshop, w.location_workshop, ...(w.authors || []).map((a) => a.name_user)].join(' '));
      return words.every((word) => where.includes(word));
    });
    const at = (w) => workshopDate(w)?.getTime() ?? null;
    const upcoming = found.filter((w) => !isPastWorkshop(w)).sort((a, b) => (at(a) ?? Infinity) - (at(b) ?? Infinity));
    const past = found.filter((w) => isPastWorkshop(w)).sort((a, b) => at(b) - at(a));
    return { upcoming, past, all: [...upcoming, ...past] };
  }, [workshops, text]);
  const shown = lists[when];

  const kindOf = (w) => {
    if (isContest(w)) return w.with_prizes_workshop ? t('contests.kindPrizes', 'Convocatoria con premios') : t('contests.kind', 'Convocatoria');
    return w.audience_workshop === 'infantil' ? t('workshops.form.audienceKids', 'Taller infantil') : t('workshops.form.audienceGeneral', 'Taller');
  };
  // What it is, who can come and who runs it.
  const over = (w) => [
    kindOf(w),
    !isContest(w) && (isFreeWorkshop(w) ? t('workshops.access.free', 'Gratis') : t('workshops.access.members', 'Gratis para socios/as')),
    (w.authors || []).map((a) => a.name_user).join(', ')
  ].filter(Boolean).join(' · ');
  // When, where, and how many people.
  const facts = (w) => {
    if (isContest(w)) {
      return [
        t('contests.signups', { ...signupRange(w.registration_start_workshop, w.registration_end_workshop), defaultValue: 'Inscripciones: del {{from}} al {{to}}' }),
        t('contests.signedUp', { count: w.reservation_count || 0 })
      ];
    }
    const day = serverDate(w.date_workshop);
    return [
      day
        ? localDate(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : t('admin.workshops.noDate', 'Sin fecha'),
      w.location_workshop,
      w.capacity_workshop != null
        ? t('workshops.editor.mine.spots', { taken: w.reservation_count || 0, total: w.capacity_workshop, defaultValue: '{{taken}}/{{total}} plazas' })
        : t('workshops.editor.mine.signedUp', { count: w.reservation_count || 0 })
    ].filter(Boolean);
  };
  const state = (w) => {
    const review = reviewStateOf(w);
    if (review === 'rejected') return <span className="pub-state pub-state--back">{t('contests.review.rejected', 'Devuelto')}</span>;
    if (review !== 'approved') return <span className="pub-state">{t('contests.review.pending', 'En revisión')}</span>;
    return isPastWorkshop(w)
      ? <span className="pub-state">{t('workshops.status.past', 'Finalizado')}</span>
      : <span className="pub-state pub-state--on">{t('editor.status.published', 'Publicado')}</span>;
  };

  const line = (w, i) => {
    const more = moreId === w.id_workshop;
    const view = isContest(w) ? t('contests.editor.view', 'Ver la convocatoria') : t('workshops.editor.view', 'Ver el taller');
    return (
      <li key={w.id_workshop} className="adm-row adm-in" style={{ '--i': Math.min(i, 7) + 3 }}>
        <Thumb src={adminImageUrl(w.cover_image_workshop)} of={w.title_workshop} />
        <span className="adm-item__text">
          <span className="adm-item__over">{over(w)}</span>
          <button type="button" className="adm-item__title adm-row__open" onClick={() => onEdit(w)} title={t('common.buttons.edit', 'Editar')}>
            {w.title_workshop}
          </button>
          <span className="adm-item__over pub-states">
            {state(w)}
            {facts(w).map((fact) => <span key={fact}>{fact}</span>)}
          </span>
        </span>
        <span className="adm-row__actions">
          <button type="button" className="adm-btn adm-btn--line" onClick={() => onEdit(w)}>{t('common.buttons.edit', 'Editar')}</button>
          <button type="button" className="adm-btn" onClick={() => onView(w)} title={view}>
            <ExternalLink size={16} aria-hidden="true" /> {t('editor.mine.view', 'Ver')}
          </button>
          <button
            type="button"
            className={`adm-icon ${more ? 'is-on' : ''}`}
            onClick={() => setMoreId(more ? null : w.id_workshop)}
            aria-expanded={more}
            aria-label={t('editor.mine.more', { title: w.title_workshop, defaultValue: 'Más opciones de «{{title}}»' })}
            title={t('editor.mine.moreShort', 'Más opciones')}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        </span>
        {reviewStateOf(w) === 'rejected' && w.rejection_reason_workshop && (
          <p className="pub-reason"><strong>{t('editor.mine.reason', 'Qué hay que corregir:')}</strong> {w.rejection_reason_workshop}</p>
        )}
        {more && (
          <div className="pub-more">
            <button type="button" className="adm-btn adm-btn--danger" onClick={() => onDelete(w)}>
              <Trash2 size={16} aria-hidden="true" /> {t('common.buttons.delete', 'Eliminar')}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <main className="adm pub-mine" aria-labelledby="adm-title">
      <Head title={t('workshops.editor.mine.button', 'Mis talleres y convocatorias')}>
        {canCreate && (
          <button type="button" className="adm-btn adm-btn--main" onClick={onNew}>
            <Plus size={16} aria-hidden="true" /> {t('workshops.editor.mine.new', 'Nuevo taller o convocatoria')}
          </button>
        )}
      </Head>

      <p className="adm-note adm-in" style={{ '--i': 1 }}>
        {everyone
          ? t('workshops.editor.mine.subtitleAll', 'Como super admin, ves los de todo el equipo.')
          : t('workshops.editor.mine.subtitle', 'Los que impartes, organizas o has creado.')}
      </p>

      {current && (
        <button type="button" className="pub-now adm-in" style={{ '--i': 1 }} onClick={onContinue}>
          <span className="adm-item__text">
            <span className="adm-item__over">{t('workshops.editor.mine.editing', 'Estabas editando')}</span>
            <span className="pub-now__title">{current.title || t('gallery.untitled', 'Sin título')}</span>
          </span>
          <span className="pub-now__go">{t('editor.mine.continue', 'Seguir')} <ArrowRight size={22} aria-hidden="true" /></span>
        </button>
      )}

      {workshops.length === 0 ? (
        <Empty>
          {!loaded ? `${t('common.states.loading', 'Cargando')}…` : (
            <>
              {t('workshops.editor.mine.empty', 'Todavía no tienes talleres ni convocatorias.')}
              {canCreate && ` ${t('workshops.editor.mine.emptyHint', 'Empieza con «Nuevo taller o convocatoria».')}`}
            </>
          )}
        </Empty>
      ) : (
        <>
          <Filters
            label={t('admin.page.filter', 'Filtrar')}
            value={when}
            onChange={(key) => onSee({ ...seeing, when: key })}
            options={[
              { key: 'upcoming', label: t('workshops.editor.mine.upcoming', 'Próximos'), count: lists.upcoming.length },
              { key: 'past', label: t('workshops.editor.mine.past', 'Pasados'), count: lists.past.length },
              { key: 'all', label: t('workshops.editor.mine.all', 'Todos'), count: lists.all.length }
            ]}
          />
          {workshops.length > FEW && (
            <div className="pub-find adm-in" style={{ '--i': 2 }}>
              <label className="adm-search">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  className="adm-input"
                  value={text}
                  onChange={(e) => onSee({ ...seeing, text: e.target.value })}
                  placeholder={t('header.search.placeholder', 'Buscar...')}
                  aria-label={t('workshops.editor.mine.search', 'Buscar por título, lugar o tallerista')}
                />
              </label>
            </div>
          )}
          {shown.length > 0 ? (
            <ul className="adm-list" key={when}>{shown.map(line)}</ul>
          ) : (
            <Empty>
              {text.trim() ? t('workshops.editor.mine.noMatch', 'Nada coincide con lo que buscas.')
                : when === 'upcoming' ? t('admin.workshops.noComing', 'No hay nada próximo.')
                : t('admin.workshops.noPast', 'Todavía no ha terminado ninguno.')}
            </Empty>
          )}
        </>
      )}
    </main>
  );
}

export default MyWorkshops;
