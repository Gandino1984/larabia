// magazine-front/src/components/gallery/GalleryTranslations.jsx
//
// «Mi galería» in English / Basque (2026-12-28): every text of the exhibition
// — its title and statement, each obra's title, each illustration's title and
// description — in that language, with the original under each, La Rabia's
// translator (TranslateBar: fills the EMPTY ones) and «Guardar la traducción»
// (only what changed; like any change, the exhibition goes back to review).
// The images, the obras and their order are the same in every language: they
// are edited in the ES tab. Back-end: `translations` on PATCH /gallery/mine,
// /pieces/:id and /works/:id (utils/translations.js).
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Save } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import { useUI } from '../../app_context/UIContext';
import TranslateBar from '../common/TranslateBar';
import { LANG_NAMES, hasText, hasLang, parseTranslations, withTranslation } from '../../utils/contentLang';
import { textJob, translateJobs } from '../../utils/machineTranslate';
import { workImageUrl } from './galleryUtils';

const LIMITS = { exhibition: { title: 120, statement: 1000 }, piece: { title: 150 }, work: { title: 150, description: 300 } };

// Where each text is: [kind, id, field, original, translations].
function entries(data) {
  const out = [
    ['exhibition', 0, 'title', data?.title, data?.translations_exhibition],
    ['exhibition', 0, 'statement', data?.statement, data?.translations_exhibition]
  ];
  for (const p of data?.pieces || []) {
    out.push(['piece', p.id_piece, 'title', p.title_piece, p.translations_piece]);
    for (const w of p.works) {
      out.push(['work', w.id_work, 'title', w.title_work, w.translations_work]);
      out.push(['work', w.id_work, 'description', w.description_work, w.translations_work]);
    }
  }
  return out;
}
const keyOf = (kind, id, field) => `${kind}:${id}:${field}`;

/** Which languages the exhibition has texts in. */
export function galleryLangsFilled(data) {
  const all = entries(data);
  return ['es', 'en', 'eu'].filter((l) => (l === 'es'
    ? all.some(([, , , original]) => hasText(original))
    : all.some(([, , , , tr]) => hasLang(tr, l))));
}

// One PATCH per thing that changed. `values`: { key → text } for `lang`.
async function saveTexts({ data, lang, values, base, auth }) {
  let last = null;
  const patch = async (url, body) => { last = (await axiosInstance.patch(url, body, auth())).data?.data || last; };
  const changed = (kind, id, fields, tr) => fields.some((f) => (values[keyOf(kind, id, f)] ?? '') !== (parseTranslations(tr)[lang]?.[f] || ''));
  const merged = (kind, id, fields, tr) => fields.reduce((acc, f) => withTranslation(acc, lang, f, (values[keyOf(kind, id, f)] ?? '').trim()), parseTranslations(tr));
  if (changed('exhibition', 0, ['title', 'statement'], data.translations_exhibition)) {
    await patch(base, { translations: merged('exhibition', 0, ['title', 'statement'], data.translations_exhibition) });
  }
  for (const p of data.pieces || []) {
    if (changed('piece', p.id_piece, ['title'], p.translations_piece)) {
      await patch(`${base}/pieces/${p.id_piece}`, { translations: merged('piece', p.id_piece, ['title'], p.translations_piece) });
    }
    for (const w of p.works) {
      if (changed('work', w.id_work, ['title', 'description'], w.translations_work)) {
        await patch(`${base}/works/${w.id_work}`, { translations: merged('work', w.id_work, ['title', 'description'], w.translations_work) });
      }
    }
  }
  return last;
}

/**
 * The ES tab's «Traducir al castellano desde …»: fills the EMPTY originals
 * from that version and saves them. Returns the exhibition as it is then.
 */
export async function translateGalleryIntoSpanish({ data, source, base, auth, onProgress }) {
  const todo = entries(data).filter(([, , field, original, tr]) => !hasText(original) && hasText(parseTranslations(tr)[source]?.[field]));
  if (!todo.length) return null;
  const out = await translateJobs(todo.map(([, , field, , tr]) => textJob(parseTranslations(tr)[source][field])), source, 'es', onProgress);
  const byThing = {};
  todo.forEach(([kind, id, field], i) => { (byThing[`${kind}:${id}`] ||= { kind, id, fields: {} }).fields[field] = out[i].slice(0, LIMITS[kind][field]); });
  let last = null;
  for (const { kind, id, fields } of Object.values(byThing)) {
    const url = kind === 'exhibition' ? base : kind === 'piece' ? `${base}/pieces/${id}` : `${base}/works/${id}`;
    last = (await axiosInstance.patch(url, fields, auth())).data?.data || last;
  }
  return last;
}

