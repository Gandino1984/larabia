// front-end/src/components/gallery/ArtistPhoto.jsx — an artist's photo, or their initial.
import { useAuthorPhoto } from '../../app_context/AuthorContext';

export default function ArtistPhoto({ artist }) {
  const photo = useAuthorPhoto()(artist);
  return photo
    ? <img src={photo} alt="" className="gallery-artist__photo" />
    : <span className="gallery-artist__photo" aria-hidden="true">{artist?.name_user?.charAt(0)?.toUpperCase()}</span>;
}
