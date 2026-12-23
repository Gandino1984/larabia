// magazine-front/src/components/workshops/WorkshopAccessTag.jsx
//
// Who can book a workshop: «Gratis» (anyone signed in) or «Gratis para
// socios/as» (`free_workshop`, set in the workshop editor; the words are the
// association's, 2026-12-23). On the cards, the workshop
// page, «Mis talleres» and Admin › Talleres.
import { useTranslation } from 'react-i18next';
import { Gift, Lock, Ticket } from 'lucide-react';
import { workshopPrice, formatPrice } from '../../utils/price';
import { useSubscription } from '../../app_context/SubscriptionContext';
import './WorkshopAccessTag.css';

export const isFreeWorkshop = (w) => w?.free_workshop === true || w?.free_workshop === 1;

function WorkshopAccessTag({ workshop }) {
  const { t } = useTranslation();
  const free = isFreeWorkshop(workshop);
  return (
    <span className={`workshop-access workshop-access--${free ? 'free' : 'members'}`}>
      {free ? <Gift size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
      {free ? t('workshops.access.free', 'Gratis') : t('workshops.access.members', 'Gratis para socios/as')}
    </span>
  );
}

export default WorkshopAccessTag;

/** A workshop for socios/as: what someone who isn't one pays («15 € sin ser
 *  socio/a»). Nothing when it has no price (or is free) — nor while online
 *  payments aren't open to this reader (a price they couldn't pay). */
export function WorkshopPriceTag({ workshop }) {
  const { t } = useTranslation();
  const subscription = useSubscription();
  const price = workshopPrice(workshop);
  if (!price || !(subscription?.enabled && subscription?.canJoin)) return null;
  return (
    <span className="workshop-access workshop-access--price">
      <Ticket size={13} aria-hidden="true" />
      {t('workshops.price.tag', { price: formatPrice(price), defaultValue: '{{price}} sin ser socio/a' })}
    </span>
  );
}
