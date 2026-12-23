import axios from 'axios';

const BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : '/api'; // On Vercel, /api routes go to the serverless function

const api = axios.create({ baseURL: BASE });

api.interceptors.request.use(config => {
  const token = localStorage.getItem('di_token');
  // A caller that sets its own Authorization keeps it. /delete-account signs a
  // signed-out visitor in for that one request without storing the session.
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Endpoints where 401 means "those credentials are wrong", NOT "your session
// died". Treating them the same logged you out and reloaded the page when you
// mistyped a password at sign-in, or got your current password wrong while
// changing it — destroying a perfectly good session and hiding the actual
// error message behind a full page reload.
const CREDENTIAL_CHECKS = [
  '/auth/login',
  '/auth/register',
  '/auth/change-password',
  '/auth/forgot-password',
  '/auth/reset-password',
];

// DELETE /users/me re-checks the account password before erasing anything,
// and the server has answered a wrong one with 401 (it is moving to 403).
// Without this, one typo on the deletion page would sign the person out and
// reload it. The page tells a wrong password from a dead session itself.
const isAccountDeletion = (config = {}) =>
  String(config.method || '').toLowerCase() === 'delete' && /\/users\/me\/?$/.test(String(config.url || ''));

const isCredentialCheck = (config = {}) =>
  isAccountDeletion(config) || CREDENTIAL_CHECKS.some((p) => String(config.url || '').includes(p));

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401 && !isCredentialCheck(err.config)) {
      localStorage.removeItem('di_token');
      localStorage.removeItem('di_user');
      // Reload to a clean signed-out state, but guard against an infinite loop:
      // only reload once per few seconds so a persistent 401 can't spin forever.
      try {
        const last = Number(sessionStorage.getItem('di_401_reload') || 0);
        if (Date.now() - last > 5000) {
          sessionStorage.setItem('di_401_reload', String(Date.now()));
          window.location.reload();
        }
      } catch {
        window.location.reload();
      }
    }
    return Promise.reject(err);
  }
);

export default api;
