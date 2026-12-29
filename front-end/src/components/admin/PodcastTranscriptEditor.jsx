// front-end/src/components/admin/PodcastTranscriptEditor.jsx
//
// The transcript in the creator: how it's going (it's made on our own server,
// one at a time, in about as long as the audio lasts — the podcast can be
// published before), and the text to correct once it's there, paragraph by
// paragraph, hearing each one. What's corrected is kept on the block
// (podcast_transcript); untouched, readers get the automatic one. Whether
// they get it at all (`published`) is chosen in PodcastEditor: it's made, and
// can be corrected, either way.
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUI } from '../../app_context/UIContext';
import { CONTENT_LANGS, LANG_NAMES } from '../../utils/contentLang';
import { clock, getPodcastAudio, getTranscript, parsePodcast, transcribeAgain } from '../podcast/podcastData';
import { Fold, GrowingText } from './CineKit';

const ASK_MS = 5000;
const PAUSE = 700; // writing: then it goes to the block

const Paragraph = memo(function Paragraph({ i, s, text, lang, label, onText, onPlay }) {
  return (
    <li>
      <button type="button" className="podcast-edit__at" onClick={() => onPlay(s)} aria-label={label} title={label}>{clock(s)}</button>
      <GrowingText line value={text} lang={lang} aria-label={clock(s)} onChange={(e) => onText(i, e.target.value)} />
    </li>
  );
});

