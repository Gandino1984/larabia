// front-end/src/components/authors/AuthorSocialLinks.jsx
//
// An author's website, Twitter and Instagram as round icon buttons, shown to
// the right of their name on the author card and on the profile page.
// Renders nothing when the profile has none of them.
import { useTranslation } from 'react-i18next';
import { Globe, Twitter, Instagram } from 'lucide-react';
import './AuthorSocialLinks.css';

function AuthorSocialLinks({ profile, size = 18 }) {
  const { t } = useTranslation();
  if (!profile) return null;

  const links = [
    profile.website_url && {
      key: 'web',
      href: profile.website_url,
      label: t('authors.website'),
      Icon: Globe
    },
    profile.twitter_handle && {
      key: 'twitter',
      href: `https://twitter.com/${profile.twitter_handle}`,
      label: `Twitter @${profile.twitter_handle}`,
      Icon: Twitter
    },
    profile.instagram_handle && {
      key: 'instagram',
      href: `https://instagram.com/${profile.instagram_handle}`,
      label: `Instagram @${profile.instagram_handle}`,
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
