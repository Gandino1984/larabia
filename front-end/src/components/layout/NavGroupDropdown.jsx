// magazine-front/src/components/layout/NavGroupDropdown.jsx
//
// Generic desktop dropdown for a configurable nav "group" item (replaces the
// hardcoded MoreDropdown). Reuses the .more-dropdown* CSS so the look is
// unchanged. Renders the group's visible children; each runs its action.
import { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { navLabel, canSeeNavItem } from '../../app_context/navConfig';
import SpringDropdown from './SpringDropdown';
import RollText from '../common/RollText';
import './MoreDropdown.css';

// footer(close): something after the group's items — the language row of
// «Más» (Header) — given a way to close the menu.
function NavGroupDropdown({ item, lang, roles, onSelect, footer = null }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const children = (item.children || []).filter(
    (c) => c.visible !== false && canSeeNavItem(c, roles)
  );
  if (children.length === 0) return null;

  return (
    <div className="more-dropdown" ref={dropdownRef}>
      <button
        className="more-dropdown-btn nav-link"
        onClick={() => setIsOpen((o) => !o)}
        aria-label={navLabel(item, lang)}
      >
        <RollText text={navLabel(item, lang)} />
        <ChevronDown size={16} className={`chevron-icon ${isOpen ? 'rotated' : ''}`} />
      </button>

      <SpringDropdown open={isOpen} className="more-dropdown-menu">
        {children.map((child) =>
          child.kind === 'group' ? (
            <NavSubGroup
              key={child.id}
              item={child}
              lang={lang}
              roles={roles}
              onSelect={(c) => { onSelect(c); setIsOpen(false); }}
            />
          ) : (
            <button
              key={child.id}
              className="more-dropdown-item"
              onClick={() => { onSelect(child); setIsOpen(false); }}
            >
              {navLabel(child, lang)}
            </button>
          )
        )}
        {footer && footer(() => setIsOpen(false))}
      </SpringDropdown>
    </div>
  );
}

// A nested group rendered inline (accordion) inside a dropdown menu. Works on
// touch and mouse without hover flyouts.
function NavSubGroup({ item, lang, roles, onSelect }) {
  const [open, setOpen] = useState(false);
  const children = (item.children || []).filter(
    (c) => c.visible !== false && canSeeNavItem(c, roles)
  );
  if (children.length === 0) return null;

  return (
    <div className="more-dropdown-subgroup">
      <button
        className="more-dropdown-item more-dropdown-subgroup-btn"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{navLabel(item, lang)}</span>
        <ChevronDown size={14} className={`chevron-icon ${open ? 'rotated' : ''}`} />
      </button>
      <SpringDropdown open={open} className="more-dropdown-submenu">
        {children.map((child) => (
          <button
            key={child.id}
            className="more-dropdown-item more-dropdown-subitem"
            onClick={() => onSelect(child)}
          >
            {navLabel(child, lang)}
          </button>
        ))}
      </SpringDropdown>
    </div>
  );
}

export default NavGroupDropdown;
