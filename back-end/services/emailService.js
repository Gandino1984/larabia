import nodemailer from 'nodemailer';
import crypto from 'crypto';
import dotenv from 'dotenv';
import config from '../config/environment.js';
import magazine_metadata_model from '../models/magazine_metadata_model.js';
import { about, box, buttons, emailLogo, esc, line, p, page, subtitle, title as heading } from './emailLayout.js';

// Every e-mail the magazine sends. How they look — the logo at the top, never
// the magazine's name written instead — is in emailLayout.js; all of them go
// out through deliver().

// What labels an article in an e-mail: its category (unless «general») and its
// tags — or the magazine's name.
const emailLabels = (article, BRAND) => {
  const category = article.category_article && article.category_article !== 'general'
    ? [article.category_article === 'terrenito en pluton' ? 'Espacio abierto' : article.category_article]
    : [];
  const tags = Array.isArray(article.tags_article) ? article.tags_article : [];
  return [...new Set([...category, ...tags])].map(esc).join(' · ') || esc(BRAND);
};

dotenv.config();

/**
 * Resolve the current magazine identity for email rendering.
 * Reads the singleton row each send; harmless cost given email volume.
 * Falls back to defaults if the row (or the whole table) isn't present —
 * lets the email subsystem keep working before migration 003 lands.
 */
async function getBrand() {
    try {
        const row = await magazine_metadata_model.findByPk(1);
        if (row) {
            return {
                name: row.name || 'La Rabia',
                slogan: row.slogan || '',
                description: row.description || '',
                logo_dark: row.logo_dark || '/logoLaRabiaBlack.png',
                logo_light: row.logo_light || '/LogoLaRabiaWhite.png'
            };
        }
    } catch (err) {
        console.warn('[emailService] magazine_metadata lookup failed; using defaults:', err.message);
    }
    return {
        name: 'La Rabia',
        slogan: '',
        description: '',
        logo_dark: '/logoLaRabiaBlack.png',
        logo_light: '/LogoLaRabiaWhite.png'
    };
}

const createTransporter = () => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.error('ERROR: Email credentials are missing!');
  }
  const port = parseInt(process.env.EMAIL_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port,
    // 465: TLS from the start; 587: STARTTLS, required — never fall back to
    // sending the password in the clear. The server's certificate is checked
    // (security review, 2026-12-20: it wasn't — rejectUnauthorized: false —
    // so anyone in between could pose as Gmail and read the password).
    secure: port === 465,
    requireTLS: port !== 465,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
};

/**
 * Sends one e-mail in the magazine's layout; `content` is its HTML
 * (emailLayout.js), `text` the plain version (an HTML-only e-mail is likelier
 * to end up in spam). Replies go to `replyTo` — the magazine, unless told
 * otherwise. false: it couldn't go out, or the server refused the address.
 */
const deliver = async ({ kind, to, subject, content, text, lang = 'es', foot = '', replyTo = null, extra = {} }) => {
  const brand = await getBrand();
  const logo = await emailLogo(brand.logo_light);
  const info = await createTransporter().sendMail({
    from: `"${brand.name}" <${process.env.EMAIL_USER}>`,
    to,
    replyTo: replyTo || process.env.CONTACT_EMAIL || process.env.EMAIL_USER,
    subject,
    text,
    html: page({ lang, brand, magazineUrl: config.urls.frontend, size: logo, content, foot }),
    ...(logo.attachment ? { attachments: [logo.attachment] } : {}),
    ...extra
  });
  if (info?.rejected?.length) {
    console.error(`${kind} email rejected by the server:`, info.response);
    return false;
  }
  console.log(`${kind} email sent:`, info?.messageId, info?.response);
  return true;
};

export const generateVerificationToken = () => crypto.randomBytes(32).toString('hex');

// ─── Accounts made with an e-mail and a password (closed: 410 google_only) ──

const longLink = (url) => `<p style="margin: 0 0 16px; padding: 10px; background-color: #f4f4f4; font-family: Helvetica, Arial, sans-serif; font-size: 13px; word-break: break-all;">${esc(url)}</p>`;

export const sendVerificationEmail = async (userEmail, userName, verificationToken) => {
  try {
    const { name: BRAND } = await getBrand();
    const verificationUrl = `${config.urls.frontend}/verify-email?token=${verificationToken}&email=${encodeURIComponent(userEmail)}`;
    const success = await deliver({
      kind: 'Verification', to: userEmail, subject: `Verifica tu correo electrónico — ${BRAND}`,
      content: heading(`Hola, ${userName}:`)
        + p(`Gracias por registrarte en ${BRAND}. Para completar tu registro, verifica tu dirección de correo electrónico:`)
        + buttons([{ label: 'Verificar mi correo', url: verificationUrl }])
        + p('O copia este enlace en tu navegador:') + longLink(verificationUrl)
        + p('Este enlace expirará en 24 horas. Si no solicitaste esta cuenta, puedes ignorar este correo.', { small: true }),
      text: `Hola, ${userName}:\n\nGracias por registrarte en ${BRAND}.\n\nPara verificar tu correo:\n${verificationUrl}\n\nEste enlace expirará en 24 horas.\n\nEl equipo de ${BRAND}`
    });
    return { success };
  } catch (error) {
    console.error('Error sending verification email:', error);
    return { success: false, error: error.message };
  }
};

