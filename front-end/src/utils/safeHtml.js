// front-end/src/utils/safeHtml.js
//
// What people write in the editor is HTML (Quill). Before it goes on a page
// it's cleaned (security review, 2026-12-19): no scripts, no event handlers
// (onerror…), no «javascript:» links — anything that could run code in a
// reader's browser and take their session. The formatting stays (paragraphs,
// headings, bold, lists, links, quotes, Quill's classes and colours).
// Embedded content (iframes, the «Incrustado» blocks, comic panels' links) is
// only accepted from an http(s) address: other origins can't touch the
// magazine's page; a «javascript:» one would run inside it.
import DOMPurify from 'dompurify';

/** An http(s) address as a string, or null (javascript:, data:, junk…). */
export function safeUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  try {
    const url = new URL(text, window.location.origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

let hooked = false;
function addHooks() {
  if (hooked) return;
  hooked = true;
  // An iframe in the text (Quill's «video»): kept only with an http(s) source.
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'iframe' && !safeUrl(node.getAttribute?.('src'))) {
      node.parentNode?.removeChild(node);
    }
  });
  // Links that open a new tab can't reach back to this page.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/** The HTML of an article / block, cleaned for the page. */
export function safeHtml(html) {
  if (!html) return '';
  addHooks();
  return DOMPurify.sanitize(String(html), {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'target'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'object', 'embed']
  });
}
