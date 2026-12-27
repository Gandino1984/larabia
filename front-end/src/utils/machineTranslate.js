// magazine-front/src/utils/machineTranslate.js
//
// La Rabia's own translator (back-end POST /translate → the translator
// service on our server: Opus-MT and HiTZ models, 2026-12-27). The creator
// hands it «jobs» — a plain text (a title, a caption) or a text block's HTML —
// and gets each one back translated, for the editor to review.
//
// HTML keeps its structure: each paragraph, heading or list item is translated
// on its own and put back in its place (alignment, lists and headings stay).
// Bold, italics or colour inside a paragraph are lost — unless they wrap the
// whole paragraph. Requests stay small (≈1,000 characters, ~7 s on the
// server) and may take up to 58 s: the shared client's 10 s cut them short
// (2026-12-28), the proxy allows 60.
import axiosInstance from './axiosConfig';

const BATCH_CHARS = 1000;
const BATCH_SEGMENTS = 20;
const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE']);
const INLINE_TAGS = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'SPAN', 'S']);

const clean = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// A long paragraph in pieces of whole sentences, each under the batch size.
function pieces(text) {
  if (text.length <= BATCH_CHARS) return [text];
  const sentences = text.split(/(?<=[.!?…»"”])\s+/);
  const out = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && (cur.length + s.length + 1) > BATCH_CHARS) { out.push(cur); cur = ''; }
    cur = cur ? `${cur} ${s}` : s;
    while (cur.length > BATCH_CHARS) { out.push(cur.slice(0, BATCH_CHARS)); cur = cur.slice(BATCH_CHARS); }
  }
  if (cur) out.push(cur);
  return out;
}

/** A plain text (title, subtitle, excerpt, caption, alt): its lines kept. */
export function textJob(text) {
  const lines = String(text || '').split('\n').map((line) => (clean(line) ? pieces(clean(line)) : []));
  return {
    segments: lines.flat(),
    build: (tr) => {
      let i = 0;
      return lines.map((parts) => {
        const out = tr.slice(i, i + parts.length).join(' ').trim();
        i += parts.length;
        return out;
      }).join('\n').trim();
    }
  };
}

/** A text block's HTML (Quill): paragraphs, headings and list items. */
export function htmlJob(html) {
  const doc = new DOMParser().parseFromString(`<div id="mt-root">${html || ''}</div>`, 'text/html');
  const root = doc.getElementById('mt-root');
  const slots = []; // { el, parts: number of segments }
  const segments = [];
  root.querySelectorAll('*').forEach((el) => {
    if (!BLOCK_TAGS.has(el.tagName)) return;
    // Only the innermost blocks (a list item inside a blockquote counts once).
    if ([...el.querySelectorAll('*')].some((c) => BLOCK_TAGS.has(c.tagName))) return;
    const text = clean(el.textContent);
    if (!text) return;
    const parts = pieces(text);
    slots.push({ el, parts: parts.length });
    segments.push(...parts);
  });
  // Text outside any paragraph: the whole block as one paragraph.
  if (slots.length === 0 && clean(root.textContent)) {
    const p = doc.createElement('p');
    p.textContent = clean(root.textContent);
    root.replaceChildren(p);
    const parts = pieces(p.textContent);
    slots.push({ el: p, parts: parts.length });
    segments.push(...parts);
  }
  const build = (tr) => {
    let i = 0;
    for (const { el, parts } of slots) {
      const text = tr.slice(i, i + parts).join(' ').trim();
      i += parts;
      // One wrapper around the whole paragraph (bold, italics…): kept.
      const only = el.children.length === 1 && el.firstElementChild
        && INLINE_TAGS.has(el.firstElementChild.tagName)
        && clean(el.firstElementChild.textContent) === clean(el.textContent)
        ? el.firstElementChild : null;
      if (only) {
        only.textContent = text;
        el.replaceChildren(only);
      } else {
        el.textContent = text;
      }
    }
    return root.innerHTML;
  };
  return { segments, build };
}

/**
 * Translates the jobs (source → target). onProgress(done, total) after each
 * request. Returns each job's result, in order. Throws { message, code } on
 * an error (the server's own message).
 */
export async function translateJobs(jobs, source, target, onProgress) {
  const flat = []; // [jobIndex, segment]
  jobs.forEach((job, j) => job.segments.forEach((s) => flat.push([j, s])));
  const results = new Array(flat.length);
  const batches = [];
  let cur = [];
  let size = 0;
  flat.forEach((item, k) => {
    const len = item[1].length;
    if (cur.length && (size + len > BATCH_CHARS || cur.length >= BATCH_SEGMENTS)) { batches.push(cur); cur = []; size = 0; }
    cur.push(k);
    size += len;
  });
  if (cur.length) batches.push(cur);
  let done = 0;
  onProgress?.(0, flat.length);
  for (const batch of batches) {
    let res;
    try {
      res = await axiosInstance.post('/translate', { source, target, segments: batch.map((k) => flat[k][1]) }, { timeout: 58000 });
    } catch (err) {
      const e = new Error(err.response?.data?.error || err.message);
      e.code = err.response?.data?.code || 'network';
      throw e;
    }
    const tr = res.data?.data?.translations || [];
    batch.forEach((k, n) => { results[k] = tr[n] || ''; });
    done += batch.length;
    onProgress?.(done, flat.length);
  }
  let k = 0;
  return jobs.map((job) => {
    const tr = results.slice(k, k + job.segments.length);
    k += job.segments.length;
    return job.build(tr);
  });
}
