// front-end/src/components/admin/useDraftAutosave.js
//
// The creator's drafts save themselves (2026-12-28): a few seconds after the
// last change, on changing step, on leaving the creator and when the tab goes
// to the background. The rules:
//   - ONLY drafts. Saving something in review or published sends it (back) to
//     review, so that's always somebody's decision. The server refuses these
//     requests (`?draft=1`) if the article stopped being a draft meanwhile
//     (back-end utils/onlyDraft.js).
//   - It never touches what's being written: the ids the server gives are kept
//     here (`ids`), not in the blocks, so nothing is redrawn while typing.
//   - Only what changed is sent, field by field, and only blocks that were
//     removed here are deleted: the same draft open in two places doesn't lose
//     what was done in the other one.
//   - One save at a time (the button's too): a draft is created once.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import axiosInstance from '../../utils/axiosConfig';
import { blockFields, blockKey, changedFields, isBlockComplete } from '../../utils/articleBlocks';
import { parseTranslations, hasText } from '../../utils/contentLang';

const PAUSE = 3000; // after the last change
const MAX_WAIT = 20000; // writing without a pause
const RETRY = [15000, 30000, 60000]; // the connection failed
const ONLY_DRAFT = { params: { draft: 1 }, timeout: 20000 };

// What the server has of the publication being edited.
const newSession = (id = null) => ({
  id, // its id_article (null: never saved)
  article: id ? undefined : null, // its fields (undefined: as they were opened)
  stored: null, // its category as it's stored (an older one: utils/articleFilters.js)
  also: null, // …which becomes a tag the next time its fields are saved
  hasCover: false,
  loaded: true, // its blocks are here
  loading: null, // …or on their way
  blocks: new Map(), // id_block → its fields
  order: [], // the ids, in their place
  top: -1, // the last place taken
  ids: new Map(), // block key → the id_block the server gave it
  refused: new Map(), // block key → the content the server didn't accept
  refusedCover: null,
  stopped: false, // it can't go on (no longer a draft, no longer theirs)
  unsureArticle: null, // created, but the answer never came
  unsureBlocks: new Map(),
  projectFailed: false
});

const idOf = (ses, block) => {
  const key = blockKey(block);
  const id = ses.ids.has(key) ? ses.ids.get(key) : block.id_block;
  return id && ses.blocks.has(id) ? id : null;
};

// An emptied text with a version in another language isn't thrown away.
const hasVersions = (block) => Object.values(parseTranslations(block.translations_block))
  .some((v) => Object.values(v || {}).some(hasText));

/** What is still to be saved (`force`: also what the server refused before). */
function planOf(ses, now, force = false) {
  const plan = { article: null, cover: null, create: [], update: [], remove: [], move: false, refused: 0 };
  if (ses.article === undefined) return { ...plan, todo: false, any: false };
  plan.article = ses.article === null ? now.article : changedFields(now.article, ses.article);
  if (now.noCover && ses.hasCover) plan.article = { ...plan.article, cover_image_article: null };
  if (plan.article && ses.also) plan.article = { ...ses.also, ...plan.article };
  if (now.coverFile) {
    if (!force && now.coverFile === ses.refusedCover) plan.refused += 1;
    else plan.cover = now.coverFile;
  }
  if (ses.loaded) {
    const kept = new Set();
    const order = [];
    for (const block of now.blocks) {
      const key = blockKey(block);
      const id = idOf(ses, block);
      if (!isBlockComplete(block)) {
        if (id && hasVersions(block)) kept.add(id);
        continue;
      }
      const fields = blockFields(block);
      if (id) kept.add(id);
      order.push(id || key);
      const patch = id ? changedFields(fields, ses.blocks.get(id)) : fields;
      if (!patch) continue;
      if (!force && ses.refused.get(key) === JSON.stringify(fields)) plan.refused += 1;
      else if (id) plan.update.push({ key, id, fields, patch });
      else plan.create.push({ key, fields });
    }
    plan.remove = [...ses.blocks.keys()].filter((id) => !kept.has(id));
    const inPlace = ses.order.filter((id) => order.includes(id));
    plan.move = order.filter((id) => ses.blocks.has(id)).join() !== inPlace.join();
  }
  plan.todo = !!(plan.article || plan.cover || plan.create.length || plan.update.length || plan.remove.length || plan.move);
  plan.any = plan.todo || plan.refused > 0;
  return plan;
}

