// front-end/src/components/admin/PodcastEditor.jsx
//
// A podcast in the creator (step 4): its audio, its number in the series and
// its transcript. The text that goes with it is written under it, in blocks,
// like an article's. The player is the readers' own, to hear it as they will.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioLines } from 'lucide-react';
import { useUI } from '../../app_context/UIContext';
import LoadFailBoundary from '../common/LoadFailBoundary';
import { AUDIO_ACCEPT, isAcceptedAudio } from '../../utils/audioUpload';
import { CONTENT_LANGS, LANG_NAMES } from '../../utils/contentLang';
import { audioSrc, getNextEpisode, getPodcastAudio, isTranscriptPublished, lasts, parsePodcast } from '../podcast/podcastData';
import PodcastTranscriptEditor from './PodcastTranscriptEditor';
import './PodcastEditor.css';
const PodcastPlayer = lazy(() => import('../podcast/PodcastPlayer'));

/**
 * @param block     the podcast's block (podcast_data: { audioId, episode, reviewed, transcript })
 * @param onChange  (patch of the block)
 * @param upload    usePodcastUpload()
 * @param project   { id } of the series it goes in ('new': being created), or null
 * @param ownId     its id_article
 * @param mainLang  the language it's written in: the one it's probably spoken in
 */
export default function PodcastEditor({ block, onChange, upload, project, ownId, mainLang, title }) {
  const { t } = useTranslation();
  const { showError } = useUI();
  const data = parsePodcast(block?.podcast_data) || {};
  const { audioId } = data;
  const { job } = upload;
  const player = useRef(null);
  const [audio, setAudio] = useState(null); // { audioId, duration, peaks, transcript }
  const [missing, setMissing] = useState(false);
  const [spoken, setSpoken] = useState(mainLang);
  const [over, setOver] = useState(false);
  const published = isTranscriptPublished(data);
  const setData = (patch) => onChange({ podcast_data: { ...data, ...patch } });

  useEffect(() => {
    setAudio(null);
    setMissing(false);
    if (!audioId) return undefined;
    let here = true;
    getPodcastAudio(audioId)
      .then((a) => { if (here) setAudio(a); })
      .catch(() => { if (here) setMissing(true); });
    return () => { here = false; };
  }, [audioId]);

  // Its number: the next one of the series, until its author says otherwise.
  const [series, setSeries] = useState(null); // { next, taken }
  const projectId = project?.id || null;
  useEffect(() => {
    setSeries(null);
    if (!projectId) return undefined;
    if (projectId === 'new') {
      setSeries({ next: 1, taken: [] });
      return undefined;
    }
    let here = true;
    getNextEpisode(projectId).then((s) => { if (here) setSeries(s); }).catch(() => { /* it's written by hand */ });
    return () => { here = false; };
  }, [projectId]);
  const others = (series?.taken || []).filter((e) => e.id_article !== ownId);
  const next = Math.max(0, ...others.map((e) => e.episode)) + 1;
  useEffect(() => {
    if (series && data.episode === undefined) setData({ episode: ownId ? next : series.next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series]);
  const clash = data.episode !== null && data.episode !== undefined && others.some((e) => e.episode === data.episode);

  const take = (file) => {
    if (!file) return;
    if (!isAcceptedAudio(file)) {
      showError(t('audio.upload.badFormat', { name: file.name, defaultValue: 'Formato de audio no admitido: {{name}}. Usa WAV, FLAC, MP3, M4A, OGG…' }));
      return;
    }
    if (audioId && !window.confirm(t('podcast.editor.confirmReplace', 'El audio nuevo sustituirá al que hay, y su transcripción se hará de nuevo. ¿Continuar?'))) return;
    upload.start(file, audioId && audio ? audio.transcript.lang : spoken);
  };
  const picker = (id, children, className) => (
    <>
      <input type="file" id={id} className="podcast-edit__file" accept={AUDIO_ACCEPT}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; take(file); }} />
      <label htmlFor={id} className={className}>{children}</label>
    </>
  );

  return (
    <div className="podcast-edit">
      {job ? (
        <div className="podcast-edit__job" role="status">
          <p className="podcast-edit__name">{job.name}</p>
          <div className={`podcast-edit__line ${job.phase === 'work' ? 'is-working' : ''}`} aria-hidden="true">
            <span style={{ transform: `scaleX(${job.phase === 'work' ? 1 : job.progress / 100})` }} />
          </div>
          <p>
            {job.phase === 'up'
              ? t('podcast.editor.uploading', { pct: job.progress, defaultValue: 'Subiendo… {{pct}} %' })
              : t('podcast.editor.working', 'Igualando el volumen y dibujando la onda. Un audio de una hora tarda unos minutos.')}
          </p>
          <p className="podcast-edit__hint">
            {t('podcast.editor.meanwhile', 'Puedes seguir con los otros pasos. No cierres esta página hasta que termine.')}{' '}
            <button type="button" className="pub-link" onClick={upload.cancel}>{t('common.buttons.cancel', 'Cancelar')}</button>
          </p>
        </div>
      ) : !audioId ? (
        <div
          className={`podcast-edit__drop ${over ? 'is-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
        >
          {picker('podcast-audio', (
            <>
              <AudioLines size={34} strokeWidth={1.4} aria-hidden="true" />
              <span>{t('podcast.editor.add', 'Añade el audio')}</span>
            </>
          ), 'podcast-edit__add')}
          <p className="podcast-edit__hint">{t('podcast.editor.formats', 'WAV, MP3, M4A, FLAC u OGG, de cualquier duración. El volumen se iguala solo.')}</p>
          <div className="podcast-edit__spoken" role="group" aria-labelledby="podcast-spoken">
            <span id="podcast-spoken">{t('podcast.editor.spoken', '¿En qué idioma se habla?')}</span>
            <span>
              {CONTENT_LANGS.map((l) => (
                <button key={l} type="button" lang={l} aria-pressed={spoken === l} className={spoken === l ? 'is-selected' : ''} onClick={() => setSpoken(l)}>
                  {LANG_NAMES[l]}
                </button>
              ))}
            </span>
          </div>
        </div>
      ) : (
        <>
          {missing && <p className="podcast-edit__hint" role="alert">{t('podcast.noAudio', 'El audio de este podcast no está disponible ahora mismo.')}</p>}
          {audio && (
            <LoadFailBoundary>
              <Suspense fallback={<div className="podcast-edit__space" />}>
                <PodcastPlayer ref={player} id={audioId} src={audioSrc(audio.audioUrl)} duration={audio.duration} peaks={audio.peaks} title={title} remember={false} />
              </Suspense>
            </LoadFailBoundary>
          )}
          <div className="podcast-edit__facts">
            {projectId && (
              <div className="podcast-edit__number">
                <label htmlFor="podcast-episode">{t('podcast.editor.number', 'Episodio número')}</label>
                <input
                  id="podcast-episode" type="number" inputMode="numeric" min="0" max="9999" step="1"
                  value={data.episode ?? ''}
                  onChange={(e) => {
                    const n = e.target.value === '' ? null : Math.min(9999, Math.max(0, Math.floor(Number(e.target.value))));
                    setData({ episode: Number.isFinite(n) ? n : null });
                  }}
                  aria-describedby={clash ? 'podcast-episode-clash' : undefined}
                />
              </div>
            )}
            <span className="podcast-edit__change">
              {audio && <>{lasts(audio.duration, t)} · </>}
              {picker('podcast-audio-other', t('podcast.editor.change', 'Cambiar el audio'), 'pub-link')}
            </span>
          </div>
          {clash && (
            <p className="podcast-edit__clash" id="podcast-episode-clash" role="status">
              {t('podcast.editor.clash', { n: data.episode, defaultValue: 'En esta serie ya hay un episodio {{n}}.' })}{' '}
              <button type="button" className="pub-link" onClick={() => setData({ episode: next })}>
                {t('podcast.editor.useNext', { n: next, defaultValue: 'Poner el {{n}}' })}
              </button>
            </p>
          )}
          {audio && (
            <label className="podcast-edit__reviewed podcast-edit__publish">
              <input type="checkbox" checked={published} onChange={(e) => setData({ transcript: e.target.checked })} />
              <span>
                <b>{t('podcast.editor.publishText', 'Publicar la transcripción')}</b>
                <span className="podcast-edit__hint">
                  {published
                    ? t('podcast.editor.publishYes', 'Los lectores podrán leerla debajo del reproductor.')
                    : t('podcast.editor.publishNo', 'Los lectores no la verán. Tú la sigues teniendo aquí, por si cambias de idea.')}
                </span>
              </span>
            </label>
          )}
          {audio && (
            <PodcastTranscriptEditor
              key={audioId}
              block={block}
              audio={audio}
              reviewed={data.reviewed === true}
              published={published}
              onChange={onChange}
              onReviewed={(reviewed) => setData({ reviewed })}
              onPlay={(seconds) => player.current?.playFrom(seconds)}
            />
          )}
        </>
      )}
      <p className="podcast-edit__label">{t('podcast.editor.textLabel', 'El texto que lo acompaña (opcional)')}</p>
    </div>
  );
}
