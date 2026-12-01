import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { GameSession } from '../models/GameSession.js';
import { areChoiceIndicesCorrect, computePoints } from '../utils/scoring.js';

/**
 * Moteur de jeu temps réel (Socket.IO).
 *
 * Événements client -> serveur
 *   host:join     { pin }                    (enseignant, token JWT dans socket.handshake.auth.token)
 *   host:start    {}                          lance la partie
 *   host:endQuestion {}                       clôture la question en cours avant la fin du chrono
 *   host:next     {}                          passe à la question suivante (ou termine)
 *   player:join   { pin, nickname }          (étudiant, sans compte)
 *   player:answer { choiceIndices }          indices des choix sélectionnés
 *
 * Événements serveur -> clients
 *   lobby:update, question:show, answer:count (hôte), answer:feedback (joueur),
 *   question:result, game:end, host:disconnected
 */

const games = new Map(); // pin -> état de la partie en mémoire
const GRACE_MS = 500; // tolérance de latence réseau
const GAME_TTL_MS = 3 * 60 * 60 * 1000; // une partie abandonnée est nettoyée après 3 h
const NICKNAME_RE = /^[\p{L}\p{N} _.-]{2,20}$/u;

const noop = () => {};

function leaderboard(game) {
  return [...game.players.values()]
    .map((p) => ({ nickname: p.nickname, score: p.score }))
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ rank: i + 1, ...p }));
}

function snapshot(game) {
  return {
    status: game.status,
    quizTitle: game.title,
    totalQuestions: game.questions.length,
    questionIndex: game.index,
    players: [...game.players.values()].map((p) => p.nickname),
  };
}

function emitLobby(io, game) {
  io.to(game.pin).emit('lobby:update', { players: [...game.players.values()].map((p) => p.nickname) });
}

function nextQuestion(io, game) {
  game.index += 1;
  if (game.index >= game.questions.length) return endGame(io, game);

  const q = game.questions[game.index];
  const durationMs = q.duration * 1000;
  game.status = 'question';
  game.questionStartedAt = Date.now();
  game.questionDurationMs = durationMs;
  game.answeredCount = 0;

  // La bonne réponse n'est JAMAIS envoyée avec la question
  io.to(game.pin).emit('question:show', {
    index: game.index,
    total: game.questions.length,
    text: q.text,
    choices: q.choices,
    type: q.type || (q.correctIndices?.length > 1 ? 'multiple' : 'single'),
    duration: q.duration,
    endsAt: game.questionStartedAt + durationMs,
  });
  if (game.hostSocketId) io.to(game.hostSocketId).emit('answer:count', { answered: 0, total: connectedCount(game) });

  clearTimeout(game.timer);
  game.timer = setTimeout(() => closeQuestion(io, game), durationMs + GRACE_MS);
}

function connectedCount(game) {
  return [...game.players.values()].filter((p) => p.connected).length;
}

function closeQuestion(io, game) {
  if (game.status !== 'question') return;
  clearTimeout(game.timer);
  game.status = 'result';

  const q = game.questions[game.index];
  const distribution = Array(q.choices.length).fill(0);

  for (const player of game.players.values()) {
    let answer = player.answers.find((a) => a.questionIndex === game.index);
    if (!answer) {
      answer = { questionIndex: game.index, choiceIndex: -1, choiceIndices: [], correct: false, timeMs: game.questionDurationMs, points: 0 };
      player.answers.push(answer);
    } else {
      const indices = answer.choiceIndices?.length ? answer.choiceIndices : [answer.choiceIndex];
      indices.forEach((choiceIndex) => {
        if (choiceIndex >= 0 && choiceIndex < distribution.length) distribution[choiceIndex] += 1;
      });
    }
  }

  const board = leaderboard(game);
  const rankOf = new Map(board.map((b) => [b.nickname, b.rank]));
  for (const [socketId, player] of game.players) {
    const a = player.answers.find((x) => x.questionIndex === game.index);
    io.to(socketId).emit('answer:feedback', {
      answered: Boolean(a.choiceIndices?.length || a.choiceIndex >= 0),
      correct: a.correct,
      points: a.points,
      score: player.score,
      rank: rankOf.get(player.nickname),
    });
  }

  io.to(game.pin).emit('question:result', {
    index: game.index,
    correctIndex: q.correctIndex ?? q.correctIndices?.[0],
    correctIndices: q.correctIndices?.length ? q.correctIndices : [q.correctIndex],
    explanation: q.explanation || '',
    distribution,
    leaderboard: board.slice(0, 5),
    isLast: game.index === game.questions.length - 1,
  });
}