/**
 * @param state what's being edited:
 *   { article, blocks, coverFile, noCover } — its fields, blocks and cover
 *   allowed     it's a draft with what a draft needs (a title…)
 *   hasWork     there's something in it (a publication never saved)
 *   paused      it's being published / sent
 *   step        the creator's step
 *   newProject  its project has still to be created
 *   createProject()  creates it and leaves it chosen
 *   onSaved(data, { created, sent })  the article as the server has it, and
 *             the fields it was sent; may return fields it has taken from
 *             there (saved already, then)
 *   onCover(file)  that file is up
 *   onProblem(message)  tell the person (null: the connection failed)
 *   findDrafts()  the person's publications, as the server has them now
 *   lastKnownId() the newest publication known here
 */
export default function useDraftAutosave(state) {
  const latest = useRef(state);
  latest.current = state;
  const session = useRef(null);
  if (!session.current) session.current = newSession();
  const running = useRef(null);
  const failures = useRef(0);
  const retryAt = useRef(0);
  const since = useRef(null); // the first change not saved yet
  const [version, setVersion] = useState(0); // the session changed
  const [busy, setBusy] = useState(false);
  const touched = useCallback(() => setVersion((v) => v + 1), []);

  const { article, blocks, coverFile, noCover, allowed, paused, step } = state;
  // As it was opened: the starting point (before anything is touched).
  useLayoutEffect(() => {
    const s = session.current;
    if (s.article === undefined) {
      s.article = article;
      if (s.stored && s.stored !== article.category_article) {
        s.also = { category_article: article.category_article, tags_article: article.tags_article };
      }
      touched();
    }
  }, [article, version, touched]);

  const plan = useMemo(
    () => planOf(session.current, { article, blocks, coverFile, noCover }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [article, blocks, coverFile, noCover, version]
  );
  const ses = session.current;
  const can = allowed && ses.loaded && !ses.stopped && !(state.newProject && ses.projectFailed);

  const run = async (current, { manual = false } = {}) => {
    const now = () => latest.current;
    const mine = () => session.current === current; // still the one on screen
    const headers = { 'x-user-id': now().userId };
    const ask = (method, url, data) => axiosInstance.request({ method, url, data, headers, ...ONLY_DRAFT });
    let refusal = null; // why the server didn't accept something
    const learn = (data, sent, created) => {
      if (!mine()) return;
      const taken = flushSync(() => now().onSaved(data, { created, sent }));
      if (taken) current.article = { ...sent, ...taken };
    };

    // Its new project first.
    if (now().newProject) {
      try {
        await now().createProject();
        current.projectFailed = false;
      } catch (err) {
        // Not again by itself: it could be created twice.
        current.projectFailed = true;
        throw err;
      }
    }
    const snapshot = now();
    const { article: fields } = snapshot;

    // Created before, but the answer was lost: is it there?
    if (!current.id && current.unsureArticle) {
      const { title, after, sent } = current.unsureArticle;
      const found = (await now().findDrafts()).find((a) => a.id_article > after && a.status_article === 'draft' && a.title_article === title);
      current.unsureArticle = null;
      if (found) {
        current.id = found.id_article;
        current.article = sent;
        learn(found, sent, true);
      }
    }
    if (current.unsureBlocks.size) {
      const { data } = await axiosInstance.get(`/article-blocks/by-article/${current.id}`);
      for (const saved of data.data || []) {
        current.top = Math.max(current.top, saved.block_order);
        if (current.blocks.has(saved.id_block)) continue;
        const kept = blockFields(saved);
        for (const [key, sent] of current.unsureBlocks) {
          const main = ['block_type', 'content', 'image_url', 'iframe_url', 'interaction_data', 'soundscape_data', 'podcast_data'];
          if (main.some((f) => (kept[f] ?? null) !== (sent[f] ?? null))) continue;
          current.ids.set(key, saved.id_block);
          current.blocks.set(saved.id_block, sent);
          current.order.push(saved.id_block);
          current.unsureBlocks.delete(key);
          break;
        }
      }
      current.unsureBlocks.clear();
    }

    const plan = planOf(current, snapshot, manual);

    // 1 · The article.
    if (!current.id) {
      const after = now().lastKnownId();
      let answer;
      try {
        answer = await axiosInstance.post('/magazine-article/create', { ...fields, status_article: 'draft', content_article: 'Block-based content' }, { headers, timeout: ONLY_DRAFT.timeout });
      } catch (err) {
        if (!err.response) current.unsureArticle = { title: fields.title_article, after, sent: fields };
        throw err;
      }
      current.id = answer.data.data.id_article;
      current.article = fields;
      learn(answer.data.data, fields, true);
    } else if (plan.article) {
      // The versions are cleaned knowing which language is the original.
      // And who signs it, over which list (somebody may have signed since).
      const patch = {
        ...plan.article,
        ...(plan.article.translations_article !== undefined && { lang_article: fields.lang_article }),
        ...(plan.article.authors !== undefined && { authors_were: current.article.authors })
      };
      const answer = await ask('patch', `/magazine-article/update/${current.id}`, patch);
      current.article = fields;
      current.also = null;
      if (snapshot.noCover) current.hasCover = false;
      learn(answer.data.data, fields, false);
    }

    // 2 · The cover.
    if (plan.cover) {
      const form = new FormData();
      form.append('image', plan.cover);
      try {
        await axiosInstance.post('/magazine-article/upload-cover-image', form, {
          ...ONLY_DRAFT, headers: { 'Content-Type': 'multipart/form-data', 'x-article-id': current.id }
        });
        current.hasCover = true;
        current.refusedCover = null;
        if (mine()) flushSync(() => now().onCover(plan.cover));
      } catch (err) {
        if (err.response?.status !== 400) throw err;
        current.refusedCover = plan.cover;
        refusal = err.response.data?.error || refusal;
      }
    }

    // 3 · The blocks: out, changed, new, and each in its place.
    const gone = (id) => {
      current.blocks.delete(id);
      current.order = current.order.filter((x) => x !== id);
    };
    for (const id of plan.remove) {
      try {
        await ask('delete', `/article-blocks/remove-by-id/${id}`);
      } catch (err) {
        if (err.response?.status !== 404) throw err; // already gone
      }
      gone(id);
    }
    const create = [...plan.create];
    const refuse = (key, blockFieldsNow, err) => {
      if (err.response?.status !== 400) throw err;
      current.refused.set(key, JSON.stringify(blockFieldsNow));
      refusal = err.response.data?.error || refusal;
    };
    for (const { key, id, fields: next, patch } of plan.update) {
      try {
        await ask('patch', `/article-blocks/update/${id}`, patch);
        current.blocks.set(id, next);
        current.refused.delete(key);
      } catch (err) {
        if (err.response?.status === 404) { // deleted somewhere else, still written here
          gone(id);
          create.push({ key, fields: next });
        } else refuse(key, next, err);
      }
    }
    for (const { key, fields: next } of create) {
      try {
        const answer = await ask('post', '/article-blocks/create', { ...next, article_id: current.id, block_order: current.top + 1 });
        const id = answer.data.data.id_block;
        current.top += 1;
        current.ids.set(key, id);
        current.blocks.set(id, next);
        current.order.push(id);
        current.refused.delete(key);
      } catch (err) {
        if (!err.response) current.unsureBlocks.set(key, next);
        refuse(key, next, err);
      }
    }
    const order = snapshot.blocks.map((block) => idOf(current, block)).filter(Boolean);
    const rest = current.order.filter((id) => !order.includes(id));
    if (order.join() !== current.order.filter((id) => order.includes(id)).join()) {
      const all = [...order, ...rest];
      await ask('post', `/article-blocks/reorder/${current.id}`, { blocks: all.map((id_block, i) => ({ id_block, block_order: i })) });
      current.order = all;
      current.top = all.length - 1;
    }
    return { ok: !refusal, error: refusal };
  };

  /**
   * Save now what's left, after any save on its way. Returns { ok, error }.
   * `manual`: the person asked (what was refused is tried again, and they
   * hear about every problem).
   */
  const save = async ({ manual = false } = {}) => {
    while (running.current) await running.current;
    const current = session.current;
    const job = (async () => {
      since.current = null;
      setBusy(true);
      try {
        if (current.loading) await current.loading;
        if (!current.loaded) return { ok: false, error: latest.current.loadError };
        const result = await run(current, { manual });
        failures.current = 0;
        retryAt.current = 0;
        current.stopped = false;
        return result;
      } catch (err) {
        if (!err.response && !err.isAxiosError) console.error('Saving the draft:', err);
        const code = err.response?.status;
        // Theirs no more, or no longer a draft: it stops until it's reopened.
        if ([401, 403, 404, 409].includes(code) && !latest.current.newProject) current.stopped = true;
        const error = err.response?.data?.error || null;
        retryAt.current = Date.now() + RETRY[Math.min(failures.current, RETRY.length - 1)];
        failures.current += 1;
        // Once, not at every try; nothing if they've moved on to another one.
        if (!manual && failures.current === 1 && code !== 401 && session.current === current) latest.current.onProblem(error);
        return { ok: false, error };
      }
    })();
    running.current = job;
    const result = await job;
    running.current = null;
    setBusy(false);
    touched();
    return result;
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // By itself: after a pause, or without waiting for one if there isn't any.
  const waiting = can && plan.todo && !busy && !paused;
  useEffect(() => {
    if (!waiting) return undefined;
    since.current ??= Date.now();
    const wait = Math.max(Math.min(PAUSE, since.current + MAX_WAIT - Date.now()), retryAt.current - Date.now(), 0);
    const timer = setTimeout(() => saveRef.current(), wait);
    return () => clearTimeout(timer);
  }, [waiting, plan]);

  const now = useRef({});
  now.current = { waiting, can, todo: plan.todo };
  const saveIfWaiting = useCallback(() => { if (now.current.waiting) saveRef.current(); }, []);

  // Changing step.
  useEffect(() => { saveIfWaiting(); }, [step, saveIfWaiting]);

  /** Something in it isn't saved (asked at any moment). */
  const unsaved = useCallback(() => {
    const s = latest.current;
    if (!s.isDraft) return false;
    if (!session.current.id) return s.hasWork;
    return s.newProject || planOf(session.current, s).any;
  }, []);

  // The tab goes to the background, the connection is back, the page closes…
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') saveIfWaiting(); };
    const online = () => { retryAt.current = 0; saveIfWaiting(); };
    const closing = (e) => {
      if (!running.current && !unsaved()) return;
      saveIfWaiting();
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', closing);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('online', online);
      window.removeEventListener('beforeunload', closing);
      // …or they go to another page of the magazine (not on signing out).
      let signedIn = false;
      try { signedIn = !!localStorage.getItem('currentUser'); } catch { /* ignore */ }
      if (signedIn) saveIfWaiting();
    };
  }, [saveIfWaiting, unsaved]);

  // What the button says: 'manual' (press to save), 'saving' or 'saved'.
  const signal = !state.isDraft || !ses.id
    ? (busy ? 'saving' : 'manual')
    : !plan.any && !state.newProject
    ? 'saved'
    : can && !plan.refused && !failures.current ? 'saving' : 'manual';

  return {
    signal,
    save,
    unsaved,
    /** It can be saved as it is now. */
    ready: () => now.current.can,
    /** No save on its way. */
    settle: async () => { while (running.current) await running.current; },
    /** Another publication: an empty one… */
    reset: () => { session.current = newSession(); failures.current = 0; retryAt.current = 0; since.current = null; touched(); },
    /** …or one that exists (its fields: those of the next render). `loading`:
        the promise of its blocks → the list, or null if they didn't come. */
    open: (id, { hasCover, category, loading }) => {
      const opened = newSession(id);
      opened.stored = category || null;
      opened.hasCover = !!hasCover;
      opened.loaded = false;
      opened.loading = loading.then((list) => {
        if (list) {
          opened.loaded = true;
          for (const block of list) opened.blocks.set(block.id_block, blockFields(block));
          opened.order = list.map((block) => block.id_block);
          opened.top = Math.max(-1, ...list.map((block) => block.block_order));
        }
        opened.loading = null;
        if (session.current === opened) touched();
      });
      session.current = opened;
      failures.current = 0;
      retryAt.current = 0;
      since.current = null;
      touched();
      return () => session.current === opened;
    },
    /** Its blocks are here (if they didn't come, saving would delete them). */
    loaded: async () => { if (session.current.loading) await session.current.loading; return session.current.loaded; },
    /** The id the server gave a block (null: not there yet). */
    idOf: (block) => idOf(session.current, block),
    /** Saved by other means (publishing): so that it isn't created again. */
    learnArticle: (id, fields, { hasCover } = {}) => {
      session.current.id = id;
      session.current.article = fields;
      session.current.also = null;
      if (hasCover !== undefined) session.current.hasCover = hasCover;
    },
    learnBlock: (block, id) => {
      const s = session.current;
      if (!s.blocks.has(id)) { s.order.push(id); s.top += 1; }
      s.ids.set(blockKey(block), id);
      s.blocks.set(id, blockFields(block));
    },
    /** The text editor rewrote a block's HTML its own way on opening it
        (`was` → `next`): nobody has changed anything. */
    absorb: (was, next) => {
      const s = session.current;
      const id = idOf(s, was);
      if (id && !changedFields(blockFields(was), s.blocks.get(id))) s.blocks.set(id, blockFields(next));
    }
  };
}
