// front-end/src/components/gallery/NextExhibition.jsx
//
// At the foot of an exhibition, the one that hangs after it in the Galería
// (after the last one, the first): its picture in the dark and its title on
// the band, as they'll be at the top once the reader goes in.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import axiosInstance from '../../utils/axiosConfig';
import ArtistPhoto from './ArtistPhoto';
import ExhibitionLink from './ExhibitionLink';
import useRise from './useRise';
import { workImageUrl, exhibitionTitle } from './galleryUtils';

export default function NextExhibition({ after }) {
  const { t } = useTranslation();
  const [next, setNext] = useState(null);
  const rising = useRise(next);

  useEffect(() => {
    let active = true;
    axiosInstance.get('/gallery')
      .then((res) => {
        const all = res.data?.data || [];
        const following = all[(all.findIndex((ex) => ex.id_exhibition === after) + 1) % all.length];
        if (active && following && following.id_exhibition !== after) setNext(following);
      })
      .catch(() => {}); // Without it the page is whole all the same.
    return () => { active = false; };
  }, [after]);

  if (!next) return null;
  return (
    <nav className="exhibition-next" ref={rising} aria-labelledby="exhibition-next">
      <div className="exhibition-next__image rise" aria-hidden="true">
        {next.cover?.image && <img src={workImageUrl(next.cover.image)} alt="" loading="lazy" draggable={false} />}
      </div>
      <p className="exhibition-next__label rise" id="exhibition-next">
        {t('gallery.exhibition.next', 'Siguiente exposición')} <ArrowRight size={18} aria-hidden="true" />
      </p>
      <div className="gallery-band rise">
        <h2><ExhibitionLink exhibition={next} /></h2>
      </div>
      {/* One with no title of its own is called like its artist. */}
      {exhibitionTitle(next) !== next.artist?.name_user && (
        <p className="gallery-artist rise"><ArtistPhoto artist={next.artist} /> {next.artist?.name_user}</p>
      )}
    </nav>
  );
}
