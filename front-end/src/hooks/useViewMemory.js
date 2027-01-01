// front-end/src/hooks/useViewMemory.js
//
// Reloading the page stays where it was (utils/viewMemory.js): this keeps the
// page that's open and, when the magazine loads again in the same tab, goes
// back to it — asking for its article, project, workshop or profile, and for
// those of the pages behind it, so «Volver» works too.
// Returns `restoring`: on its way back (App.jsx keeps the loading screen).
import { useEffect, useRef, useState } from 'react';
import axiosInstance from '../utils/axiosConfig';
import { useAuth } from '../app_context/AuthContext';
import { useUI } from '../app_context/UIContext';
import { useMagazine } from '../app_context/MagazineContext';
import { useWorkshop } from '../app_context/WorkshopContext';
import {
  allowedView, forgetAtLoad, keepPlace, keepScroll, pagesBehind, partAtLoad, placeAtLoad, scrollAtLoad, withoutMissing
} from '../utils/viewMemory';

const MAX_WAIT = 12000; // no answer: the nearest page that needs none

/** Everything a place needs, from the server: { place, article, project… }. */
async function loadPlace(saved, { currentUser, isSuperAdmin }) {
  const headers = currentUser ? { 'x-user-id': currentUser.id_user } : {};
  const get = (url) => axiosInstance.get(url, { headers }).then((res) => res.data?.data || null, () => null);
  const byUser = (list, id) => (list || []).find((p) => p.user_id === id) || null;
  const profileOf = async (id) => byUser(await get('/author-profile'), id)
    || (isSuperAdmin ? byUser(await get('/author-profile/all'), id) : null);
  // The profile a super admin was editing — or writing, for who has none.
  const editedProfile = async (id) => {
    const profile = byUser(await get('/author-profile/all'), id);
    if (profile) return profile;
    const user = ((await get('/user/editors')) || []).find((u) => u.id_user === id);
    return user ? { _noProfile: true, user, user_id: id } : null;
  };

  const place = { ...saved, view: allowedView(saved.view, !!currentUser) };
  const pages = pagesBehind(place);
  const creator = place.view === 'editor' ? partAtLoad('creator') : null;
  const workshopEditor = place.view === 'workshopEditor' ? partAtLoad('workshopEditor') : null;
  const when = (needed, load) => (needed ? load() : null);

  const [article, project, workshop, profile, editingProfile, draft, draftProject, editedWorkshop] = await Promise.all([
    when(pages.includes('articleDetail') && place.article, () => get(`/magazine-article/by-id/${place.article}`)),
    when(pages.includes('projectDetail') && place.project, () => get(`/magazine-project/by-id/${place.project}`)),
    when(pages.includes('workshopDetail') && place.workshop && currentUser, () => get(`/magazine-workshop/by-id/${place.workshop}`)),
    when(pages.includes('authorProfile') && place.profile, () => profileOf(place.profile)),
    when(place.view === 'authorEditor' && place.editingProfile && isSuperAdmin, () => editedProfile(place.editingProfile)),
    when(creator?.article && creator.view !== 'mine', () => get(`/magazine-article/by-id/${creator.article}`)),
    when(creator?.project, () => get(`/magazine-project/by-id/${creator.project}`)),
    when(workshopEditor?.workshop, () => get(`/magazine-workshop/by-id/${workshopEditor.workshop}`))
  ]);

  const missing = [
    !article && 'articleDetail', !project && 'projectDetail', !workshop && 'workshopDetail', !profile && 'authorProfile',
    place.editingProfile && !editingProfile && 'authorEditor'
  ].filter(Boolean);
  return {
    place: withoutMissing(place, missing),
    article, project, workshop, profile, editingProfile,
    // The draft is gone: «Mis publicaciones» / «Mis talleres».
    creator: creator && { ...creator, view: creator.article && !draft ? 'mine' : creator.view, draft, draftProject },
    workshopEditor: workshopEditor && { ...workshopEditor, view: workshopEditor.workshop && !editedWorkshop ? 'mine' : workshopEditor.view, editing: editedWorkshop }
  };
}

export default function useViewMemory({ preview = false } = {}) {
  const { place: uiPlace, returnToPlace } = useUI();
  const { currentUser, isSuperAdmin, loading: authLoading } = useAuth();
  const { selectedArticle, setSelectedArticle, selectedProject, setSelectedProject } = useMagazine();
  const { selectedWorkshop, setSelectedWorkshop } = useWorkshop();
  const [restoring, setRestoring] = useState(() => !!placeAtLoad() && placeAtLoad().view !== 'home');

  const started = useRef(false);
  useEffect(() => {
    if (!restoring || authLoading || started.current) return;
    started.current = true;
    const saved = placeAtLoad();
    let over = false;
    const open = (found) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      if (found.place.view !== saved.view) forgetAtLoad();
      if (found.article) setSelectedArticle(found.article);
      if (found.project) setSelectedProject(found.project);
      if (found.workshop) setSelectedWorkshop(found.workshop);
      // The creator takes the publication to edit from there.
      if (found.creator?.draft) setSelectedArticle(found.creator.draft);
      returnToPlace(found.place, found);
      setRestoring(false);
    };
    const instead = () => open({ place: withoutMissing({ ...saved, view: allowedView(saved.view, !!currentUser) }, ['articleDetail', 'projectDetail', 'workshopDetail', 'authorProfile', 'authorEditor', 'editor', 'workshopEditor']) });
    const timer = setTimeout(instead, MAX_WAIT);
    loadPlace(saved, { currentUser, isSuperAdmin }).then(open, instead);
  }, [restoring, authLoading, currentUser, isSuperAdmin, returnToPlace, setSelectedArticle, setSelectedProject, setSelectedWorkshop]);

  const now = JSON.stringify({
    ...uiPlace,
    article: selectedArticle?.id_article || null,
    project: selectedProject?.id_project || null,
    workshop: selectedWorkshop?.id_workshop || null,
    preview
  });
  useEffect(() => { if (!restoring) keepPlace(JSON.parse(now)); }, [restoring, now]);

  return restoring;
}

const HOLD = 100; // how often it looks
const SETTLED = 12; // times in a row with nothing moving
const GIVE_UP = 8000;

/** How far down it was: kept as the page closes and, once it's on screen
 *  (`ready`) and long enough, back there — unless the reader moves first. */
export function useScrollMemory(ready) {
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') keepScroll(); };
    window.addEventListener('pagehide', keepScroll);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', keepScroll);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  useEffect(() => {
    const y = ready ? scrollAtLoad() : 0;
    if (!y) return undefined;
    const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const began = Date.now();
    let calm = 0;
    let height = 0;
    const timer = setInterval(() => {
      const long = document.documentElement.scrollHeight - window.innerHeight;
      const there = Math.abs(window.scrollY - y) <= 2;
      if (long >= y && !there) window.scrollTo({ top: y, behavior: 'instant' });
      calm = there && long === height ? calm + 1 : 0;
      height = long;
      if (calm >= SETTLED || Date.now() - began > GIVE_UP) stop();
    }, HOLD);
    const stop = () => {
      clearInterval(timer);
      moves.forEach((move) => window.removeEventListener(move, stop, true));
    };
    moves.forEach((move) => window.addEventListener(move, stop, { capture: true, passive: true }));
    return stop;
  }, [ready]);
}
