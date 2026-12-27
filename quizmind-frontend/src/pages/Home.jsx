import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Sparkles, Zap, Users, Search } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import Logo from '../components/Logo.jsx';

export default function Home() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [pin, setPin] = useState((params.get('pin') || '').replace(/\D/g, '').slice(0, 6));
  const [nickname, setNickname] = useState(localStorage.getItem('qm_nick') || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(e) {
    e.preventDefault();
    setError('');
    if (pin.length !== 6) return setError('Le code contient 6 chiffres.');
    if (nickname.trim().length < 2) return setError('Choisissez un pseudo (2 caractères minimum).');
    setBusy(true);
    try {
      await api.sessions.pinInfo(pin);
      localStorage.setItem('qm_nick', nickname.trim());
      navigate('/play', { state: { pin, nickname: nickname.trim() } });
    } catch (err) {
      setError(err.status === 404 ? 'Aucune partie en attente avec ce code.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hero">
      <div className="container hero-grid">
        <div className="hero-copy">
          <Logo size={40} />
          <h1>
            Des quiz qui <span className="grad">captivent</span> votre classe.
          </h1>
          <p className="lead">
            Créez un QCM en quelques secondes grâce à l'IA, lancez la partie en direct et suivez les résultats de vos étudiants.
          </p>
          <ul className="features">
            <li>
              <Sparkles size={18} /> QCM générés par l'IA à partir d'un thème ou d'un cours
            </li>
            <li>
              <Zap size={18} /> Parties en temps réel avec classement instantané
            </li>
            <li>
              <Users size={18} /> Aucun compte requis pour les étudiants
            </li>
          </ul>
          <Link to="/register" className="btn btn-outline">
            Je suis enseignant <ArrowRight size={16} />
          </Link>
          <Link to="/quizzes" className="btn btn-ghost">
            <Search size={16} /> Explorer les quiz publics
          </Link>
        </div>

        <form className="card join-card" onSubmit={join}>
          <h2>Rejoindre une partie</h2>
          <p className="muted">Entrez le code affiché sur l'écran de l'enseignant.</p>
          <label className="field">
            <span>Code de la partie</span>
            <input
              className="input input-pin"
              inputMode="numeric"
              autoComplete="off"
              placeholder="000000"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
            />
          </label>
          <label className="field">
            <span>Votre pseudo</span>
            <input
              className="input"
              placeholder="Ex. Sami"
              maxLength={20}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? 'Vérification…' : 'Rejoindre'} <ArrowRight size={18} />
          </button>
        </form>
      </div>
    </div>
  );
}
