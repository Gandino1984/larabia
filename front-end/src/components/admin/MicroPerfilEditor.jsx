// magazine-front/src/components/admin/MicroPerfilEditor.jsx
//
// Dedicated creation UI for the "micro-perfil" article format: a single image,
// a caption (max 700 chars) and an optional audio clip with its own caption
// (what it is, max 300), plus the person's web and Instagram (optional). It
// edits one image block (block_type='image'); the optional audio is stored on
// that same block via the interaction_* fields, exactly like comic-panel
// audio, and the rest in audio_caption / profile_website / profile_instagram
// (the server checks and normalises them).
//
// `lang` (utils/contentLang.js): `mainLang` edits the original; another edits
// that language's captions only (translations_block: caption, audio_caption),
// with the original under each — the image, the audio, the web and Instagram
// are the same in every language (2026-12-27).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X, Music, Globe, Instagram } from 'lucide-react';
import { AUDIO_ACCEPT, isAcceptedAudio } from '../../utils/audioUpload';
import { LANG_NAMES, hasText, parseTranslations, withTranslation } from '../../utils/contentLang';
import './MicroPerfilEditor.css';

const CAPTION_MAX = 700;
export const AUDIO_CAPTION_MAX = 300;
const apiUrl = import.meta.env.VITE_API_URL || 'https://api.uribarri.online';

const resolveUrl = (u) => {
  if (!u) return '';
  if (u.startsWith('http://') || u.startsWith('https://')) return u;
  return `${apiUrl}${u.startsWith('/') ? u : '/' + u}`;
};

