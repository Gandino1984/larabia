// front-end/src/components/gallery/GalleryPiece.jsx
//
// An obra in «Mi galería»: its title and its illustrations on the wall, each
// with its title and description written under it. What's done now and then —
// another image, another place, another obra, taking it down — is behind «⋯».
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MoreHorizontal, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { GrowingText } from '../admin/CineKit';
import { LIMITS, pieceKey, workKey } from './galleryTexts';
import { pieceTitle, workImageUrl, workSize, workTitle } from './galleryUtils';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/tiff'];

/** A text written in place, in the language of `texts` (MyGallery.jsx): a
 *  version shows the original — in the field while it's empty, then under it. */
export function PlacedText({ texts, of, kind, field, id, label, placeholder, className = '', line = false }) {
  const { t } = useTranslation();
  const value = texts.get(of, field);
  const original = texts.original(of, field);
  const max = LIMITS[kind][field];
  return (
    <>
      <GrowingText
        line={line}
        id={id}
        lang={texts.lang}
        className={className}
        value={value}
        maxLength={max}
        placeholder={original || placeholder}
        onChange={(e) => texts.write(of, field, e.target.value)}
        aria-label={`${label}${texts.suffix}`}
      />
      {!line && <span className="pub-count">{value.length}/{max}</span>}
      {original && <span className="pub-original">{t('contentLang.original', 'Original')}: {original}</span>}
    </>
  );
}

/** An image on its way up. */
function Progress({ pct }) {
  const { t } = useTranslation();
  return (
    <span className="my-work__progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('gallery.mine.uploading', 'Subiendo la ilustración')}>
      <span>{pct < 100 ? `${pct} %` : t('hscroll.editor.processingImage', 'Procesando…')}</span>
      <i style={{ transform: `scaleX(${pct / 100})` }} />
    </span>
  );
}

