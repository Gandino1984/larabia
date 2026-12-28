import nodemailer from 'nodemailer';
import crypto from 'crypto';
import dotenv from 'dotenv';
import config from '../config/environment.js';
import magazine_metadata_model from '../models/magazine_metadata_model.js';

// What labels an article in an e-mail: its category (unless «general») and its
// tags — or the magazine's name.
const emailLabels = (article) => {
  const category = article.category_article && article.category_article !== 'general'
    ? [article.category_article === 'terrenito en pluton' ? 'Espacio abierto' : article.category_article]
    : [];
  const tags = Array.isArray(article.tags_article) ? article.tags_article : [];
  const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [...new Set([...category, ...tags])].map(escape).join(' · ') || BRAND;
};

dotenv.config();

const BRAND_COLOR = '#111';
const ACCENT_COLOR = '#9747ff';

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

/**
 * Email clients only honor absolute URLs. Stored paths can be either:
 *   - "/uploads/..." (back-end, served by express.static) → prefix with API URL
 *   - "/Foo.png"    (front-end public/ default seed)      → prefix with frontend URL
 *   - "http(s)://"  (external)                             → use as-is
 */
function absolutizeLogoUrl(value) {
    if (!value) return null;
    if (value.startsWith('http://') || value.startsWith('https://')) return value;
    if (value.startsWith('/uploads/')) return `${config.urls.api}${value}`;
    return `${config.urls.frontend}${value}`;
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

export const generateVerificationToken = () => crypto.randomBytes(32).toString('hex');

const baseStyles = `
  body { font-family: 'Montserrat', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
  .container { background-color: #f8f9fa; border-radius: 10px; padding: 30px; margin-top: 20px; }
  .header { text-align: center; color: ${ACCENT_COLOR}; font-size: 28px; font-weight: bold; margin-bottom: 20px; }
  .content { background-color: white; padding: 25px; border-radius: 8px; margin-top: 20px; }
  .button { display: inline-block; padding: 12px 30px; margin: 20px 0; background-color: ${ACCENT_COLOR}; color: white !important; text-decoration: none; border-radius: 8px; font-weight: 600; text-transform: uppercase; }
  .footer { text-align: center; margin-top: 30px; color: #666; font-size: 12px; }
  .warning { background-color: #fff3cd; border: 1px solid #ffc107; color: #856404; padding: 10px; border-radius: 5px; margin-top: 20px; }
  .notice { background-color: #d1ecf1; border: 1px solid #bee5eb; color: #0c5460; padding: 10px; border-radius: 5px; margin-top: 20px; }
`;

export const sendVerificationEmail = async (userEmail, userName, verificationToken) => {
  try {
    const transporter = createTransporter();
    await transporter.verify();

    const { name: BRAND, slogan: BRAND_SLOGAN } = await getBrand();
    const frontendUrl = config.urls.frontend;
    const verificationUrl = `${frontendUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(userEmail)}`;

    const htmlContent = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${BRAND}</div>
          <div class="content">
            <h2>¡Hola ${userName}!</h2>
            <p>Gracias por registrarte en ${BRAND}. Para completar tu registro, verifica tu dirección de correo electrónico:</p>
            <div style="text-align: center;"><a href="${verificationUrl}" class="button">Verificar mi Email</a></div>
            <p>O copia este enlace en tu navegador:</p>
            <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 5px;">${verificationUrl}</p>
            <div class="warning"><strong>⚠️ Importante:</strong> Este enlace expirará en 24 horas. Si no solicitaste esta cuenta, puedes ignorar este correo.</div>
          </div>
          <div class="footer"><p>© ${new Date().getFullYear()} ${BRAND}${BRAND_SLOGAN ? ' — ' + BRAND_SLOGAN : ''}</p></div>
        </div>
      </body></html>
    `;

    const textContent = `Hola ${userName}!\n\nGracias por registrarte en ${BRAND}.\n\nPara verificar tu correo:\n${verificationUrl}\n\nEste enlace expirará en 24 horas.\n\nSaludos,\nEl equipo de ${BRAND}`;

    const info = await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: userEmail,
      subject: `✅ Verifica tu correo electrónico — ${BRAND}`,
      text: textContent,
      html: htmlContent
    });

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending verification email:', error);
    return { success: false, error: error.message };
  }
};

export const sendWelcomeEmail = async (userEmail, userName) => {
  try {
    const transporter = createTransporter();
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();

    const htmlContent = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${BRAND}</div>
          <div class="content">
            <div style="text-align: center; font-size: 48px; margin: 20px 0;">🎉</div>
            <h2>¡Bienvenid@ ${userName}!</h2>
            <p>Tu cuenta ha sido verificada. Ya formas parte de la comunidad de ${BRAND}.</p>
            <p>Puedes leer artículos, seguir a autoras y autores, y suscribirte para recibir recomendaciones.</p>
            <div style="text-align: center;"><a href="${magazineUrl}" class="button">Visitar ${BRAND}</a></div>
          </div>
        </div>
      </body></html>
    `;

    await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: userEmail,
      subject: `🎉 Bienvenid@ a ${BRAND}`,
      html: htmlContent
    });
  } catch (error) {
    console.error('Error sending welcome email:', error);
  }
};

