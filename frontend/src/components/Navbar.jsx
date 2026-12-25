import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../services/api';
import { Brand } from './Brand';
import Modal from './Modal';

export default function Navbar() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [account, setAccount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  async function changePassword(event) {
    event.preventDefault();
    const { current, password, confirmation } = Object.fromEntries(new FormData(event.currentTarget));
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await authAPI.changePassword(current, password);
      signOut();
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return <header className="dashboard-navbar">
    <Brand />
    <div className="dashboard-account">
      <div className="account-identity"><span className="account-avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span><span>{user.name}</span></div>
      <button className="btn btn-secondary" onClick={() => { setError(''); setAccount(true); }}>Account</button>
      <button className="btn btn-secondary" onClick={signOut}>Sign out</button>
    </div>
    {account && <Modal title="Account settings" onClose={() => setAccount(false)}>
      <p className="muted">{user.email} · {user.role}</p>
      <form onSubmit={changePassword} className="auth-form">
        <label>Current password<input required type="password" name="current" autoComplete="current-password" /></label>
        <label>New password<input required minLength={8} type="password" name="password" autoComplete="new-password" /></label>
        <label>Confirm new password<input required minLength={8} type="password" name="confirmation" autoComplete="new-password" /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="button-row">
          <button className="btn btn-secondary" type="button" onClick={() => setAccount(false)}>Close</button>
          <button className="btn btn-primary" disabled={saving}>Save password</button>
        </div>
      </form>
    </Modal>}
  </header>;
}