function Work({ work, index, piece, pieces, texts, upload, more, onMore, onOrder, onReplace, onMove, onRemove }) {
  const { t } = useTranslation();
  const file = useRef(null);
  const id = `work-${work.id_work}`;
  const total = piece.works.length;
  const others = pieces.filter((p) => p.id_piece !== piece.id_piece);
  const name = t('gallery.mine.workNumber', { n: index + 1, defaultValue: 'Ilustración {{n}}' });
  const place = (label, Icon, side, to) => (
    <button type="button" id={`${id}-${side}`} className="adm-icon my-work__way" disabled={to < 0 || to >= total} onClick={() => onOrder(work, to, `${id}-${side}`)} aria-label={`${label}: ${name}`} title={label}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
  return (
    <li className="my-work">
      <div className={`my-work__frame ${upload ? 'is-busy' : ''}`}>
        <img src={upload?.preview || workImageUrl(work.image)} alt={workTitle(work, t, 'es')} loading="lazy" />
        {upload && <Progress pct={upload.pct} />}
      </div>
      <div className="my-work__texts">
        <PlacedText line texts={texts} of={workKey(work)} kind="work" field="title" id={`${id}-title`} className="my-work__title"
          label={`${name}, ${t('gallery.mine.workTitle', 'Título')}`} placeholder={t('gallery.untitled', 'Sin título')} />
        <PlacedText texts={texts} of={workKey(work)} kind="work" field="description" id={`${id}-description`} className="my-work__description"
          label={`${name}, ${t('gallery.mine.workDescription', 'Descripción')}`} placeholder={t('gallery.mine.newDescription', 'Descripción (opcional)')} />
      </div>
      <div className="my-work__tools">
        <span className="my-work__size">{workSize(work, t)}</span>
        {total > 1 && place(t('gallery.mine.earlier', 'Poner antes'), ArrowLeft, 'earlier', index - 1)}
        {total > 1 && place(t('gallery.mine.later', 'Poner después'), ArrowRight, 'later', index + 1)}
        <button type="button" className={`adm-icon ${more ? 'is-on' : ''}`} onClick={() => onMore(more ? null : work.id_work)} aria-expanded={more}
          aria-label={`${t('editor.mine.moreShort', 'Más opciones')}: ${name}`} title={t('editor.mine.moreShort', 'Más opciones')}>
          <MoreHorizontal size={20} aria-hidden="true" />
        </button>
      </div>
      {more && (
        <div className="my-work__more">
          <button type="button" className="adm-btn" onClick={() => file.current?.click()} disabled={!!upload}>
            <RefreshCw size={16} aria-hidden="true" /> {t('gallery.mine.replace', 'Cambiar imagen')}
          </button>
          <input ref={file} type="file" accept={IMAGE_TYPES.join(',')} className="cine-hidden" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onReplace(work, f); }} />
          {total > 2 && (
            <label className="my-work__choice">
              <span>{t('gallery.mine.position', 'Posición')}</span>
              <select value={index} onChange={(e) => onOrder(work, Number(e.target.value))}>
                {piece.works.map((w, i) => <option key={w.id_work} value={i}>{i + 1}</option>)}
              </select>
            </label>
          )}
          {others.length > 0 && (
            <label className="my-work__choice">
              <span>{t('gallery.mine.moveTo', 'Mover a otra obra')}</span>
              <select value="" onChange={(e) => { if (e.target.value) onMove(work, Number(e.target.value)); }}>
                <option value="">{t('gallery.mine.choosePiece', 'Elige una…')}</option>
                {others.map((p) => (
                  <option key={p.id_piece} value={p.id_piece}>
                    {`${t('gallery.mine.pieceNumber', { n: pieces.indexOf(p) + 1, defaultValue: 'Obra {{n}}' })}: ${pieceTitle(p, t, 'es')}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="adm-btn adm-btn--danger" onClick={() => onRemove(work)}>
            <Trash2 size={16} aria-hidden="true" /> {t('gallery.mine.delete', 'Quitar')}
          </button>
        </div>
      )}
    </li>
  );
}

/** Where illustrations are added: several at a time. */
export function AddWorks({ id, onAdd, children }) {
  return (
    <>
      <input type="file" id={id} multiple accept={IMAGE_TYPES.join(',')} className="cine-file cine-hidden"
        onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) onAdd(files); }} />
      <label htmlFor={id} className="cine-figure__empty">
        <Plus size={26} aria-hidden="true" />
        <span>{children}</span>
      </label>
    </>
  );
}

/** `uploads`: what's on its way up ({ key, pieceId | workId, preview, pct }).
 *  `more`: the illustration whose «⋯» is open. */
export default function GalleryPiece({ piece, index, pieces, max, texts, uploads, more, onMore, onAdd, onOrderPiece, onRemovePiece, ...onWork }) {
  const { t } = useTranslation();
  const id = `piece-${piece.id_piece}`;
  const coming = uploads.filter((u) => u.pieceId === piece.id_piece);
  const name = t('gallery.mine.pieceNumber', { n: index + 1, defaultValue: 'Obra {{n}}' });
  const count = piece.works.length;
  const place = (label, Icon, side, to) => (
    <button type="button" id={`${id}-${side}`} className="adm-icon" disabled={to < 0 || to >= pieces.length} onClick={() => onOrderPiece(piece, to, `${id}-${side}`)} aria-label={`${label}: ${name}`} title={label}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
  return (
    <section className="my-piece cine-in" style={{ '--i': Math.min(index, 3) + 3 }} aria-labelledby={`${id}-number`}>
      <div className="my-piece__head">
        <h2 className="my-piece__number" id={`${id}-number`}>
          {name}
          <span>
            {/* More than the limit: made by a super admin. */}
            {max === null || count > max
              ? t('gallery.mine.pieceCountUnlimited', { count, defaultValue: 'Ilustraciones: {{count}}' })
              : t('gallery.mine.pieceCount', { count, max, defaultValue: 'Ilustraciones: {{count}} de {{max}}' })}
          </span>
        </h2>
        <div className="my-piece__tools">
          {pieces.length > 1 && place(t('gallery.mine.pieceUp', 'Subir la obra'), ArrowUp, 'up', index - 1)}
          {pieces.length > 1 && place(t('gallery.mine.pieceDown', 'Bajar la obra'), ArrowDown, 'down', index + 1)}
          <button type="button" className="adm-icon" onClick={() => onRemovePiece(piece)} aria-label={`${t('gallery.mine.deletePiece', 'Quitar la obra')}: ${name}`} title={t('gallery.mine.deletePiece', 'Quitar la obra')}>
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <PlacedText line texts={texts} of={pieceKey(piece)} kind="piece" field="title" id={`${id}-title`} className="my-piece__title"
        label={`${name}, ${t('gallery.mine.pieceTitle', 'Título de la obra')}`} placeholder={t('gallery.untitled', 'Sin título')} />

      <ul className={`my-works ${count + coming.length ? '' : 'is-empty'}`}>
        {piece.works.map((w, i) => (
          <Work key={w.id_work} work={w} index={i} piece={piece} pieces={pieces} texts={texts}
            upload={uploads.find((u) => u.workId === w.id_work)} more={more === w.id_work} onMore={onMore} {...onWork} />
        ))}
        {coming.map((u) => (
          <li key={u.key} className="my-work">
            <div className="my-work__frame is-busy">
              <img src={u.preview} alt="" />
              <Progress pct={u.pct} />
            </div>
          </li>
        ))}
        {(max === null || count + coming.length < max) && (
          <li className="my-works__add">
            <AddWorks id={`${id}-add`} onAdd={(files) => onAdd(piece, files)}>
              {t('gallery.mine.add', 'Añadir ilustraciones')}
            </AddWorks>
          </li>
        )}
      </ul>
      {max !== null && count >= max && (
        <p className="cine-note my-piece__full">{t('gallery.mine.pieceFull', { max, defaultValue: 'En cada obra caben {{max}} ilustraciones: quita alguna para subir otra.' })}</p>
      )}
    </section>
  );
}
