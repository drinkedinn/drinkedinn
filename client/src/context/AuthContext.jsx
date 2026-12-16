import { createContext, useContext, useState, useEffect } from 'react';
import api from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('di_token');
    const saved = localStorage.getItem('di_user');
    if (token && saved) {
      setUser(JSON.parse(saved));
      api.get('/users/me')
        .then(res => { setUser(res.data); localStorage.setItem('di_user', JSON.stringify(res.data)); })
        .catch(logout)
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  // Report the browser's timezone offset so push quiet-hours work per-user.
  // JS getTimezoneOffset() is minutes BEHIND UTC (e.g. IST = -330); the server
  // expects minutes AHEAD of UTC, so negate it. Fire-and-forget.
  const reportTimezone = () => {
    try {
      const tz = -new Date().getTimezoneOffset();
      api.put('/notifications/tz', { tz_offset_minutes: tz }).catch(() => {});
    } catch {}
  };

  useEffect(() => { if (user) reportTimezone(); }, [user?.id]);

  // /auth/login returns an account summary (id, email, flags), not the
  // profile. Storing that as the user meant `onboarded`, name, title, bio and
  // avatar were all missing: onboarding re-opened on every web sign-in and
  // finishing it saved blanks over the real profile. Load the profile first.
  const login = async (token, userData) => {
    localStorage.setItem('di_token', token);
    let full = userData;
    try {
      const res = await api.get('/users/me');
      if (res?.data?.id) full = res.data;
    } catch {
      // Fall back to the summary; the next /users/me (on reload) fixes it.
    }
    localStorage.setItem('di_user', JSON.stringify(full));
    setUser(full);
  };

  const logout = () => {
    localStorage.removeItem('di_token');
    localStorage.removeItem('di_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const res = await api.get('/users/me');
    setUser(res.data);
    localStorage.setItem('di_user', JSON.stringify(res.data));
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
