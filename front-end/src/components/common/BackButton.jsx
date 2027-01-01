// front-end/src/components/common/BackButton.jsx
//
// «Volver», the same everywhere: a round arrow — in the top bar, on an
// article's cover — and, in a page's text (`label`), the page it leads to
// beside it. It does what the browser's «back» does (UIContext goBack).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { useUI } from '../../app_context/UIContext';
import { entryNow, hasPageBehind, pageAbove } from '../../utils/viewMemory';
import { backLabel } from '../../utils/pageNames';
import './BackButton.css';

/** Where «Volver» leads: «Volver a Artículos», «Volver a «Marea baja»»… */
export function useBackLabel() {
  const { t } = useTranslation();
  const { place } = useUI();
  const [to, setTo] = useState('');
  // Once the page is in the history (useViewMemory).
  useEffect(() => {
    setTo(backLabel(hasPageBehind() ? entryNow().from : { view: pageAbove(place) }, t));
  });
  return to || t('common.buttons.back', 'Volver');
}

/** `dark`: over something dark. `className`: where it goes. */
function BackButton({ label = false, dark = false, className = '', size = 20 }) {
  const { goBack } = useUI();
  const to = useBackLabel();
  return (
    <button
      type="button"
      className={`back-button ${dark ? 'back-button--dark' : ''} ${className}`}
      onClick={(e) => { e.stopPropagation(); goBack(); }}
      title={to}
      aria-label={to}
    >
      <span className="back-button__arrow"><ArrowLeft size={size} aria-hidden="true" /></span>
      {label && <span className="back-button__text">{to}</span>}
    </button>
  );
}

export default BackButton;
