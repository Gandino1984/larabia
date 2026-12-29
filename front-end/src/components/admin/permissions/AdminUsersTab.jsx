// Administración › Usuarios (super admins): everyone with an account — a line
// each, with what they are; open, what they can do (each role with what it
// means), their membership, the presidency, ending their sessions and deleting
// their account (DeleteUser.jsx).
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import axiosInstance from '../../../utils/axiosConfig';
import { useAuth } from '../../../app_context/AuthContext';
import { useUI } from '../../../app_context/UIContext';
import { userPhotoUrl } from '../../../utils/userPhoto';
import { usePendingReview } from '../../../app_context/PendingReviewContext';
import { DeleteUser, LEVEL_EUROS } from './DeleteUser';
import { Head, Filters, Fold, Switch, Thumb, Empty, foldText } from './AdminKit';

const ROLES = [
  { key: 'is_editor', i18n: 'editor', label: 'Editor', help: 'Puede crear artículos y enviarlos para aprobación.' },
  { key: 'is_premium_reader', i18n: 'premium', label: 'Premium', help: 'Puede leer artículos marcados como premium.' },
  { key: 'is_artist', i18n: 'artist', label: 'Artista', help: 'Monta su exposición en la Galería (también por invitación, desde la Galería).' },
  { key: 'is_super_admin', i18n: 'superAdmin', label: 'Super admin', help: 'Control total. Concede con cuidado.' }
];

// The server sends this many at most: with more, it does the searching.
const SERVER_LIMIT = 500;
const PAGE = 40;

const flagOn = (v) => v === true || v === 1;

