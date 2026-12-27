import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Sparkles, Play, Pencil, Copy, Trash2, BarChart3, Radio, FileQuestion, ClipboardList, Check, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, STATUS } from '../lib/format.js';
import QuizCard from '../components/QuizCard.jsx';
import Modal from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';

export default function Dashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState('mine');
  const [data, setData] = useState({ mine: null, public: null, sessions: null, exams: null });
  const [toDelete, setToDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    async (which) => {
      try {
        const res =
          which === 'mine'
            ? await api.quizzes.list()
            : which === 'public'
              ? await api.quizzes.listPublic()
              : which === 'sessions'
                ? await api.sessions.list()
                : await api.exams.teacherAttempts();
        setData((d) => ({ ...d, [which]: res.quizzes || res.sessions || res.attempts }));
      } catch (err) {
        toast.error(errorMessage(err));
        setData((d) => ({ ...d, [which]: [] }));
      }
    },
    [toast]
  );

  useEffect(() => {
    load(tab);
  }, [tab, load]);

  async function launch(quiz) {
    setBusyId(quiz._id);
    try {
      const { session } = await api.sessions.create(quiz._id);
      navigate(`/host/${session.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setBusyId(null);
    }
  }

  async function duplicate(quiz) {
    try {
      await api.quizzes.duplicate(quiz._id);
      toast.success('Quiz copié dans votre bibliothèque');
      setTab('mine');
      load('mine');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function confirmDelete() {
    try {
      await api.quizzes.remove(toDelete._id);
      setData((d) => ({ ...d, mine: d.mine.filter((q) => q._id !== toDelete._id) }));
      toast.success('Quiz supprimé');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setToDelete(null);
  }

  async function reviewExamAttempt(attempt, approve) {
    try {
      if (approve) await api.exams.approve(attempt.id);
      else await api.exams.reject(attempt.id);
      toast.success(approve ? 'Demande approuvée ; le chronomètre a démarré.' : 'Demande refusée.');
      load('exams');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const list = data[tab];

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="muted">Créez, lancez et analysez vos quiz.</p>
        </div>
        <div className="row">
          <Link to="/quiz/new?ai=1" className="btn btn-accent">
            <Sparkles size={16} /> Générer avec l'IA
          </Link>
          <Link to="/quiz/new" className="btn btn-primary">
            <Plus size={16} /> Nouveau quiz
          </Link>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {[
          ['mine', 'Mes quiz'],
          ['public', 'Quiz publics'],
          ['exams', 'Examens'],
          ['sessions', 'Historique des parties'],
        ].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {list === null ? (
        <Spinner />
      ) : tab === 'exams' ? (
        list.length === 0 ? (
          <Empty icon={<ClipboardList size={32} />} title="Aucune candidature" text="Les demandes d’accès et les résultats des examens seront affichés ici." />
        ) : (
          <div className="card table-card">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Candidat</th>
                    <th>Examen</th>
                    <th>Date</th>
                    <th>Statut / résultat</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((attempt) => (
                    <tr key={attempt.id}>
                      <td>
                        <strong>{attempt.candidate.firstName} {attempt.candidate.lastName}</strong>
                        <div className="muted small">{attempt.candidate.email}</div>
                      </td>
                      <td>{attempt.quizTitle}</td>
                      <td>{formatDate(attempt.createdAt)}</td>
                      <td>
                        <span className={`badge badge-exam-status-${attempt.status}`}>
                          {attempt.status === 'pending' ? 'En attente' : attempt.status === 'in_progress' ? 'En cours' : attempt.status === 'submitted' ? 'Terminé' : attempt.status === 'expired' ? 'Temps écoulé' : 'Refusé'}
                        </span>
                        {attempt.score !== undefined && <div className="muted small">{attempt.score}/{attempt.total} · {attempt.percentage}%</div>}
                      </td>
                      <td className="right">
                        {attempt.status === 'pending' && (
                          <div className="row tight">
                            <button className="icon-btn" title="Approuver" aria-label="Approuver" onClick={() => reviewExamAttempt(attempt, true)}>
                              <Check size={16} />
                            </button>
                            <button className="icon-btn danger" title="Refuser" aria-label="Refuser" onClick={() => reviewExamAttempt(attempt, false)}>
                              <X size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : tab === 'sessions' ? (
        list.length === 0 ? (
          <Empty icon={<Radio size={32} />} title="Aucune partie pour l'instant" text="Lancez un quiz pour voir apparaître ici l'historique et les résultats." />
        ) : (
          <div className="card table-card">
            <table className="table">
              <thead>
                <tr>
                  <th>Quiz</th>
                  <th>Date</th>
                  <th>Joueurs</th>
                  <th>Statut</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td dir="auto">
                      <strong>{s.quizTitle}</strong>
                      <div className="muted small">Code {s.pin}</div>
                    </td>
                    <td>{formatDate(s.createdAt)}</td>
                    <td>{s.playerCount}</td>
                    <td>
                      <span className={`badge badge-status-${s.status}`}>{STATUS[s.status]}</span>
                    </td>
                    <td className="right">
                      {s.status === 'ended' ? (
                        <Link to={`/results/${s.id}`} className="btn btn-ghost btn-sm">
                          <BarChart3 size={15} /> Résultats
                        </Link>
                      ) : (
                        <Link to={`/host/${s.id}`} className="btn btn-ghost btn-sm">
                          <Play size={15} /> Reprendre
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : list.length === 0 ? (
        tab === 'mine' ? (
          <Empty
            icon={<FileQuestion size={32} />}
            title="Votre bibliothèque est vide"
            text="Créez votre premier quiz à la main, ou laissez l'IA le rédiger en quelques secondes."
            action={
              <Link to="/quiz/new?ai=1" className="btn btn-accent">
                <Sparkles size={16} /> Générer avec l'IA
              </Link>
            }
          />
        ) : (
          <Empty icon={<FileQuestion size={32} />} title="Aucun quiz public" text="Les quiz partagés par vos collègues apparaîtront ici." />
        )
      ) : (
        <div className="grid">
          {list.map((q) =>
            tab === 'mine' ? (
              <QuizCard
                key={q._id}
                quiz={q}
                actions={
                  <>
                    <button className="btn btn-primary btn-sm" onClick={() => launch(q)} disabled={busyId === q._id}>
                      <Play size={15} /> {busyId === q._id ? 'Ouverture…' : 'Lancer'}
                    </button>
                    <Link to={`/quiz/${q._id}/edit`} className="icon-btn" title="Modifier" aria-label="Modifier">
                      <Pencil size={16} />
                    </Link>
                    <button className="icon-btn" title="Dupliquer" aria-label="Dupliquer" onClick={() => duplicate(q)}>
                      <Copy size={16} />
                    </button>
                    <button className="icon-btn danger" title="Supprimer" aria-label="Supprimer" onClick={() => setToDelete(q)}>
                      <Trash2 size={16} />
                    </button>
                  </>
                }
              />
            ) : (
              <QuizCard
                key={q._id}
                quiz={q}
                author={q.owner?.name}
                actions={
                  <button className="btn btn-outline btn-sm" onClick={() => duplicate(q)}>
                    <Copy size={15} /> Ajouter à ma bibliothèque
                  </button>
                }
              />
            )
          )}
        </div>
      )}

      {toDelete && (
        <Modal
          title="Supprimer ce quiz ?"
          onClose={() => setToDelete(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setToDelete(null)}>
                Annuler
              </button>
              <button className="btn btn-danger" onClick={confirmDelete}>
                Supprimer
              </button>
            </>
          }
        >
          <p>
            « <strong dir="auto">{toDelete.title}</strong> » sera supprimé définitivement. Les résultats des parties déjà jouées sont conservés.
          </p>
        </Modal>
      )}
    </div>
  );
}

function Empty({ icon, title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {action}
    </div>
  );
}
