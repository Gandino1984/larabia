// front-end/src/utils/axiosConfig.js
import axios from 'axios';
import i18n from '../i18n/config';

// Fired when the server says the session is no longer valid (401 with a
// code session_required / session_expired / session_mismatch /
// session_revoked — back-end middleware/sessionAuth.js): AuthContext signs
// the person out and says why.
export const SESSION_ENDED_EVENT = 'larabia:session-ended';
const SESSION_CODES = ['session_required', 'session_expired', 'session_mismatch', 'session_revoked'];

// The token a request went out with, and the one saved now: when they differ
// the session was renewed meanwhile («Cerrar sesión en los demás
// dispositivos» hands this device a new one) and the refusal was for the old.
const sentToken = (config) => String(config?.headers?.Authorization || '').replace(/^Bearer\s+/i, '') || null;
const savedToken = () => {
  try { return JSON.parse(localStorage.getItem('currentUser') || 'null')?.token || null; } catch { return null; }
};

const axiosInstance = axios.create({
  baseURL: import.meta.env.DEV
    ? ''  // Use Vite proxy in dev — avoids CORS entirely
    : (import.meta.env.VITE_API_URL || 'https://api.larabia.uribarri.online'),
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
axiosInstance.interceptors.request.use(
  (config) => {
    // The server answers its messages in the language chosen in the header
    // (back-end i18n/translateResponses.js). Accept-Language needs no CORS
    // permission.
    config.headers['Accept-Language'] = String(i18n.language || 'es').slice(0, 2);

    // The signed session (from signing in with Google), on every request.
    let currentUser = null;
    try { currentUser = localStorage.getItem('currentUser'); } catch { /* ignore */ }
    if (currentUser) {
      try {
        const user = JSON.parse(currentUser);
        if (user.token) {
          config.headers.Authorization = `Bearer ${user.token}`;
        }
        // Who is changing something: the server lets each person change only
        // what's theirs (super admins, anything). Only on writes — on reads
        // it would change what lists show (an author's own drafts…).
        const method = String(config.method || 'get').toLowerCase();
        if (method !== 'get' && user.id_user && !config.headers['x-user-id']) {
          config.headers['x-user-id'] = user.id_user;
        }
      } catch (err) {
        console.error('Error parsing user from localStorage:', err);
      }
    }

    // Multipart uploads (block images, audio, covers, logos, theme background)
    // include server-side sharp processing and can exceed the global 10s timeout
    // on the VPS. Detect FormData and grant the upload 60s automatically
    // (or more, if the request asked for more — e.g. paisaje audio).
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      config.timeout = Math.max(config.timeout || 0, 60000);
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor
axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;

    // Retry GET requests on network errors or timeouts (backend cold-start)
    // Requests with _skipRetry=true manage their own retry logic
    const isNetworkOrTimeout = !error.response || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK';
    if (config?.method === 'get' && isNetworkOrTimeout && !config._skipRetry) {
      config._retryCount = (config._retryCount || 0) + 1;
      if (config._retryCount <= 3) {
        const delay = config._retryCount * 1500; // 1.5s → 3s → 4.5s
        await new Promise(resolve => setTimeout(resolve, delay));
        return axiosInstance(config);
      }
    }

    if (error.response?.status === 401) {
      if (SESSION_CODES.includes(error.response?.data?.code)) {
        const saved = savedToken();
        if (saved && sentToken(config) && sentToken(config) !== saved) return Promise.reject(error);
        // The session isn't valid any more: signed out where they are.
        try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { code: error.response.data.code } }));
      } else {
        // Unauthorized - clear user data
        try { localStorage.removeItem('currentUser'); } catch { /* ignore */ }
        window.location.href = '/';
      }
    }
    return Promise.reject(error);
  }
);

export default axiosInstance;
