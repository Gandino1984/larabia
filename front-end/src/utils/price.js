// front-end/src/utils/price.js
//
// Workshop prices: a workshop for socios/as has a price for anyone who isn't
// one (`price_workshop`, euros), paid online when booking.
import i18n from '../i18n/config';

/** The price for non-members of a workshop for socios/as (0: none / free / a convocatoria). */
export const workshopPrice = (w) => (
  w && !(w.free_workshop === true || w.free_workshop === 1) && w.kind_workshop !== 'contest'
    ? Number(w.price_workshop) || 0
    : 0
);

/** «15 €», «12,50 €» (Basque: as Spanish); en: «€15», «€12.50». */
export const formatPrice = (value) => {
  const n = Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return '';
  const lang = String(i18n.language || 'es').slice(0, 2);
  return new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(n);
};