export default function PodcastTranscriptEditor({ block, audio, reviewed, published, onChange, onReviewed, onPlay }) {
  const { t } = useTranslation();
  const { showError } = useUI();
  const [state, setState] = useState(audio.transcript); // { status, lang, progress, waiting }
  const [text, setText] = useState(null); // [{ s, e, t }]
  const { audioId } = audio;

  // Where the text comes from: what's been corrected here (podcast_transcript),
  // what was corrected before (on the server), or the automatic one.
  const own = block.podcast_transcript;
  const savedOwn = own === undefined && block.podcast?.transcript?.edited && block.id_block;
  const load = useRef(null);
  load.current = async () => {
    if (own) return JSON.parse(own);
    if (savedOwn) return (await getTranscript(block.id_block)).segments;
    const fresh = await getPodcastAudio(audioId);
    setState(fresh.transcript);
    return fresh.transcript.segments || null;
  };
  const ready = state.status === 'ready' || !!own || !!savedOwn;
  useEffect(() => {
    if (!ready || text) return undefined;
    let here = true;
    load.current().then((segments) => { if (here && segments) setText(segments); })
      .catch(() => { if (here) showError(t('podcast.transcript.failed', 'No se ha podido cargar la transcripción.')); });
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, text]);

  // On its way: how it goes, every few seconds.
  const going = ['queued', 'running'].includes(state.status);
  useEffect(() => {
    if (!going) return undefined;
    let here = true;
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      getPodcastAudio(audioId, { brief: true }).then((a) => { if (here) setState(a.transcript); }).catch(() => { /* next time */ });
    }, ASK_MS);
    return () => { here = false; clearInterval(timer); };
  }, [going, audioId]);

  // To the block, after a pause — or on leaving.
  const latest = useRef({});
  latest.current = { onChange, onPlay };
  const waiting = useRef(null);
  const send = useCallback(() => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    latest.current.onChange({ podcast_transcript: JSON.stringify(waiting.current.next) });
    waiting.current = null;
  }, []);
  useEffect(() => send, [send]);
  const words = useRef(null);
  words.current = text;
  const onText = useCallback((i, t) => {
    const next = words.current.map((p, n) => (n === i ? { ...p, t } : p));
    words.current = next;
    setText(next);
    clearTimeout(waiting.current?.timer);
    waiting.current = { next, timer: setTimeout(send, PAUSE) };
  }, [send]);
  const play = useCallback((s) => latest.current.onPlay(s), []);

  const again = async (lang) => {
    const corrected = own || savedOwn || reviewed;
    if (corrected && !window.confirm(t('podcast.editor.confirmAgain', 'Se perderán las correcciones que has hecho en la transcripción. ¿Continuar?'))) return;
    try {
      const fresh = await transcribeAgain(audioId, lang);
      clearTimeout(waiting.current?.timer);
      waiting.current = null;
      setText(null);
      setState(fresh.transcript);
      if (corrected) {
        onChange({ podcast_transcript: null, podcast_data: { ...parsePodcast(block.podcast_data), reviewed: false } });
      }
    } catch (err) {
      showError(err.response?.data?.error || t('podcast.editor.againFailed', 'No se pudo pedir la transcripción.'));
    }
  };

  const edited = !!own || !!savedOwn;
  const how = going
    ? (state.status === 'running'
      ? t('podcast.editor.running', { pct: state.progress, defaultValue: 'En marcha: {{pct}} %' })
      : state.waiting
        ? t('podcast.editor.queuedAfter', { count: state.waiting, defaultValue: 'En cola: hay {{count}} antes' })
        : t('podcast.editor.queued', 'En cola'))
    : state.status === 'error' && !edited
      ? t('podcast.editor.error', 'No se ha podido hacer')
      : reviewed
        ? t('podcast.editor.stateReviewed', 'Revisada')
        : edited
          ? t('podcast.editor.stateEdited', 'Corregida en parte')
          : t('podcast.editor.stateReady', 'Lista para que la leas');
  const summary = published ? how
    : [(going || state.status === 'error') && !edited && how, t('podcast.editor.notPublished', 'No se publica')].filter(Boolean).join(' · ');

  return (
    <Fold title={t('podcast.transcript.title', 'Transcripción')} summary={summary}>
      {going && (
        <p className="podcast-edit__hint" role="status">
          {t('podcast.editor.goingNote', { lang: LANG_NAMES[state.lang], defaultValue: 'Se está haciendo sola, en {{lang}}, en nuestro servidor. Tarda más o menos lo que dura el audio, y puedes cerrar el editor: sigue por su cuenta.' })}
          {published && <> {t('podcast.editor.goingLater', 'Si publicas antes, aparecerá cuando esté.')}</>}
        </p>
      )}
      {!going && text && (
        <>
          <p className="podcast-edit__hint">
            {t('podcast.editor.readNote', 'La ha escrito una máquina: los nombres propios y las palabras poco comunes suelen fallar. Pulsa el minuto para escuchar cada párrafo. Si vacías uno, desaparece.')}
            {state.lang === 'eu' && <> {t('podcast.editor.basqueNote', 'En euskera se equivoca más: conviene leerla entera.')}</>}
          </p>
          {text.length ? (
            <ol className="podcast-edit__text">
              {text.map((p, i) => (
                <Paragraph key={`${p.s}-${i}`} i={i} s={p.s} text={p.t} lang={state.lang} onText={onText} onPlay={play}
                  label={t('podcast.editor.hear', { at: clock(p.s), defaultValue: 'Escuchar desde {{at}}' })} />
              ))}
            </ol>
          ) : <p className="podcast-edit__hint">{t('podcast.editor.noWords', 'No se ha reconocido ninguna palabra en este audio.')}</p>}
          {published && text.length > 0 && (
            <label className="podcast-edit__reviewed">
              <input type="checkbox" checked={reviewed} onChange={(e) => onReviewed(e.target.checked)} />
              <span>{t('podcast.editor.reviewed', 'La he leído entera y está bien (los lectores dejarán de ver el aviso de «automática»)')}</span>
            </label>
          )}
        </>
      )}
      <p className="podcast-edit__again">
        <span>{going ? t('podcast.editor.otherLang', '¿Se habla en otro idioma?') : t('podcast.editor.again', 'Volver a hacerla en')}</span>
        {CONTENT_LANGS.filter((l) => !going || l !== state.lang).map((l) => (
          <button key={l} type="button" className="pub-link" onClick={() => again(l)}>{LANG_NAMES[l]}</button>
        ))}
      </p>
    </Fold>
  );
}
