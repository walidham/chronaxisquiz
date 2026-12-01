import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Users, Target, ListChecks } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate } from '../lib/format.js';
import { Shape } from '../components/AnswerTile.jsx';
import Spinner from '../components/Spinner.jsx';

const COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'teal', 'pink'];

export default function Results() {
  const { id } = useParams();
  const toast = useToast();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.sessions
      .results(id)
      .then(({ results }) => setR(results))
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  if (error)
    return (
      <div className="container page">
        <div className="empty">
          <h3>Résultats introuvables</h3>
          <p className="muted">{error}</p>
          <Link to="/dashboard" className="btn btn-primary">
            Retour
          </Link>
        </div>
      </div>
    );
  if (!r) return <Spinner />;

  const avgRate = r.questions.length ? Math.round(r.questions.reduce((s, q) => s + q.successRate, 0) / r.questions.length) : 0;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <Link to="/dashboard" className="btn btn-ghost btn-sm">
            <ArrowLeft size={16} /> Tableau de bord
          </Link>
          <h1 dir="auto">{r.quizTitle}</h1>
          <p className="muted">
            Partie du {formatDate(r.startedAt || r.endedAt)} · code {r.pin}
          </p>
        </div>
        <button
          className="btn btn-outline"
          onClick={() => api.sessions.downloadCsv(id, r.pin).catch((e) => toast.error(errorMessage(e)))}
          disabled={r.playerCount === 0}
        >
          <Download size={16} /> Exporter en CSV
        </button>
      </div>

      <div className="stats">
        <div className="card stat">
          <Users size={20} />
          <div>
            <strong>{r.playerCount}</strong>
            <span className="muted">joueurs</span>
          </div>
        </div>
        <div className="card stat">
          <Target size={20} />
          <div>
            <strong>{avgRate} %</strong>
            <span className="muted">réussite moyenne</span>
          </div>
        </div>
        <div className="card stat">
          <ListChecks size={20} />
          <div>
            <strong>{r.questions.length}</strong>
            <span className="muted">questions</span>
          </div>
        </div>
      </div>

      <div className="results-grid">
        <section className="card">
          <h3>Classement</h3>
          {r.players.length === 0 ? (
            <p className="muted">Aucun joueur n'a participé.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Pseudo</th>
                    <th className="right">Bonnes réponses</th>
                    <th className="right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {r.players.map((p) => (
                    <tr key={p.nickname}>
                      <td>{p.rank}</td>
                      <td dir="auto">
                        <strong>{p.nickname}</strong>
                      </td>
                      <td className="right">
                        {p.correctAnswers} / {r.questions.length}
                      </td>
                      <td className="right">{p.score.toLocaleString('fr-FR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h3>Analyse par question</h3>
          <div className="q-stats">
            {r.questions.map((q) => {
              const max = Math.max(1, ...q.distribution);
              return (
                <div key={q.index} className="q-stat">
                  <div className="q-stat-head">
                    <span className="q-num">{q.index + 1}</span>
                    <span dir="auto" className="q-stat-text">
                      {q.text}
                    </span>
                    <span className={`rate ${q.successRate >= 70 ? 'rate-good' : q.successRate >= 40 ? 'rate-mid' : 'rate-bad'}`}>{q.successRate} %</span>
                  </div>
                  <div className="bars">
                    {q.choices.map((c, i) => (
                      <div key={i} className={`bar-row ${(q.correctIndices || [q.correctIndex]).includes(i) ? 'is-correct' : ''}`}>
                        <span className={`bar-shape bar-${COLORS[i % COLORS.length]}`}>
                          <Shape index={i} size={14} />
                        </span>
                        <span className="bar-label" dir="auto">
                          {c}
                        </span>
                        <span className="bar-track">
                          <i className={`bar-${COLORS[i % COLORS.length]}`} style={{ width: `${(q.distribution[i] / max) * 100}%` }} />
                        </span>
                        <span className="bar-count">{q.distribution[i]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
