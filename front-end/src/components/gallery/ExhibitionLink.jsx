// front-end/src/components/gallery/ExhibitionLink.jsx
//
// An exhibition's title as a real link (it opens in another tab too), drawn
// over the whole of what holds it (Gallery.css).
import { useUI } from '../../app_context/UIContext';
import { exhibitionLink, exhibitionTitle } from './galleryUtils';

export default function ExhibitionLink({ exhibition }) {
  const { navigateToExhibition } = useUI();
  return (
    <a
      href={exhibitionLink(exhibition.id_exhibition)}
      className="gallery-room__link"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigateToExhibition(exhibition.id_exhibition, { card: exhibition });
      }}
    >
      {exhibitionTitle(exhibition)}
    </a>
  );
}
