// front-end/src/components/admin/permissions/AdminPage.jsx
//
// Administración (super admins): it opens on what's waiting for a decision
// (AdminHomeTab), with the ten sections in three groups — on the left on a
// computer; on a phone, behind «Todas las secciones» (and in full on the
// first screen). The section shown is UIContext's `adminTab`, so a bell
// notification, a preview or the workshop editor come back to theirs.
// The look: AdminCine.css; the pieces: AdminKit.jsx.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { AdminFrame } from './AdminKit';
import AdminHomeTab from './AdminHomeTab';
import AdminUsersTab from './AdminUsersTab';
import AdminPendingTab from './AdminPendingTab';
import AdminProposalsTab from './AdminProposalsTab';
import AdminHeroTab from './AdminHeroTab';
import AdminMetadataTab from './AdminMetadataTab';
import AdminAppearanceTab from './AdminAppearanceTab';
import AdminNavTab from './AdminNavTab';
import AdminWorkshopsTab from './AdminWorkshopsTab';
import AdminGalleryTab from './AdminGalleryTab';
import AdminReportsTab from './AdminReportsTab';
import useBackGuard, { useBackCloses } from '../../../hooks/useBackGuard';
import './AdminCine.css';

const SECTIONS = {
  home: { label: 'Resumen', Tab: AdminHomeTab },
  pending: { label: 'Pendientes', Tab: AdminPendingTab },
  proposals: { label: 'Propuestas', Tab: AdminProposalsTab },
  reports: { label: 'Errores', Tab: AdminReportsTab },
  hero: { label: 'Portada', Tab: AdminHeroTab },
  workshops: { label: 'Talleres', Tab: AdminWorkshopsTab },
  gallery: { label: 'Galería', Tab: AdminGalleryTab },
  users: { label: 'Usuarios', Tab: AdminUsersTab },
  metadata: { label: 'Datos de la revista', Tab: AdminMetadataTab },
  appearance: { label: 'Apariencia', Tab: AdminAppearanceTab },
  navigation: { label: 'Navegación', Tab: AdminNavTab }
  // labels: admin.tabs.<key> (Spanish here as the default)
};
const GROUPS = [
  { key: 'review', label: 'Por revisar', sections: ['pending', 'proposals', 'reports'] },
  { key: 'content', label: 'Contenido', sections: ['hero', 'workshops', 'gallery'] },
  { key: 'magazine', label: 'La revista', sections: ['users', 'metadata', 'appearance', 'navigation'] }
];

function AdminPage() {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  const { navigateToHome, navigateToAdmin, adminTab } = useUI();
  const { totalPending, newProposals, galleryPending, newReports, newActivityProposals, totalAttention } = usePendingReview();
  const section = SECTIONS[adminTab] ? adminTab : 'home';
  const { Tab } = SECTIONS[section];
  const [menuOpen, setMenuOpen] = useState(false);
  const unsaved = useRef(false);
  const setUnsaved = useCallback((on) => { unsaved.current = on; }, []);

  const waiting = {
    pending: totalPending,
    proposals: newProposals + newActivityProposals,
    gallery: galleryPending,
    reports: newReports
  };

  const mayLeave = useCallback(() => {
    if (unsaved.current && !window.confirm(t('admin.page.leaveUnsaved', 'Hay cambios sin guardar. ¿Salir sin guardarlos?'))) return false;
    unsaved.current = false;
    return true;
  }, [t]);
  useBackGuard(() => (unsaved.current ? mayLeave : null));
  useBackCloses(() => setMenuOpen(false), menuOpen);
  const go = useCallback((key) => {
    if (!mayLeave()) return;
    setMenuOpen(false);
    navigateToAdmin(key);
  }, [navigateToAdmin, mayLeave]);

  // Another section: from its top, and its name read out.
  const shown = useRef(section);
  useEffect(() => {
    if (shown.current === section) return;
    shown.current = section;
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.getElementById('adm-title')?.focus({ preventScroll: true });
  }, [section]);

  const frame = useMemo(() => ({ go, setUnsaved }), [go, setUnsaved]);

  if (!isSuperAdmin) {
    return (
      <div className="adm">
        <div className="adm-denied">
          <h1 className="adm-title">{t('admin.page.restricted', 'Acceso restringido')}</h1>
          <p className="adm-note">{t('admin.page.restrictedText', 'Esta sección solo está disponible para el super-administrador.')}</p>
          <button type="button" className="adm-btn adm-btn--line" onClick={navigateToHome}>{t('common.buttons.backToHome', 'Volver al inicio')}</button>
        </div>
      </div>
    );
  }

  const entry = (key) => (
    <li key={key}>
      <button
        type="button"
        className={`adm-nav__item ${section === key ? 'is-on' : ''}`}
        aria-current={section === key ? 'page' : undefined}
        onClick={() => go(key)}
      >
        <span>{t(`admin.tabs.${key}`, SECTIONS[key].label)}</span>
        {waiting[key] > 0 && <span className="adm-count">{waiting[key]}</span>}
      </button>
    </li>
  );

  return (
    <AdminFrame.Provider value={frame}>
      <div className={`adm adm--${section}`}>
        <div className="adm-layout">
          <nav className={`adm-nav ${menuOpen ? 'is-open' : ''}`} aria-label={t('header.admin.title', 'Administración')}>
            <button type="button" className="adm-nav__toggle" aria-expanded={menuOpen} aria-controls="adm-index" onClick={() => setMenuOpen((o) => !o)}>
              <span>{t('admin.page.sections', 'Todas las secciones')}</span>
              {totalAttention > 0 && <span className="adm-count">{totalAttention}</span>}
              <ChevronDown size={20} aria-hidden="true" />
            </button>
            <div className="adm-nav__index" id="adm-index">
              <ul className="adm-nav__home">{entry('home')}</ul>
              {GROUPS.map((g) => (
                <div key={g.key} className="adm-nav__group">
                  <p className="adm-nav__label" id={`adm-group-${g.key}`}>{t(`admin.groups.${g.key}`, g.label)}</p>
                  <ul aria-labelledby={`adm-group-${g.key}`}>{g.sections.map(entry)}</ul>
                </div>
              ))}
            </div>
          </nav>
          <main className="adm-main" key={section}><Tab /></main>
        </div>
      </div>
    </AdminFrame.Provider>
  );
}

export default AdminPage;