// A super admin signed this person up as an author («Autoras/es»): they
// accept it the first time they sign in with this email. Returns whether the
// email went out (the author is created either way).
// A bilingual email (Spanish, then English) for an invitation: `copy` has
// { es, en } × { hello, paragraphs }; EMAIL in a paragraph is replaced by the
// address (bold in the HTML). Returns { html, text }.
const EMAIL_MARK = '\u0000';
const bilingualEmail = ({ copy, userEmail, BRAND, magazineUrl }) => {
  // Names typed by a super admin: keep them as text in the HTML.
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const htmlSection = (lang) => `
            <div lang="${lang}">
              <h2>${esc(copy[lang].hello)}</h2>
              ${copy[lang].paragraphs.map((p) => `<p>${esc(p).replace(EMAIL_MARK, `<strong>${esc(userEmail)}</strong>`)}</p>`).join('\n              ')}
            </div>`;
  const textSection = (lang) => [copy[lang].hello, '', ...copy[lang].paragraphs.flatMap((p) => [p.replace(EMAIL_MARK, userEmail), ''])];
  const html = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${BRAND}</div>
          <div class="content">
            ${htmlSection('es')}
            <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 28px 0 8px;">
            <p style="margin: 0 0 4px; color: #888; font-size: 12px; letter-spacing: 1px; text-transform: uppercase;">English</p>
            ${htmlSection('en')}
            <div style="text-align: center;"><a href="${magazineUrl}" class="button">Ir a ${BRAND} · Go to ${BRAND}</a></div>
          </div>
        </div>
      </body></html>
    `;
  // A plain-text version too (an HTML-only email is likelier to end up in spam).
  const text = [...textSection('es'), '———', '', ...textSection('en'), `${BRAND}: ${magazineUrl}`].join('\n');
  return { html, text };
};

// Sends an invitation email; false if it couldn't go out (or the server
// refused the address). Replies go to the magazine.
const sendInvitationEmail = async ({ kind, userEmail, subject, html, text, BRAND }) => {
  const transporter = createTransporter();
  const info = await transporter.sendMail({
    from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
    to: userEmail,
    replyTo: process.env.CONTACT_EMAIL || process.env.EMAIL_USER,
    subject,
    text,
    html
  });
  if (info?.rejected?.length) {
    console.error(`${kind} invitation email rejected by the server:`, info.response);
    return false;
  }
  console.log(`${kind} invitation email sent:`, info?.messageId, info?.response);
  return true;
};

// Author invitation (author_invitation_controller), in Spanish and English.
// alreadyTeam: a super admin already made them editor — nothing to accept,
// they just sign in.
export const sendAuthorInvitationEmail = async (userEmail, userName, inviterName, { alreadyTeam = false } = {}) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const EMAIL = EMAIL_MARK;
    const copy = {
      es: {
        hello: `Hola, ${userName}:`,
        paragraphs: [
          `${inviterName ? `${inviterName} te ha dado de alta` : 'Te hemos dado de alta'} como autora o autor de ${BRAND}.`,
          ...(alreadyTeam
            ? [`Para entrar, inicia sesión en la revista con Google usando este email (${EMAIL}). Podrás editar tu perfil de autora o autor y publicar en la revista.`]
            : [
              `Para aceptarlo, inicia sesión en la revista con Google usando este email (${EMAIL}). Al aceptar podrás editar tu perfil de autora o autor y publicar en la revista.`,
              'Si prefieres no formar parte, también podrás decirlo al iniciar sesión.'
            ])
        ]
      },
      en: {
        hello: `Hi, ${userName},`,
        paragraphs: [
          `${inviterName ? `${inviterName} has signed you up` : 'We have signed you up'} as an author of ${BRAND}.`,
          ...(alreadyTeam
            ? [`To get in, sign in to the magazine with Google using this email (${EMAIL}). You will be able to edit your author profile and publish in the magazine.`]
            : [
              `To accept, sign in to the magazine with Google using this email (${EMAIL}). Once you accept, you will be able to edit your author profile and publish in the magazine.`,
              'If you would rather not take part, you can also say so when you sign in.'
            ])
        ]
      }
    };
    const { html, text } = bilingualEmail({ copy, userEmail, BRAND, magazineUrl });
    return await sendInvitationEmail({
      kind: 'Author', userEmail, html, text, BRAND,
      subject: `${BRAND} te ha dado de alta como autora o autor · ${BRAND} has signed you up as an author`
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
    const { html, text } = bilingualEmail({ copy, userEmail, BRAND, magazineUrl });
    return await sendInvitationEmail({
      kind: 'Artist', userEmail, html, text, BRAND,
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
    const { html, text } = bilingualEmail({ copy, userEmail, BRAND, magazineUrl: `${magazineUrl}/?workshop=${workshopId}` });
    return await sendInvitationEmail({
      kind: 'Workshop', userEmail, html, text, BRAND,
      subject: `Te invitan a un taller de ${BRAND} · You're invited to a ${BRAND} workshop`
    });
  } catch (error) {
    console.error('Error sending workshop invitation email:', error);
    return false;
  }
};

