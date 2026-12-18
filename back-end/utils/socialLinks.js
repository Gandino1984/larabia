// back-end/utils/socialLinks.js
//
// An author profile's website and social handles, cleaned before saving.
// People paste the whole profile address («https://www.instagram.com/user/»)
// or «@user» into the handle fields: only the user name is kept. A website
// must be http(s) (a «javascript:» link would run in the reader's browser);
// a bare «example.org» gets https:// in front.
//
// Each function returns { value } (null when empty) or { error } with a
// message that back-end/i18n/messages.js translates.

const HANDLE_RULES = {
  instagram: {
    hosts: /(?:instagram\.com|instagr\.am)\/@?([^/?#\s]+)/i,
    valid: /^[A-Za-z0-9._]{1,30}$/,
    error: 'El usuario de Instagram no es válido'
  },
  twitter: {
    hosts: /(?:twitter\.com|x\.com)\/@?([^/?#\s]+)/i,
    valid: /^[A-Za-z0-9_]{1,15}$/,
    error: 'El usuario de Twitter no es válido'
  }
};

export function cleanHandle(network, raw) {
  const rule = HANDLE_RULES[network];
  let handle = String(raw ?? '').trim();
  if (!handle) return { value: null };
  const fromUrl = handle.match(rule.hosts);
  if (fromUrl) handle = fromUrl[1];
  handle = handle.replace(/^@+/, '').replace(/\/+$/, '');
  if (!rule.valid.test(handle)) return { error: rule.error };
  return { value: handle };
}

export function cleanWebsite(raw) {
  let web = String(raw ?? '').trim();
  if (!web) return { value: null };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(web)) web = `https://${web}`;
  let url;
  try { url = new URL(web); } catch { url = null; }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.href.length > 255) {
    return { error: 'La web no es una dirección válida' };
  }
  return { value: url.href };
}

// Cleans whichever of website_url / twitter_handle / instagram_handle the
// body carries (undefined = not sent, left as is). Returns { data } or { error }.
export function cleanSocialFields(body) {
  const data = {};
  const steps = [
    ['website_url', (v) => cleanWebsite(v)],
    ['twitter_handle', (v) => cleanHandle('twitter', v)],
    ['instagram_handle', (v) => cleanHandle('instagram', v)]
  ];
  for (const [field, clean] of steps) {
    if (body[field] === undefined) continue;
    const { value, error } = clean(body[field]);
    if (error) return { error };
    data[field] = value;
  }
  return { data };
}