export const sendWelcomeEmail = async (userEmail, userName) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const lead = `Tu cuenta ha sido verificada. Ya formas parte de la comunidad de ${BRAND}.`;
    const more = 'Puedes leer artículos, seguir a autoras y autores, y recibir nuestras recomendaciones.';
    await deliver({
      kind: 'Welcome', to: userEmail, subject: `Te damos la bienvenida a ${BRAND}`,
      content: heading(`Hola, ${userName}:`) + p(lead) + p(more) + buttons([{ label: 'Ir a la revista', url: magazineUrl }]),
      text: `Hola, ${userName}:\n\n${lead}\n\n${more}\n\n${BRAND}: ${magazineUrl}`
    });
  } catch (error) {
    console.error('Error sending welcome email:', error);
  }
};

export const sendPasswordResetEmail = async (userEmail, userName, resetToken) => {
  try {
    const { name: BRAND } = await getBrand();
    const resetUrl = `${config.urls.frontend}/reset-password?token=${resetToken}&email=${encodeURIComponent(userEmail)}`;
    const success = await deliver({
      kind: 'Password reset', to: userEmail, subject: `Restablece tu contraseña — ${BRAND}`,
      content: heading(`Hola, ${userName}:`)
        + p(`Hemos recibido una solicitud para restablecer la contraseña de tu cuenta en ${BRAND}.`)
        + buttons([{ label: 'Restablecer contraseña', url: resetUrl }])
        + p('O copia este enlace en tu navegador:') + longLink(resetUrl)
        + p('Este enlace expirará en 1 hora. Si no lo has pedido tú, puedes ignorar este correo: tu contraseña no cambia.', { small: true }),
      text: `Hola, ${userName}:\n\nPara restablecer tu contraseña en ${BRAND}:\n${resetUrl}\n\nEste enlace expirará en 1 hora. Si no lo has pedido tú, ignora este correo.\n\nEl equipo de ${BRAND}`
    });
    return { success };
  } catch (error) {
    console.error('Error sending password reset email:', error);
    return { success: false, error: error.message };
  }
};

// ─── Invitations ────────────────────────────────────────────────────────

const EMAIL_MARK = '\u0000';
const LANG_NAMES = { es: 'Castellano', en: 'English', eu: 'Euskara' };

/**
 * The body of an invitation, in Spanish and English — or in `langs`. `copy`:
 * { es, en, eu } × { hello, paragraphs, after }; EMAIL in a paragraph is
 * replaced by the address (bold in the HTML). `actions` (lang) → [{ label,
 * url, quiet }], under each language's text; without them, a button to `url`.
 * `introduce`: it's for somebody who may not know the magazine — what it is,
 * after the first paragraph, and at the end how to support it by becoming a
 * member (`free`: saying that what they're invited to doesn't need it).
 * Returns { content, text }.
 */
const GO = { es: 'Ir a la revista', en: 'Go to the magazine', eu: 'Joan aldizkarira' };
const OFFER = { es: 'Cómo responder', en: 'How to answer', eu: 'Nola erantzun' };
const invitationBody = ({ copy, userEmail, BRAND, url, langs = ['es', 'en'], actions = (lang) => [{ label: GO[lang], url }], introduce = false, free = false }) => {
  const rich = (t, options = {}) => p(esc(t).replace(EMAIL_MARK, `<strong>${esc(userEmail)}</strong>`), { ...options, html: true });
  const plain = (t) => t.replace(EMAIL_MARK, userEmail);
  const joinUrl = `${config.urls.frontend}/?join=1`;
  const section = (lang) => {
    const { hello, paragraphs: [first, ...rest], after = [] } = copy[lang];
    const what = introduce ? about(lang, BRAND) : null;
    const acts = actions(lang);
    const offer = copy[lang].offer || OFFER[lang];
    const support = what && [what.support.text, ...(free ? [what.support.optional] : [])];
    return {
      html: heading(hello) + rich(first)
        + (what ? subtitle(what.title) + what.paragraphs.map((t) => p(t)).join('') + subtitle(offer) : '')
        + rest.map((t) => rich(t)).join('')
        + buttons(acts)
        + after.map((t) => rich(t, { small: true })).join('')
        + (what ? line() + subtitle(what.support.title) + support.map((t) => p(t)).join('') + buttons([{ label: what.support.button, url: `${joinUrl}&lang=${lang}`, quiet: true }]) : ''),
      text: [
        hello, '', plain(first), '',
        ...(what ? [what.title.toUpperCase(), '', ...what.paragraphs.flatMap((t) => [t, '']), offer.toUpperCase(), ''] : []),
        ...rest.flatMap((t) => [plain(t), '']),
        ...acts.flatMap((a) => [`${a.label}: ${a.url}`, '']),
        ...after.flatMap((t) => [plain(t), '']),
        ...(what ? [what.support.title.toUpperCase(), '', ...support.flatMap((t) => [t, '']), `${what.support.button}: ${joinUrl}&lang=${lang}`, ''] : [])
      ]
    };
  };
  const parts = langs.map((lang) => ({ lang, ...section(lang) }));
  return {
    content: parts.map(({ lang, html }, i) => `${i ? line() + p(LANG_NAMES[lang], { small: true }) : ''}<div lang="${lang}">${html}</div>`).join(''),
    text: [...parts.flatMap(({ text }, i) => [...(i ? ['———', ''] : []), ...text]), `${BRAND}: ${url}`].join('\n')
  };
};

