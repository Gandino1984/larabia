// magazine-front/src/components/workshops/WorkshopOptions.jsx
//
// The ⋯ options of a workshop, like the articles': share for everyone (a
// ?workshop=<id> link, see App.jsx); edit (the workshop editor, like an
// article's creator) and delete for its managers (canManageWorkshop). Used on
// the workshop cards and the workshop page.
// Clicks never reach what's around it (the card opens the workshop).
import { useTranslation } from 'react-i18next';
import { Share2, Edit, Trash2 } from 'lucide-react';
import { useAuth } from '../../app_context/AuthContext';
import { useUI } from '../../app_context/UIContext';
import { useWorkshop } from '../../app_context/WorkshopContext';
import { canManageWorkshop } from '../../app_context/useWorkshopAccess';
import OptionsReveal from '../magazine/OptionsReveal';
import { isContest } from '../../utils/contests';

function WorkshopOptions({ workshop, align = 'start', className = '', onDeleted }) {
  const { t } = useTranslation();
  const { currentUser, isSuperAdmin, canCreateContent } = useAuth();
  const { showSuccess, showWorkshopDetail, navigateToWorkshopEditor } = useUI();
  const { deleteWorkshop } = useWorkshop();

  const canManage = canManageWorkshop(workshop, currentUser, { isSuperAdmin, canCreateContent });
  const contest = isContest(workshop);

  const handleShare = async () => {
    const url = `${window.location.origin}/?workshop=${workshop.id_workshop}`;
    try {
      await navigator.clipboard.writeText(url);
      showSuccess(t('hero.linkCopied', '¡Enlace copiado!'));
    } catch {
      // No clipboard access (old browser, permissions): let them copy it.
      window.prompt(contest ? t('contests.shareCopy', 'Copia el enlace de la convocatoria:') : t('workshops.shareCopy', 'Copia el enlace del taller:'), url);
    }
  };

  const handleDelete = async () => {
    if (!confirm(contest
      ? t('contests.confirmDelete', '¿Eliminar esta convocatoria? Se borrarán también sus inscripciones y sus votos. Esta acción no se puede deshacer.')
      : t('workshops.confirmDelete', '¿Eliminar este taller? Se borrarán también sus reservas. Si aún no ha empezado, avisamos por correo a las personas apuntadas y devolvemos el dinero de las plazas pagadas. Esta acción no se puede deshacer.'))) return;
    const res = await deleteWorkshop(workshop.id_workshop);
    if (!res?.error) onDeleted?.();
  };

  const actions = [
    {
      key: 'share',
      onClick: handleShare,
      title: contest ? t('contests.share', 'Compartir la convocatoria') : t('workshops.share', 'Compartir el taller'),
      label: t('engagement.label.share', 'Compartir'),
      icon: <Share2 size={18} />,
    },
  ];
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

  return (
    <div className="workshop-options" onClick={(e) => e.stopPropagation()}>
      <OptionsReveal actions={actions} align={align} className={className} />
    </div>
  );
}

export default WorkshopOptions;
