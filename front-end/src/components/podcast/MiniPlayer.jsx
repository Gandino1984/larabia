// front-end/src/components/podcast/MiniPlayer.jsx
//
// What's being listened to, at the foot of every page: it stays while the
// reader goes around the magazine, and leads back to the podcast. It isn't
// there while the big player is in view (it'd be the same thing twice), nor in
// a comic's full screen. In the editors the podcast waits, paused.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, RotateCcw, RotateCw, X } from 'lucide-react';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { articleProjectTitle, articleTitle } from '../../utils/contentLang';
import { adminImageUrl } from '../admin/permissions/AdminKit';
import { BACK, FORWARD, leave, useNow, usePlayback } from './playback';
import { clock } from './podcastData';
import './MiniPlayer.css';

function Bar({ playback }) {
  const { t, i18n } = useTranslation();
  const { setSelectedArticle } = useMagazine();
  const { navigateToArticle } = useUI();
  const { playing, waiting, failed, time, seen } = usePlayback(playback);
  const { article, title } = playback.piece;
  const { total } = playback;

  // The page makes room for it (App.css, Chat.css).
  useEffect(() => {
    if (seen) return undefined;
    document.documentElement.classList.add('is-listening');
    return () => document.documentElement.classList.remove('is-listening');
  }, [seen]);
  if (seen) return null;

  const name = articleTitle(article, i18n.language) || title;
  const episode = article?.podcast?.episode;
  const of = article?.project_id ? articleProjectTitle(article, i18n.language) : '';
  const open = () => {
    const player = playback.attached && document.querySelector('.podcast-player');
    if (player) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      player.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      return;
    }
    setSelectedArticle(article);
    navigateToArticle();
  };
  const playLabel = playing ? t('podcast.pause', 'Pausar') : t('podcast.play', 'Escuchar');
  const back = t('podcast.back', { n: BACK, defaultValue: 'Atrás {{n}} segundos' });
  const forward = t('podcast.forward', { n: FORWARD, defaultValue: 'Adelante {{n}} segundos' });
  const close = t('podcast.mini.close', 'Dejar de escuchar');

  return (
    // Its keys are its own: a comic behind doesn't turn the page with them.
    <aside className={`mini-player ${waiting ? 'is-waiting' : ''}`} aria-label={t('podcast.mini.label', 'Lo que estás escuchando')} onKeyDown={(e) => e.stopPropagation()}>
      <input type="range" className="mini-player__line" min="0" max={Math.round(total) || 1} step="1" value={Math.round(time)}
        style={{ '--heard': `${total ? Math.min(100, (time / total) * 100) : 0}%` }}
        onChange={(e) => playback.go(Number(e.target.value))}
        aria-label={t('podcast.position', 'Punto de la escucha')}
        aria-valuetext={t('podcast.positionOf', { at: clock(time), total: clock(total), defaultValue: '{{at}} de {{total}}' })} />
      <div className="mini-player__in">
        <button type="button" className="mini-player__piece" onClick={open} title={t('podcast.mini.open', 'Ir al podcast')}>
          <img src={adminImageUrl(article?.cover_image_article) || '/logoFondoNegro.jpg'} alt=""
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/logoFondoNegro.jpg'; }} />
          <span className="mini-player__text">
            <span className="mini-player__title">{name}</span>
            <span className="mini-player__where" role={failed ? 'alert' : undefined}>
              {failed ? t('podcast.mini.failed', 'No se puede reproducir ahora mismo') : (
                <>
                  <span className="mini-player__time">{clock(time)} / {clock(total)}</span>
                  {episode !== null && episode !== undefined && of && ` · ${t('podcast.episode', { n: episode, defaultValue: 'Episodio {{n}}' })}`}
                  {of && ` · ${of}`}
                </>
              )}
            </span>
          </span>
        </button>
        <button type="button" className="mini-player__jump" onClick={() => playback.by(-BACK)} aria-label={back} title={back}>
          <RotateCcw size={18} aria-hidden="true" /><span aria-hidden="true">{BACK}</span>
        </button>
        <button type="button" className="mini-player__play" onClick={playback.toggle} aria-label={playLabel} title={playLabel}>
          {playing ? <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
        </button>
        <button type="button" className="mini-player__jump" onClick={() => playback.by(FORWARD)} aria-label={forward} title={forward}>
          <span aria-hidden="true">{FORWARD}</span><RotateCw size={18} aria-hidden="true" />
        </button>
        <button type="button" className="mini-player__close" onClick={() => leave(playback)} aria-label={close} title={close}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

/** `editing`: an editor is open. `hidden`: a comic has the whole screen. */
export default function MiniPlayer({ editing = false, hidden = false }) {
  const now = useNow();
  useEffect(() => { if (editing) now?.pause(); }, [editing, now]);
  return now && !editing && !hidden ? <Bar key={now.id} playback={now} /> : null;
}
