// Administración › Datos de la revista: its name, slogan and description, and
// the two logos (saved as they're chosen).
import { useCallback, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMetadata } from '../../../app_context/MetadataContext';
import { useUI } from '../../../app_context/UIContext';
import { Head, SaveBar } from './AdminKit';

function AdminMetadataTab() {
  const { t } = useTranslation();
  const { metadata, loaded, updateMetadata, uploadLogo, resolveLogoUrl, fetchMetadata } = useMetadata();
  const { showSuccess, showError } = useUI();

  const [name, setName] = useState('');
  const [slogan, setSlogan] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState({ light: false, dark: false });

  const lightInputRef = useRef(null);
  const darkInputRef = useRef(null);

  // Seed form fields when metadata loads or refreshes (and to undo).
  const seed = useCallback(() => {
    setName(metadata.name || '');
    setSlogan(metadata.slogan || '');
    setDescription(metadata.description || '');
  }, [metadata.name, metadata.slogan, metadata.description]);
  useEffect(() => { if (loaded) seed(); }, [loaded, seed]);
  const [touched, setTouched] = useState(false);
  const dirty = touched && (name !== (metadata.name || '') || slogan !== (metadata.slogan || '') || description !== (metadata.description || ''));
  const typing = (set) => (e) => { setTouched(true); set(e.target.value); };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (!name.trim()) {
      showError(t('admin.metadata.nameRequired', 'El nombre no puede estar vacío'));
      return;
    }
    setSaving(true);
    const result = await updateMetadata({ name: name.trim(), slogan: slogan.trim(), description });
    setSaving(false);
    if (result.error) showError(result.error);
    else showSuccess(result.success);
  };

  const handleLogoChange = async (e, variant) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading((p) => ({ ...p, [variant]: true }));
    const result = await uploadLogo(file, variant);
    setUploading((p) => ({ ...p, [variant]: false }));
    e.target.value = ''; // reset input so the same file can be re-selected
    if (result.error) showError(result.error);
    else {
      showSuccess(result.success);
      await fetchMetadata(); // also cache-bust by re-fetching
    }
  };

  const lightUrl = resolveLogoUrl(metadata.logo_light);
  const darkUrl = resolveLogoUrl(metadata.logo_dark);

  const logo = (variant, { url, input, title, hint, alt }) => (
    <figure className={`adm-logo adm-logo--${variant}`}>
      <div className="adm-logo__stage">
        {url ? <img src={url} alt={alt} /> : <span>{t('admin.metadata.noLogo', 'Sin logo')}</span>}
      </div>
      <figcaption>
        <span className="adm-logo__title">{title}</span>
        <span className="adm-meta">{hint}</span>
        <input type="file" accept="image/*" ref={input} onChange={(e) => handleLogoChange(e, variant)} hidden />
        <button type="button" className="adm-btn adm-btn--line" onClick={() => input.current?.click()} disabled={uploading[variant]}>
          {uploading[variant] ? t('admin.metadata.uploading', 'Subiendo…') : t('admin.metadata.uploadNew', 'Subir nuevo')}
        </button>
      </figcaption>
    </figure>
  );

  return (
    <section className="adm-section">
      <Head title={t('admin.tabs.metadata', 'Datos de la revista')} />
      <form className="adm-form adm-in" style={{ '--i': 1 }} onSubmit={handleSave}>
        <div className="adm-field">
          <label className="adm-label" htmlFor="meta-name">{t('admin.metadata.name', 'Nombre de la revista')}</label>
          <input id="meta-name" className="adm-input adm-input--big" type="text" maxLength={100} value={name} onChange={typing(setName)} placeholder="La Rabia" />
        </div>
        <div className="adm-field">
          <label className="adm-label" htmlFor="meta-slogan">{t('admin.metadata.slogan', 'Eslogan')}</label>
          <input
            id="meta-slogan"
            className="adm-input"
            type="text"
            maxLength={255}
            value={slogan}
            onChange={typing(setSlogan)}
            placeholder={t('admin.metadata.sloganPlaceholder', 'Revista comunitaria del distrito 02 de Bilbao')}
          />
        </div>
        <div className="adm-field">
          <label className="adm-label" htmlFor="meta-description">{t('admin.metadata.description', 'Descripción')}</label>
          <textarea
            id="meta-description"
            className="adm-input"
            rows={6}
            value={description}
            onChange={typing(setDescription)}
            placeholder={t('admin.metadata.descriptionPlaceholder', '¿De qué va la revista? Esta descripción aparece en el pie de los correos y en la página de contacto.')}
          />
        </div>
      </form>

      <h2 className="adm-sub adm-in" style={{ '--i': 2 }}>{t('admin.metadata.logos', 'Logotipos')}</h2>
      <p className="adm-note adm-in" style={{ '--i': 2 }}>
        {t('admin.metadata.logosHint', 'Los logos sustituyen a los de La Rabia por defecto. Las animaciones y el comportamiento de la cabecera se mantienen exactamente igual.')}
      </p>
      <div className="adm-logos adm-in" style={{ '--i': 3 }}>
        {logo('light', {
          url: lightUrl,
          input: lightInputRef,
          title: t('admin.metadata.logoLight', 'Logo para fondos oscuros'),
          hint: t('admin.metadata.logoLightHint', 'Versión clara. Cabecera por defecto.'),
          alt: t('admin.metadata.logoLightAlt', 'Logo claro')
        })}
        {logo('dark', {
          url: darkUrl,
          input: darkInputRef,
          title: t('admin.metadata.logoDark', 'Logo para fondos claros'),
          hint: t('admin.metadata.logoDarkHint', 'Versión oscura. Cabecera al pasar el ratón, correos, etc.'),
          alt: t('admin.metadata.logoDarkAlt', 'Logo oscuro')
        })}
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={handleSave} onUndo={seed} label={t('admin.metadata.save', 'Guardar datos')} />
    </section>
  );
}

export default AdminMetadataTab;