// The invitation to be an author of the magazine (author_invitation_controller),
// in their language — or in Spanish and English when it isn't known. They
// answer from here: `token` signs its two links, which open the page where
// they say yes or no without an account (InvitationAnswer.jsx).
//   alreadyTeam  a super admin already made them editor: they just come in
//                (or say no all the same);
//   publication  the title of what they're being asked to sign, if any.
// Returns whether the email went out (the author is created either way).
export const sendAuthorInvitationEmail = async (userEmail, userName, inviterName, { alreadyTeam = false, lang = null, token, publication = '' } = {}) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const EMAIL = EMAIL_MARK;
    const by = inviterName;
    const copy = {
      es: {
        subject: by ? `${by} te invita a participar en ${BRAND}` : `Te invitamos a participar en ${BRAND}`,
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `${by ? `${by} te invita` : 'Te invitamos'} a participar como autora o autor en ${BRAND}.${publication ? ` Tu nombre saldría en «${publication}».` : ''}`,
          ...(alreadyTeam
            ? [`Ya puedes entrar con Google usando este correo (${EMAIL}), editar tu perfil y publicar.`]
            : [
              'Si aceptas, tu nombre saldrá en lo que firmes, y podrás tener tu perfil y publicar en la revista.',
              `Si más adelante quieres entrar en la revista, hazlo con Google y este correo (${EMAIL}). Para responder no te hace falta ninguna cuenta.`
            ]),
          'Si prefieres no participar, quitaremos tu nombre y no volveremos a usarlo.'
        ],
        offer: 'Qué te proponemos',
        after: ['Mientras no respondas, puede que tu nombre salga ya en lo que hayáis preparado. Si no esperabas este correo, pulsa «No quiero participar» o respóndenos.'],
        yes: 'Quiero participar', no: 'No quiero participar', enter: `Entrar en ${BRAND}`
      },
      en: {
        subject: by ? `${by} invites you to take part in ${BRAND}` : `We invite you to take part in ${BRAND}`,
        hello: `Hi, ${userName},`,
        paragraphs: [
          `${by ? `${by} invites you` : 'We invite you'} to take part as an author in ${BRAND}.${publication ? ` Your name would appear on “${publication}”.` : ''}`,
          ...(alreadyTeam
            ? [`You can already sign in with Google using this email (${EMAIL}), edit your profile and publish.`]
            : [
              'If you accept, your name will appear on what you sign, and you can have your own profile and publish in the magazine.',
              `If you later want to sign in to the magazine, do it with Google and this email (${EMAIL}). You don’t need any account to answer.`
            ]),
          'If you would rather not take part, we will take your name off and won’t use it again.'
        ],
        offer: 'What we’re offering you',
        after: ['Until you answer, your name may already appear on what you have prepared together. If you weren’t expecting this email, press “I don’t want to take part” or reply to us.'],
        yes: 'I want to take part', no: 'I don’t want to take part', enter: `Go to ${BRAND}`
      },
      eu: {
        subject: by ? `${by}(e)k ${BRAND} aldizkarian parte hartzera gonbidatzen zaitu` : `${BRAND} aldizkarian parte hartzera gonbidatzen zaitugu`,
        hello: `Kaixo, ${userName}:`,
        paragraphs: [
          `${by ? `${by}(e)k gonbidatzen zaitu` : 'Gonbidatzen zaitugu'} egile gisa parte hartzera ${BRAND} aldizkarian.${publication ? ` Zure izena «${publication}» argitalpenean agertuko litzateke.` : ''}`,
          ...(alreadyTeam
            ? [`Dagoeneko sar zaitezke Googlerekin helbide honekin (${EMAIL}), zure profila editatu eta argitaratzeko.`]
            : [
              'Onartzen baduzu, zure izena agertuko da sinatzen duzunean, eta zure profila izan eta aldizkarian argitaratu ahal izango duzu.',
              `Aurrerago aldizkarian sartu nahi baduzu, egin Googlerekin eta helbide honekin (${EMAIL}). Erantzuteko ez duzu konturik behar.`
            ]),
          'Parte hartu nahi ez baduzu, zure izena kenduko dugu, eta ez dugu berriro erabiliko.'
        ],
        offer: 'Zer proposatzen dizugun',
        after: ['Erantzuten ez duzun bitartean, baliteke zure izena dagoeneko agertzea elkarrekin prestatu duzuenean. Mezu honen zain ez bazeunden, sakatu «Ez dut parte hartu nahi» edo erantzun iezaguzu.'],
        yes: 'Parte hartu nahi dut', no: 'Ez dut parte hartu nahi', enter: `Sartu ${BRAND}(e)n`
      }
    };
    const langs = copy[lang] ? [lang] : ['es', 'en'];
    const answer = (l, a) => `${magazineUrl}/?author_invitation=${encodeURIComponent(token)}&answer=${a}&lang=${l}`;
    const { content, text } = invitationBody({
      copy, userEmail, BRAND, url: magazineUrl, langs, introduce: true, free: true,
      actions: (l) => [
        alreadyTeam ? { label: copy[l].enter, url: magazineUrl } : { label: copy[l].yes, url: answer(l, 'yes') },
        { label: copy[l].no, url: answer(l, 'no'), quiet: true }
      ]
    });
    return await deliver({
      kind: 'Author invitation', to: userEmail, lang: langs[0], content, text,
      subject: langs.map((l) => copy[l].subject).join(' · ')
    });
  } catch (error) {
    console.error('Error sending author invitation email:', error);
    return false;
  }
};

