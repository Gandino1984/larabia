// Administración › Navegación: the buttons of the top bar — a line each, with
// what it opens and who sees it; open, its texts in the three languages and
// what it does. A group's own buttons are inside it.
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNav } from '../../../app_context/NavContext';
import { useUI } from '../../../app_context/UIContext';
import {
  DEFAULT_NAV,
  ACTION_TYPE_OPTIONS,
  SECTION_OPTIONS,
  MODAL_OPTIONS,
  ROLE_OPTIONS,
  navLabel,
  withDefaultCycles
} from '../../../app_context/navConfig';
import { ArrowUp, ArrowDown, ChevronDown, Trash2, Plus } from 'lucide-react';
import { Head, SaveBar, Switch } from './AdminKit';

const clone = (x) => JSON.parse(JSON.stringify(x));
const newId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

const blankLink = () => ({
  id: newId('link'),
  kind: 'link',
  label: { es: 'Nuevo botón', en: 'New button', eu: 'Botoi berria' },
  visible: true,
  min_role: 'all',
  action: { type: 'section', value: 'home' }
});
const blankGroup = () => ({
  id: newId('group'),
  kind: 'group',
  label: { es: 'Nuevo grupo', en: 'New group', eu: 'Talde berria' },
  visible: true,
  min_role: 'all',
  children: []
});

/** Editor for a link's action (type + value). */
function ActionEditor({ action: rawAction, onChange }) {
  const { t } = useTranslation();
  // Items without an action (e.g. legacy/malformed config) get a safe default.
  const action = rawAction || { type: 'section', value: 'home' };
  const set = (patch) => onChange({ ...action, ...patch });
  const onType = (type) => {
    // sensible default value per type
    const def = { section: 'home', modal: 'contact', category: '', url: '', article: '', project: '', author: '' };
    set({ type, value: def[type] ?? '' });
  };
  return (
    <div className="adm-navact">
      <select className="adm-input" value={action.type} onChange={(e) => onType(e.target.value)}>
        {ACTION_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.key, o.label)}</option>)}
      </select>
      {action.type === 'section' && (
        <select className="adm-input" value={action.value} onChange={(e) => set({ value: e.target.value })}>
          {SECTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.key, o.label)}</option>)}
        </select>
      )}
      {action.type === 'modal' && (
        <select className="adm-input" value={action.value} onChange={(e) => set({ value: e.target.value })}>
          {MODAL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.key, o.label)}</option>)}
        </select>
      )}
      {action.type === 'category' && (
        <input className="adm-input" type="text" placeholder={t('admin.nav.categoryPlaceholder', 'categoría (p. ej. internacional)')}
          value={action.value} onChange={(e) => set({ value: e.target.value })} />
      )}
      {action.type === 'url' && (
        <input className="adm-input" type="text" placeholder={t('admin.nav.urlPlaceholder', 'https://… o /ruta')}
          value={action.value} onChange={(e) => set({ value: e.target.value })} />
      )}
      {(action.type === 'article' || action.type === 'project' || action.type === 'author') && (
        <input className="adm-input" type="text" inputMode="numeric" placeholder="ID"
          value={action.value} onChange={(e) => set({ value: e.target.value })} />
      )}
    </div>
  );
}

// The label in each language: [code, i18n key, Spanish default].
const LABEL_FIELDS = [
  ['es', 'admin.nav.labelEs', 'Etiqueta (ES)'],
  ['en', 'admin.nav.labelEn', 'Etiqueta (EN)'],
  ['eu', 'admin.nav.labelEu', 'Etiqueta (EU)']
];

/** A text in each language. */
function Labels({ value, onChange, label, placeholders = false }) {
  const { t } = useTranslation();
  return (
    <div className="adm-langs">
      {LABEL_FIELDS.map(([lang, key, fallback]) => (
        <label key={lang} className="adm-langs__field">
          <span aria-hidden="true">{lang.toUpperCase()}</span>
          <input
            className="adm-input"
            type="text"
            maxLength={40}
            lang={lang}
            aria-label={label ? `${label} (${lang.toUpperCase()})` : t(key, fallback)}
            placeholder={placeholders ? t(key, fallback) : undefined}
            value={value?.[lang] || ''}
            onChange={(e) => onChange(lang, e.target.value)}
          />
        </label>
      ))}
    </div>
  );
}

/** For a button: a second text it alternates with every 3 s (es/en/eu —
    the Talleres button: «Convocatorias»). Folded until it's used; empty = none. */