function AdminUsersTab() {
  const { t } = useTranslation();
  const { currentUser, setUser, isPresident } = useAuth();
  const { showSuccess, showError } = useUI();
  const { pendingDeletions } = usePendingReview();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [capped, setCapped] = useState(false);
  const [savingByKey, setSavingByKey] = useState({}); // { "<id>:<role>": true }
  // Subscriptions by user id: { paid, complimentary } (GET /subscription/admin).
  const [subs, setSubs] = useState({});

  const buildAuthHeader = useCallback(() => ({
    headers: { 'x-user-id': currentUser?.id_user }
  }), [currentUser?.id_user]);

  const fetchUsers = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await axiosInstance.get('/user/list', {
        ...buildAuthHeader(),
        params: q ? { q } : undefined
      });
      if (res.data.error) {
        showError(res.data.error);
        setUsers([]);
      } else {
        setUsers(res.data.data || []);
        if (!q) setCapped((res.data.data || []).length >= SERVER_LIMIT);
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.users.loadError', 'Error al cargar usuarios'));
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [buildAuthHeader, showError]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);
  useEffect(() => {
    if (!capped) return undefined;
    const timer = setTimeout(() => fetchUsers(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [capped, query, fetchUsers]);

  useEffect(() => {
    axiosInstance.get('/subscription/admin', buildAuthHeader())
      .then((res) => setSubs(Object.fromEntries((res.data?.data || []).map((s) => [s.user_id, s]))))
      .catch(() => setSubs({}));
  }, [buildAuthHeader]);

  // A complimentary subscription: a subscriber like a paying one (badge,
  // workshops), without Stripe.
  const handleComplimentary = async (user, on) => {
    const key = `${user.id_user}:complimentary`;
    setSavingByKey((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await axiosInstance.patch(
        `/subscription/complimentary/${user.id_user}`,
        { complimentary: on },
        buildAuthHeader()
      );
      setSubs((prev) => ({ ...prev, [user.id_user]: res.data.data }));
      showSuccess(res.data.success || t('admin.users.complimentarySaved', 'Cambio guardado'));
    } catch (err) {
      showError(err.response?.data?.error || t('admin.users.complimentaryError', 'No se pudo guardar el cambio'));
    } finally {
      setSavingByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Ends all of someone's sessions (a lost phone, a session that may have
  // been stolen): they sign in with Google again. One's own: this device
  // gets a new token.
  const handleEndSessions = async (user) => {
    if (!window.confirm(t('admin.users.endSessionsConfirm', '¿Cerrar todas las sesiones de {{name}}? Tendrá que volver a entrar con Google en todos sus dispositivos.', { name: user.name_user }))) return;
    const key = `${user.id_user}:sessions`;
    setSavingByKey((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await axiosInstance.post(`/user/sessions/end/${user.id_user}`, {}, buildAuthHeader());
      if (res.data?.token && user.id_user === currentUser?.id_user) setUser({ ...currentUser, token: res.data.token });
      showSuccess(res.data?.message || t('admin.users.endSessionsDone', 'Sesiones cerradas'));
    } catch (err) {
      showError(err.response?.data?.error || t('admin.users.endSessionsError', 'No se han podido cerrar sus sesiones'));
    } finally {
      setSavingByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // The presidency (back-end utils/review.js): whoever holds it passes it on
  // to another super admin — and stops holding it.
  const handlePassPresidency = async (user) => {
    if (!window.confirm(t('admin.users.passPresidencyConfirm', {
      name: user.name_user,
      defaultValue: '¿Pasar la presidencia a {{name}}? Dejarás de poder publicar sin las aprobaciones de los demás super admins.'
    }))) return;
    const key = `${user.id_user}:is_president`;
    setSavingByKey((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await axiosInstance.patch('/user/grant-role', { id_user: user.id_user, role: 'is_president', value: true }, buildAuthHeader());
      if (res.data.error) {
        showError(res.data.error);
      } else {
        setUsers((prev) => prev.map((u) => ({ ...u, is_president: u.id_user === user.id_user })));
        setUser({ ...currentUser, is_president: false });
        showSuccess(res.data.success);
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.users.roleError', 'Error al actualizar el rol'));
    } finally {
      setSavingByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleToggle = async (user, role, currentValue) => {
    const newValue = !currentValue;
    const key = `${user.id_user}:${role}`;
    setSavingByKey((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await axiosInstance.patch(
        '/user/grant-role',
        { id_user: user.id_user, role, value: newValue },
        buildAuthHeader()
      );
      if (res.data.error) {
        showError(res.data.error);
      } else {
        // Optimistic — update the row locally with whatever the server returned
        setUsers((prev) =>
          prev.map((u) =>
            u.id_user === user.id_user ? { ...u, [role]: newValue } : u
          )
        );
        // Your own account: your session gets the role at once (e.g.
        // «Artista» → «Mi galería» shows without signing in again).
        if (user.id_user === currentUser?.id_user) setUser({ ...currentUser, [role]: newValue });
        showSuccess(res.data.success || t('admin.users.roleUpdated', 'Rol actualizado'));
      }
    } catch (err) {
      showError(err.response?.data?.error || t('admin.users.roleError', 'Error al actualizar el rol'));
    } finally {
      setSavingByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const memberOf = (u) => !!(subs[u.id_user]?.paid || subs[u.id_user]?.complimentary);
  const IS = {
    all: () => true,
    team: (u) => flagOn(u.is_editor) || flagOn(u.is_admin) || flagOn(u.is_super_admin),
    artists: (u) => flagOn(u.is_artist),
    members: memberOf
  };
  const found = useMemo(() => {
    const q = foldText(query).trim();
    return q ? users.filter((u) => foldText(u.name_user).includes(q) || foldText(u.email_user).includes(q)) : users;
  }, [users, query]);
  const shown = found.filter(IS[filter]);
  const options = [
    { key: 'all', label: t('admin.users.filter.all', 'Todos') },
    { key: 'team', label: t('admin.users.filter.team', 'Equipo') },
    { key: 'artists', label: t('admin.gallery.artistsTitle', 'Artistas') },
    { key: 'members', label: t('admin.users.filter.members', 'Socios/as') }
  ].map((o) => ({ ...o, count: found.filter(IS[o.key]).length }));

  // What they are, in a line.
  const whatOf = (u) => [
    flagOn(u.is_president) && flagOn(u.is_super_admin) && t('admin.users.presidency', 'Presidencia'),
    ...ROLES.filter((r) => flagOn(u[r.key])).reverse().map((r) => t(`admin.users.role.${r.i18n}`, r.label)),
    subs[u.id_user]?.paid
      ? `${t('admin.users.paid', 'Socio/a de pago')}${LEVEL_EUROS[subs[u.id_user]?.plan] ? ` · ${LEVEL_EUROS[subs[u.id_user].plan]}` : ''}`
      : subs[u.id_user]?.complimentary && t('admin.users.complimentary', 'Socio/a de cortesía')
  ].filter(Boolean).join(' · ');

  const row = (user, i) => {
    const saving = (what) => !!savingByKey[`${user.id_user}:${what}`];
    const self = parseInt(user.id_user) === parseInt(currentUser?.id_user);
    const complimentary = !!subs[user.id_user]?.complimentary;
    const superAdmin = flagOn(user.is_super_admin);
    const buttons = (
      <>
        <button type="button" className="adm-btn adm-btn--line" onClick={() => handleEndSessions(user)} disabled={saving('sessions')} title={t('admin.users.endSessionsHelp', 'Cierra su sesión en todos sus dispositivos; sus roles no cambian.')}>
          {t('admin.users.endSessions', 'Cerrar sus sesiones')}{saving('sessions') ? '…' : ''}
        </button>
        {isPresident && superAdmin && !flagOn(user.is_president) && (
          <button type="button" className="adm-btn adm-btn--line" onClick={() => handlePassPresidency(user)} disabled={saving('is_president')} title={t('admin.users.passPresidencyHelp', 'Solo puede tenerla una persona: al pasarla, dejas de tenerla.')}>
            {t('admin.users.passPresidency', 'Pasarle la presidencia')}{saving('is_president') ? '…' : ''}
          </button>
        )}
      </>
    );
    return (
      <Fold
        key={user.id_user}
        i={i}
        className="adm-item--person"
        open={openId === user.id_user}
        onToggle={() => setOpenId(openId === user.id_user ? null : user.id_user)}
        summary={(
          <>
            <Thumb round src={userPhotoUrl(user.image_user)} of={user.name_user || '?'} />
            <span className="adm-item__text">
              <span className="adm-item__title adm-item__title--name">{user.name_user}</span>
              <span className="adm-item__over">{user.email_user}</span>
            </span>
            <span className="adm-item__side">{whatOf(user)}</span>
          </>
        )}
      >
        {flagOn(user.is_president) && flagOn(user.is_super_admin) && (
          <p className="adm-text">{t('admin.users.presidency', 'Presidencia')}: {t('admin.users.presidencyHelp', 'Publica sin esperar las aprobaciones de los demás super admins.')}</p>
        )}
        <div className="adm-switches">
          {ROLES.map((role) => {
            const on = flagOn(user[role.key]);
            const own = role.key === 'is_super_admin' && self;
            return (
              <Switch
                key={role.key}
                on={on}
                busy={saving(role.key)}
                disabled={own}
                label={t(`admin.users.role.${role.i18n}`, role.label)}
                help={own ? t('admin.users.ownSuperAdmin', 'No puedes modificar tu propio super-admin') : t(`admin.users.role.${role.i18n}.help`, role.help)}
                onChange={() => handleToggle(user, role.key, on)}
              />
            );
          })}
          <Switch
            on={complimentary}
            busy={saving('complimentary')}
            label={t('admin.users.complimentary', 'Socio/a de cortesía')}
            help={t('admin.users.complimentaryHelp', 'Socio/a sin pagar cuota: la misma insignia y los mismos talleres que quien paga.')}
            onChange={() => handleComplimentary(user, !complimentary)}
          />
        </div>
        <p className="adm-meta">
          id #{user.id_user} · {user.auth_provider} · {flagOn(user.email_verified) ? t('admin.users.emailVerified', 'email verificado') : t('admin.users.emailPending', 'email pendiente')}
        </p>
        {/* A super admin's account isn't deleted: they stop being one first. */}
        {superAdmin ? (
          <>
            {!self && <p className="adm-meta">{t('admin.userDelete.superAdmin', 'Para borrar su cuenta, quítale antes «Super admin».')}</p>}
            <div className="adm-actions">{buttons}</div>
          </>
        ) : (
          <DeleteUser
            user={user}
            request={pendingDeletions.find((d) => d.id_user === user.id_user)}
            others={buttons}
            onDeleted={() => { setOpenId(null); setUsers((prev) => prev.filter((u) => u.id_user !== user.id_user)); }}
          />
        )}
      </Fold>
    );
  };

  return (
    <section className="adm-section">
      <Head title={t('admin.tabs.users', 'Usuarios')} />
      <div className="adm-search adm-in" style={{ '--i': 1 }}>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          className="adm-input"
          placeholder={t('admin.users.searchPlaceholder', 'Buscar por nombre o email…')}
          aria-label={t('admin.users.searchPlaceholder', 'Buscar por nombre o email…')}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }}
        />
      </div>
      <Filters label={t('admin.page.filter', 'Filtrar')} value={filter} onChange={(key) => { setFilter(key); setLimit(PAGE); }} options={options} />
      {loading && users.length === 0 ? (
        <Empty>{t('admin.users.loading', 'Cargando usuarios…')}</Empty>
      ) : shown.length === 0 ? (
        <Empty>{t('admin.users.empty', 'No hay usuarios que coincidan.')}</Empty>
      ) : (
        <>
          <ul className="adm-list">{shown.slice(0, limit).map(row)}</ul>
          {shown.length > limit && (
            <button type="button" className="adm-btn adm-btn--line adm-more" onClick={() => setLimit((n) => n + PAGE)}>
              {t('admin.users.more', { count: shown.length - limit, defaultValue: 'Ver más ({{count}})' })}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default AdminUsersTab;