// Visual artist invitation for the Galería (gallery_api_controller), in
// Spanish and English.
// gallery: a super admin has prepared a gallery for them (theirs once they accept).
export const sendArtistInvitationEmail = async (userEmail, userName, inviterName, { gallery = false } = {}) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const EMAIL = EMAIL_MARK;
    const copy = gallery ? {
      es: {
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `${inviterName ? `${inviterName} te ha preparado` : 'Te hemos preparado'} una galería en ${BRAND}, para que expongas tu obra como artista visual.`,
          `Para aceptarla, inicia sesión en la revista con Google usando este email (${EMAIL}). Al aceptarla pasarás a gestionarla tú: su título, su texto y sus obras (hasta cinco, con hasta diez ilustraciones cada una).`,
          'No se verá en la revista hasta que la aceptes. Si prefieres no participar, podrás decirlo al iniciar sesión, y la borraremos.'
        ]
      },
      en: {
        hello: `Hi, ${userName},`,
        paragraphs: [
          `${inviterName ? `${inviterName} has prepared` : 'We have prepared'} a gallery for you in ${BRAND}, to show your work as a visual artist.`,
          `To accept it, sign in to the magazine with Google using this email (${EMAIL}). Once you accept it, you will manage it yourself: its title, its text and its works (up to five, each with up to ten illustrations).`,
          'It will not be shown in the magazine until you accept it. If you would rather not take part, you can say so when you sign in, and we will delete it.'
        ]
      }
    } : {
      es: {
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `${inviterName ? `${inviterName} te ha invitado` : 'Te hemos invitado'} a exponer tu obra en la Galería de ${BRAND}, como artista visual.`,
          `Para aceptarlo, inicia sesión en la revista con Google usando este email (${EMAIL}). Al aceptar podrás montar tu exposición: un título, un texto breve y hasta cinco obras, con hasta diez ilustraciones cada una.`,
          'Si prefieres no participar, también podrás decirlo al iniciar sesión.'
        ]
      },
      en: {
        hello: `Hi, ${userName},`,
        paragraphs: [
          `${inviterName ? `${inviterName} has invited you` : 'We have invited you'} to show your work in the ${BRAND} Gallery, as a visual artist.`,
          `To accept, sign in to the magazine with Google using this email (${EMAIL}). Once you accept, you will be able to set up your exhibition: a title, a short text and up to five works, each with up to ten illustrations.`,
          'If you would rather not take part, you can also say so when you sign in.'
        ]
      }
    };
    const { content, text } = invitationBody({ copy, userEmail, BRAND, url: magazineUrl, introduce: true });
    return await deliver({
      kind: 'Artist invitation', to: userEmail, content, text,
      subject: gallery
        ? `${BRAND} te ha preparado una galería · ${BRAND} has prepared a gallery for you`
        : `${BRAND} te invita a exponer en su Galería · ${BRAND} invites you to show your work in its Gallery`
    });
  } catch (error) {
    console.error('Error sending artist invitation email:', error);
    return false;
  }
};

// A super admin invites someone who isn't a socio/a (or has no account yet)
// to a workshop for socios/as (2026-12-25): the invitation is the way in —
// they sign in with Google with this email, become a socio/a and accept it
// on the workshop's page; their place is held until they answer. Spanish and
// English. Returns whether it went out.
export const sendWorkshopInvitationEmail = async ({ userEmail, userName, inviterName, title, date = null, place = null, workshopId, hasAccount = false, mode = 'join', price = 0 }) => {
  // mode (magazine_workshop_api_controller.js emailInvitee): 'free' — a free
  // workshop, sign in and accept; 'member' — a socio/a, accept; 'pay' — not
  // one: pay the place or become a socio/a; 'join' — not one, the place
  // can't be paid: become a socio/a.
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const EMAIL = EMAIL_MARK;
    const when = (d, locale) => {
      if (!d) return '';
      const x = d instanceof Date ? d : new Date(String(d).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(d)) ? '' : 'Z'));
      return Number.isNaN(x.getTime()) ? '' : x.toLocaleString(locale, { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    };
    const details = (locale) => [when(date, locale), place].filter(Boolean).join(' · ');
    const money = (locale) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: Number(price) % 1 ? 2 : 0 }).format(Number(price) || 0);
    const es = {
      signIn: hasAccount
        ? `entra en la revista con tu cuenta (${EMAIL})`
        : `entra en la revista con Google usando este email (${EMAIL}) — así se crea tu cuenta —`,
      steps: {
        free: 'acepta la invitación en la página del taller. Es gratuito: no tienes que pagar nada.',
        member: 'acepta la invitación en la página del taller: como socia o socio, reservas tu plaza sin pagarla.',
        pay: `en la página del taller, paga tu plaza (${money('es-ES')}) o hazte socia o socio de ${BRAND} y acéptala sin pagarla.`,
        join: `hazte socia o socio de ${BRAND} y acepta la invitación en la página del taller.`
      }
    };
    const en = {
      signIn: hasAccount
        ? `sign in to the magazine with your account (${EMAIL})`
        : `sign in to the magazine with Google using this email (${EMAIL}) — that creates your account —`,
      steps: {
        free: 'accept the invitation on the workshop\'s page. It\'s free: there\'s nothing to pay.',
        member: 'accept the invitation on the workshop\'s page: as a member, you book your place without paying it.',
        pay: `on the workshop's page, pay your place (${money('en-GB')}) or become a member of ${BRAND} and accept it without paying.`,
        join: `become a member of ${BRAND} and accept the invitation on the workshop's page.`
      }
    };
    const step = (c) => c.steps[mode] || c.steps.join;
    const copy = {
      es: {
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `${inviterName || 'La Rabia'} te invita al taller «${title}» de ${BRAND}${details('es-ES') ? ` (${details('es-ES')})` : ''}. Tu plaza está guardada hasta que respondas.`,
          ...(mode === 'pay' || mode === 'join' ? [`Las plazas de este taller son para socias y socios de ${BRAND}.`] : []),
          `Para aceptarla: 1) ${es.signIn}; 2) ${step(es)}`,
          'Si no puedes venir, también puedes rechazarla allí: la plaza quedará libre para otra persona.'
        ]
      },
      en: {
        hello: `Hi, ${userName},`,
        paragraphs: [
          `${inviterName || 'La Rabia'} invites you to the workshop «${title}» of ${BRAND}${details('en-GB') ? ` (${details('en-GB')})` : ''}. Your place is held until you answer.`,
          ...(mode === 'pay' || mode === 'join' ? [`The places in this workshop are for members of ${BRAND}.`] : []),
          `To accept it: 1) ${en.signIn}; 2) ${step(en)}`,
          'If you can’t come, you can also decline it there: the place will be free for someone else.'
        ]
      }
    };
    // Someone without an account may not know the magazine.
    const { content, text } = invitationBody({ copy, userEmail, BRAND, url: `${magazineUrl}/?workshop=${workshopId}`, introduce: !hasAccount });
    return await deliver({
      kind: 'Workshop invitation', to: userEmail, content, text,
      subject: `Te invitan a un taller de ${BRAND} · You're invited to a ${BRAND} workshop`
    });
  } catch (error) {
    console.error('Error sending workshop invitation email:', error);
    return false;
  }
};