function CycleField({ item, onChange }) {
  const { t } = useTranslation();
  const cycle = item.cycle || null;
  const [open, setOpen] = useState(!!(cycle && (cycle.es || cycle.en || cycle.eu)));
  if (!open) {
    return (
      <button type="button" className="adm-link adm-link--icon" onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden="true" /> {t('admin.nav.cycleAdd', 'Alternar con otro texto')}
      </button>
    );
  }
  return (
    <div className="adm-field">
      <span className="adm-label">
        {t('admin.nav.cycleTitle', 'Alterna cada 3 segundos con')}
        <button type="button" className="adm-link" onClick={() => { onChange({ ...item, cycle: null }); setOpen(false); }}>
          {t('admin.nav.cycleRemove', 'Quitar el texto alterno')}
        </button>
      </span>
      <Labels
        value={cycle}
        label={t('admin.nav.cycleTitle', 'Alterna cada 3 segundos con')}
        onChange={(lang, v) => onChange({ ...item, cycle: { ...(item.cycle || {}), [lang]: v } })}
      />
    </div>
  );
}

/** What it opens, in words («Sección del sitio: Talleres»). */
function useActionText() {
  const { t } = useTranslation();
  const textOf = (options, value) => {
    const o = options.find((x) => x.value === value);
    return o ? t(o.key, o.label) : value;
  };
  return (item) => {
    if (item.kind === 'projects') return t('admin.nav.kindProjects', 'Proyectos (fijo)');
    if (item.kind === 'group') return t('admin.nav.groupOf', { count: (item.children || []).length, defaultValue: 'Grupo de {{count}}' });
    const { type, value } = item.action || { type: 'section', value: 'home' };
    const target = type === 'section' ? textOf(SECTION_OPTIONS, value) : type === 'modal' ? textOf(MODAL_OPTIONS, value) : value;
    return [textOf(ACTION_TYPE_OPTIONS, type), target].filter(Boolean).join(': ');
  };
}

