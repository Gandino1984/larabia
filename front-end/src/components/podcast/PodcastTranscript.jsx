// front-end/src/components/podcast/PodcastTranscript.jsx
//
// The podcast, to be read: folded under the player and only asked for when
// it's opened. Each paragraph says when it's heard; pressing it takes the
// audio there. While it plays, the one being heard is marked and kept in view
// (not while the reader is moving through the text).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { LANG_NAMES } from '../../utils/contentLang';
import { clock, getTranscript } from './podcastData';
import './PodcastTranscript.css';

const HANDS_OFF = 5000; // after the reader moves the text

/**
 * @param idBlock  the podcast's block
 * @param info     block.podcast.transcript: { status, lang, reviewed, available }
 * @param time     seconds being heard; `playing`: it's playing
 * @param onGo     (seconds) play from there
 */
export default function PodcastTranscript({ idBlock, info, time, playing, onGo }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(null); // { segments, lang, reviewed }
  const [failed, setFailed] = useState(false);
  const list = useRef(null);
  const touched = useRef(0);

  useEffect(() => { setOpen(false); setText(null); }, [idBlock]);
  useEffect(() => {
    if (!open || text) return undefined;
    let here = true;
    setFailed(false);
    getTranscript(idBlock)
      .then((data) => { if (here) setText(data); })
      .catch(() => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [open, text, idBlock]);

  const segments = text?.segments || [];
  let now = -1;
  if (time > 0) for (let i = 0; i < segments.length && segments[i].s <= time + 0.2; i += 1) now = i;

  useEffect(() => {
    const box = list.current;
    const el = box?.children[now];
    if (!open || !playing || !el || Date.now() - touched.current < HANDS_OFF) return;
    const top = el.offsetTop - box.clientHeight / 3;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' });
  }, [now, open, playing]);

  if (!info?.available) {
    // On its way: it's said, there's nothing to open yet. Not published
    // (status 'hidden'): nothing.
    return ['queued', 'running'].includes(info?.status)
      ? <p className="podcast-text__coming">{t('podcast.transcript.coming', 'La transcripción se está preparando: podrás leerla aquí dentro de un rato.')}</p>
      : null;
  }

  const hands = () => { touched.current = Date.now(); };
  return (
    <section className={`podcast-text ${open ? 'is-open' : ''}`}>
      <button type="button" className="podcast-text__toggle" aria-expanded={open} aria-controls={`podcast-text-${idBlock}`} onClick={() => setOpen((v) => !v)}>
        <span>{t('podcast.transcript.read', 'Leer la transcripción')}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="podcast-text__body" id={`podcast-text-${idBlock}`}>
          <p className="podcast-text__note">
            {info.reviewed
              ? t('podcast.transcript.reviewedNote', { lang: LANG_NAMES[info.lang], defaultValue: '{{lang}} · Transcripción revisada.' })
              : t('podcast.transcript.autoNote', { lang: LANG_NAMES[info.lang], defaultValue: '{{lang}} · Transcripción automática: puede tener errores.' })}
            {' '}{t('podcast.transcript.press', 'Pulsa un párrafo para escucharlo.')}
          </p>
          {failed && <p className="podcast-text__note" role="alert">{t('podcast.transcript.failed', 'No se ha podido cargar la transcripción.')}</p>}
          {!text && !failed && <p className="podcast-text__note" role="status">{t('common.states.loading', 'Cargando')}…</p>}
          {text && (
            <ol ref={list} className="podcast-text__list" lang={text.lang} tabIndex={0} aria-label={t('podcast.transcript.title', 'Transcripción')}
              onWheel={hands} onTouchMove={hands} onKeyDown={hands}>
              {segments.map((p, i) => (
                <li key={`${p.s}-${i}`} className={i === now ? 'is-now' : ''} aria-current={i === now ? 'true' : undefined}>
                  <button type="button" onClick={() => onGo(p.s)}>
                    <span className="podcast-text__time">{clock(p.s)}</span>
                    <span className="podcast-text__words">{p.t}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
