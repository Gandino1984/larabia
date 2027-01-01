// front-end/src/hooks/useViewMemory.js
//
// Each page of the magazine is an entry of the browser's history
// (utils/viewMemory.js): this keeps the one that's open, adds one as the
// reader goes on, and opens the one «back», «forward» or a reload lead to —
// with its article, project, workshop or profile, its tab or its filters, and
// as far down as it was.
// Returns `restoring`: on its way back after a reload (App.jsx keeps the
// loading screen), and `turn`: how many times a page has been opened from the
// history (its key in App.jsx, so it starts again from what was kept).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../utils/axiosConfig';
import { useAuth } from '../app_context/AuthContext';
import { useUI } from '../app_context/UIContext';
import { useMagazine } from '../app_context/MagazineContext';
import { useWorkshop } from '../app_context/WorkshopContext';
import { useSectionCatalog } from '../app_context/useSectionCatalog';
import { sectionLabel } from '../utils/sections';
import {
  allowedView, entryNow, entryOf, forgetAtLoad, hasPageBehind, isPageLink, isReplacing, keepPlace, keepScroll, openEntry,
  pageKey, pagesBehind, partAtLoad, partsOnScreen, placeAtLoad, pushPlace, samePage, scrollAtLoad, stepTo, leaveSteps, wasAsked,
  whatBeforeLeaving, withoutMissing
} from '../utils/viewMemory';
import { pageTitle, tabTitle } from '../utils/pageNames';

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
  // With pages behind, «Volver» goes to them; if not, where it leads.
  const pages = hasPageBehind() ? [place.view] : pagesBehind(place);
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

// What each page shows, as it was: no need to ask for it again.
const SHOWS = { articleDetail: 'article', projectDetail: 'project', workshopDetail: 'workshop' };
// These start from what the server has now.
const ASKED_AGAIN = ['editor', 'workshopEditor', 'authorEditor', 'authorProfile'];
const ITEM_PAGES = ['articleDetail', 'projectDetail', 'workshopDetail', 'authorProfile', 'authorEditor', 'editor', 'workshopEditor'];

