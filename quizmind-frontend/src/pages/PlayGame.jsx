import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, X, Clock, WifiOff } from 'lucide-react';
import { createSocket } from '../lib/socket.js';
import { useToast } from '../context/ToastContext.jsx';
import AnswerTile from '../components/AnswerTile.jsx';
import Countdown from '../components/Countdown.jsx';
import Leaderboard, { Podium } from '../components/Leaderboard.jsx';
import Spinner from '../components/Spinner.jsx';

export default function PlayGame() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const socketRef = useRef(null);
  const pin = state?.pin;
  const nickname = state?.nickname;

  const [phase, setPhase] = useState('joining'); // joining | lobby | question | answered | feedback | ended | error
  const [title, setTitle] = useState('');
  const [playerCount, setPlayerCount] = useState(0);
  const [question, setQuestion] = useState(null);
  const [selected, setSelected] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [result, setResult] = useState(null);
  const [finalBoard, setFinalBoard] = useState([]);
  const [error, setError] = useState('');
  const [hostGone, setHostGone] = useState(false);

  useEffect(() => {
    if (!pin || !nickname) {
      navigate('/', { replace: true });
      return;
    }
    const socket = createSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('player:join', { pin, nickname }, (res) => {
        if (res.ok) {
          setTitle(res.quizTitle);
          setPhase('lobby');
        } else {
          setError(res.error);
          setPhase('error');
        }
      });
    });
    socket.on('connect_error', () => {
      setError('Impossible de joindre le serveur.');
      setPhase('error');
    });
    socket.on('disconnect', () => {
      setPhase((p) => {
        if (p === 'ended') return p;
        setError('Connexion perdue. Rejoignez la partie à nouveau.');
        return 'error';
      });
    });
    socket.on('lobby:update', ({ players }) => setPlayerCount(players.length));
    socket.on('question:show', (q) => {
      setQuestion({ ...q, localEndsAt: Date.now() + q.duration * 1000 });
      setSelected([]);
      setFeedback(null);
      setResult(null);
      setPhase('question');
    });
    socket.on('answer:feedback', (answerFeedback) => {
      if (!answerFeedback.answered) setSelected([]);
      setFeedback(answerFeedback);
    });
    socket.on('question:result', (r) => {
      setResult(r);
      setPhase('feedback');
    });
    socket.on('game:end', ({ leaderboard }) => {
      setFinalBoard(leaderboard);
      setPhase('ended');
    });
    socket.on('host:disconnected', () => setHostGone(true));
    socket.on('question:show', () => setHostGone(false));

    return () => socket.disconnect();
  }, [pin, nickname, navigate]);

  function answer(i) {
    if (phase !== 'question') return;
    if (question?.type === 'multiple') {
      setSelected((indices) => (indices.includes(i) ? indices.filter((index) => index !== i) : [...indices, i].sort((a, b) => a - b)));
      return;
    }
    submitAnswer([i]);
  }

  function submitAnswer(choiceIndices) {
    if (phase !== 'question' || !choiceIndices.length) return;
    setSelected(choiceIndices);
    socketRef.current.emit('player:answer', { choiceIndices }, (res) => {
      if (res?.ok) setPhase((p) => (p === 'question' ? 'answered' : p));
      else {
        toast.error(res?.error || 'Réponse non enregistrée');
        setSelected([]);
      }
    });
  }

  const me = finalBoard.find((r) => r.nickname === nickname);

  return (
    <div className="game-screen game-player">
      {hostGone && (
        <div className="banner banner-warn">
          <WifiOff size={16} /> L'enseignant a perdu la connexion, la partie reprendra dès son retour.
        </div>
      )}

      {phase === 'joining' && <Spinner label="Connexion à la partie…" />}

      {phase === 'error' && (
        <div className="center-box">
          <h2>Oups…</h2>
          <p className="muted">{error}</p>
          <Link to="/" className="btn btn-primary btn-lg">
            Retour
          </Link>
        </div>
      )}

      {phase === 'lobby' && (
        <div className="center-box">
          <div className="big-emoji">🎮</div>
          <h2>Vous êtes dans la partie !</h2>
          <p className="you" dir="auto">
            {nickname}
          </p>
          <p className="muted" dir="auto">
            {title}
          </p>
          <p className="waiting">
            <span className="dots" /> En attente du lancement · {playerCount} joueur{playerCount > 1 ? 's' : ''}
          </p>
        </div>
      )}

      {(phase === 'question' || phase === 'answered') && question && (
        <div className="play-screen">
          <div className="play-top">
            <span className="pill">
              {question.index + 1} / {question.total}
            </span>
            <span className="pill" dir="auto">
              {nickname}
            </span>
          </div>
          <Countdown key={question.index} endsAt={question.localEndsAt} duration={question.duration} />
          <h2 className="question-text question-text-sm" dir="auto">
            {question.text}
          </h2>
          {question.type === 'multiple' && <p className="muted center">Plusieurs réponses possibles : sélectionnez toutes les bonnes réponses.</p>}
          {phase === 'answered' && (
            <div className="answered-note">
              <Clock size={16} /> Réponse envoyée, en attente des autres joueurs…
            </div>
          )}
          <div className="tiles">
            {question.choices.map((c, i) => (
              <AnswerTile
                key={i}
                index={i}
                text={c}
                onClick={() => answer(i)}
                disabled={phase !== 'question'}
                state={phase === 'answered' ? (selected.includes(i) ? 'selected' : 'dim') : selected.includes(i) ? 'selected' : undefined}
              />
            ))}
          </div>
          {question.type === 'multiple' && phase === 'question' && (
            <button className="btn btn-primary btn-lg" onClick={() => submitAnswer(selected)} disabled={selected.length === 0}>
              Valider ma réponse
            </button>
          )}
        </div>
      )}

      {phase === 'feedback' && result && question && (
        <div className="play-screen">
          <div className={`feedback ${feedback?.correct ? 'feedback-ok' : 'feedback-ko'}`}>
            <div className="feedback-icon">{feedback?.correct ? <Check size={44} /> : selected.length === 0 ? <Clock size={44} /> : <X size={44} />}</div>
            <h2>{feedback?.correct ? 'Bonne réponse !' : selected.length === 0 ? 'Temps écoulé' : 'Raté…'}</h2>
            {feedback && (
              <>
                <p className="feedback-points">+{feedback.points} pts</p>
                <p className="muted-on-color">
                  Score : {feedback.score.toLocaleString('fr-FR')} · {feedback.rank}
                  {feedback.rank === 1 ? 'er' : 'e'} place
                </p>
              </>
            )}
          </div>
          {!feedback?.correct && (
            <div className="correct-reveal">
              <span className="muted">{question.type === 'multiple' ? 'Bonnes réponses :' : 'Bonne réponse :'}</span>
              <div className="tiles">
                {(result.correctIndices || [result.correctIndex]).map((index) => (
                  <AnswerTile key={index} index={index} text={question.choices[index]} state="correct" />
                ))}
              </div>
            </div>
          )}
          {result.explanation && (
            <div className="explain" dir="auto">
              💡 {result.explanation}
            </div>
          )}
          <p className="muted center">
            <span className="dots" /> Prochaine question en préparation…
          </p>
        </div>
      )}

      {phase === 'ended' && (
        <div className="end-screen">
          <h2>Partie terminée !</h2>
          {me && (
            <div className="my-rank card">
              <div className="my-rank-num">{me.rank === 1 ? '🥇' : me.rank === 2 ? '🥈' : me.rank === 3 ? '🥉' : `#${me.rank}`}</div>
              <div>
                <strong dir="auto">{me.nickname}</strong>
                <div className="muted">{me.score.toLocaleString('fr-FR')} points</div>
              </div>
            </div>
          )}
          <Podium rows={finalBoard} />
          {finalBoard.length > 3 && <Leaderboard rows={finalBoard.slice(3, 10)} highlight={nickname} />}
          <Link to="/" className="btn btn-primary btn-lg">
            Rejouer avec un autre code
          </Link>
        </div>
      )}
    </div>
  );
}
