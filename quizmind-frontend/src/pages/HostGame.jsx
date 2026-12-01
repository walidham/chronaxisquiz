import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Play, SkipForward, Users, X, BarChart3, Flag, WifiOff } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { createSocket } from '../lib/socket.js';
import { useToast } from '../context/ToastContext.jsx';
import AnswerTile from '../components/AnswerTile.jsx';
import Countdown from '../components/Countdown.jsx';
import Leaderboard, { Podium } from '../components/Leaderboard.jsx';
import Logo from '../components/Logo.jsx';
import Spinner from '../components/Spinner.jsx';

export default function HostGame() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const socketRef = useRef(null);

  const [info, setInfo] = useState(null); // { pin, quizTitle }
  const [phase, setPhase] = useState('connecting'); // connecting | lobby | question | result | resume | ended | error
  const [players, setPlayers] = useState([]);
  const [question, setQuestion] = useState(null);
  const [counts, setCounts] = useState({ answered: 0, total: 0 });
  const [result, setResult] = useState(null);
  const [finalBoard, setFinalBoard] = useState([]);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [resumeStatus, setResumeStatus] = useState(null);

  useEffect(() => {
    let socket;
    let cancelled = false;

    api.sessions
      .results(sessionId)
      .then(({ results }) => {
        if (cancelled) return;
        if (results.status === 'ended') return navigate(`/results/${sessionId}`, { replace: true });
        setInfo({ pin: results.pin, quizTitle: results.quizTitle });

        socket = createSocket({ asHost: true });
        socketRef.current = socket;

        const join = () =>
          socket.emit('host:join', { pin: results.pin }, (res) => {
            if (!res.ok) {
              setError(res.error);
              setPhase('error');
              return;
            }
            setConnected(true);
            if (res.state.status === 'ended') return navigate(`/results/${sessionId}`, { replace: true });
            setPlayers(res.state.players);
            if (res.state.status === 'lobby') setPhase('lobby');
            else if (res.state.status === 'question' || res.state.status === 'result') {
              setResumeStatus(res.state.status);
              setPhase((p) => (p === 'question' || p === 'result' ? p : 'resume'));
            }
          });

        socket.on('connect', join);
        socket.on('disconnect', () => setConnected(false));
        socket.on('connect_error', (err) => {
          setError(err.message || 'Connexion impossible');
          setPhase('error');
        });
        socket.on('lobby:update', ({ players: p }) => setPlayers(p));
        socket.on('question:show', (q) => {
          setQuestion({ ...q, localEndsAt: Date.now() + q.duration * 1000 });
          setCounts({ answered: 0, total: 0 });
          setResult(null);
          setPhase('question');
        });
        socket.on('answer:count', setCounts);
        socket.on('question:result', (r) => {
          setResult(r);
          setPhase('result');
        });
        socket.on('game:end', ({ leaderboard }) => {
          setFinalBoard(leaderboard);
          setPhase('ended');
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setPhase('error');
      });

    return () => {
      cancelled = true;
      socket?.disconnect();
    };
  }, [sessionId, navigate]);

  const emit = (event) =>
    socketRef.current?.emit(event, {}, (res) => {
      if (res && !res.ok) toast.error(res.error);
    });

  if (phase === 'connecting') return <Screen><Spinner label="Ouverture de la salle…" /></Screen>;

  if (phase === 'error')
    return (
      <Screen>
        <div className="center-box">
          <h2>Impossible d'ouvrir la salle</h2>
          <p className="muted">{error}</p>
          <Link to="/dashboard" className="btn btn-primary">
            Retour au tableau de bord
          </Link>
        </div>
      </Screen>
    );

  const joinUrl = `${window.location.origin}/?pin=${info?.pin}`;

  return (
    <Screen>
      {!connected && (
        <div className="banner banner-warn">
          <WifiOff size={16} /> Connexion perdue, reconnexion en cours…
        </div>
      )}

      {phase === 'lobby' && (
        <div className="lobby">
          <div className="lobby-top">
            <Logo size={32} />
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => window.confirm('Fermer la salle ? Les joueurs seront déconnectés.') && navigate('/dashboard')}
            >
              <X size={16} /> Quitter
            </button>
          </div>
          <h2 className="lobby-title" dir="auto">
            {info.quizTitle}
          </h2>
          <div className="lobby-join card">
            <div className="lobby-join-text">
              <p className="muted">Rendez-vous sur</p>
              <p className="lobby-url">{window.location.host}</p>
              <p className="muted">et entrez le code</p>
              <div className="pin-display" aria-label={`Code ${info.pin.split('').join(' ')}`}>
                {info.pin}
              </div>
            </div>
            <div className="qr">
              <QRCodeSVG value={joinUrl} size={160} marginSize={2} />
              <small className="muted">ou scannez</small>
            </div>
          </div>

          <div className="lobby-players">
            <div className="lobby-count">
              <Users size={18} /> {players.length} joueur{players.length > 1 ? 's' : ''} connecté{players.length > 1 ? 's' : ''}
            </div>
            <div className="chips">
              {players.length === 0 && <span className="muted">En attente des joueurs…</span>}
              {players.map((p) => (
                <span key={p} className="chip" dir="auto">
                  {p}
                </span>
              ))}
            </div>
          </div>

          <button className="btn btn-primary btn-xl" disabled={players.length === 0} onClick={() => emit('host:start')}>
            <Play size={22} /> Lancer la partie
          </button>
        </div>
      )}

      {phase === 'question' && question && (
        <div className="play-screen">
          <div className="play-top">
            <span className="pill">
              Question {question.index + 1} / {question.total}
            </span>
            <span className="pill">
              <Users size={14} /> {counts.answered} / {counts.total || players.length} ont répondu
            </span>
          </div>
          <Countdown key={question.index} endsAt={question.localEndsAt} duration={question.duration} />
          <h2 className="question-text" dir="auto">
            {question.text}
          </h2>
          {question.type === 'multiple' && <p className="muted center">Plusieurs réponses possibles</p>}
          <div className="tiles">
            {question.choices.map((c, i) => (
              <AnswerTile key={i} index={i} text={c} big />
            ))}
          </div>
          <div className="play-actions">
            <button className="btn btn-outline" onClick={() => emit('host:endQuestion')}>
              <Flag size={16} /> Clôturer la question
            </button>
          </div>
        </div>
      )}

      {phase === 'result' && result && question && (
        <div className="play-screen">
          <div className="play-top">
            <span className="pill">
              Question {question.index + 1} / {question.total}
            </span>
          </div>
          <h2 className="question-text" dir="auto">
            {question.text}
          </h2>
          <div className="tiles">
            {question.choices.map((c, i) => (
              <AnswerTile
                key={i}
                index={i}
                text={c}
                big
                state={(result.correctIndices || [result.correctIndex]).includes(i) ? 'correct' : 'dim'}
                count={result.distribution[i]}
              />
            ))}
          </div>
          {result.explanation && (
            <div className="explain" dir="auto">
              💡 {result.explanation}
            </div>
          )}
          <Leaderboard rows={result.leaderboard} title="Classement" />
          <div className="play-actions">
            <button className="btn btn-primary btn-lg" onClick={() => emit('host:next')}>
              {result.isLast ? (
                <>
                  <Flag size={18} /> Voir le podium
                </>
              ) : (
                <>
                  <SkipForward size={18} /> Question suivante
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {phase === 'resume' && (
        <div className="center-box">
          <h2>Partie en cours</h2>
          <p className="muted">Vous êtes reconnecté. Le contenu de la question en cours n'est pas rechargé, mais vous pouvez continuer.</p>
          {resumeStatus === 'question' ? (
            <button className="btn btn-primary btn-lg" onClick={() => emit('host:endQuestion')}>
              <Flag size={18} /> Clôturer la question
            </button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={() => emit('host:next')}>
              <SkipForward size={18} /> Question suivante
            </button>
          )}
        </div>
      )}

      {phase === 'ended' && (
        <div className="end-screen">
          <h2>🎉 Partie terminée !</h2>
          <Podium rows={finalBoard} />
          {finalBoard.length > 3 && <Leaderboard rows={finalBoard.slice(3)} />}
          <div className="play-actions">
            <Link to={`/results/${sessionId}`} className="btn btn-primary btn-lg">
              <BarChart3 size={18} /> Résultats détaillés
            </Link>
            <Link to="/dashboard" className="btn btn-ghost btn-lg">
              Retour au tableau de bord
            </Link>
          </div>
        </div>
      )}
    </Screen>
  );
}

function Screen({ children }) {
  return <div className="game-screen game-host">{children}</div>;
}
