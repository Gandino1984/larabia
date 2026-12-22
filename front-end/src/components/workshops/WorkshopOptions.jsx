// magazine-front/src/components/workshops/WorkshopOptions.jsx
//
// A workshop's actions, like an article's: «Recomienda el taller» always in
// sight for everyone (WorkshopShareButton: copies a ?workshop=<id> link, see
// App.jsx); then the ⋯ options of its managers (canManageWorkshop): edit (the
// workshop editor, like an article's creator) and delete. Used on the
// workshop cards and the workshop page.
// Clicks never reach what's around it (the card opens the workshop).
import { useTranslation } from 'react-i18next';
import { Edit, Trash2 } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import { canManageWorkshop } from '../../app_context/useWorkshopAccess';
import OptionsReveal from '../magazine/OptionsReveal';
import WorkshopShareButton from './WorkshopShareButton';
import { isContest } from '../../utils/contests';

function WorkshopOptions({ workshop, align = 'start', className = '', shareClassName, onDeleted }) {
  const { t } = useTranslation();
  const { currentUser, isSuperAdmin, canCreateContent } = useAuth();
  const { showWorkshopDetail, navigateToWorkshopEditor } = useUI();
  const { deleteWorkshop } = useWorkshop();

  const canManage = canManageWorkshop(workshop, currentUser, { isSuperAdmin, canCreateContent });
  const contest = isContest(workshop);

  const handleDelete = async () => {
    if (!confirm(contest
      ? t('contests.confirmDelete', '¿Eliminar esta convocatoria? Se borrarán también sus inscripciones y sus votos. Esta acción no se puede deshacer.')
      : t('workshops.confirmDelete', '¿Eliminar este taller? Se borrarán también sus reservas. Si aún no ha empezado, avisamos por correo a las personas apuntadas y devolvemos el dinero de las plazas pagadas. Esta acción no se puede deshacer.'))) return;
    const res = await deleteWorkshop(workshop.id_workshop);
    if (!res?.error) onDeleted?.();
  };

  const actions = [];
  if (canManage) {
    actions.push(
      {
        key: 'edit',
        onClick: () => navigateToWorkshopEditor(workshop, showWorkshopDetail ? 'workshopDetail' : 'talleres'),
        title: contest ? t('contests.edit', 'Editar convocatoria') : t('workshops.edit', 'Editar taller'),
        label: t('engagement.label.edit', 'Editar'),
        icon: <Edit size={18} />,
      },
      {
        key: 'delete',
        className: 'engagement-btn--danger',
        onClick: handleDelete,
        title: contest ? t('contests.delete', 'Eliminar convocatoria') : t('workshops.delete', 'Eliminar taller'),
        label: t('engagement.label.delete', 'Eliminar'),
        icon: <Trash2 size={18} />,
      },
    );
  }

  const share = <WorkshopShareButton workshop={workshop} {...(shareClassName ? { className: shareClassName } : {})} />;

  return (
    // The ⋯ keeps room for what it reveals (Workshops.css), so it never
    // covers the buttons beside it: after «Recomienda» it opens rightward;
    // at the end of a row (align="end", the workshop page) it goes before
    // «Recomienda» and opens leftward.
    <div className="workshop-options" onClick={(e) => e.stopPropagation()}>
      {align !== 'end' && share}
      <OptionsReveal actions={actions} align={align} className={className} />
      {align === 'end' && share}
    </div>
  );
}

export default WorkshopOptions;
