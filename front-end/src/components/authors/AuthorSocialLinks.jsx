// front-end/src/components/authors/AuthorSocialLinks.jsx
//
// An author's website, Twitter and Instagram as round icon buttons, shown to
// the right of their name on the author card and on the profile page.
// Renders nothing when the profile has none of them.
import { useTranslation } from 'react-i18next';
import { Globe, Twitter, Instagram } from 'lucide-react';
import './AuthorSocialLinks.css';

// The user name out of what was saved: «user», «@user» or a pasted profile
// address («https://www.instagram.com/user/»). Older profiles hold all three;
// the server keeps only the name since 2026-12-19 (utils/socialLinks.js).
const handleOf = (raw, hosts) => {
  let handle = String(raw || '').trim();
  const fromUrl = handle.match(hosts);
  if (fromUrl) handle = fromUrl[1];
  return handle.replace(/^@+/, '').replace(/\/+$/, '');
};

// Only http(s) websites become links (never «javascript:»); «example.org» gets https://.
const websiteOf = (raw) => {
  let web = String(raw || '').trim();
  if (!web) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(web)) web = `https://${web}`;
  try {
    const url = new URL(web);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

function AuthorSocialLinks({ profile, size = 18 }) {
  const { t } = useTranslation();
  if (!profile) return null;

  const website = websiteOf(profile.website_url);
  const twitter = handleOf(profile.twitter_handle, /(?:twitter\.com|x\.com)\/@?([^/?#\s]+)/i);
  const instagram = handleOf(profile.instagram_handle, /(?:instagram\.com|instagr\.am)\/@?([^/?#\s]+)/i);

  const links = [
    website && {
      key: 'web',
      href: website,
      label: t('authors.website'),
      Icon: Globe
    },
    twitter && {
      key: 'twitter',
      href: `https://twitter.com/${encodeURIComponent(twitter)}`,
      label: `Twitter @${twitter}`,
      Icon: Twitter
    },
    instagram && {
      key: 'instagram',
      href: `https://www.instagram.com/${encodeURIComponent(instagram)}/`,
      label: `Instagram @${instagram}`,
      Icon: Instagram
    }
  ].filter(Boolean);

  if (!links.length) return null;

  return (
    <div className="author-social">
      {links.map(({ key, href, label, Icon }) => (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="author-social__link"
          title={label}
          aria-label={label}
        >
          <Icon size={size} />
        </a>
      ))}
    </div>
  );
}

export default AuthorSocialLinks;
