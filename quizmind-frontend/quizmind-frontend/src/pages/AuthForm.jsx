import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { errorMessage } from '../lib/api.js';
import Logo from '../components/Logo.jsx';

export default function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isRegister) await register(form);
      else await login({ email: form.email, password: form.password });
      navigate(location.state?.from || '/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <Logo size={36} />
        <h2>{isRegister ? 'Créer un compte enseignant' : 'Bon retour !'}</h2>
        <p className="muted">
          {isRegister ? 'Créez vos quiz et animez vos parties en direct.' : 'Connectez-vous pour retrouver vos quiz.'}
        </p>
        {isRegister && (
          <label className="field">
            <span>Nom complet</span>
            <input className="input" value={form.name} onChange={set('name')} required minLength={2} autoComplete="name" />
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        </label>
        <label className="field">
          <span>Mot de passe</span>
          <input
            className="input"
            type="password"
            value={form.password}
            onChange={set('password')}
            required
            minLength={isRegister ? 8 : 1}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />
          {isRegister && <small className="muted">8 caractères minimum</small>}
        </label>
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? 'Patientez…' : isRegister ? 'Créer mon compte' : 'Se connecter'}
        </button>
        <p className="muted center">
          {isRegister ? (
            <>
              Déjà un compte ? <Link to="/login">Connexion</Link>
            </>
          ) : (
            <>
              Pas encore de compte ? <Link to="/register">Inscription</Link>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
