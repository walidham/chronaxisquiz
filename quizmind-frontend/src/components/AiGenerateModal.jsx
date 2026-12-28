import { useEffect, useState } from 'react';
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
  const [generationStatus, setGenerationStatus] = useState('queued');
  const [generationProgress, setGenerationProgress] = useState({ generated: 0, total: 0 });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  async function waitForGeneration(jobId) {
    while (true) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const job = await api.ai.generation(jobId);
      if (job.status === 'completed') return job;
      if (job.status === 'failed') throw new Error(job.message);
      setGenerationStatus(job.status);
      setGenerationProgress({
        generated: job.generatedCount || 0,
        total: job.requestedCount || Number(form.count),
      });
    }
  }

  function formatElapsedTime() {
    if (elapsedSeconds < 60) return `${elapsedSeconds} s`;
    return `${Math.floor(elapsedSeconds / 60)} min ${elapsedSeconds % 60} s`;
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setGenerationStatus('queued');
    setGenerationProgress({ generated: 0, total: Number(form.count) });
    setElapsedSeconds(0);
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
      const { jobId } = await api.ai.generate(body);
      const { draft } = await waitForGeneration(jobId);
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
        {busy && (
          <div className="ai-generation-status" role="status" aria-live="polite">
            <p className="muted center small">
              {generationStatus === 'queued'
                ? 'Votre demande est en file d’attente…'
                : generationProgress.generated
                  ? `${generationProgress.generated} / ${generationProgress.total} questions rédigées`
                  : 'Le modèle démarre et rédige vos premières questions…'}
            </p>
            <div
              className="ai-generation-track"
              role="progressbar"
              aria-label="Progression de la génération"
              aria-valuemin={0}
              aria-valuemax={generationProgress.total}
              aria-valuenow={generationProgress.generated}
            >
              <div
                className="ai-generation-fill"
                style={{
                  width: `${generationProgress.total
                    ? (generationProgress.generated / generationProgress.total) * 100
                    : 0}%`,
                }}
              />
            </div>
            <p className="muted center small">Temps écoulé : {formatElapsedTime()}</p>
          </div>
        )}
      </form>
    </Modal>
  );
}
