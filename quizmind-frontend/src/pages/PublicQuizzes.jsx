import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, FileQuestion } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import QuizCard from '../components/QuizCard.jsx';
import Spinner from '../components/Spinner.jsx';

const EMPTY_FILTERS = { q: '', language: '', difficulty: '' };

export default function PublicQuizzes() {
  const toast = useToast();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [quizzes, setQuizzes] = useState(null);

  useEffect(() => {
    let active = true;
    api.quizzes
      .discover(appliedFilters)
      .then(({ quizzes: results }) => {
        if (active) setQuizzes(results);
      })
      .catch((err) => {
        if (!active) return;
        toast.error(errorMessage(err));
        setQuizzes([]);
      });
    return () => {
      active = false;
    };
  }, [appliedFilters, toast]);

  function search(event) {
    event.preventDefault();
    setQuizzes(null);
    setAppliedFilters({ ...filters });
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Explorer les quiz publics</h1>
          <p className="muted">Trouvez un quiz et testez vos connaissances, sans créer de compte.</p>
        </div>
      </div>

      <form className="card quiz-search" onSubmit={search}>
        <label className="field quiz-search-query">
          <span>Rechercher un quiz</span>
          <input
            className="input"
            type="search"
            placeholder="Ex. Scrum, mathématiques…"
            maxLength={100}
            value={filters.q}
            onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
          />
        </label>
        <label className="field">
          <span>Langue</span>
          <select className="input" value={filters.language} onChange={(event) => setFilters((current) => ({ ...current, language: event.target.value }))}>
            <option value="">Toutes</option>
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </label>
        <label className="field">
          <span>Difficulté</span>
          <select className="input" value={filters.difficulty} onChange={(event) => setFilters((current) => ({ ...current, difficulty: event.target.value }))}>
            <option value="">Toutes</option>
            <option value="facile">Facile</option>
            <option value="moyen">Moyen</option>
            <option value="difficile">Difficile</option>
          </select>
        </label>
        <button className="btn btn-primary" type="submit">
          <Search size={16} /> Rechercher
        </button>
      </form>

      {quizzes === null ? (
        <Spinner />
      ) : quizzes.length ? (
        <>
          <p className="muted">{quizzes.length === 50 ? '50 quiz maximum affichés' : `${quizzes.length} quiz trouvé${quizzes.length > 1 ? 's' : ''}`}</p>
          <div className="grid">
            {quizzes.map((quiz) => (
              <QuizCard
                key={quiz._id}
                quiz={quiz}
                author={quiz.owner?.name}
                actions={
                  <Link to={quiz.examMode ? `/exam/${quiz._id}` : `/quiz/${quiz._id}/take`} className="btn btn-primary btn-sm">
                    {quiz.examMode ? 'Passer l’examen' : 'Passer le test'}
                  </Link>
                }
              />
            ))}
          </div>
        </>
      ) : (
        <div className="empty">
          <div className="empty-icon"><FileQuestion size={32} /></div>
          <h3>Aucun quiz trouvé</h3>
          <p className="muted">Essayez une autre recherche ou un autre filtre.</p>
        </div>
      )}
    </div>
  );
}