/** One button (or group) of the bar; a group's own go inside. */
function NavItem({ item, i, depth, onChange, onMove, onDelete, isFirst, isLast }) {
  const { t, i18n } = useTranslation();
  const actionText = useActionText();
  const [open, setOpen] = useState(false);
  const role = ROLE_OPTIONS.find((o) => o.value === item.min_role);
  const name = navLabel(item, i18n.language) || t('admin.nav.noLabel', 'Sin texto');
  return (
    <li className={`adm-item adm-item--nav adm-in ${open ? 'is-open' : ''} ${item.visible ? '' : 'is-hidden'}`} style={{ '--i': depth ? 0 : Math.min(i, 7) + 1 }}>
      <div className="adm-item__line">
        <button type="button" className="adm-item__summary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="adm-item__text">
            <span className="adm-item__title adm-item__title--name">{name}</span>
            <span className="adm-item__over">
              {[actionText(item), item.min_role !== 'all' && role && t(role.key, role.label), !item.visible && t('admin.nav.hidden', 'Oculto')].filter(Boolean).join(' · ')}
            </span>
          </span>
          <ChevronDown size={20} className="adm-item__chevron" aria-hidden="true" />
        </button>
        <span className="adm-row__actions">
          <button type="button" className="adm-icon" disabled={isFirst} onClick={() => onMove(-1)} aria-label={`${t('admin.nav.moveUp', 'Subir')}: ${name}`} title={t('admin.nav.moveUp', 'Subir')}><ArrowUp size={18} /></button>
          <button type="button" className="adm-icon" disabled={isLast} onClick={() => onMove(1)} aria-label={`${t('admin.nav.moveDown', 'Bajar')}: ${name}`} title={t('admin.nav.moveDown', 'Bajar')}><ArrowDown size={18} /></button>
        </span>
      </div>
      {open && (
        <div className="adm-item__body">
          <div className="adm-field">
            <span className="adm-label">{t('admin.nav.text', 'Texto')}</span>
            <Labels placeholders value={item.label} onChange={(lang, v) => onChange({ ...item, label: { ...item.label, [lang]: v } })} />
          </div>
          {item.kind === 'link' && <CycleField item={item} onChange={onChange} />}
          {item.kind === 'link' && (
            <div className="adm-field">
              <span className="adm-label">{t('admin.nav.opens', 'Qué abre')}</span>
              <ActionEditor action={item.action} onChange={(action) => onChange({ ...item, action })} />
            </div>
          )}
          <label className="adm-field">
            <span className="adm-label">{t('admin.nav.whoSees', 'Quién lo ve')}</span>
            <select className="adm-input" value={item.min_role} onChange={(e) => onChange({ ...item, min_role: e.target.value })}>
              {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{t(o.key, o.label)}</option>)}
            </select>
          </label>
          <div className="adm-switches">
            <Switch on={!!item.visible} onChange={() => onChange({ ...item, visible: !item.visible })} label={t('admin.nav.inBar', 'Se ve en el menú')} />
          </div>
          {item.kind === 'group' && (
            <div className="adm-children">
              <span className="adm-label">{t('admin.nav.inside', 'Dentro del grupo')}</span>
              <NavList items={item.children || []} depth={depth + 1} onChange={(children) => onChange({ ...item, children })} />
              <button type="button" className="adm-link adm-link--icon" onClick={() => onChange({ ...item, children: [...(item.children || []), blankLink()] })}>
                <Plus size={16} aria-hidden="true" /> {depth ? t('admin.nav.addToSubgroup', 'Añadir elemento al subgrupo') : t('admin.nav.addToGroup', 'Añadir elemento al grupo')}
              </button>
            </div>
          )}
          {item.kind !== 'projects' && (
            <div className="adm-actions">
              <button type="button" className="adm-btn adm-btn--danger" onClick={onDelete}><Trash2 size={16} aria-hidden="true" /> {t('common.buttons.delete', 'Eliminar')}</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function NavList({ items, onChange, depth = 0 }) {
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <ul className={`adm-list ${depth ? 'adm-list--inner' : ''}`}>
      {items.map((item, i) => (
        <NavItem
          key={item.id}
          item={item}
          i={i}
          depth={depth}
          onChange={(next) => onChange(items.map((x, k) => (k === i ? next : x)))}
          onMove={(dir) => move(i, dir)}
          onDelete={() => onChange(items.filter((_, k) => k !== i))}
          isFirst={i === 0}
          isLast={i === items.length - 1}
        />
      ))}
    </ul>
  );
}

function AdminNavTab() {
  const { t } = useTranslation();
  const { rawConfig, isCustom, updateNav, loaded } = useNav();
  const { showSuccess, showError } = useUI();
  // The menu as it's saved, and as it's being changed.
  const saved = useMemo(() => withDefaultCycles(clone(isCustom ? rawConfig : DEFAULT_NAV)), [isCustom, rawConfig]);
  const [items, setItems] = useState(saved);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (loaded) setItems(saved); }, [loaded, saved]);
  const dirty = loaded && JSON.stringify(items) !== JSON.stringify(saved);

  const handleSave = async () => {
    setSaving(true);
    const result = await updateNav(items);
    setSaving(false);
    if (result.error) showError(result.error);
    else showSuccess(result.success);
  };

  const handleReset = async () => {
    if (!window.confirm(t('admin.nav.confirmReset', '¿Volver al menú original? Se pierden los cambios que le hayáis hecho, para todo el mundo.'))) return;
    setSaving(true);
    const result = await updateNav(null); // null = back to built-in default
    setSaving(false);
    if (result.error) showError(result.error);
    else showSuccess(t('admin.nav.restored', 'Navegación restaurada'));
  };

  return (
    <section className="adm-section">
      <Head
        title={t('admin.tabs.navigation', 'Navegación')}
        note={t('admin.nav.note', 'Los botones de la barra superior, en su orden. La búsqueda, el idioma y Admin están siempre.')}
      />
      <NavList items={items} onChange={setItems} />
      <div className="adm-actions adm-actions--after">
        <button type="button" className="adm-btn adm-btn--line" onClick={() => setItems((p) => [...p, blankLink()])}><Plus size={16} aria-hidden="true" /> {t('admin.nav.addButton', 'Añadir botón')}</button>
        <button type="button" className="adm-btn adm-btn--line" onClick={() => setItems((p) => [...p, blankGroup()])}><Plus size={16} aria-hidden="true" /> {t('admin.nav.addGroup', 'Añadir grupo')}</button>
        {isCustom && <button type="button" className="adm-btn adm-btn--end" onClick={handleReset} disabled={saving}>{t('admin.nav.reset', 'Restaurar por defecto')}</button>}
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={handleSave} onUndo={() => setItems(saved)} />
    </section>
  );
}

export default AdminNavTab;
