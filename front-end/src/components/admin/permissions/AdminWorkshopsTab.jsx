// Admin → Talleres: the list of workshops and contests. Creating and editing happen in the
// workshop editor (WorkshopEditor, like the publications creator); closing it
// comes back here. What's coming first, by date; the finished ones apart.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Plus } from 'lucide-react';
import { useWorkshop } from '../../../app_context/WorkshopContext';
import { useUI } from '../../../app_context/UIContext';
import { localDate } from '../../../utils/locale';
import { isFreeWorkshop } from '../../workshops/WorkshopAccessTag';
import { isContest, reviewStateOf, signupRange } from '../../../utils/contests';
import { isPastWorkshop, workshopDate } from '../../../utils/workshopFilters';
import { Head, Filters, Thumb, Empty, adminImageUrl } from './AdminKit';

function AdminWorkshopsTab() {
  const { t } = useTranslation();
  const { workshops, fetchWorkshops, deleteWorkshop } = useWorkshop();
  const { navigateToWorkshopEditor } = useUI();

  useEffect(() => { fetchWorkshops(); }, [fetchWorkshops]);

  const handleDelete = async (w) => {
    if (!confirm(isContest(w)
      ? t('contests.confirmDelete', '¿Eliminar esta convocatoria? Se borrarán también sus inscripciones y sus votos. Esta acción no se puede deshacer.')
      : t('admin.workshops.confirmDelete', '¿Eliminar este taller? Se borrarán también sus reservas. Si aún no ha empezado, avisamos por correo a las personas apuntadas y devolvemos el dinero de las plazas pagadas. Esta acción no se puede deshacer.'))) return;
    await deleteWorkshop(w.id_workshop);
  };

  const [when, setWhen] = useState('coming');
  const { coming, past } = useMemo(() => {
    const at = (w) => workshopDate(w)?.getTime?.() ?? Infinity;
    return {
      coming: workshops.filter((w) => !isPastWorkshop(w)).sort((a, b) => at(a) - at(b)),
      past: workshops.filter((w) => isPastWorkshop(w)).sort((a, b) => at(b) - at(a))
    };
  }, [workshops]);
  const shown = when === 'coming' ? coming : past;

  const kindOf = (w) => {
    if (isContest(w)) return w.with_prizes_workshop ? t('contests.kindPrizes', 'Convocatoria con premios') : t('contests.kind', 'Convocatoria');
    return w.audience_workshop === 'infantil' ? t('workshops.form.audienceKids', 'Taller infantil') : t('workshops.form.audienceGeneral', 'Taller');
  };
  // What it is and who can come.
  const over = (w) => [
    kindOf(w),
    !isContest(w) && (isFreeWorkshop(w) ? t('workshops.access.free', 'Gratis') : t('workshops.access.members', 'Gratis para socios/as'))
  ].filter(Boolean).join(' · ');
  // When, and how many people.
  const facts = (w) => (isContest(w)
    ? [
      t('contests.signups', { ...signupRange(w.registration_start_workshop, w.registration_end_workshop), defaultValue: 'Inscripciones: del {{from}} al {{to}}' }),
      t('contests.signedUp', { count: w.reservation_count || 0 })
    ]
    : [
      w.date_workshop ? localDate(w.date_workshop) : t('admin.workshops.noDate', 'Sin fecha'),
      w.capacity_workshop != null
        ? t('workshops.editor.mine.spots', { taken: w.reservation_count || 0, total: w.capacity_workshop, defaultValue: '{{taken}}/{{total}} plazas' })
        : t('workshops.editor.mine.signedUp', { count: w.reservation_count || 0 })
    ]).join(' · ');
  const review = (w) => ({
    rejected: t('contests.review.rejected', 'Devuelto'),
    approved: null
  }[reviewStateOf(w)] ?? (reviewStateOf(w) === 'approved' ? null : t('contests.review.pending', 'En revisión')));

  return (
    <section className="adm-section">
      <Head title={t('admin.workshops.title', 'Talleres y convocatorias')}>
        <button type="button" className="adm-btn adm-btn--main" onClick={() => navigateToWorkshopEditor(null, 'admin')}>
          <Plus size={16} aria-hidden="true" /> {t('admin.workshops.create', 'Crear taller')}
        </button>
        <button type="button" className="adm-btn adm-btn--line" onClick={() => navigateToWorkshopEditor(null, 'admin', 'contest')}>
          <Plus size={16} aria-hidden="true" /> {t('contests.create', 'Crear convocatoria')}
        </button>
      </Head>
      {workshops.length === 0 ? (
        <Empty>{t('admin.workshops.empty', 'Todavía no hay talleres ni convocatorias.')}</Empty>
      ) : (
        <>
          <Filters
            label={t('admin.page.filter', 'Filtrar')}
            value={when}
            onChange={setWhen}
            options={[
              { key: 'coming', label: t('admin.workshops.coming', 'Próximos'), count: coming.length },
              { key: 'past', label: t('admin.workshops.past', 'Finalizados'), count: past.length }
            ]}
          />
          {shown.length === 0 ? (
            <Empty>{when === 'coming' ? t('admin.workshops.noComing', 'No hay nada próximo.') : t('admin.workshops.noPast', 'Todavía no ha terminado ninguno.')}</Empty>
          ) : (
            <ul className="adm-list" key={when}>
              {shown.map((w, i) => (
                <li key={w.id_workshop} className="adm-row adm-row--link adm-in" style={{ '--i': Math.min(i, 7) + 2 }}>
                  <Thumb src={adminImageUrl(w.cover_image_workshop)} of={w.title_workshop} />
                  <span className="adm-item__text">
                    <span className="adm-item__over">{over(w)}{review(w) && <strong> · {review(w)}</strong>}</span>
                    <button type="button" className="adm-item__title adm-row__open" onClick={() => navigateToWorkshopEditor(w, 'admin')} title={t('common.buttons.edit', 'Editar')}>{w.title_workshop}</button>
                    <span className="adm-item__over">{facts(w)}</span>
                  </span>
                  <span className="adm-row__actions">
                    <button type="button" className="adm-btn adm-btn--line" onClick={() => navigateToWorkshopEditor(w, 'admin')}>{t('common.buttons.edit', 'Editar')}</button>
                    <button type="button" className="adm-icon" onClick={() => handleDelete(w)} aria-label={t('common.buttons.delete', 'Eliminar')} title={t('common.buttons.delete', 'Eliminar')}><Trash2 size={18} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export default AdminWorkshopsTab;
