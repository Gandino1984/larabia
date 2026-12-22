// front-end/src/components/common/BrandLogo.jsx
//
// The magazine's logo as configured in Admin › Metadatos (MetadataContext):
// `dark` for light backgrounds, `light` for dark ones. Its alt text is the
// magazine's name, so a heading that holds it still reads «… La Rabia».
//
// The logos are usually square images with the lettering in a band across
// the middle (1024×1024, letters ≈ 930×525): shown whole they'd be tiny, so a
// square one is cropped to that band (shape 'square', CSS .brand-logo); a
// wide one is shown whole. The shape is read from the image once it loads.
import { useState } from 'react';
import { useMetadata } from '../../app_context/MetadataContext';
import './BrandLogo.css';

const FALLBACK = { dark: '/logoLaRabiaBlack.png', light: '/LogoLaRabiaWhite.png' };

function BrandLogo({ variant = 'dark', className = '' }) {
  const { metadata, resolveLogoUrl } = useMetadata();
  const [shape, setShape] = useState('square');
  const src = resolveLogoUrl(variant === 'light' ? metadata.logo_light : metadata.logo_dark) || FALLBACK[variant];
  return (
    <img
      src={src}
      alt={metadata.name || 'La Rabia'}
      className={`brand-logo brand-logo--${shape} ${className}`.trim()}
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        setShape(w && h && w / h > 1.3 ? 'wide' : 'square');
      }}
      draggable="false"
    />
  );
}

export default BrandLogo;
