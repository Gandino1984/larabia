// back-end/services/emailLayout.js
//
// What every e-mail of the magazine looks like: its logo on black at the top
// (never its name written instead), the text on white, and a line about the
// magazine at the foot. Tables and styles in place: many mail programs drop
// the <style> of the head, and Outlook needs the tables.
//
// The logo is the one in Admin › Identidad (the light one, for dark
// backgrounds) as a small PNG — WebP doesn't show in every mail program —
// that travels inside the e-mail (cid:), so it's seen without downloading
// images. If it can't be made, email-logo.png, here beside (not in assets/: on
// the server that's a folder of uploads, outside the image).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { TIERS } from '../utils/membershipTiers.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLACK = '#1a1a1a';
const ORANGE = '#c2410c';
const FONT = "Helvetica, Arial, sans-serif";
const LOGO_CID = 'logo@larabia';

/** Text typed by someone, as text in the HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let logo = { key: null, png: null, width: 0, height: 0 };

/** The logo as an attachment of the e-mail (nodemailer), with its size. */
export async function emailLogo(logoPath) {
  const uploaded = /^\/uploads\/[\w./-]+$/.test(String(logoPath || '')) && !logoPath.includes('..') ? path.join(ROOT, logoPath) : null;
  for (const file of [uploaded, path.join(ROOT, 'services/email-logo.png')].filter(Boolean)) {
    try {
      const { mtimeMs } = await fs.promises.stat(file);
      const key = `${file}:${mtimeMs}`;
      if (logo.key !== key) {
        // Twice the size it's shown at, for sharp screens. On its own black:
        // a mail program that turns the background light doesn't lose it.
        const { data, info } = await sharp(file).trim().resize({ width: 360, height: 180, fit: 'inside' })
          .flatten({ background: BLACK }).png({ palette: true, colours: 32 }).toBuffer({ resolveWithObject: true });
        logo = { key, png: data, width: Math.round(info.width / 2), height: Math.round(info.height / 2) };
      }
      return {
        width: logo.width, height: logo.height,
        attachment: { filename: 'logo.png', content: logo.png, contentType: 'image/png', cid: LOGO_CID, contentDisposition: 'inline' }
      };
    } catch (err) {
      console.warn('[email] logo:', path.basename(file), err.message);
    }
  }
  return { width: 0, height: 0, attachment: null };
}

/** A paragraph; `html` when it already is. */
export const p = (text, { small = false, html = false } = {}) =>
  `<p style="margin: 0 0 16px; font-family: ${FONT}; font-size: ${small ? 13 : 16}px; line-height: 1.6; color: ${small ? '#666666' : '#2b2b2b'};">${html ? text : esc(text)}</p>`;

export const title = (text) => `<h1 style="margin: 0 0 18px; font-family: ${FONT}; font-size: 21px; line-height: 1.35; color: ${BLACK};">${esc(text)}</h1>`;
export const subtitle = (text) => `<h2 style="margin: 26px 0 10px; font-family: ${FONT}; font-size: 17px; line-height: 1.35; color: ${BLACK};">${esc(text)}</h2>`;

/** [{ label, url, quiet }] side by side (one under another where they don't fit). */
export const buttons = (list) => `<div style="margin: 24px 0; text-align: center;">${list.map(({ label, url, quiet }) =>
  `<a href="${esc(url)}" style="display: inline-block; margin: 6px; padding: 13px 26px; border: 1px solid ${quiet ? BLACK : ORANGE}; border-radius: 6px; background-color: ${quiet ? '#ffffff' : ORANGE}; font-family: ${FONT}; font-size: 15px; font-weight: bold; line-height: 1.3; color: ${quiet ? BLACK : '#ffffff'}; text-decoration: none;">${esc(label)}</a>`).join('')}</div>`;

/** Something set apart on grey: what somebody wrote, the details. */
export const box = (html) => `<div style="margin: 0 0 18px; padding: 16px 18px; border-left: 3px solid ${ORANGE}; background-color: #f4f4f4; font-family: ${FONT}; font-size: 15px; line-height: 1.6; color: #2b2b2b;">${html}</div>`;

export const line = () => '<hr style="margin: 30px 0 24px; border: none; border-top: 1px solid #dddddd;">';