// ─── To the team ────────────────────────────────────────────────────────

const lines = (text) => esc(text).replace(/\n/g, '<br>');

export const sendContactToDevelopersEmail = async (senderName, senderEmail, message, subject = 'Nuevo mensaje de contacto') => {
  try {
    const { name: BRAND } = await getBrand();
    const success = await deliver({
      kind: 'Contact', to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER, replyTo: senderEmail, subject,
      content: heading('Nuevo mensaje de contacto')
        + p(`Has recibido un mensaje a través de ${BRAND}.`)
        + p(`<strong>De:</strong> ${esc(senderName)}<br><strong>Correo:</strong> ${esc(senderEmail)}`, { html: true })
        + box(lines(message)),
      text: `De: ${senderName}\nEmail: ${senderEmail}\n\n${message}`
    });
    return { success };
  } catch (error) {
    console.error('Error sending contact email:', error);
    return { success: false, error: error.message };
  }
};

// «Espacio abierto»: someone sent a literary proposal. Goes to the magazine
// (CONTACT_EMAIL), replying goes to the sender. The file isn't attached: the
// team downloads it from Administración › Propuestas. Returns whether it went out.
export const sendOpenSpaceProposalEmail = async ({ senderName, senderEmail, title, kindLabel, summary, text, fileName }) => {
  try {
    const magazineUrl = config.urls.frontend;
    const excerpt = text ? (text.length > 1500 ? `${text.slice(0, 1500)}…` : text) : '';
    return await deliver({
      kind: 'Open space proposal', to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER, replyTo: senderEmail,
      subject: `Espacio abierto: «${title}», de ${senderName}`,
      content: heading('Espacio abierto: una propuesta nueva')
        + p(`<strong>De:</strong> ${esc(senderName)} (${esc(senderEmail)})<br><strong>Título:</strong> ${esc(title)}<br><strong>Tipo:</strong> ${esc(kindLabel)}${fileName ? `<br><strong>Archivo:</strong> ${esc(fileName)}` : ''}`, { html: true })
        + box(`<strong>Explicación:</strong><br><br>${lines(summary)}`)
        + (excerpt ? p(`<strong>Texto:</strong><br><br>${lines(excerpt)}`, { html: true }) : '')
        + p(`Léela entera${fileName ? ' y descarga el archivo' : ''} en Administración › Propuestas.`)
        + buttons([{ label: 'Ir a la revista', url: magazineUrl }]),
      text: `De: ${senderName} (${senderEmail})\nTítulo: ${title}\nTipo: ${kindLabel}${fileName ? `\nArchivo: ${fileName}` : ''}\n\nExplicación:\n${summary}${excerpt ? `\n\nTexto:\n${excerpt}` : ''}\n\nLéela en Administración › Propuestas: ${magazineUrl}`
    });
  } catch (error) {
    console.error('Error sending open space proposal email:', error);
    return false;
  }
};

// «Propón una actividad»: a new proposal, for the team (Spanish, like the
// other notices to the team). Replies go to whoever proposed it.
export const sendActivityProposalEmail = async ({ senderName, senderEmail, kindLabel, title, description, details }) => {
  try {
    const magazineUrl = config.urls.frontend;
    return await deliver({
      kind: 'Activity proposal', to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER, replyTo: senderEmail,
      subject: `Propuesta de ${kindLabel.toLowerCase()}: «${title}», de ${senderName}`,
      content: heading('Propón una actividad: una propuesta nueva')
        + p(`<strong>De:</strong> ${esc(senderName)} (${esc(senderEmail)})<br><strong>Tipo:</strong> ${esc(kindLabel)}<br><strong>Título:</strong> ${esc(title)}`, { html: true })
        + box(lines(description))
        + (details ? p(`<strong>Detalles:</strong><br>${lines(details)}`, { html: true }) : '')
        + p('Apruébala o descártala en Distrito 02 › Propón una actividad (o en Administración › Propuestas). Al aprobarla, le escribimos para decirle que la estamos considerando.')
        + buttons([{ label: 'Ir a la revista', url: magazineUrl }]),
      text: `De: ${senderName} (${senderEmail})\nTipo: ${kindLabel}\nTítulo: ${title}\n\n${description}${details ? `\n\nDetalles:\n${details}` : ''}\n\nApruébala o descártala en Distrito 02 › Propón una actividad: ${magazineUrl}`
    });
  } catch (error) {
    console.error('Error sending activity proposal email:', error);
    return false;
  }
};

// ─── Answers and bookings, in the person's language ─────────────────────

