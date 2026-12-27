import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Send } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import QuestionChoices from '../components/QuestionChoices.jsx';
import Spinner from '../components/Spinner.jsx';

export default function TakeQuiz() {
  const { id } = useParams();
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    api.quizzes
      .getPublic(id)
      .then(({ quiz: publicQuiz }) => {
        if (publicQuiz.examMode) throw new Error('Cet examen doit être passé depuis sa page dédiée.');
        if (!active) return;
        setQuiz(publicQuiz);
        setAnswers(publicQuiz.questions.map(() => []));
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  function selectAnswer(questionIndex, choiceIndex) {
    if (result) return;
    const question = quiz.questions[questionIndex];
    setAnswers((current) =>
      current.map((selected, index) => {
        if (index !== questionIndex) return selected;
        if (question.type !== 'multiple') return [choiceIndex];
        return selected.includes(choiceIndex)
          ? selected.filter((item) => item !== choiceIndex)
          : [...selected, choiceIndex].sort((a, b) => a - b);
      }),
    );
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { result: graded } = await api.quizzes.submitPublicAttempt(id, answers);
      setResult(graded);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <Spinner />;
  if (!quiz) {
    return (
      <div className="container page">
        <div className="empty">
          <h2>Quiz indisponible</h2>
          <p className="muted">{error || 'Ce quiz n’existe pas ou n’est plus public.'}</p>
          <Link to="/quizzes" className="btn btn-primary">Explorer les quiz</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <Link to="/quizzes" className="btn btn-ghost btn-sm quiz-back">
        <ArrowLeft size={16} /> Tous les quiz
      </Link>
      <div className="quiz-take-heading">
        <h1 dir="auto">{quiz.title}</h1>
        {quiz.description && <p className="muted" dir="auto">{quiz.description}</p>}
        <p className="muted small">
          {quiz.questions.length} question{quiz.questions.length > 1 ? 's' : ''}
          {quiz.owner?.name ? ` · par ${quiz.owner.name}` : ''}
          {' · '}Vos réponses ne sont pas enregistrées.
        </p>
      </div>

      {result && (
        <section className="card quiz-final-score" aria-live="polite">
          <Check size={24} />
          <div>
            <h2>Votre résultat : {result.score}/{result.total} ({result.percentage} %)</h2>
            <p className="muted">Les corrections sont affichées ci-dessous. Aucune tentative n’a été conservée.</p>
          </div>
        </section>
      )}

      <form className="quiz-take-form" onSubmit={submit}>
        {quiz.questions.map((question, questionIndex) => {
          const questionResult = result?.results[questionIndex];
          return (
            <section className="card quiz-take-question" key={question._id || questionIndex}>
              <div className="quiz-take-question-head">
                <span className="badge">Question {questionIndex + 1}/{quiz.questions.length}</span>
                {question.type === 'multiple' && <span className="muted small">Plusieurs réponses</span>}
              </div>
              <h2 className="question-text" dir="auto">{question.text}</h2>
              {!result && question.type === 'multiple' && <p className="muted small">Sélectionnez toutes les bonnes réponses.</p>}
              <QuestionChoices
                choices={question.choices}
                type={question.type}
                name={`practice-${question._id || questionIndex}`}
                selectedIndices={questionResult?.selectedIndices || answers[questionIndex] || []}
                correctIndices={questionResult?.correctIndices}
                onChange={result ? undefined : (choiceIndex) => selectAnswer(questionIndex, choiceIndex)}
                disabled={submitting}
              />
              {questionResult && (
                <div className={`quiz-answer-result ${questionResult.correct ? 'quiz-answer-correct' : 'quiz-answer-wrong'}`}>
                  <strong>{questionResult.correct ? 'Bonne réponse' : 'Réponse incorrecte'}</strong>
                  {questionResult.explanation && <p dir="auto">{questionResult.explanation}</p>}
                </div>
              )}
            </section>
          );
        })}
        {error && <div className="form-error">{error}</div>}
        {!result ? (
          <button className="btn btn-primary btn-lg" type="submit" disabled={submitting}>
            <Send size={17} /> {submitting ? 'Correction…' : 'Terminer le test'}
          </button>
        ) : (
          <Link to="/quizzes" className="btn btn-primary btn-lg">Choisir un autre quiz</Link>
        )}
      </form>
    </div>
  );
}
