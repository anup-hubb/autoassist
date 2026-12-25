import React, { createContext, useContext, useEffect, useState } from 'react';
import { authAPI, clearSession } from '../services/api';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));

  useEffect(() => {
    let active = true;
    const expireSession = () => setUser(null);
    const syncSession = event => {
      if (event.key === 'token' || event.key === null) restoreProfile();
    };
    async function restoreProfile() {
      const token = localStorage.getItem('token');
      try {
        const profile = token ? (await authAPI.getProfile()).data : null;
        if (active && localStorage.getItem('token') === token) setUser(profile);
      } catch {
        if (active && localStorage.getItem('token') === token) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    window.addEventListener('session-expired', expireSession);
    window.addEventListener('storage', syncSession);
    restoreProfile();
    return () => {
      active = false;
      window.removeEventListener('session-expired', expireSession);
      window.removeEventListener('storage', syncSession);
    };
  }, []);

  async function authenticate(action) {
    try {
      const { data } = await action();
      if (!data?.token || !data.user) throw new Error('The server did not return a valid session.');
      localStorage.setItem('token', data.token);
      localStorage.removeItem('user');
      setUser(data.user);
      return { success: true, user: data.user };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  function logout() {
    // Axios resolves request interceptors asynchronously; retain the retiring token.
    const token = localStorage.getItem('token');
    if (token) authAPI.logout(token).catch(() => {});
    clearSession();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{
      user, loading, logout, isAuthenticated: Boolean(user),
      login: (email, password) => authenticate(() => authAPI.login(email, password)),
      register: data => authenticate(() => authAPI.register(data))
    }}>
      {children}
    </AuthContext.Provider>
  );
}