/** The whole e-mail around `content` (HTML). */
export const page = ({ lang = 'es', brand, magazineUrl, size, content, foot = '' }) => `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(brand.name)}</title></head>
<body style="margin: 0; padding: 0; background-color: #e9e9e9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e9e9e9"><tr><td align="center" style="padding: 24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px;">
<tr><td align="center" bgcolor="${BLACK}" style="padding: 26px 20px; border-radius: 8px 8px 0 0;">
<a href="${esc(magazineUrl)}" style="color: #ffffff; text-decoration: none;"><img src="cid:${LOGO_CID}" alt="${esc(brand.name)}"${size?.width ? ` width="${size.width}" height="${size.height}"` : ''} style="display: block; margin: 0 auto; border: 0; font-family: ${FONT}; font-size: 26px; font-weight: bold; color: #ffffff;"></a>
</td></tr>
<tr><td bgcolor="#ffffff" style="padding: 32px 26px 18px;">
${content}
</td></tr>
<tr><td align="center" bgcolor="${BLACK}" style="padding: 20px; border-radius: 0 0 8px 8px; font-family: ${FONT}; font-size: 12px; line-height: 1.6; color: #b5b5b5;">
${brand.slogan ? `${esc(brand.slogan)}<br>` : ''}<a href="${esc(magazineUrl)}" style="color: #ffffff;">${esc(String(magazineUrl).replace(/^https?:\/\/(www\.)?/, ''))}</a>${foot ? `<br>${foot}` : ''}
</td></tr>
</table>
</td></tr></table>
</body></html>`;

// ─── What the magazine is, for whoever doesn't know it yet ──────────────
// (the words of «Sobre La Rabia», front-end i18n about.*). The invitations
// carry it (emailService.js).
const fee = (locale) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.min(...TIERS.map((t) => t.amount)) / 100);

export const about = (lang, BRAND) => ({
  es: {
    title: `Qué es ${BRAND}`,
    paragraphs: [
      `${BRAND} es una revista comunitaria nacida en el distrito de Uribarri, en Bilbao. Hacemos periodismo narrativo, experimentación multimedia, arte y ficción desde el barrio y para el barrio, y damos espacio a las voces que no suelen aparecer en los grandes medios: vecinas y vecinos, colectivos, artistas y quien tenga algo que contar.`,
      'En sus páginas caben artículos y reportajes, cómics, podcasts, paisajes sonoros y exposiciones de artistas visuales, en castellano, euskera e inglés. Y fuera de la pantalla hay talleres y convocatorias abiertas, que también puedes proponer tú.'
    ],
    support: {
      title: 'Apoya este periodismo',
      text: `${BRAND} se sostiene gracias a sus socias y socios. Si crees en un periodismo comunitario, hecho entre vecinas y vecinos, puedes ayudar a que siga adelante haciéndote socia o socio desde ${fee('es-ES')} al mes. Con la cuota reservas además plaza en los talleres sin pagarla.`,
      optional: 'Es voluntario: no hace falta para participar en la revista.',
      button: 'Quiero hacerme socia o socio'
    }
  },
  en: {
    title: `What ${BRAND} is`,
    paragraphs: [
      `${BRAND} is a community magazine born in the Uribarri district of Bilbao. We make narrative journalism, multimedia experimentation, art and fiction from the neighbourhood and for the neighbourhood, and we give space to the voices that rarely appear in mainstream media: neighbours, collectives, artists and anyone with something to tell.`,
      'Its pages hold articles and reportage, comics, podcasts, soundscapes and exhibitions by visual artists, in Spanish, Basque and English. And off the screen there are workshops and open calls, which you can propose too.'
    ],
    support: {
      title: 'Support this journalism',
      text: `${BRAND} is kept going by its members. If you believe in community journalism, made among neighbours, you can help it carry on by becoming a member from ${fee('en-GB')} a month. Your fee also covers places in the workshops.`,
      optional: 'It’s up to you: you don’t need it to take part in the magazine.',
      button: 'I want to become a member'
    }
  },
  eu: {
    title: `Zer da ${BRAND}`,
    paragraphs: [
      `${BRAND} Bilboko Uribarri auzoan sortutako komunitate-aldizkari bat da. Kazetaritza narratiboa, esperimentazio multimedia, artea eta fikzioa lantzen ditugu, auzotik eta auzoarentzat, eta ohiko hedabideetan agertu ohi ez diren ahotsei ematen diegu lekua: auzokideak, kolektiboak, artistak eta zerbait kontatzeko duen edonor.`,
      'Haren orrialdeetan artikuluak eta erreportajeak, komikiak, podcastak, soinu-paisaiak eta artista bisualen erakusketak daude, gaztelaniaz, euskaraz eta ingelesez. Eta pantailatik kanpo tailerrak eta deialdi irekiak daude; zuk zeuk ere proposa ditzakezu.'
    ],
    support: {
      title: 'Lagundu kazetaritza honi',
      text: `${BRAND} bazkideei esker mantentzen da. Auzokideen artean egindako kazetaritza komunitarioan sinesten baduzu, aurrera jarraitzen lagun dezakezu bazkide eginez, hilean ${fee('eu-ES')}-tik aurrera. Kuotarekin, gainera, tailerretan plaza erreserba dezakezu ordaindu gabe.`,
      optional: 'Borondatezkoa da: ez da beharrezkoa aldizkarian parte hartzeko.',
      button: 'Bazkide egin nahi dut'
    }
  }
}[lang]);
