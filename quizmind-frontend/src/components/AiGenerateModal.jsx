import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import Modal from './Modal.jsx';
import { api, errorMessage } from '../lib/api.js';

export default function AiGenerateModal({ initialTopic = '', initialLanguage = 'fr', initialDifficulty = 'moyen', onClose, onGenerated }) {
  const [form, setForm] = useState({
    topic: initialTopic,
    count: 10,
    difficulty: initialDifficulty,
    language: initialLanguage,
    context: '',
  });
  const [showContext, setShowContext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (form.topic.trim().length < 2) return setError('Indiquez le thème du quiz.');
    setBusy(true);
    try {
      const body = {
        topic: form.topic.trim(),
        count: Number(form.count),
        difficulty: form.difficulty,
        language: form.language,
      };
      if (showContext && form.context.trim()) body.context = form.context.trim();
      const { draft } = await api.ai.generate(body);
      onGenerated(draft, form.topic.trim());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Générer un QCM avec l'IA" onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Thème ou sujet</span>
          <input
            className="input"
            value={form.topic}
            onChange={set('topic')}
            placeholder="Ex. Les rôles dans Scrum, la photosynthèse, les réseaux TCP/IP…"
            maxLength={200}
            autoFocus
            disabled={busy}
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Nombre de questions : {form.count}</span>
            <input type="range" min={1} max={20} value={form.count} onChange={set('count')} disabled={busy} />
          </label>
          <label className="field">
            <span>Difficulté</span>
            <select className="input" value={form.difficulty} onChange={set('difficulty')} disabled={busy}>
              <option value="facile">Facile</option>
              <option value="moyen">Moyen</option>
              <option value="difficile">Difficile</option>
            </select>
          </label>
          <label className="field">
            <span>Langue</span>
            <select className="input" value={form.language} onChange={set('language')} disabled={busy}>
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
        </div>

        {showContext ? (
          <label className="field">
            <span>Texte de cours (les questions seront tirées de ce contenu)</span>
            <textarea
              className="input"
              rows={6}
              value={form.context}
              onChange={set('context')}
              maxLength={12000}
              placeholder="Collez ici un extrait de cours…"
              disabled={busy}
            />
            <small className="muted">{form.context.length} / 12 000 caractères</small>
          </label>
        ) : (
          <button type="button" className="link-btn" onClick={() => setShowContext(true)} disabled={busy}>
            + Partir d'un texte de cours (optionnel)
          </button>
        )}

        {error && <div className="form-error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button className="btn btn-accent btn-lg" disabled={busy}>
            {busy ? (
              <>
                <span className="spinner spinner-sm" /> L'IA rédige vos questions…
              </>
            ) : (
              <>
                <Sparkles size={18} /> Générer
              </>
            )}
          </button>
        </div>
        {busy && <p className="muted center small">Cela prend généralement 10 à 30 secondes.</p>}
      </form>
    </Modal>
  );
}
