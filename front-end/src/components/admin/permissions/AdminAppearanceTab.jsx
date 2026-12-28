// Administración › Apariencia: the magazine's colours, the landing's
// background and the animations. What's being chosen is tried on at once —
// on the page (ThemeContext.applyTheme) and on the sample — and only stays
// when it's saved.
import { useCallback, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { useTheme } from '../../../app_context/ThemeContext';
import { useUI } from '../../../app_context/UIContext';
import {
  THEME_PRESETS,
  COLOR_PICKER_TOKENS,
  TOKEN_LABELS,
  TOKEN_LABEL_KEYS,
  resolveTokens,
  resolveLandingColor
} from '../../../app_context/themePresets';
import { useMetadata } from '../../../app_context/MetadataContext';
import { Head, SaveBar, Switch } from './AdminKit';

const on = (v) => v !== false && v !== 0;
// A stored theme as this form holds it.
const formOf = (theme) => ({
  preset: theme.preset || 'default',
  tokens: resolveTokens(theme),
  landing_bg_type: 'color',
  landing_bg_value: resolveLandingColor(theme),
  animations_enabled: on(theme.animations_enabled),
  animation_speed: theme.animation_speed || 'normal',
  respect_reduced_motion: on(theme.respect_reduced_motion)
});

// The colours, by where they're seen.
const TOKEN_GROUPS = [
  { key: 'general', label: 'Generales', of: (k) => k.startsWith('--color-') && !k.startsWith('--color-header') },
  { key: 'light', label: 'Páginas claras', of: (k) => !k.startsWith('--color-') },
  { key: 'bar', label: 'Barra superior', of: (k) => k.startsWith('--color-header') }
];

const SPEED_OPTIONS = [
  { value: 'slow', key: 'admin.appearance.speed.slow', label: 'Lenta' },
  { value: 'normal', key: 'admin.appearance.speed.normal', label: 'Normal' },
  { value: 'fast', key: 'admin.appearance.speed.fast', label: 'Rápida' }
];

function AdminAppearanceTab() {
  const { t } = useTranslation();
  const { theme, loaded, updateTheme, applyTheme } = useTheme();
  const { showSuccess, showError } = useUI();
  const { metadata } = useMetadata();

  const [preset, setPreset] = useState('default');
  const [colors, setColors] = useState(THEME_PRESETS.default.tokens);
  const [landingColor, setLandingColor] = useState(THEME_PRESETS.default.landing_bg);
  const [animationsEnabled, setAnimationsEnabled] = useState(true);
  const [animationSpeed, setAnimationSpeed] = useState('normal');
  const [respectReducedMotion, setRespectReducedMotion] = useState(true);
  const [saving, setSaving] = useState(false);

  // Keep the persisted theme so we can restore it if the admin leaves without saving.
  const savedThemeRef = useRef(theme);

  // Seed the form when the theme loads / refreshes (and to undo).
  const seed = useCallback(() => {
    const f = formOf(theme);
    setPreset(f.preset);
    setColors(f.tokens);
    setLandingColor(f.landing_bg_value);
    setAnimationsEnabled(f.animations_enabled);
    setAnimationSpeed(f.animation_speed);
    setRespectReducedMotion(f.respect_reduced_motion);
  }, [theme]);
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    savedThemeRef.current = theme;
    seed();
    setSeeded(true);
  }, [loaded, theme, seed]);

  // Build the draft theme object the rest of the app understands.
  const draft = {
    preset,
    tokens: colors,
    landing_bg_type: 'color',
    landing_bg_value: landingColor,
    animations_enabled: animationsEnabled,
    animation_speed: animationSpeed,
    respect_reduced_motion: respectReducedMotion
  };

  const same = (x, y) => Object.keys(x).every((k) => (k === 'tokens'
    ? COLOR_PICKER_TOKENS.every((c) => x.tokens[c] === y.tokens[c])
    : x[k] === y[k]));
  const dirty = seeded && !same(draft, formOf(theme));

  // Live preview: apply the draft to the whole app as the admin edits.
  useEffect(() => {
    if (seeded) applyTheme(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeded, preset, colors, landingColor, animationsEnabled, animationSpeed, respectReducedMotion]);

  // On unmount, restore the last *saved* theme so an unsaved preview doesn't stick.
  useEffect(() => {
    return () => applyTheme(savedThemeRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePreset = (key) => {
    setPreset(key);
    setColors(THEME_PRESETS[key].tokens);
    setLandingColor(THEME_PRESETS[key].landing_bg);
  };

  const handleColor = (token, value) => {
    setColors((prev) => ({ ...prev, [token]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    const result = await updateTheme(draft);
    setSaving(false);
    if (result.error) showError(result.error);
    else showSuccess(result.success);
  };

  const handleResetDefault = () => handlePreset('default');

  const colour = (token, value, onPick, label) => (
    <label key={token} className="adm-colour">
      <input type="color" value={value || '#000000'} onChange={(e) => onPick(e.target.value)} />
      <span className="adm-colour__name">{label}</span>
      <span className="adm-colour__hex">{value}</span>
    </label>
  );
  // «Páginas claras: fondo» under «Páginas claras» is just «Fondo».
  const nameOf = (token, group) => {
    const full = t(TOKEN_LABEL_KEYS[token] || token, TOKEN_LABELS[token] || token);
    if (group !== 'light' || !full.includes(':')) return full;
    const short = full.slice(full.indexOf(':') + 1).trim();
    return short.charAt(0).toUpperCase() + short.slice(1);
  };

  return (
    <section className="adm-section">
      <Head
        title={t('admin.tabs.appearance', 'Apariencia')}
        note={t('admin.appearance.note', 'El aspecto de la revista para todo el mundo. Lo que pruebes solo se ve aquí hasta que lo guardes.')}
      />

      <div className="adm-look">
        <div className="adm-look__choices">
          <h2 className="adm-sub adm-in" style={{ '--i': 1 }}>{t('admin.appearance.theme', 'Tema')}</h2>
          <div className="adm-presets adm-in" style={{ '--i': 1 }}>
            {Object.entries(THEME_PRESETS).map(([key, p]) => (
              <button key={key} type="button" className={`adm-preset ${preset === key ? 'is-on' : ''}`} aria-pressed={preset === key} onClick={() => handlePreset(key)}>
                <span className="adm-preset__colours" aria-hidden="true">
                  {['--color-bg', '--color-surface', '--color-accent', '--color-text'].map((c) => <span key={c} style={{ background: p.tokens[c] }} />)}
                </span>
                <span className="adm-preset__name">{t(p.labelKey, p.label)}</span>
              </button>
            ))}
          </div>

          <h2 className="adm-sub adm-in" style={{ '--i': 2 }}>{t('admin.appearance.landing', 'Fondo de portada')}</h2>
          <div className="adm-colours adm-in" style={{ '--i': 2 }}>
            {colour('landing', landingColor || '#252525', setLandingColor, t('admin.appearance.landingColour', 'Color de fondo de la portada'))}
          </div>

          <h2 className="adm-sub adm-in" style={{ '--i': 3 }}>{t('admin.appearance.colours', 'Colores')}</h2>
          <div className="adm-in" style={{ '--i': 3 }}>
            {TOKEN_GROUPS.map((g) => (
              <details key={g.key} className="adm-help adm-help--group">
                <summary><ChevronDown size={18} aria-hidden="true" /> {t(`admin.appearance.group.${g.key}`, g.label)}</summary>
                <div className="adm-colours">
                  {COLOR_PICKER_TOKENS.filter(g.of).map((token) => colour(token, colors[token], (v) => handleColor(token, v), nameOf(token, g.key)))}
                </div>
              </details>
            ))}
          </div>

          <h2 className="adm-sub adm-in" style={{ '--i': 4 }}>{t('admin.appearance.animations', 'Animaciones')}</h2>
          <div className="adm-switches adm-in" style={{ '--i': 4 }}>
            <Switch on={animationsEnabled} onChange={(e) => setAnimationsEnabled(e.target.checked)} label={t('admin.appearance.animationsOn', 'Activar animaciones')} />
            <Switch on={respectReducedMotion} onChange={(e) => setRespectReducedMotion(e.target.checked)} label={t('admin.appearance.reducedMotion', 'Respetar «reducir movimiento» del sistema del visitante')} />
            <label className="adm-pick adm-pick--row">
              <span>{t('admin.appearance.speed', 'Velocidad')}</span>
              <select className="adm-input" value={animationSpeed} onChange={(e) => setAnimationSpeed(e.target.value)} disabled={!animationsEnabled}>
                {SPEED_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.key, o.label)}</option>)}
              </select>
            </label>
          </div>

          <button type="button" className="adm-btn adm-btn--line adm-more" onClick={handleResetDefault}>{t('admin.nav.reset', 'Restaurar por defecto')}</button>
        </div>

        {/* The magazine, small, in the colours being chosen. */}
        <div className="adm-sample adm-in" style={{ '--i': 2 }} aria-hidden="true">
          <div className="adm-sample__page" style={{ background: landingColor, color: colors['--color-text'] }}>
            <div className="adm-sample__bar" style={{ background: colors['--color-header-bg-active'], color: colors['--color-header-text-active'] }}>
              <strong>{metadata?.name || 'La Rabia'}</strong>
              <span>{t('admin.pending.articles', 'Artículos')}</span>
              <span>{t('admin.tabs.workshops', 'Talleres')}</span>
            </div>
            <div className="adm-sample__title">{t('admin.appearance.sampleTitle', 'Así se ve un título')}</div>
            <div style={{ color: colors['--color-text-muted'] }}>{t('admin.appearance.sampleText', 'Y así, un texto secundario.')}</div>
            <div className="adm-sample__card" style={{ background: colors['--color-surface'] }}>
              <span>{t('admin.appearance.sampleCard', 'Una tarjeta')}</span>
              <span className="adm-sample__accent" style={{ background: colors['--color-accent'] }} />
            </div>
          </div>
          <div className="adm-sample__light" style={{ background: colors['--surface-light'], color: colors['--on-light'], borderColor: colors['--light-border'] }}>
            <span>{t('admin.appearance.group.light', 'Páginas claras')}</span>
            <span style={{ color: colors['--on-light-muted'] }}>{t('admin.appearance.sampleText', 'Y así, un texto secundario.')}</span>
          </div>
        </div>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={handleSave} onUndo={seed} />
    </section>
  );
}

export default AdminAppearanceTab;