// «Propón una actividad»: the team approved the proposal — we've received it
// and we're considering it. In the language the person wrote from (es | en |
// eu). False if it couldn't go out.
export const sendActivityProposalConsideredEmail = async ({ userEmail, userName, title, kind, lang = 'es' }) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const KIND = {
      es: { workshop: 'tu propuesta de taller', call: 'tu propuesta de convocatoria' },
      en: { workshop: 'your workshop proposal', call: 'your open call proposal' },
      eu: { workshop: 'zure tailer-proposamena', call: 'zure deialdi-proposamena' }
    };
    const COPY = {
      es: {
        subject: `Hemos recibido tu propuesta «${title}»`,
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `Hemos recibido ${KIND.es[kind] || 'tu propuesta'}, «${title}», y la estamos considerando.`,
          `Gracias por pensar en ${BRAND}. Nos pondremos en contacto contigo para hablar de ella.`
        ],
        button: `Ir a ${BRAND}`
      },
      en: {
        subject: `We've received your proposal “${title}”`,
        hello: `Hi, ${userName},`,
        paragraphs: [
          `We've received ${KIND.en[kind] || 'your proposal'}, “${title}”, and we're considering it.`,
          `Thank you for thinking of ${BRAND}. We'll get in touch with you to talk about it.`
        ],
        button: `Go to ${BRAND}`
      },
      eu: {
        subject: `Zure proposamena jaso dugu: «${title}»`,
        hello: `Kaixo, ${userName}:`,
        paragraphs: [
          `${KIND.eu[kind] || 'Zure proposamena'} jaso dugu, «${title}», eta aztertzen ari gara.`.replace(/^./, (c) => c.toUpperCase()),
          `Eskerrik asko ${BRAND} gogoan izateagatik. Zurekin harremanetan jarriko gara horri buruz hitz egiteko.`
        ],
        button: `Joan ${BRAND}ra`
      }
    };
    const c = COPY[lang] || COPY.es;
    const text = [c.hello, '', ...c.paragraphs.flatMap((t) => [t, '']), `${BRAND}: ${magazineUrl}`].join('\n');
    return await deliver({
      kind: 'Activity proposal considered', to: userEmail, subject: c.subject, text, lang: COPY[lang] ? lang : 'es',
      content: heading(c.hello) + c.paragraphs.map((t) => p(t)).join('') + buttons([{ label: c.button, url: magazineUrl }])
    });
  } catch (error) {
    console.error('Error sending activity proposal considered email:', error);
    return false;
  }
};

