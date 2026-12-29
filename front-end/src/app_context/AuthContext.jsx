// magazine-front/src/app_context/AuthContext.jsx
//
// The signed-in person. Signing in with Google (the only way in) gives back
// the account and its signed session (`token`, back-end utils/session.js);
// both are kept in localStorage as `currentUser`, and utils/axiosConfig.js
// sends the token on every request. The server only believes who's acting
// (x-user-id) with a valid token of that same person.
// - A session saved before signed sessions existed (no token) isn't restored:
//   the person signs in again once (sessionNotice 'signInAgain').
// - When the server says a session is no longer valid (401 session_*),
//   axiosConfig fires SESSION_ENDED_EVENT and the person is signed out here
//   (sessionNotice 'expired', or 'revoked' when their sessions were ended —
//   from another device or by a super admin). App.jsx shows the notice.
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axiosInstance, { SESSION_ENDED_EVENT } from '../utils/axiosConfig';
import articleSignedBy from '../utils/articleSignedBy';

const AuthContext = createContext();

// What the session takes from the server when it refreshes (roles, name, photo).
const SESSION_FIELDS = ['is_editor', 'is_admin', 'is_super_admin', 'is_president', 'is_premium_reader', 'is_artist', 'receives_newsletter', 'name_user', 'image_user'];
// Flags come as true/false or 1/0.
const sameValue = (field, a, b) => (field.startsWith('is_') || field === 'receives_newsletter' ? !!a === !!b : a === b);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Why the person was just signed out: 'signInAgain' | 'expired' | 'revoked' | null.
  const [sessionNotice, setSessionNotice] = useState(null);
  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  // Load user from localStorage on mount
  useEffect(() => {
    let storedUser = null;
    try { storedUser = localStorage.getItem('currentUser'); } catch { /* ignore */ }
    if (storedUser) {
      try {
        const user = JSON.parse(storedUser);
        if (user?.id_user && typeof user.token === 'string' && user.token) {
          setCurrentUser(user);
        } else {
          // Saved before signed sessions: no longer valid.
          try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
          if (user?.id_user) setSessionNotice('signInAgain');
        }
      } catch (err) {
        console.error('Error parsing stored user:', err);
        try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
      }
    }
    setLoading(false);
  }, []);

  // The server said this session is no longer valid (expired, or not this
  // person's): signed out, and told why.
  useEffect(() => {
    const ended = (event) => {
      const why = event?.detail?.code === 'session_revoked' ? 'revoked' : 'expired';
      setCurrentUser((prev) => {
        if (prev) setSessionNotice(why);
        return null;
      });
      try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
    };
    window.addEventListener(SESSION_ENDED_EVENT, ended);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, ended);
  }, []);

  // The session copy (localStorage) is the user as they were at sign-in:
  // roles given since (Admin › Usuarios — «Artista», «Editor»…) didn't show
  // until signing in again. Refreshed from the server on load and when the
  // tab gets focus.
  useEffect(() => {
    const id = currentUser?.id_user;
    if (!id) return undefined;
    const refresh = async () => {
      try {
        const res = await axiosInstance.post('/user/byId', { id_user: id });
        const fresh = res.data?.data;
        // A new session token each time: a session in use never runs out.
        const token = typeof res.data?.token === 'string' ? res.data.token : null;
        if (!fresh || fresh.id_user !== id) return;
        setCurrentUser((prev) => {
          if (!prev || prev.id_user !== id) return prev;
          const changed = SESSION_FIELDS.some((f) => fresh[f] !== undefined && sameValue(f, fresh[f], prev[f]) === false);
          if (!changed && (!token || token === prev.token)) return prev;
          const next = { ...prev, ...(token ? { token } : {}) };
          for (const f of SESSION_FIELDS) if (fresh[f] !== undefined) next[f] = fresh[f];
          try { localStorage.setItem('currentUser', JSON.stringify(next)); } catch { /* ignore */ }
          return next;
        });
      } catch { /* keep the session as it is */ }
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [currentUser?.id_user]);

  const logout = () => {
    setCurrentUser(null);
    try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
  };

  // After signing in with Google: the account and its session token
  // (components/google-auth/GoogleSignIn.jsx). Also used to update the
  // account's data (photo…): the token is kept when the new data lacks it.
  const setUser = (userData) => {
    setCurrentUser((prev) => {
      const next = userData && !userData.token && prev?.token && prev.id_user === userData.id_user
        ? { ...userData, token: prev.token }
        : userData;
      try { localStorage.setItem('currentUser', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setSessionNotice(null);
  };

  // Returns true if the current user is listed as an author of the given article:
  // the `authors` array, or the older `author_id` when there's none.
  const isArticleAuthor = (article) => !!currentUser && articleSignedBy(article).includes(currentUser.id_user);

  // Coerce 1/true into a real boolean — Sequelize returns booleans inconsistently.
  const flag = (v) => v === true || v === 1;
  const isEditor = flag(currentUser?.is_editor);
  const isAdmin = flag(currentUser?.is_admin);
  const isSuperAdmin = flag(currentUser?.is_super_admin);
  const isPremiumReader = flag(currentUser?.is_premium_reader);
  const isArtist = flag(currentUser?.is_artist);
  // Signed by several, all of them edit it; deleting it (or taking someone
  // else's name off) is for whoever signs it first and the super admins
  // (back-end utils/ownership.js).
  const canDeleteArticle = (article) => isSuperAdmin || (!!currentUser && articleSignedBy(article)[0] === currentUser.id_user);
  // The association's presidency (back-end utils/review.js): a super admin.
  const isPresident = isSuperAdmin && flag(currentUser?.is_president);

  const value = {
    currentUser,
    loading,
    logout,
    setUser,
    sessionNotice,
    clearSessionNotice,
    setCurrentUser,
    isAuthenticated: !!currentUser,
    isEditor,
    isAdmin,
    isSuperAdmin,
    isPremiumReader,
    isArtist,
    isPresident,
    // True if this user can publish without going through the approval flow.
    // Everything published needs the approval of EVERY super admin — except
    // what the president publishes (back-end utils/review.js, 2026-12-25).
    canPublishDirectly: isPresident,
    // True if this user can create articles at all (admin, editor, or super admin).
    canCreateContent: isEditor || isAdmin || isSuperAdmin,
    // A profile in Autoras/es: the team, and the Galería's visual artists
    // (who publish no articles but hang an exhibition).
    canHaveAuthorProfile: isEditor || isAdmin || isSuperAdmin || isArtist,
    isArticleAuthor,
    canDeleteArticle
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