async function endGame(io, game) {
  game.status = 'ended';
  clearTimeout(game.timer);
  const board = leaderboard(game);
  io.to(game.pin).emit('game:end', { leaderboard: board });

  try {
    await GameSession.findByIdAndUpdate(game.sessionId, {
      status: 'ended',
      endedAt: new Date(),
      players: [...game.players.values()].map((p) => ({ nickname: p.nickname, score: p.score, answers: p.answers })),
    });
  } catch (err) {
    console.error('Échec de sauvegarde des résultats :', err);
  }
  setTimeout(() => destroyGame(game.pin), 5 * 60 * 1000).unref();
}

function destroyGame(pin) {
  const game = games.get(pin);
  if (!game) return;
  clearTimeout(game.timer);
  clearTimeout(game.expiry);
  games.delete(pin);
}

export function initGameSocket(io) {
  // Authentification facultative : seul l'hôte (enseignant) fournit un token
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next();
    try {
      socket.data.userId = jwt.verify(token, env.jwtSecret).id;
      next();
    } catch {
      next(new Error('Token invalide ou expiré'));
    }
  });

  io.on('connection', (socket) => {
    const isHost = (game) => game && game.hostSocketId === socket.id;
    const currentGame = () => games.get(socket.data.pin);

    socket.on('host:join', async (payload, ack = noop) => {
      try {
        if (!socket.data.userId) return ack({ ok: false, error: 'Authentification requise' });
        const pin = String(payload?.pin ?? '');
        const session = await GameSession.findOne({ pin, owner: socket.data.userId, status: { $ne: 'ended' } });
        if (!session) return ack({ ok: false, error: 'Session introuvable' });

        let game = games.get(pin);
        if (!game) {
          game = {
            pin,
            sessionId: session.id,
            title: session.quizTitle,
            questions: session.questions.map((q) => ({
              text: q.text,
              choices: [...q.choices],
              type: q.type || (q.correctIndices?.length > 1 ? 'multiple' : 'single'),
              correctIndices: q.correctIndices?.length ? [...q.correctIndices] : [q.correctIndex],
              correctIndex: q.correctIndex,
              duration: q.duration,
              explanation: q.explanation,
            })),
            status: 'lobby',
            index: -1,
            players: new Map(),
            hostSocketId: null,
            timer: null,
          };
          game.expiry = setTimeout(() => destroyGame(pin), GAME_TTL_MS);
          game.expiry.unref();
          games.set(pin, game);
        }
        game.hostSocketId = socket.id; // permet à l'enseignant de se reconnecter
        socket.data.pin = pin;
        socket.data.role = 'host';
        socket.join(pin);
        ack({ ok: true, state: snapshot(game) });
      } catch (err) {
        console.error(err);
        ack({ ok: false, error: 'Erreur serveur' });
      }
    });

    socket.on('player:join', (payload, ack = noop) => {
      const pin = String(payload?.pin ?? '');
      const nickname = String(payload?.nickname ?? '').trim();
      const game = games.get(pin);

      if (!game) return ack({ ok: false, error: "Aucune partie avec ce code (l'enseignant doit d'abord ouvrir la salle)" });
      if (game.status !== 'lobby') return ack({ ok: false, error: 'La partie a déjà commencé' });
      if (!NICKNAME_RE.test(nickname)) return ack({ ok: false, error: 'Pseudo invalide (2 à 20 caractères)' });
      const taken = [...game.players.values()].some((p) => p.nickname.toLowerCase() === nickname.toLowerCase());
      if (taken) return ack({ ok: false, error: 'Ce pseudo est déjà pris' });
      if (game.players.size >= 200) return ack({ ok: false, error: 'La salle est pleine' });

      game.players.set(socket.id, { nickname, score: 0, answers: [], connected: true });
      socket.data.pin = pin;
      socket.data.role = 'player';
      socket.join(pin);
      emitLobby(io, game);
      ack({ ok: true, quizTitle: game.title });
    });

    socket.on('host:start', async (_payload, ack = noop) => {
      const game = currentGame();
      if (!isHost(game)) return ack({ ok: false, error: 'Action réservée à l\'hôte' });
      if (game.status !== 'lobby') return ack({ ok: false, error: 'La partie est déjà lancée' });
      if (game.players.size < 1) return ack({ ok: false, error: 'Aucun joueur dans la salle' });
      try {
        await GameSession.findByIdAndUpdate(game.sessionId, { status: 'running', startedAt: new Date() });
      } catch (err) {
        console.error(err);
      }
      nextQuestion(io, game);
      ack({ ok: true });
    });

    socket.on('host:endQuestion', (_payload, ack = noop) => {
      const game = currentGame();
      if (!isHost(game)) return ack({ ok: false, error: 'Action réservée à l\'hôte' });
      closeQuestion(io, game);
      ack({ ok: true });
    });

    socket.on('host:next', (_payload, ack = noop) => {
      const game = currentGame();
      if (!isHost(game)) return ack({ ok: false, error: 'Action réservée à l\'hôte' });
      if (game.status !== 'result') return ack({ ok: false, error: 'La question en cours n\'est pas terminée' });
      nextQuestion(io, game);
      ack({ ok: true });
    });

    socket.on('player:answer', (payload, ack = noop) => {
      const game = currentGame();
      const player = game?.players.get(socket.id);
      if (!player) return ack({ ok: false, error: 'Vous ne participez pas à cette partie' });
      if (game.status !== 'question') return ack({ ok: false, error: 'Aucune question en cours' });

      const q = game.questions[game.index];
      const choiceIndices = Array.isArray(payload?.choiceIndices)
        ? payload.choiceIndices
        : Number.isInteger(payload?.choiceIndex)
          ? [payload.choiceIndex]
          : null;
      if (
        !choiceIndices?.length ||
        choiceIndices.length > q.choices.length ||
        choiceIndices.some((index) => !Number.isInteger(index) || index < 0 || index >= q.choices.length) ||
        new Set(choiceIndices).size !== choiceIndices.length ||
        (q.type !== 'multiple' && choiceIndices.length !== 1)
      ) {
        return ack({ ok: false, error: 'Choix invalide' });
      }
      if (player.answers.some((a) => a.questionIndex === game.index)) {
        return ack({ ok: false, error: 'Vous avez déjà répondu' });
      }

      const elapsedMs = Date.now() - game.questionStartedAt;
      if (elapsedMs > game.questionDurationMs + GRACE_MS) return ack({ ok: false, error: 'Temps écoulé' });

      const correctIndices = q.correctIndices?.length ? q.correctIndices : [q.correctIndex];
      const correct = areChoiceIndicesCorrect(choiceIndices, correctIndices);
      const points = computePoints({ correct, elapsedMs, durationMs: game.questionDurationMs });
      player.score += points;
      player.answers.push({
        questionIndex: game.index,
        choiceIndex: choiceIndices[0],
        choiceIndices,
        correct,
        timeMs: elapsedMs,
        points,
      });
      game.answeredCount += 1;

      // Le joueur sait que sa réponse est enregistrée, pas si elle est juste (révélé à la clôture)
      ack({ ok: true });
      if (game.hostSocketId) {
        io.to(game.hostSocketId).emit('answer:count', { answered: game.answeredCount, total: connectedCount(game) });
      }
      if (game.answeredCount >= connectedCount(game)) closeQuestion(io, game);
    });

    socket.on('disconnect', () => {
      const game = currentGame();
      if (!game) return;
      if (socket.data.role === 'host' && game.hostSocketId === socket.id) {
        game.hostSocketId = null;
        io.to(game.pin).emit('host:disconnected');
      } else if (socket.data.role === 'player') {
        const player = game.players.get(socket.id);
        if (!player) return;
        if (game.status === 'lobby') {
          game.players.delete(socket.id);
          emitLobby(io, game);
        } else {
          player.connected = false;
          if (game.status === 'question' && connectedCount(game) > 0 && game.answeredCount >= connectedCount(game)) {
            closeQuestion(io, game);
          }
        }
      }
    });
  });
}
