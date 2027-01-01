// front-end/src/legal/legalEntity.js
//
// Who is behind the site: the data the legal pages show (Aviso legal,
// Privacidad, Condiciones de la cuota, Condiciones de los talleres —
// legalTexts.js, LegalPage.jsx).
// Change it here and only here. The CIF is provisional: update it when the
// definitive one arrives.
//
// Until `address`, `email` and `legalEmail` are filled in, LEGAL_READY is false and the
// links to the legal pages (footer, «Hazte socio/a», sign-in) stay hidden;
// the pages themselves still open from their links (?legal=aviso|privacidad|cuota|talleres).
export const LEGAL_ENTITY = {
  name: 'Asociación Cultural La Rabia',
  nif: 'G32541559',
  nifProvisional: true,
  // Domicilio social (street, number, postcode, town): written the same way in
  // the three languages (user, 2026-12-22).
  address: 'Matiko 17, 48007 Bilbao (Bizkaia)',
  // The magazine's address for readers and members: questions about the fee or
  // a workshop place, refunds. The same account its e-mails go out from
  // (deploy/set-email.sh).
  email: 'larabiamag.info@gmail.com',
  // The association's address for legal matters: the legal notice and
  // everything about personal data (privacy policy).
  legalEmail: 'larabia.aso@gmail.com',
  // e.g. «Registro General de Asociaciones del País Vasco, n.º AS/B/…» (optional).
  registry: '',
  site: 'larabiamag.com',
  // The membership levels' monthly fees, as written in the conditions (back-end
  // utils/membershipTiers.js: 3 €, 5 €, 10 € — 2, 5 or every workshop a month).
  fee: { es: '3 €, 5 € o 10 €', en: '€3, €5 or €10', eu: '3 €, 5 € edo 10 €' },
  // Where the server runs (privacy policy).
  hosting: 'OVHcloud',
  // Last change to the legal texts (shown on the pages).
  updated: '2027-01-01'
};

export const LEGAL_DOCS = ['aviso', 'privacidad', 'cuota', 'talleres'];

export const LEGAL_READY = !!(LEGAL_ENTITY.address && LEGAL_ENTITY.email && LEGAL_ENTITY.legalEmail);
