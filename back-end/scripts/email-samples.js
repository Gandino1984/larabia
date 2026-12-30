// back-end/scripts/email-samples.js
//
// Sends an e-mail of the magazine to one address, to see it as people get it.
// Run it where the API runs (it uses its e-mail account):
//
//   docker exec -w /app larabia_back-end node back-end/scripts/email-samples.js <email> [which] [es|en|eu]
//
// which: author (default), artist, gallery, workshop, considered, newsletter,
// contact, all. Nobody is invited and nothing is saved: they're only e-mails
// (the links of an invitation say they aren't valid). The ones about workshop
// bookings: workshop-email-samples.js.
import 'dotenv/config';
import * as mail from '../services/emailService.js';

const [to, which = 'author', langArg = 'es'] = process.argv.slice(2);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to || ''))) {
    console.error('Usage: node back-end/scripts/email-samples.js <email> [author|artist|gallery|workshop|considered|newsletter|contact|all] [es|en|eu]');
    process.exit(1);
}
const lang = ['es', 'en', 'eu'].includes(langArg) ? langArg : 'es';
const name = 'Prueba';
const inTwoWeeks = new Date(Date.now() + 14 * 864e5);

const SAMPLES = {
    author: () => mail.sendAuthorInvitationEmail(to, name, 'German Andino', { lang, token: 'prueba', publication: 'Título de la publicación' }),
    artist: () => mail.sendArtistInvitationEmail(to, name, 'German Andino'),
    gallery: () => mail.sendArtistInvitationEmail(to, name, 'German Andino', { gallery: true }),
    workshop: () => mail.sendWorkshopInvitationEmail({ userEmail: to, userName: name, inviterName: 'German Andino', title: 'Taller de prueba', date: inTwoWeeks, place: 'Uribarri', workshopId: 0, mode: 'free' }),
    considered: () => mail.sendActivityProposalConsideredEmail({ userEmail: to, userName: name, title: 'Propuesta de prueba', kind: 'workshop', lang }),
    newsletter: () => mail.sendNewsletterEmail(to, name, [{ id_article: 0, title_article: 'Artículo de prueba', tags_article: ['barrio', 'memoria'], author_name: 'Autora de prueba', excerpt_article: 'Así se ve la entradilla de un artículo recomendado.' }], 'Un texto de presentación, como el que escribe el equipo.'),
    contact: () => null // to the team's own address: see below
};

for (const kind of which === 'all' ? Object.keys(SAMPLES) : [which]) {
    if (!SAMPLES[kind]) { console.error('Unknown:', kind); process.exit(1); }
    if (kind === 'contact') {
        process.env.CONTACT_EMAIL = to;
        SAMPLES.contact = () => mail.sendContactToDevelopersEmail('Persona de prueba', to, 'Hola:\nEsto es un mensaje de prueba.');
    }
    const result = await SAMPLES[kind]();
    console.log(`${(result?.success ?? result) ? 'sent  ' : 'FAILED'} ${kind}`);
}
process.exit(0);