export default function useViewMemory({ preview = false } = {}) {
  const { place: uiPlace, returnToPlace } = useUI();
  const { currentUser, isSuperAdmin, loading: authLoading } = useAuth();
  const { selectedArticle, setSelectedArticle, selectedProject, setSelectedProject } = useMagazine();
  const { selectedWorkshop, setSelectedWorkshop } = useWorkshop();
  const { t, i18n } = useTranslation();
  const [restoring, setRestoring] = useState(() => !!placeAtLoad() && placeAtLoad().view !== 'home');
  const [turn, setTurn] = useState(0);

  const now = JSON.stringify({
    ...uiPlace,
    article: selectedArticle?.id_article || null,
    project: selectedProject?.id_project || null,
    workshop: selectedWorkshop?.id_workshop || null,
    preview
  });
  const shows = { article: selectedArticle, project: selectedProject, workshop: selectedWorkshop };
  const reader = currentUser?.id_user || null;
  const catalog = useSectionCatalog();
  const section = uiPlace.articlesSection ? sectionLabel(uiPlace.articlesSection, catalog) : '';
  const title = pageTitle(uiPlace, { ...shows, section }, i18n.language);

  const seen = useRef(new Map()); // n → what its page showed
  const shownAt = useRef(entryNow().n || 0); // the entry on screen
  const scrollY = useRef(0);
  const shownTitle = useRef('');
  const arriving = useRef(isPageLink(window.location.search)); // by a link: its page comes first
  const loading = useRef(null); // the entry being asked for; the page before, still on screen
  const settling = useRef(false); // what opens now is the entry that's open
  const returning = useRef(false); // closed, towards the page behind, already on screen
  const staying = useRef(null); // back on the page: what to do there

  // ── Opening an entry ──
  const open = (found, saved) => {
    loading.current = null;
    if (found.place.view !== saved.view) forgetAtLoad();
    if (found.article) setSelectedArticle(found.article);
    if (found.project) setSelectedProject(found.project);
    if (found.workshop) setSelectedWorkshop(found.workshop);
    // The creator takes the publication to edit from there.
    if (found.creator?.draft) setSelectedArticle(found.creator.draft);
    returnToPlace(found.place, found);
    settling.current = true;
    setTurn((n) => n + 1);
    setRestoring(false);
  };
  const openSaved = (entry) => {
    const saved = entry.place;
    const n = entry.n || 0;
    shownAt.current = n;
    const view = allowedView(saved.view, !!currentUser);
    const what = SHOWS[view];
    if (view === saved.view && !ASKED_AGAIN.includes(view)) {
      const kept = seen.current.get(n);
      const item = what && kept?.reader === reader && kept.key === pageKey(saved) ? kept.item : null;
      if (!what || item) {
        // The one in memory may be newer (edited meanwhile).
        const same = item && pageKey({ ...saved, [what]: shows[what]?.[`id_${what}`] }) === pageKey(saved);
        open({ place: saved, ...(what ? { [what]: same ? shows[what] : item } : {}) }, saved);
        return;
      }
    }
    const mine = { leaving: JSON.parse(now) };
    loading.current = mine;
    const then = (found) => { clearTimeout(timer); if (loading.current === mine) open(found, saved); };
    const instead = () => then({ place: withoutMissing({ ...saved, view }, ITEM_PAGES) });
    const timer = setTimeout(instead, MAX_WAIT);
    loadPlace(saved, { currentUser, isSuperAdmin }).then(then, instead);
  };

  // A reload: the page that was open.
  const started = useRef(false);
  useEffect(() => {
    if (!restoring || authLoading || started.current) return;
    started.current = true;
    openSaved(entryNow());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoring, authLoading]);

  // ── Keeping the one on screen ──
  // Before the pages' own effects: what they keep (useKeptPart) goes to theirs.
  useLayoutEffect(() => {
    if (restoring || returning.current) return;
    const next = JSON.parse(now);
    const entry = entryNow();
    const goOn = () => {
      pushPlace(next, entry.place && { view: entry.place.view, key: pageKey(entry.place), title: shownTitle.current });
      shownAt.current = entryNow().n || 0;
      [...seen.current.keys()].forEach((n) => { if (n >= shownAt.current) seen.current.delete(n); });
    };
    if (loading.current) {
      if (samePage(loading.current.leaving, next)) return; // not there yet
      loading.current = null; // they went somewhere else meanwhile
      shownTitle.current = '';
      goOn();
    } else if (settling.current) {
      settling.current = false;
      keepPlace(next);
    } else {
      const moves = !!entry.place && !samePage(entry.place, next);
      const step = moves && (arriving.current || isReplacing()) ? 'replace' : stepTo(entry.place, next, entry.from);
      if (moves) arriving.current = false;
      if (step === 'push') {
        keepScroll(entry.n || 0, scrollY.current);
        goOn();
      } else if (step === 'return') {
        returning.current = true;
        window.history.back();
        return;
      } else keepPlace(next);
    }
    shownTitle.current = title;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, restoring, turn, title]);

  // What it shows, for when they come back.
  useLayoutEffect(() => {
    if (restoring || loading.current || returning.current) return;
    const { n = 0, place } = entryNow();
    const what = SHOWS[place?.view];
    if (what && shows[what]) seen.current.set(n, { reader, key: pageKey(place), item: shows[what] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, restoring, turn, reader, selectedArticle, selectedProject, selectedWorkshop]);

  // The tab's name, and the page's in the list of the browser's «back».
  useEffect(() => {
    if (!restoring) document.title = tabTitle(uiPlace.view, title, t);
  }, [restoring, turn, uiPlace.view, title, t, i18n.language]);

  // ── «Back» and «forward» ──
  const onPop = (e) => {
    const entry = entryOf(e.state);
    if (!entry?.place) return;
    if (staying.current) {
      const then = staying.current;
      staying.current = null;
      then();
      return;
    }
    if (returning.current) {
      returning.current = false;
      shownAt.current = entry.n || 0;
      shownTitle.current = title;
      keepPlace(JSON.parse(now), { parts: partsOnScreen() });
      return;
    }
    const steps = shownAt.current - (entry.n || 0);
    const already = wasAsked();
    if (steps && !already && !loading.current) {
      const instead = whatBeforeLeaving();
      if (instead) {
        // Back on the entry of the page that stays, and then it's dealt with.
        staying.current = async () => { if (await instead()) leaveSteps(-steps); };
        window.history.go(steps);
        return;
      }
    }
    if (!loading.current) keepScroll(shownAt.current, scrollY.current);
    openEntry(entry);
    if (authLoading) return; // the magazine is still loading: it opens then
    openSaved(entry);
  };
  const latest = useRef(onPop);
  latest.current = onPop;
  const pop = useCallback((e) => latest.current(e), []);
  useEffect(() => {
    const scrolled = () => { scrollY.current = window.scrollY; };
    window.addEventListener('popstate', pop);
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      window.removeEventListener('popstate', pop);
      window.removeEventListener('scroll', scrolled);
    };
  }, [pop]);

  return { restoring, turn };
}

const HOLD = 100; // how often it looks
const SETTLED = 12; // times in a row with nothing moving
const GIVE_UP = 8000;

/** How far down it was: kept as the magazine closes and, once the page is on
 *  screen (`ready`) and long enough, back there — unless the reader moves
 *  first. `turn`: a page opened from the history. */
export function useScrollMemory(ready, turn) {
  useEffect(() => {
    const leaving = () => keepScroll();
    const hidden = () => { if (document.visibilityState === 'hidden') keepScroll(); };
    window.addEventListener('pagehide', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const y = scrollAtLoad();
    if (!y) {
      if (turn) window.scrollTo({ top: 0, behavior: 'instant' });
      return undefined;
    }
    const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const began = Date.now();
    let calm = 0;
    let height = 0;
    const look = () => {
      const long = document.documentElement.scrollHeight - window.innerHeight;
      const there = Math.abs(window.scrollY - y) <= 2;
      if (long >= y && !there) window.scrollTo({ top: y, behavior: 'instant' });
      calm = there && long === height ? calm + 1 : 0;
      height = long;
      if (calm >= SETTLED || Date.now() - began > GIVE_UP) stop();
    };
    const timer = setInterval(look, HOLD);
    const stop = () => {
      clearInterval(timer);
      moves.forEach((move) => window.removeEventListener(move, stop, true));
    };
    moves.forEach((move) => window.addEventListener(move, stop, { capture: true, passive: true }));
    look();
    return stop;
  }, [ready, turn]);
}
