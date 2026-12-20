// back-end/scripts/workshop-email-samples.js
//
// Sends one of each e-mail about a workshop booking (services/emailService.js
// › sendWorkshopPlaceEmail) to one address, to see them as people get them.
// Run it where the API runs (it uses its e-mail account):
//
//   docker exec -w /app larabia_back-end node back-end/scripts/workshop-email-samples.js <email> [es|en|eu] [workshop id]
//
// The titles say «prueba N» (see the list below); the workshop id, if given,
// is where the «Ver el taller» buttons lead. Nothing is booked, paid or
// refunded: they're only e-mails.
import 'dotenv/config';
import { sendWorkshopPlaceEmail } from '../services/emailService.js';
import user_model from '../models/user_model.js';

const [to, langArg = 'es', idArg] = process.argv.slice(2);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to || ''))) {
    console.error('Usage: node back-end/scripts/workshop-email-samples.js <email> [es|en|eu] [workshop id]');
    process.exit(1);
}
const lang = ['es', 'en', 'eu'].includes(langArg) ? langArg : 'es';
const workshopId = Number(idArg) > 0 ? Number(idArg) : null;

// A workshop in two weeks at 17:00 (Madrid), moved a week and a half hour later.
const start = new Date(Date.now() + 14 * 864e5);
start.setUTCHours(16, 0, 0, 0);
const moved = new Date(start.getTime() + 7 * 864e5 + 30 * 60000);

const person = await user_model.findOne({ where: { email_user: to }, attributes: ['name_user'] }).catch(() => null);
const base = { userEmail: to, userName: person?.name_user || 'Prueba', amountCents: 1200, currency: 'eur', lang, workshopId };

const SAMPLES = [
    ['cancelled', 'La Rabia cancela el taller — plaza pagada: devolución', { date: start }],
    ['cancelled_booking', 'La Rabia cancela el taller — reserva sin pago (socia/o, gratuito)', { date: start }],
    ['date', 'Cambio de fecha — plaza pagada: mantenerla o cancelar con devolución', { oldDate: start, newDate: moved }],
    ['date_booking', 'Cambio de fecha — reserva sin pago', { oldDate: start, newDate: moved }],
    ['refunded', 'Cancela su plaza pagada tras el cambio de fecha: devolución', {}],
    ['removed', 'La organización quita o bloquea a alguien que pagó: devolución', {}],
    ['released', 'Libera su plaza pagada (no puede venir): sin devolución', { date: start }],
    ['gone', 'Paga un taller que se acaba de cancelar: devolución', {}]
];

let n = 0;
for (const [kind, what, extra] of SAMPLES) {
    n++;
    const ok = await sendWorkshopPlaceEmail({ ...base, ...extra, kind, title: `Taller de fanzine (prueba ${n})` });
    console.log(`${ok ? 'sent  ' : 'FAILED'} ${n}. ${kind} — ${what}`);
}
process.exit(0);