export const sendPasswordResetEmail = async (userEmail, userName, resetToken) => {
  try {
    const transporter = createTransporter();
    await transporter.verify();

    const { name: BRAND } = await getBrand();
    const frontendUrl = config.urls.frontend;
    const resetUrl = `${frontendUrl}/reset-password?token=${resetToken}&email=${encodeURIComponent(userEmail)}`;

    const htmlContent = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${BRAND}</div>
          <div class="content">
            <h2>¡Hola ${userName}!</h2>
            <p>Hemos recibido una solicitud para restablecer la contraseña de tu cuenta en ${BRAND}.</p>
            <div style="text-align: center;"><a href="${resetUrl}" class="button">Restablecer Contraseña</a></div>
            <p>O copia este enlace en tu navegador:</p>
            <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 5px;">${resetUrl}</p>
            <div class="warning"><strong>⚠️ Importante:</strong> Este enlace expirará en 1 hora por motivos de seguridad.</div>
            <div class="notice"><strong>🔒 Nota:</strong> Si no solicitaste restablecer tu contraseña, puedes ignorar este correo. Tu contraseña actual no se verá afectada.</div>
          </div>
        </div>
      </body></html>
    `;

    const textContent = `Hola ${userName}!\n\nPara restablecer tu contraseña en ${BRAND}:\n${resetUrl}\n\nEste enlace expirará en 1 hora.\n\nSi no solicitaste esto, ignora este correo.\n\nSaludos,\nEl equipo de ${BRAND}`;

    const info = await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: userEmail,
      subject: `🔑 Restablece tu contraseña — ${BRAND}`,
      text: textContent,
      html: htmlContent
    });

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending password reset email:', error);
    return { success: false, error: error.message };
  }
};

export const sendContactToDevelopersEmail = async (senderName, senderEmail, message, subject = 'Nuevo mensaje de contacto') => {
  try {
    const transporter = createTransporter();
    await transporter.verify();

    const { name: BRAND } = await getBrand();

    const htmlContent = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">📧 Nuevo Mensaje de Contacto</div>
          <div class="content">
            <p>Has recibido un nuevo mensaje a través de ${BRAND}:</p>
            <div style="background-color: #f0f0f0; padding: 15px; border-radius: 5px; margin: 20px 0;">
              <strong>👤 De:</strong> ${senderName}<br>
              <strong>📧 Email:</strong> ${senderEmail}
            </div>
            <div style="background-color: #f8f9fa; padding: 20px; border-left: 4px solid ${ACCENT_COLOR}; border-radius: 5px; margin: 20px 0;">
              <strong>Mensaje:</strong><br><br>${message.replace(/\n/g, '<br>')}
            </div>
          </div>
        </div>
      </body></html>
    `;

    const info = await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER,
      replyTo: senderEmail,
      subject: subject,
      text: `De: ${senderName}\nEmail: ${senderEmail}\n\n${message}`,
      html: htmlContent
    });

    return { success: true, messageId: info.messageId };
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
    const transporter = createTransporter();
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    // Everything here was typed by the sender: keep it as text in the HTML.
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const excerpt = text ? (text.length > 1500 ? `${text.slice(0, 1500)}…` : text) : '';

    const htmlContent = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">Espacio abierto</div>
          <div class="content">
            <p>Ha llegado una propuesta nueva para Espacio abierto:</p>
            <div style="background-color: #f0f0f0; padding: 15px; border-radius: 5px; margin: 20px 0;">
              <strong>De:</strong> ${esc(senderName)} (${esc(senderEmail)})<br>
              <strong>Título:</strong> ${esc(title)}<br>
              <strong>Tipo:</strong> ${esc(kindLabel)}
              ${fileName ? `<br><strong>Archivo:</strong> ${esc(fileName)}` : ''}
            </div>
            <div style="background-color: #f8f9fa; padding: 20px; border-left: 4px solid ${ACCENT_COLOR}; border-radius: 5px; margin: 20px 0;">
              <strong>Explicación:</strong><br><br>${esc(summary).replace(/\n/g, '<br>')}
            </div>
            ${excerpt ? `<div style="padding: 0 20px; margin: 20px 0; white-space: pre-wrap;"><strong>Texto:</strong><br><br>${esc(excerpt)}</div>` : ''}
            <p>Léela entera${fileName ? ' y descarga el archivo' : ''} en Administración › Propuestas.</p>
            <div style="text-align: center;"><a href="${magazineUrl}" class="button">Ir a ${BRAND}</a></div>
          </div>
        </div>
      </body></html>
    `;

    await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER,
      replyTo: senderEmail,
      subject: `Espacio abierto: «${title}», de ${senderName}`,
      text: `De: ${senderName} (${senderEmail})\nTítulo: ${title}\nTipo: ${kindLabel}${fileName ? `\nArchivo: ${fileName}` : ''}\n\nExplicación:\n${summary}${excerpt ? `\n\nTexto:\n${excerpt}` : ''}\n\nLéela en Administración › Propuestas: ${magazineUrl}`,
      html: htmlContent
    });
    return true;
  } catch (error) {
    console.error('Error sending open space proposal email:', error);
    return false;
  }
};

// «Propón una actividad»: a new proposal, for the team (Spanish, like the
// other notices to the team). Replies go to whoever proposed it.
export const sendActivityProposalEmail = async ({ senderName, senderEmail, kindLabel, title, description, details }) => {
  try {
    const transporter = createTransporter();
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const html = `
      <!DOCTYPE html><html><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">Propón una actividad</div>
          <div class="content">
            <p>Ha llegado una propuesta nueva:</p>
            <div style="background-color: #f0f0f0; padding: 15px; border-radius: 5px; margin: 20px 0;">
              <strong>De:</strong> ${esc(senderName)} (${esc(senderEmail)})<br>
              <strong>Tipo:</strong> ${esc(kindLabel)}<br>
              <strong>Título:</strong> ${esc(title)}
            </div>
            <div style="background-color: #f8f9fa; padding: 20px; border-left: 4px solid ${ACCENT_COLOR}; border-radius: 5px; margin: 20px 0;">
              ${esc(description).replace(/\n/g, '<br>')}
            </div>
            ${details ? `<p><strong>Detalles:</strong><br>${esc(details).replace(/\n/g, '<br>')}</p>` : ''}
            <p>Apruébala o descártala en Distrito 02 › Propón una actividad (o en Administración › Propuestas). Al aprobarla, le escribimos para decirle que la estamos considerando.</p>
            <div style="text-align: center;"><a href="${magazineUrl}" class="button">Ir a ${BRAND}</a></div>
          </div>
        </div>
      </body></html>
    `;
    await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: process.env.CONTACT_EMAIL || process.env.EMAIL_USER,
      replyTo: senderEmail,
      subject: `Propuesta de ${kindLabel.toLowerCase()}: «${title}», de ${senderName}`,
      text: `De: ${senderName} (${senderEmail})\nTipo: ${kindLabel}\nTítulo: ${title}\n\n${description}${details ? `\n\nDetalles:\n${details}` : ''}\n\nApruébala o descártala en Distrito 02 › Propón una actividad: ${magazineUrl}`,
      html
    });
    return true;
  } catch (error) {
    console.error('Error sending activity proposal email:', error);
    return false;
  }
};

// «Propón una actividad»: the team approved the proposal — we've received it
// and we're considering it. In the language the person wrote from (es | en |
// eu). False if it couldn't go out.
export const sendActivityProposalConsideredEmail = async ({ userEmail, userName, title, kind, lang = 'es' }) => {
  try {
    const magazineUrl = config.urls.frontend;
    const { name: BRAND } = await getBrand();
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
    const html = `
      <!DOCTYPE html><html lang="${COPY[lang] ? lang : 'es'}"><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${esc(BRAND)}</div>
          <div class="content">
            <h2>${esc(c.hello)}</h2>
            ${c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n            ')}
            <div style="text-align: center;"><a href="${magazineUrl}" class="button">${esc(c.button)}</a></div>
          </div>
        </div>
      </body></html>
    `;
    const text = [c.hello, '', ...c.paragraphs.flatMap((p) => [p, '']), `${BRAND}: ${magazineUrl}`].join('\n');
    return await sendInvitationEmail({ kind: 'Activity proposal', userEmail, subject: c.subject, html, text, BRAND });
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
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
    const html = `
      <!DOCTYPE html><html lang="${L}"><head><style>${baseStyles}</style></head><body>
        <div class="container">
          <div class="header">${esc(BRAND)}</div>
          <div class="content">
            <h2>${esc(c.hello)}</h2>
            ${body.p.map((p) => `<p>${esc(p)}</p>`).join('\n            ')}
            ${workshopId && WITH_LINK.includes(kind) ? `<div style="text-align: center;"><a href="${link}" class="button">${esc(c.button)}</a></div>` : ''}
            <p>${esc(c.thanks)}</p>
          </div>
        </div>
      </body></html>
    `;
    const text = [c.hello, '', ...body.p.flatMap((p) => [p, '']), ...(workshopId && WITH_LINK.includes(kind) ? [`${c.button}: ${link}`, ''] : []), c.thanks, `${BRAND}: ${magazineUrl}`].join('\n');
    return await sendInvitationEmail({ kind: `Workshop place (${kind})`, userEmail, subject: body.subject, html, text, BRAND });
  } catch (error) {
    console.error('Error sending workshop place email:', error);
    return false;
  }
};

// unsubscribe: { unsubscribeUrl (a page of the magazine), oneClickUrl (the API,
// for mail clients' own «unsubscribe» button) } — routers/user_api_router.js.
export const sendNewsletterEmail = async (subscriberEmail, subscriberName, articles, introText, unsubscribe = {}) => {
  try {
    const transporter = createTransporter();
    const magazineUrl = config.urls.frontend;
    const brand = await getBrand();
    const BRAND = brand.name;
    const logoUrl = absolutizeLogoUrl(brand.logo_dark);

    const articleCards = articles.map(article => {
      const authors = article.authors?.map(a => a.name_user).join(', ') || article.author_name || '';
      const excerpt = article.excerpt_article
        ? article.excerpt_article.substring(0, 200) + (article.excerpt_article.length > 200 ? '...' : '')
        : '';
      return `
        <div style="border:1px solid #e8e8e8; border-radius:10px; padding:24px; margin-bottom:20px; background:#fff;">
          <p style="margin:0 0 6px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:1px; color:#888;">${emailLabels(article)}</p>
          <h2 style="margin:0 0 10px; font-size:20px; color:#111; font-family:Georgia,serif; line-height:1.3;">${article.title_article}</h2>
          ${authors ? `<p style="margin:0 0 12px; font-size:13px; color:#666;">Por ${authors}</p>` : ''}
          ${excerpt ? `<p style="margin:0 0 16px; font-size:15px; color:#444; line-height:1.6;">${excerpt}</p>` : ''}
          <a href="${magazineUrl}?article=${article.id_article}" style="display:inline-block; padding:10px 22px; background:${BRAND_COLOR}; color:#fff; text-decoration:none; border-radius:6px; font-size:13px; font-weight:600;">Leer artículo</a>
        </div>
      `;
    }).join('');

    const htmlContent = `
      <!DOCTYPE html><html><head><meta charset="UTF-8"></head>
      <body style="font-family:Arial,sans-serif; background:#f5f5f5; margin:0; padding:0;">
        <div style="max-width:620px; margin:0 auto; padding:32px 16px;">
          <div style="text-align:center; margin-bottom:32px;">
            <img src="${logoUrl}" alt="${BRAND}" style="height:60px; width:auto; display:inline-block; margin-bottom:8px;" />
            <p style="margin:0; font-size:13px; color:#888; letter-spacing:2px; text-transform:uppercase;">Recomendaciones</p>
          </div>
          ${introText ? `<div style="background:#fff; border-left:4px solid #111; padding:18px 24px; margin-bottom:28px; border-radius:0 8px 8px 0;"><p style="margin:0; font-size:15px; color:#333; line-height:1.7;">${introText.replace(/\n/g, '<br>')}</p></div>` : ''}
          ${articleCards}
          <div style="text-align:center; margin-top:40px; padding-top:24px; border-top:1px solid #e0e0e0;">
            <a href="${magazineUrl}" style="color:#111; font-size:13px;">Visitar ${BRAND}</a>
          </div>
          <p style="text-align:center; margin-top:16px; font-size:11px; color:#aaa;">Recibes este correo porque tienes cuenta en ${BRAND} y recibes sus recomendaciones.<br>${unsubscribe.unsubscribeUrl ? `<a href="${unsubscribe.unsubscribeUrl}" style="color:#888;">Darme de baja</a> (con un clic, sin iniciar sesión).` : 'Para darte de baja, entra en «Recomendaciones» en la revista.'}</p>
        </div>
      </body></html>
    `;

    const articleTitles = articles.map(a => a.title_article).join(', ');
    await transporter.sendMail({
      from: `"${BRAND}" <${process.env.EMAIL_USER}>`,
      to: subscriberEmail,
      subject: `Recomendaciones de ${BRAND}: ${articleTitles.substring(0, 60)}${articleTitles.length > 60 ? '...' : ''}`,
      html: htmlContent,
      // Mail clients' own «unsubscribe» button (one click, RFC 8058).
      ...(unsubscribe.oneClickUrl ? {
        list: { unsubscribe: { url: unsubscribe.oneClickUrl, comment: 'Darme de baja' } },
        headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      } : {})
    });

    return { success: true };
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
