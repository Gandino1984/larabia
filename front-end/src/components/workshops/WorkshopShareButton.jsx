// front-end/src/components/workshops/WorkshopShareButton.jsx
//
// «Recomienda el taller» («Recomienda la convocatoria»): always in sight, for
// everyone — signed out too — on the workshop cards, the spotlight cards and
// the workshop page. It copies the workshop's link (?workshop=<id>, see
// App.jsx); without clipboard access, it shows the link to copy it by hand.
// Clicks never reach what's around it (a card opens the workshop).
import { useTranslation } from 'react-i18next';
import { Share2 } from 'lucide-react';
import { useUI } from '../../app_context/UIContext';
import { isContest } from '../../utils/contests';
import RollText from '../common/RollText';

function WorkshopShareButton({ workshop, className = 'workshop-share-btn', roll = false, size = 16 }) {
  const { t } = useTranslation();
  const { showSuccess } = useUI();
  const contest = isContest(workshop);
  const label = contest
    ? t('contests.recommend', 'Recomienda la convocatoria')
    : t('workshops.recommend', 'Recomienda el taller');

  const handleShare = async (e) => {
    e.stopPropagation();
    const url = `${window.location.origin}/?workshop=${workshop.id_workshop}`;
    try {
      await navigator.clipboard.writeText(url);
      showSuccess(t('hero.linkCopied', '¡Enlace copiado!'));
    } catch {
      // No clipboard access (old browser, permissions): let them copy it.
      window.prompt(contest ? t('contests.shareCopy', 'Copia el enlace de la convocatoria:') : t('workshops.shareCopy', 'Copia el enlace del taller:'), url);
    }
  };

  return (
    <button
      type="button"
      className={className}
      onClick={handleShare}
      title={contest ? t('contests.share', 'Compartir la convocatoria') : t('workshops.share', 'Compartir el taller')}
    >
      <Share2 size={size} aria-hidden="true" />
      {roll ? <RollText text={label} /> : <span>{label}</span>}
    </button>
  );
}

export default WorkshopShareButton;