function GalleryTranslations({ data, lang, onLangChange, base, auth, onApply }) {
  const { t } = useTranslation();
  const { showSuccess, showError, showInfo } = useUI();
  const all = useMemo(() => entries(data), [data]);
  const saved = useMemo(() => Object.fromEntries(all.map(([kind, id, field, , tr]) => [keyOf(kind, id, field), parseTranslations(tr)[lang]?.[field] || ''])), [all, lang]);
  const [values, setValues] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(false);
  // Another language, or the exhibition saved: start from what's stored.
  useEffect(() => { setValues(saved); setMade(false); }, [saved]);
  const dirty = Object.keys(values).some((k) => (values[k] ?? '') !== (saved[k] ?? ''));
  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  const filled = galleryLangsFilled(data);

  const translate = async (source, target, onProgress) => {
    const todo = all.filter(([kind, id, field, original]) => hasText(original) && !hasText(values[keyOf(kind, id, field)]));
    if (!todo.length) {
      showInfo(t('mt.nothing', { lang: LANG_NAMES[target], defaultValue: 'No hay nada que traducir: lo que hay en {{lang}} ya está escrito, o el original está vacío.' }));
      return;
    }
    try {
      const out = await translateJobs(todo.map(([, , , original]) => textJob(original)), source, target, onProgress);
      setValues((v) => {
        const next = { ...v };
        todo.forEach(([kind, id, field], i) => { next[keyOf(kind, id, field)] = out[i].slice(0, LIMITS[kind][field]); });
        return next;
      });
      setMade(true);
      showSuccess(t('gallery.tr.done', 'Traducción hecha: léela, corrígela y pulsa «Guardar la traducción».'));
    } catch (err) {
      showError(err.message || t('mt.error', 'No se pudo traducir'));
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      const d = await saveTexts({ data, lang, values, base, auth });
      if (d) onApply(d);
      showSuccess(t('gallery.tr.saved', 'Traducción guardada'));
    } catch (err) {
      showError(err.response?.data?.error || t('gallery.mine.error', 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  };

  const field = (kind, id, name, original, label, { rows = 0 } = {}) => {
    const key = keyOf(kind, id, name);
    const max = LIMITS[kind][name];
    const props = {
      id: `tr-${kind}-${id}-${name}`,
      lang,
      value: values[key] ?? '',
      maxLength: max,
      placeholder: original || '',
      onChange: (e) => set(key, e.target.value)
    };
    return (
      <div className="gallery-form__field">
        <label htmlFor={props.id}>{label} ({LANG_NAMES[lang]})</label>
        {rows ? <textarea rows={rows} {...props} /> : <input type="text" {...props} />}
        {hasText(original)
          ? <span className="tr-original">{t('contentLang.original', 'Original')}: {original}</span>
          : <span className="tr-original">{t('gallery.tr.noOriginal', 'Sin texto en el original.')}</span>}
      </div>
    );
  };

  return (
    <div className="gallery-tr">
      <TranslateBar value={lang} onChange={onLangChange} filled={filled} onTranslate={translate} made={made} idPrefix="gallery-tr"
        hint={t('gallery.tr.hint', { lang: LANG_NAMES[lang], defaultValue: 'Los textos de tu exposición en {{lang}}. Las imágenes, las obras y su orden son los mismos en todos los idiomas: se cambian en ES. Lo que dejes vacío se leerá en el original.' })} />
      <form className="gallery-form gallery-tr__form" onSubmit={(e) => { e.preventDefault(); if (dirty) save(); }}>
        {field('exhibition', 0, 'title', data.title, t('gallery.mine.exhibitionTitle', 'Título de la exposición'))}
        {field('exhibition', 0, 'statement', data.statement, t('gallery.mine.statement', 'Texto de presentación'), { rows: 5 })}
        {(data.pieces || []).map((p, pi) => (
          <fieldset key={p.id_piece} className="gallery-tr__piece">
            <legend>{t('gallery.mine.pieceNumber', { n: pi + 1, defaultValue: 'Obra {{n}}' })}</legend>
            {field('piece', p.id_piece, 'title', p.title_piece, t('gallery.mine.pieceTitle', 'Título de la obra'))}
            {p.works.map((w) => (
              <div key={w.id_work} className="gallery-tr__work">
                <img src={workImageUrl(w.image)} alt="" />
                <div className="gallery-tr__work-texts">
                  {field('work', w.id_work, 'title', w.title_work, t('gallery.mine.workTitle', 'Título'))}
                  {field('work', w.id_work, 'description', w.description_work, t('gallery.mine.workDescription', 'Descripción'), { rows: 3 })}
                </div>
              </div>
            ))}
          </fieldset>
        ))}
        <button type="submit" className="gallery-btn gallery-btn--primary" disabled={!dirty || busy}>
          <Save size={16} aria-hidden="true" /> {t('gallery.tr.save', 'Guardar la traducción')}
        </button>
        <p className="gallery-form__hint">{t('gallery.tr.reviewNote', 'Como cualquier cambio, la traducción vuelve a pasar por la revisión de los super admins.')}</p>
      </form>
    </div>
  );
}

export default GalleryTranslations;