// A workshop booking that changed (conditions of the workshops,
// ?legal=talleres), in their language (es | en | eu). For a PAID place:
//   'cancelled' — the workshop was cancelled: the money goes back;
//   'removed'   — the organisers cancelled their place: the money goes back;
//   'gone'      — they paid a workshop that had just been cancelled: back;
//   'refunded'  — they cancelled after a date change: back (confirmation);
//   'date'      — the date changed: keep the place, or cancel it with a
//                 refund from the workshop's page until it starts;
//   'released'  — they freed their place themselves: no refund (a record of
//                 it, with the way back while there are places).
// For a booking WITHOUT payment (socios/as, free workshops, invitations):
//   'cancelled_booking' — the workshop was cancelled;
//   'date_booking'      — the date changed: the place stays; cancel it from
//                         the page if it doesn't suit them.
// date: the workshop's (cancelled) date. False if it couldn't go out.
export const sendWorkshopPlaceEmail = async ({ kind, userEmail, userName, title, amountCents = 0, currency = 'eur', lang = 'es', workshopId = null, date = null, oldDate = null, newDate = null }) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const L = ['es', 'en', 'eu'].includes(lang) ? lang : 'es';
    const LOCALE = { es: 'es-ES', en: 'en-GB', eu: 'eu-ES' }[L];
    const money = (Number(amountCents) / 100).toLocaleString(LOCALE, { style: 'currency', currency: String(currency || 'eur').toUpperCase() });
    const when = (d) => {
      if (!d) return '';
      const date = d instanceof Date ? d : new Date(String(d).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(d)) ? '' : 'Z'));
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(LOCALE, { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    };
    const link = workshopId ? `${magazineUrl}/?workshop=${workshopId}` : magazineUrl;
    const days = { es: 'Llegará a la tarjeta con la que pagaste en unos 5–10 días.', en: 'It will reach the card you paid with in about 5–10 days.', eu: 'Ordaintzeko erabili zenuen txartelera 5-10 egun ingurutan iritsiko da.' }[L];
    const COPY = {
      es: {
        cancelled: { subject: `Taller cancelado: «${title}»`, p: [`Sentimos decirte que el taller «${title}»${when(date) ? `, del ${when(date)},` : ''} se ha cancelado.`, `Te hemos devuelto lo que pagaste por tu plaza, ${money}. ${days}`] },
        cancelled_booking: { subject: `Taller cancelado: «${title}»`, p: [`Sentimos decirte que el taller «${title}»${when(date) ? `, del ${when(date)},` : ''} se ha cancelado.`, 'Tu reserva queda anulada: no tienes que hacer nada.'] },
        date_booking: { subject: `Cambio de fecha: «${title}»`, p: [`El taller «${title}» ha cambiado de fecha${when(oldDate) ? `: era el ${when(oldDate)}` : ''} y ahora es el ${when(newDate)}.`, 'Tu plaza sigue reservada para la nueva fecha: si te viene bien, no tienes que hacer nada.', 'Si no te viene bien, cancela tu reserva desde la página del taller para que otra persona pueda aprovechar la plaza.'] },
        removed: { subject: `Tu plaza en «${title}» se ha cancelado`, p: [`La organización del taller «${title}» ha cancelado tu plaza.`, `Te hemos devuelto lo que pagaste, ${money}. ${days}`] },
        gone: { subject: `Taller cancelado: «${title}»`, p: [`Tu pago para el taller «${title}» llegó cuando el taller ya se había cancelado.`, `Te hemos devuelto ${money}. ${days}`] },
        released: { subject: `Has liberado tu plaza: «${title}»`, p: [`Has liberado tu plaza en el taller «${title}»${when(date) ? `, del ${when(date)}` : ''}. Queda libre para otra persona.`, `Como dicen las condiciones de los talleres, lo que pagaste (${money}) no se devuelve cuando no puedes venir.`, 'Si ha sido un error, puedes volver a reservar desde la página del taller mientras queden plazas, pagando de nuevo.'] },
        refunded: { subject: `Plaza cancelada: «${title}»`, p: [`Has cancelado tu plaza en el taller «${title}» tras el cambio de fecha.`, `Te hemos devuelto ${money}. ${days}`] },
        date: { subject: `Cambio de fecha: «${title}»`, p: [`El taller «${title}» ha cambiado de fecha${when(oldDate) ? `: era el ${when(oldDate)}` : ''} y ahora es el ${when(newDate)}.`, 'Tu plaza sigue reservada para la nueva fecha: si te viene bien, no tienes que hacer nada.', `Si no te viene bien, puedes cancelarla desde la página del taller hasta que empiece y te devolveremos lo que pagaste, ${money}.`] },
        hello: `Hola, ${userName}:`, button: 'Ver el taller', thanks: `Gracias por tu apoyo a ${BRAND}.`
      },
      en: {
        cancelled: { subject: `Workshop cancelled: “${title}”`, p: [`We're sorry to tell you that the workshop “${title}”${when(date) ? `, on ${when(date)},` : ''} has been cancelled.`, `We've refunded what you paid for your place, ${money}. ${days}`] },
        cancelled_booking: { subject: `Workshop cancelled: “${title}”`, p: [`We're sorry to tell you that the workshop “${title}”${when(date) ? `, on ${when(date)},` : ''} has been cancelled.`, 'Your booking is cancelled: there\'s nothing you need to do.'] },
        date_booking: { subject: `New date: “${title}”`, p: [`The workshop “${title}” has a new date${when(oldDate) ? `: it was on ${when(oldDate)}` : ''}, and it's now on ${when(newDate)}.`, 'Your place is still booked for the new date: if it suits you, there\'s nothing to do.', 'If it doesn\'t, please cancel your booking from the workshop\'s page so someone else can have the place.'] },
        removed: { subject: `Your place in “${title}” has been cancelled`, p: [`The organisers of the workshop “${title}” have cancelled your place.`, `We've refunded what you paid, ${money}. ${days}`] },
        gone: { subject: `Workshop cancelled: “${title}”`, p: [`Your payment for the workshop “${title}” arrived after the workshop had been cancelled.`, `We've refunded ${money}. ${days}`] },
        released: { subject: `You've freed your place: “${title}”`, p: [`You've freed your place in the workshop “${title}”${when(date) ? `, on ${when(date)}` : ''}. It's now free for someone else.`, `As the workshop conditions say, what you paid (${money}) isn't refunded when you can't come.`, 'If it was a mistake, you can book again from the workshop\'s page while there are places, paying again.'] },
        refunded: { subject: `Place cancelled: “${title}”`, p: [`You've cancelled your place in the workshop “${title}” after its date changed.`, `We've refunded ${money}. ${days}`] },
        date: { subject: `New date: “${title}”`, p: [`The workshop “${title}” has a new date${when(oldDate) ? `: it was on ${when(oldDate)}` : ''}, and it's now on ${when(newDate)}.`, 'Your place is still booked for the new date: if it suits you, there\'s nothing to do.', `If it doesn't, you can cancel it from the workshop's page until it starts and we'll refund what you paid, ${money}.`] },
        hello: `Hi, ${userName},`, button: 'See the workshop', thanks: `Thank you for supporting ${BRAND}.`
      },
      eu: {
        cancelled: { subject: `Tailerra bertan behera: «${title}»`, p: [`Sentitzen dugu: «${title}» tailerra${when(date) ? ` (${when(date)})` : ''} bertan behera geratu da.`, `Zure plazagatik ordaindu zenuena itzuli dizugu, ${money}. ${days}`] },
        cancelled_booking: { subject: `Tailerra bertan behera: «${title}»`, p: [`Sentitzen dugu: «${title}» tailerra${when(date) ? ` (${when(date)})` : ''} bertan behera geratu da.`, 'Zure erreserba baliogabetuta geratzen da: ez duzu ezer egin behar.'] },
        date_booking: { subject: `Data berria: «${title}»`, p: [`«${title}» tailerrak data aldatu du${when(oldDate) ? ` (${when(oldDate)} zen)` : ''}: orain ${when(newDate)} izango da.`, 'Zure plaza data berrirako gordeta dago: ondo badatorkizu, ez duzu ezer egin behar.', 'Ondo ez badatorkizu, utzi bertan behera zure erreserba tailerraren orritik, beste norbaitek plaza aprobetxa dezan.'] },
        removed: { subject: `Zure plaza bertan behera: «${title}»`, p: [`«${title}» tailerraren antolakuntzak zure plaza bertan behera utzi du.`, `Ordaindu zenuena itzuli dizugu, ${money}. ${days}`] },
        gone: { subject: `Tailerra bertan behera: «${title}»`, p: [`«${title}» tailerrerako zure ordainketa tailerra bertan behera geratu ondoren iritsi zen.`, `${money} itzuli dizkizugu. ${days}`] },
        released: { subject: `Zure plaza askatu duzu: «${title}»`, p: [`«${title}» tailerreko zure plaza askatu duzu${when(date) ? ` (${when(date)})` : ''}. Beste norbaitentzat libre geratzen da.`, `Tailerren baldintzek dioten bezala, ordaindutakoa (${money}) ez da itzultzen ezin zarenean etorri.`, 'Akats bat izan bada, berriro erreserba dezakezu tailerraren orritik plazak dauden bitartean, berriro ordainduta.'] },
        refunded: { subject: `Plaza bertan behera: «${title}»`, p: [`Data aldatu ondoren, «${title}» tailerreko zure plaza bertan behera utzi duzu.`, `${money} itzuli dizkizugu. ${days}`] },
        date: { subject: `Data berria: «${title}»`, p: [`«${title}» tailerrak data aldatu du${when(oldDate) ? ` (${when(oldDate)} zen)` : ''}: orain ${when(newDate)} izango da.`, 'Zure plaza data berrirako gordeta dago: ondo badatorkizu, ez duzu ezer egin behar.', `Ondo ez badatorkizu, tailerraren orritik bertan behera utz dezakezu hasi arte, eta ordaindu zenuena itzuliko dizugu, ${money}.`] },
        hello: `Kaixo, ${userName}:`, button: 'Ikusi tailerra', thanks: `Eskerrik asko ${BRAND} babesteagatik.`
      }
    };
    // The e-mails that leave something to do on the workshop's page.
    const WITH_LINK = ['date', 'date_booking', 'released'];
    const c = COPY[L];
    const body = c[kind];
    if (!body) throw new Error(`unknown kind ${kind}`);
    const text = [c.hello, '', ...body.p.flatMap((t) => [t, '']), ...(workshopId && WITH_LINK.includes(kind) ? [`${c.button}: ${link}`, ''] : []), c.thanks, `${BRAND}: ${magazineUrl}`].join('\n');
    return await deliver({
      kind: `Workshop place (${kind})`, to: userEmail, subject: body.subject, text, lang: L,
      content: heading(c.hello) + body.p.map((t) => p(t)).join('')
        + (workshopId && WITH_LINK.includes(kind) ? buttons([{ label: c.button, url: link }]) : '')
        + p(c.thanks)
    });
  } catch (error) {
    console.error('Error sending workshop place email:', error);
    return false;
  }
};

