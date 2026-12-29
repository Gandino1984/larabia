// front-end/src/components/admin/usePodcastUpload.js
//
// The upload of a podcast's audio, held by the creator itself (not by step 4):
// an hour of sound takes a while, and its author can go on with the title or
// the tags meanwhile. utils/audioUpload.js, with what a podcast needs besides
// (its wave and its transcript: back-end controllers/podcast/).
import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadAudio, waitForAudio } from '../../utils/audioUpload';

/**
 * → { job, start(file, lang), cancel() }
 *   job: null, or { name, phase: 'up' (with `progress`, %) | 'work', lang }
 * onReady({ audioId, name }) · onError(message)
 */
export default function usePodcastUpload({ userId, onReady, onError }) {
  const [job, setJob] = useState(null);
  const current = useRef(null);
  const tell = useRef({});
  tell.current = { onReady, onError };

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setJob(null);
  }, []);

  const start = async (file, lang) => {
    cancel();
    const mine = new AbortController();
    current.current = mine;
    const still = () => current.current === mine;
    setJob({ name: file.name, phase: 'up', progress: 0, lang });
    try {
      const audioId = await uploadAudio(file, userId, (progress) => {
        if (still()) setJob((j) => j && { ...j, progress, phase: progress >= 100 ? 'work' : 'up' });
      }, { podcast: lang, signal: mine.signal });
      if (!still()) return;
      setJob((j) => j && { ...j, phase: 'work' });
      const s = await waitForAudio(audioId, userId, () => !still());
      if (!still()) return;
      cancel();
      if (s?.status === 'ready') tell.current.onReady({ audioId, name: file.name });
      else tell.current.onError(s?.message);
    } catch (err) {
      if (!still()) return;
      cancel();
      tell.current.onError(err.message);
    }
  };

  // Closing the page would cut it.
  const busy = !!job;
  useEffect(() => {
    if (!busy) return undefined;
    const stay = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [busy]);
  useEffect(() => () => { current.current?.abort(); current.current = null; }, []);

  return { job, start, cancel };
}