function MicroPerfilEditor({ block, onChange, onUploadImage, onUploadAudio, lang = 'es', mainLang = 'es' }) {
  const { t } = useTranslation();
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);

  const b = block || {};
  const imagePreview = resolveUrl(b.image_url);
  const hasAudio = b.interaction_type === 'audio' && !!b.interaction_data;
  const translating = lang !== mainLang;
  const tr = parseTranslations(b.translations_block)[lang] || {};
  const caption = (translating ? tr.caption : b.image_caption) || '';
  const audioCaption = (translating ? tr.audio_caption : b.audio_caption) || '';
  const inLang = translating ? ` (${LANG_NAMES[lang]})` : '';

  const update = (patch) => onChange({ ...b, block_type: 'image', block_order: 0, ...patch });
  // A caption: the original, or this language's version.
  const setCaption = (field, value) => (translating
    ? update({ translations_block: withTranslation(b.translations_block, lang, field === 'image_caption' ? 'caption' : 'audio_caption', value) })
    : update({ [field]: value }));
  const original = (text) => (translating && hasText(text)
    ? <span className="mp-original">{t('contentLang.original', 'Original')}: {text}</span>
    : null);

  if (translating) {
    return (
      <div className="microperfil-editor">
        {imagePreview && (
          <div className="mp-field">
            <div className="cover-image-preview"><img src={imagePreview} alt="" /></div>
          </div>
        )}
        <div className="mp-field">
          <label className="mp-field-label" htmlFor="mp-caption">{t('editor.microperfil.captionLabel')}{inLang}</label>
          <textarea id="mp-caption" className="mp-caption" rows="5" maxLength={CAPTION_MAX} lang={lang}
            value={caption} placeholder={b.image_caption || ''} onChange={(e) => setCaption('image_caption', e.target.value)} />
          <span className={`mp-counter ${caption.length >= CAPTION_MAX ? 'mp-counter--max' : ''}`}>{caption.length}/{CAPTION_MAX}</span>
          {original(b.image_caption)}
        </div>
        {(hasAudio || hasText(b.audio_caption)) && (
          <div className="mp-field">
            <label className="mp-field-label" htmlFor="mp-audio-caption">{t('editor.microperfil.audioCaptionLabel', 'Pie del audio (opcional)')}{inLang}</label>
            <textarea id="mp-audio-caption" className="mp-caption" rows="2" maxLength={AUDIO_CAPTION_MAX} lang={lang}
              value={audioCaption} placeholder={b.audio_caption || ''} onChange={(e) => setCaption('audio_caption', e.target.value)} />
            <span className={`mp-counter ${audioCaption.length >= AUDIO_CAPTION_MAX ? 'mp-counter--max' : ''}`}>{audioCaption.length}/{AUDIO_CAPTION_MAX}</span>
            {original(b.audio_caption)}
          </div>
        )}
        <p className="mp-audio-hint">{t('editor.microperfil.sameInAllLangs', 'La imagen, el audio, la web e Instagram son los mismos en todos los idiomas: aquí solo se traducen los pies.')}</p>
      </div>
    );
  }

  const handleImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert(t('editor.coverImage.mustBeImage'));
      e.target.value = '';
      return;
    }
    setUploadingImage(true);
    try {
      const url = await onUploadImage(file);
      if (url) update({ image_url: url });
    } catch (err) {
      console.error('micro-perfil image upload failed', err);
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAudio = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Any size and format (WAV recommended): stored as AAC with normalised
    // volume, original discarded.
    if (!isAcceptedAudio(file)) {
      alert(t('audio.upload.badFormat', { name: file.name, defaultValue: 'Formato de audio no admitido: {{name}}. Usa WAV, FLAC, MP3, M4A, OGG…' }));
      e.target.value = '';
      return;
    }
    setUploadingAudio(true);
    setAudioProgress(0);
    try {
      const url = await onUploadAudio(file, (p) => setAudioProgress(p));
      if (url) update({ is_interactive: true, interaction_type: 'audio', interaction_data: url, audio_mode: 'once' });
    } catch (err) {
      console.error('micro-perfil audio upload failed', err);
    } finally {
      setUploadingAudio(false);
      e.target.value = '';
    }
  };

  const removeAudio = () => update({ is_interactive: false, interaction_type: null, interaction_data: null });

  return (
    <div className="microperfil-editor">
      <label className="content-label">{t('editor.microperfil.heading')}</label>
      <p className="microperfil-hint">{t('editor.microperfil.hint')}</p>

      {/* Image */}
      <div className="mp-field">
        <span className="mp-field-label">{t('editor.microperfil.imageLabel')}</span>
        <div className="cover-image-upload">
          {imagePreview ? (
            <div className="cover-image-preview">
              <img src={imagePreview} alt={t('editor.microperfil.imageLabel')} />
              <button type="button" className="btn-remove-preview" onClick={() => update({ image_url: '' })}>
                <X size={16} />
              </button>
            </div>
          ) : (
            <>
              <input type="file" id="mp-image" accept="image/*" onChange={handleImage} className="cover-image-input" />
              <label htmlFor="mp-image" className="cover-image-label">
                <Plus size={24} />
                <span>{uploadingImage ? t('editor.uploadingImage') : t('editor.microperfil.selectImage')}</span>
              </label>
            </>
          )}
        </div>
      </div>

      {/* Caption */}
      <div className="mp-field">
        <span className="mp-field-label">{t('editor.microperfil.captionLabel')}</span>
        <textarea
          className="mp-caption"
          rows="5"
          maxLength={CAPTION_MAX}
          value={caption}
          placeholder={t('editor.microperfil.captionPlaceholder')}
          onChange={(e) => setCaption('image_caption', e.target.value)}
        />
        <span className={`mp-counter ${caption.length >= CAPTION_MAX ? 'mp-counter--max' : ''}`}>
          {caption.length}/{CAPTION_MAX}
        </span>
      </div>

      {/* Audio (optional) */}
      <div className="mp-field">
        <span className="mp-field-label">{t('editor.microperfil.audioLabel')}</span>
        {hasAudio ? (
          <div className="mp-audio-has">
            <Music size={18} />
            <audio controls src={resolveUrl(b.interaction_data)} />
            <button type="button" className="btn-remove-preview mp-audio-remove" onClick={removeAudio}>
              <X size={16} />
            </button>
          </div>
        ) : (
          <>
            <input
              type="file"
              id="mp-audio"
              accept={AUDIO_ACCEPT}
              onChange={handleAudio}
              className="cover-image-input"
            />
            <label htmlFor="mp-audio" className="cover-image-label mp-audio-label">
              <Music size={20} />
              <span>{uploadingAudio
                ? (audioProgress < 100 ? `${t('common.states.uploading')}… ${audioProgress}%` : t('audio.upload.processing', 'Convirtiendo a AAC y normalizando…'))
                : t('editor.microperfil.addAudio')}</span>
            </label>
            {uploadingAudio && (
              <div className="mp-audio-progress">
                <div className="mp-audio-progress__bar" style={{ width: `${audioProgress}%` }} />
              </div>
            )}
            <p className="mp-audio-hint">{t('audio.upload.hint')}</p>
          </>
        )}
      </div>

      {/* The audio's caption: what it is (shown under it). */}
      <div className="mp-field">
        <label className="mp-field-label" htmlFor="mp-audio-caption">{t('editor.microperfil.audioCaptionLabel', 'Pie del audio (opcional)')}</label>
        <textarea
          id="mp-audio-caption"
          className="mp-caption"
          rows="2"
          maxLength={AUDIO_CAPTION_MAX}
          value={audioCaption}
          placeholder={t('editor.microperfil.audioCaptionPlaceholder', 'Qué se escucha: quién habla, dónde se grabó…')}
          onChange={(e) => setCaption('audio_caption', e.target.value)}
        />
        <span className={`mp-counter ${audioCaption.length >= AUDIO_CAPTION_MAX ? 'mp-counter--max' : ''}`}>
          {audioCaption.length}/{AUDIO_CAPTION_MAX}
        </span>
        {!hasAudio && <p className="mp-audio-hint">{t('editor.microperfil.audioCaptionHint', 'Se muestra bajo el audio, cuando lo hay.')}</p>}
      </div>

      {/* Where to find the person (optional). */}
      <div className="mp-field">
        <label className="mp-field-label" htmlFor="mp-website">{t('editor.microperfil.websiteLabel', 'Web (opcional)')}</label>
        <div className="mp-input-icon">
          <Globe size={16} aria-hidden="true" />
          <input
            id="mp-website"
            type="url"
            inputMode="url"
            maxLength={500}
            value={b.profile_website || ''}
            placeholder={t('editor.microperfil.websitePlaceholder', 'www.ejemplo.com')}
            onChange={(e) => update({ profile_website: e.target.value })}
          />
        </div>
      </div>
      <div className="mp-field">
        <label className="mp-field-label" htmlFor="mp-instagram">{t('editor.microperfil.instagramLabel', 'Instagram (opcional)')}</label>
        <div className="mp-input-icon">
          <Instagram size={16} aria-hidden="true" />
          <input
            id="mp-instagram"
            type="text"
            maxLength={100}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={b.profile_instagram || ''}
            placeholder={t('editor.microperfil.instagramPlaceholder', '@usuario')}
            onChange={(e) => update({ profile_instagram: e.target.value })}
          />
        </div>
        <p className="mp-audio-hint">{t('editor.microperfil.instagramHint', 'El usuario (@usuario) o el enlace a su perfil.')}</p>
      </div>
    </div>
  );
}

export default MicroPerfilEditor;
