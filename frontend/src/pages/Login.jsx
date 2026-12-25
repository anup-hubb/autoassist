import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Brand, GarageScene } from '../components/Brand';

export default function Login({ registration = false }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [visible, setVisible] = useState(false);
  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { email, password, name, phone, confirmation, accountType } = fields;
    if (registration && confirmation !== password) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setSubmitting(true);
    const result = registration
      ? await register({ email: email.trim(), name: name.trim(), phone: phone.trim(), password, role: accountType })
      : await login(email.trim(), password);
    if (result.success) {
      // Mechanic self-registration awaits admin approval; no session is created.
      if (registration && result.user?.registration_status === 'pending') {
        setError('Mechanic registration submitted. An administrator must approve your account before you can sign in.');
        setSubmitting(false);
        return;
      }
      navigate(`/${result.user.role}`, { replace: true });
    } else setError(result.error);
    setSubmitting(false);
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <Brand />
        <div className="auth-copy">
          <p className="eyebrow">AUTOASSIST WORKSPACE</p>
          <h1>{registration ? 'Create your account' : 'Welcome back'}</h1>
          <p>{registration ? 'Save your vehicles, book a service, and follow your repairs.' : 'Sign in to open your service workspace.'}</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {registration && <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={100} required /></label>}
          <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={255} required /></label>
          {registration && <label>Phone number <small>(optional)</small><input name="phone" type="tel" maxLength={20} autoComplete="tel" /></label>}
          {registration && (
            <label>Account type
              <select name="accountType" className="form-control" required>
                <option value="customer">Customer — book services, manage vehicles</option>
                <option value="mechanic">Mechanic — work assigned jobs (awaits admin approval)</option>
              </select>
            </label>
          )}
          <label htmlFor="auth-password">Password</label>
          <div className="password-field">
            <input id="auth-password" name="password" type={visible ? 'text' : 'password'} autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 8 : undefined} required />
            <button type="button" className="text-button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
          </div>
          {registration && <label>Confirm password<input name="confirmation" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={8} required /></label>}
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Please wait…' : registration ? 'Create account' : 'Sign in'} <span aria-hidden="true">↗</span>
          </button>
        </form>
        <p className="auth-switch">{registration ? 'Already have an account? ' : 'New to AutoAssist? '}
          <Link to={registration ? '/login' : '/register'}>{registration ? 'Sign in' : 'Create an account'}</Link>
        </p>
      </section>
      <aside className="auth-aside">
        <p className="eyebrow"><span className="signal" /> WORKSHOP ACCESS</p>
        <GarageScene />
        <h2>Service stays on track.</h2>
        <p>Appointments, work orders, and parts — together in one workspace.</p>
      </aside>
    </main>
  );
}
