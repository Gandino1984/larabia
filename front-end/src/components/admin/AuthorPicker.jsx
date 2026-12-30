// front-end/src/components/admin/AuthorPicker.jsx
//
// Adds an author to a publication or a project (AuthorsField.jsx): a search
// among the people of the magazine — all of them, until something's typed —
// and, for super admins, an invitation by e-mail for somebody who isn't in it
// (authors/InviteAuthorForm.jsx): above the list, which can be a long one.
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Plus, Search, User } from 'lucide-react';
import InviteAuthorForm from '../authors/InviteAuthorForm';
import { useAuth } from '../../app_context/AuthContext';
import { useMagazine } from '../../app_context/MagazineContext';
import { useUI } from '../../app_context/UIContext';
import { userPhotoUrl } from '../../utils/userPhoto';
import { foldText } from './permissions/AdminKit';

/** `people`: who can be added; `onAdd(person, { invited })` — `invited`: just
 *  asked by e-mail; `taken(id)`: on the list already; `publication`: its title. */
export default function AuthorPicker({ id, people, onAdd, taken, publication }) {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  const { fetchEditors } = useMagazine();
  const { showSuccess, showError, showInfo } = useUI();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const input = useRef(null);
  const list = useRef(null);
  const listId = useId();

  const words = foldText(query).split(/\s+/).filter(Boolean);
  const index = useMemo(() => people.map((p) => ({ p, text: foldText(p.name_user) })), [people]);
  const matches = index.filter(({ text }) => words.every((w) => text.includes(w))).map(({ p }) => p);

  const close = () => {
    setQuery('');
    setOpen(false);
    setInviting(false);
  };
  const add = (person) => {
    onAdd(person);
    // Back to the search with a keyboard; on a phone it would bring its own up.
    if (window.matchMedia('(hover: hover)').matches) input.current?.focus();
    close();
  };

  // Down and up through the list; Escape closes it.
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      input.current?.focus();
      setOpen(false);
      return;
    }
    if (e.key === 'Enter' && e.target === input.current) {
      e.preventDefault();
      if (words.length && matches.length === 1) add(matches[0]);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) { setOpen(true); return; }
    const items = [...(list.current?.querySelectorAll('button') || [])];
    const next = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) input.current?.focus();
    else items[Math.min(next, items.length - 1)]?.focus();
  };

  const invited = async (response) => {
    if (response.emailSent === false) showError(response.success);
    else showSuccess(response.success);
    close();
    onAdd(response.data, { invited: true });
    fetchEditors();
  };
  // Whoever has that address is in the magazine: added like anybody else.
  const existing = (person) => {
    if (taken(person.id_user)) showInfo(t('editor.author.alreadyListed', { name: person.name_user, defaultValue: '{{name}} ya está en la lista.' }));
    else onAdd(person);
    close();
  };

  if (inviting) {
    return (
      <div className="author-picker">
        <h4 className="author-picker__title">{t('editor.author.inviteTitle', 'Invitar por correo')}</h4>
        <p className="author-picker__note">
          {t('editor.author.inviteLead', 'Para alguien que no está en la revista. Le llega un correo que cuenta qué es La Rabia, con dos botones: participar o no. No necesita cuenta para responder.')}
        </p>
        <InviteAuthorForm
          start={query.trim()}
          publication={publication}
          submitLabel={t('editor.author.inviteSubmit', 'Invitar y añadir')}
          onInvited={invited}
          onExisting={existing}
          onCancel={close}
        />
      </div>
    );
  }

  return (
    <div className="author-picker" onKeyDown={onKeyDown}>
      <label className="author-picker__search">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          id={id}
          type="search"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          placeholder={t('editor.author.search', 'Busca a alguien por su nombre')}
          aria-label={t('editor.author.add', 'Añadir autora o autor')}
          aria-expanded={open}
          aria-controls={listId}
          autoComplete="off"
        />
      </label>
      <div role="status">
        {open && matches.length === 0 && (
          <p className="author-picker__note">
            {words.length
              ? t('editor.author.noMatch', { query: query.trim(), defaultValue: 'Nadie de la revista coincide con «{{query}}».' })
              : t('editor.author.allListed', 'Ya están en la lista todas las personas de la revista.')}
            {!isSuperAdmin && words.length > 0 && <> {t('editor.author.askSuperAdmin', 'Para invitar a alguien que no está en la revista, pídeselo a un super admin.')}</>}
          </p>
        )}
      </div>
      {isSuperAdmin && (
        <button type="button" className="author-picker__invite" onClick={() => setInviting(true)}>
          <Mail size={18} aria-hidden="true" />
          <span>
            {open && words.length > 0 && matches.length === 0
              ? t('editor.author.inviteTyped', { query: query.trim(), defaultValue: 'Invitar a «{{query}}» por correo' })
              : t('editor.author.inviteOther', '¿No está en la revista? Invitar por correo')}
          </span>
        </button>
      )}
      <div id={listId} hidden={!open}>
        {open && matches.length > 0 && (
          <ul ref={list} className="author-picker__list">
            {matches.map((p) => (
              <li key={p.id_user}>
                <button type="button" className="author-picker__person" data-id={p.id_user} onClick={() => add(p)}>
                  {p.image_user
                    ? <img src={userPhotoUrl(p.image_user)} alt="" loading="lazy" className="author-avatar-tiny" />
                    : <span className="author-picker__face"><User className="author-icon-placeholder" size={18} aria-hidden="true" /></span>}
                  <span className="author-picker__name">{p.name_user}</span>
                  {p.author_invite_status === 'pending' && (
                    <span className="author-pending-compact">{t('editor.author.pendingInvite', 'pendiente de aceptar')}</span>
                  )}
                  <Plus size={18} className="author-picker__plus" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