// ─── «Recomendaciones» ──────────────────────────────────────────────────

// unsubscribe: { unsubscribeUrl (a page of the magazine), oneClickUrl (the API,
// for mail clients' own «unsubscribe» button) } — routers/user_api_router.js.
export const sendNewsletterEmail = async (subscriberEmail, subscriberName, articles, introText, unsubscribe = {}) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const FONT = 'font-family: Helvetica, Arial, sans-serif;';
    const parts = articles.map((article) => ({
      article,
      url: `${magazineUrl}?article=${article.id_article}`,
      authors: article.authors?.map((a) => a.name_user).join(', ') || article.author_name || '',
      excerpt: article.excerpt_article
        ? article.excerpt_article.substring(0, 200) + (article.excerpt_article.length > 200 ? '...' : '')
        : ''
    }));
    const cards = parts.map(({ article, url, authors, excerpt }) => `
        <div style="margin-bottom: 20px; padding: 22px; border: 1px solid #dddddd; border-radius: 8px;">
          <p style="margin: 0 0 6px; ${FONT} font-size: 12px; color: #777777;">${emailLabels(article, BRAND)}</p>
          <h2 style="margin: 0 0 10px; ${FONT} font-size: 20px; line-height: 1.3; color: #1a1a1a;">${esc(article.title_article)}</h2>
          ${authors ? `<p style="margin: 0 0 12px; ${FONT} font-size: 13px; color: #666666;">Por ${esc(authors)}</p>` : ''}
          ${excerpt ? p(excerpt) : ''}
          <a href="${esc(url)}" style="display: inline-block; padding: 10px 22px; border-radius: 6px; background-color: #1a1a1a; ${FONT} font-size: 14px; font-weight: bold; color: #ffffff; text-decoration: none;">Leer artículo</a>
        </div>`).join('');
    const why = `Recibes este correo porque tienes cuenta en ${BRAND} y recibes sus recomendaciones.`;
    const articleTitles = articles.map((a) => a.title_article).join(', ');
    const success = await deliver({
      kind: 'Newsletter', to: subscriberEmail,
      subject: `Recomendaciones de ${BRAND}: ${articleTitles.substring(0, 60)}${articleTitles.length > 60 ? '...' : ''}`,
      content: heading('Recomendaciones') + (introText ? box(lines(introText)) : '') + cards,
      foot: `<br>${esc(why)}<br>${unsubscribe.unsubscribeUrl
        ? `<a href="${esc(unsubscribe.unsubscribeUrl)}" style="color: #ffffff;">Darme de baja</a> (con un clic, sin iniciar sesión).`
        : 'Para darte de baja, entra en «Recomendaciones» en la revista.'}`,
      text: [
        `Recomendaciones de ${BRAND}`, '', ...(introText ? [introText, ''] : []),
        ...parts.flatMap(({ article, url, authors, excerpt }) => [article.title_article, ...(authors ? [`Por ${authors}`] : []), ...(excerpt ? [excerpt] : []), url, '']),
        why, ...(unsubscribe.unsubscribeUrl ? [`Darme de baja: ${unsubscribe.unsubscribeUrl}`] : [])
      ].join('\n'),
      // Mail clients' own «unsubscribe» button (one click, RFC 8058).
      extra: unsubscribe.oneClickUrl ? {
        list: { unsubscribe: { url: unsubscribe.oneClickUrl, comment: 'Darme de baja' } },
        headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      } : {}
    });

    return { success };
  } catch (error) {
    console.error(`Error sending newsletter to ${subscriberEmail}:`, error.message);
    return { success: false, error: error.message };
  }
};

export default {
  generateVerificationToken,
  sendVerificationEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendContactToDevelopersEmail,
  sendNewsletterEmail
};
