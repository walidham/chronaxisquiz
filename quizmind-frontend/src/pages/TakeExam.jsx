import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock3, Send } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import QuestionChoices from '../components/QuestionChoices.jsx';
import Spinner from '../components/Spinner.jsx';

const tokenStorageKey = (quizId) => `qm_exam_${quizId}`;
const questionStorageKey = (quizId) => `${tokenStorageKey(quizId)}_question`;

function formatRemaining(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((value) => String(value).padStart(2, '0')).join(':');
}

export default function TakeExam() {
  const { id: quizId } = useParams();
  const [quiz, setQuiz] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [accessToken, setAccessToken] = useState('');
  const [candidate, setCandidate] = useState({ firstName: '', lastName: '', email: '' });
  const [consent, setConsent] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answeredQuestions, setAnsweredQuestions] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingCount, setSavingCount] = useState(0);
  const [error, setError] = useState('');
  const attemptRef = useRef(null);
  const saveQueueRef = useRef(Promise.resolve());
  const finishingRef = useRef(false);
  const finishRef = useRef(null);
  const loadingQuestionRef = useRef(false);

  const applyAttempt = useCallback((nextAttempt) => {
    attemptRef.current = nextAttempt;
    setAttempt(nextAttempt);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    async function loadExam() {
      const savedToken = sessionStorage.getItem(tokenStorageKey(quizId));
      const savedAttemptId = sessionStorage.getItem(`${tokenStorageKey(quizId)}_id`);
      if (savedToken && savedAttemptId) {
        setAccessToken(savedToken);
        const savedQuestionIndex = Number(sessionStorage.getItem(questionStorageKey(quizId)) || 0);
        const { attempt: existingAttempt } = await api.exams.getAttempt(savedAttemptId, savedToken, savedQuestionIndex);
        if (!active) return;
        applyAttempt(existingAttempt);
        setQuestionIndex(existingAttempt.questionIndex ?? savedQuestionIndex);
        setAnsweredQuestions(existingAttempt.answeredQuestions || Array(existingAttempt.questionCount).fill(false));
        setQuiz({
          title: existingAttempt.quizTitle,
          questionCount: existingAttempt.questionCount,
          examMode: true,
          examDurationMinutes: existingAttempt.durationMinutes,
          examAccessMode: 'direct',
        });
        return;
      }
      const { quiz: publicQuiz } = await api.exams.getPublicInfo(quizId);
      if (!active) return;
      setQuiz(publicQuiz);
    }

    loadExam()
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quizId, applyAttempt]);

  useEffect(() => {
    if (attempt?.status !== 'pending' || !accessToken) return undefined;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const attemptId = sessionStorage.getItem(`${tokenStorageKey(quizId)}_id`);
        const { attempt: updated } = await api.exams.getAttempt(attemptId, accessToken, questionIndex);
        if (active) {
          applyAttempt(updated);
          if (updated.answeredQuestions) setAnsweredQuestions(updated.answeredQuestions);
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [attempt?.status, accessToken, quizId, questionIndex, applyAttempt]);

  const finishExam = useCallback(async () => {
    if (!attemptRef.current || attemptRef.current.status !== 'in_progress' || finishingRef.current) return;
    finishingRef.current = true;
    setBusy(true);
    setError('');
    try {
      await saveQueueRef.current.catch(() => {});
      const attemptId = sessionStorage.getItem(`${tokenStorageKey(quizId)}_id`);
      const { attempt: completed } = await api.exams.submit(attemptId, accessToken);
      setError('');
      applyAttempt(completed);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      finishingRef.current = false;
      setBusy(false);
    }
  }, [accessToken, applyAttempt, quizId]);
  finishRef.current = finishExam;

  useEffect(() => {
    if (attempt?.status !== 'in_progress') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [attempt?.status]);

  useEffect(() => {
    if (attempt?.status === 'in_progress' && attempt.expiresAt && Date.now() >= new Date(attempt.expiresAt).getTime()) {
      finishRef.current?.();
    }
  }, [attempt, now]);

  async function register(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { attempt: created, accessToken: token } = await api.exams.createAttempt(quizId, { ...candidate, consent });
      setAccessToken(token);
      sessionStorage.setItem(tokenStorageKey(quizId), token);
      sessionStorage.setItem(`${tokenStorageKey(quizId)}_id`, created.id);
      sessionStorage.setItem(questionStorageKey(quizId), '0');
      saveQueueRef.current = Promise.resolve();
      finishingRef.current = false;
      setQuestionIndex(0);
      setAnsweredQuestions(created.answeredQuestions);
      applyAttempt(created);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function chooseAnswer(choiceIndex) {
    const currentAttempt = attemptRef.current;
    const question = currentAttempt?.question;
    if (!question || currentAttempt.status !== 'in_progress') return;
    const currentSelection = currentAttempt.selectedIndices || [];
    const selectedIndices =
      question.type === 'multiple'
        ? currentSelection.includes(choiceIndex)
          ? currentSelection.filter((item) => item !== choiceIndex)
          : [...currentSelection, choiceIndex].sort((a, b) => a - b)
        : [choiceIndex];
    const nextAttempt = { ...currentAttempt, selectedIndices };
    applyAttempt(nextAttempt);
    setAnsweredQuestions((current) => current.map((answered, index) => (index === questionIndex ? selectedIndices.length > 0 : answered)));
    setError('');
    setSavingCount((count) => count + 1);
    const previousSaves = saveQueueRef.current.catch(() => {});
    const nextSave = previousSaves.then(() =>
      api.exams.saveAnswer(currentAttempt.id, accessToken, questionIndex, selectedIndices),
    );
    saveQueueRef.current = nextSave;
    nextSave.catch((err) => setError(errorMessage(err))).finally(() => setSavingCount((count) => Math.max(0, count - 1)));
  }

  async function loadQuestion(index) {
    if (busy || loadingQuestionRef.current || savingCount > 0 || index < 0 || index >= attemptRef.current?.questionCount) return;
    loadingQuestionRef.current = true;
    setBusy(true);
    setError('');
    try {
      await saveQueueRef.current;
      const attemptId = sessionStorage.getItem(`${tokenStorageKey(quizId)}_id`);
      const { attempt: updated } = await api.exams.getAttempt(attemptId, accessToken, index);
      applyAttempt(updated);
      if (updated.status === 'in_progress') {
        setQuestionIndex(index);
        sessionStorage.setItem(questionStorageKey(quizId), String(index));
        setAnsweredQuestions(updated.answeredQuestions);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      loadingQuestionRef.current = false;
      setBusy(false);
    }
  }

  if (loading) return <Spinner />;
  if (!quiz) {
    return (
      <div className="container page">
        <div className="empty">
          <h2>Examen indisponible</h2>
          <p className="muted">{error || 'Cet examen n’existe pas ou n’est plus public.'}</p>
          <Link to="/quizzes" className="btn btn-primary">Explorer les quiz</Link>
        </div>
      </div>
    );
  }

  const remaining = attempt?.expiresAt ? new Date(attempt.expiresAt).getTime() - now : 0;
  const currentQuestion = attempt?.question;

  return (
    <div className="container page exam-page">
      <Link to="/quizzes" className="btn btn-ghost btn-sm quiz-back">
        <ArrowLeft size={16} /> Tous les quiz
      </Link>
      <div className="quiz-take-heading">
        <h1 dir="auto">{quiz.title}</h1>
        {quiz.description && <p className="muted" dir="auto">{quiz.description}</p>}
      </div>

      {!attempt && (
        <form className="card exam-registration" onSubmit={register}>
          <h2>Inscription à l’examen</h2>
          <p className="muted">
            {quiz.questionCount} questions · durée : {quiz.examDurationMinutes} minutes ·{' '}
            {quiz.examAccessMode === 'approval' ? 'approbation de l’enseignant requise' : 'démarrage immédiat'}
          </p>
          <div className="form-row">
            <label className="field">
              <span>Prénom</span>
              <input className="input" autoComplete="given-name" maxLength={80} required value={candidate.firstName}
                onChange={(event) => setCandidate((current) => ({ ...current, firstName: event.target.value }))} />
            </label>
            <label className="field">
              <span>Nom</span>
              <input className="input" autoComplete="family-name" maxLength={80} required value={candidate.lastName}
                onChange={(event) => setCandidate((current) => ({ ...current, lastName: event.target.value }))} />
            </label>
          </div>
          <label className="field">
            <span>Adresse email</span>
            <input className="input" type="email" autoComplete="email" maxLength={254} required value={candidate.email}
              onChange={(event) => setCandidate((current) => ({ ...current, email: event.target.value }))} />
          </label>
          <label className="exam-consent">
            <input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>J’accepte que mon nom, mon email, mes réponses et mon résultat soient conservés et consultés par l’enseignant.</span>
          </label>
          <p className="muted small">L’adresse email est recueillie, mais n’est pas vérifiée. L’examen ne constitue donc pas une preuve d’identité.</p>
          {error && <div className="form-error">{error}</div>}
          <button className="btn btn-primary btn-lg" disabled={busy}>
            {busy ? 'Inscription…' : quiz.examAccessMode === 'approval' ? 'Envoyer ma demande' : 'Commencer l’examen'}
          </button>
        </form>
      )}

      {attempt?.status === 'pending' && (
        <section className="card exam-state">
          <span className="dots" />
          <h2>Demande envoyée</h2>
          <p className="muted">L’enseignant doit approuver votre demande. Le chronomètre commencera seulement après son approbation.</p>
          {error && <div className="form-error">{error}</div>}
        </section>
      )}

      {attempt?.status === 'rejected' && (
        <section className="card exam-state">
          <h2>Demande non approuvée</h2>
          <p className="muted">L’enseignant n’a pas autorisé cette inscription à l’examen.</p>
        </section>
      )}

      {attempt?.status === 'in_progress' && currentQuestion && (
        <section className="exam-runner">
          <div className="exam-toolbar card">
            <span className={`exam-clock ${remaining <= 5 * 60 * 1000 ? 'exam-clock-warning' : ''}`} aria-live="polite">
              <Clock3 size={20} /> {formatRemaining(remaining)}
            </span>
            <span className="muted">Temps restant</span>
            <span className="badge">{questionIndex + 1} / {attempt.questionCount}</span>
          </div>
          <section className="card exam-question">
            <div className="quiz-take-question-head">
              <span className="badge">Question {questionIndex + 1}</span>
              {currentQuestion.type === 'multiple' && <span className="muted small">Plusieurs réponses</span>}
            </div>
            <h2 className="question-text" dir="auto">{currentQuestion.text}</h2>
            {currentQuestion.type === 'multiple' && <p className="muted small">Sélectionnez toutes les réponses souhaitées.</p>}
            <QuestionChoices
              choices={currentQuestion.choices}
              type={currentQuestion.type}
              name={`exam-${attempt.id}-${questionIndex}`}
              selectedIndices={attempt.selectedIndices || []}
              onChange={chooseAnswer}
              disabled={busy || remaining <= 0}
            />
          </section>
          <nav className="exam-pagination" aria-label="Pagination des questions">
            <button className="btn btn-outline" disabled={questionIndex === 0 || busy || savingCount > 0} onClick={() => loadQuestion(questionIndex - 1)}>
              Précédente
            </button>
            <div className="exam-page-numbers">
              {answeredQuestions.map((answered, index) => (
                <button
                  key={index}
                  className={`exam-page-number ${index === questionIndex ? 'active' : ''} ${answered ? 'answered' : ''}`}
                  aria-label={`Question ${index + 1}${answered ? ', répondue' : ', sans réponse'}`}
                  aria-current={index === questionIndex ? 'page' : undefined}
                  onClick={() => loadQuestion(index)}
                >
                  {index + 1}
                </button>
              ))}
            </div>
            {questionIndex < attempt.questionCount - 1 ? (
              <button className="btn btn-primary" disabled={busy || savingCount > 0} onClick={() => loadQuestion(questionIndex + 1)}>
                Suivante
              </button>
            ) : (
              <button className="btn btn-primary" onClick={finishExam} disabled={busy}>
                <Send size={16} /> Terminer
              </button>
            )}
          </nav>
          <p className="muted small center" aria-live="polite">
            {savingCount > 0 ? 'Enregistrement des réponses…' : 'Les réponses sont enregistrées automatiquement.'}
          </p>
          {error && <div className="form-error">{error}</div>}
        </section>
      )}

      {(attempt?.status === 'submitted' || attempt?.status === 'expired') && attempt.result && (
        <section className="exam-result">
          <div className="card quiz-final-score">
            <Check size={24} />
            <div>
              <h2>{attempt.status === 'expired' ? 'Temps écoulé — examen remis automatiquement' : 'Examen terminé'}</h2>
              <p>{attempt.result.score}/{attempt.result.total} bonnes réponses · {attempt.result.percentage} %</p>
            </div>
          </div>
          {attempt.result.results.map((result, index) => (
            <section className="card quiz-take-question" key={index}>
              <span className="badge">Question {index + 1}</span>
              <h2 className="question-text" dir="auto">{result.text}</h2>
              <QuestionChoices
                choices={result.choices}
                type={result.correctIndices.length > 1 ? 'multiple' : 'single'}
                name={`exam-result-${attempt.id}-${index}`}
                selectedIndices={result.selectedIndices}
                correctIndices={result.correctIndices}
              />
              {result.explanation && <p className="muted" dir="auto">{result.explanation}</p>}
            </section>
          ))}
          <Link to="/quizzes" className="btn btn-primary">Retour au catalogue</Link>
        </section>
      )}
    </div>
  );
}
