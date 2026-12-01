import { GameSession } from '../models/GameSession.js';
import { Quiz } from '../models/Quiz.js';
import { HttpError } from '../utils/httpError.js';
import { generatePin } from '../utils/pin.js';

export async function createSession(req, res) {
  const quiz = await Quiz.findOne({ _id: req.body.quizId, owner: req.user.id });
  if (!quiz) throw new HttpError(404, 'Quiz introuvable');

  const session = await GameSession.create({
    owner: req.user.id,
    quiz: quiz.id,
    quizTitle: quiz.title,
    questions: quiz.questions.map((q) => ({
      text: q.text,
      choices: q.choices,
      type: q.type || (q.correctIndices?.length > 1 ? 'multiple' : 'single'),
      correctIndices: q.correctIndices?.length ? q.correctIndices : [q.correctIndex],
      correctIndex: q.correctIndex,
      duration: q.duration,
      explanation: q.explanation,
    })),
    pin: await generatePin(),
  });
  res.status(201).json({ session: { id: session.id, pin: session.pin, quizTitle: session.quizTitle, status: session.status } });
}

export async function listMine(req, res) {
  const sessions = await GameSession.find({ owner: req.user.id })
    .select('quizTitle pin status createdAt endedAt players.nickname')
    .sort({ createdAt: -1 })
    .limit(100);
  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      quizTitle: s.quizTitle,
      pin: s.pin,
      status: s.status,
      playerCount: s.players.length,
      createdAt: s.createdAt,
      endedAt: s.endedAt,
    })),
  });
}

// Route publique : permet au frontend de vérifier un PIN avant de demander le pseudo
export async function pinInfo(req, res) {
  const session = await GameSession.findOne({ pin: req.params.pin, status: 'lobby' }).select('quizTitle status');
  if (!session) throw new HttpError(404, 'Aucune partie en attente avec ce code');
  res.json({ quizTitle: session.quizTitle, status: session.status });
}

function buildResults(session) {
  const total = session.players.length;
  const players = [...session.players]
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({
      rank: i + 1,
      nickname: p.nickname,
      score: p.score,
      correctAnswers: p.answers.filter((a) => a.correct).length,
      answers: p.answers,
    }));

  const questions = session.questions.map((q, index) => {
    const answers = session.players.flatMap((p) =>
      p.answers.filter((a) => a.questionIndex === index && (a.choiceIndices?.length || a.choiceIndex >= 0))
    );
    const correct = answers.filter((a) => a.correct).length;
    const distribution = Array(q.choices.length).fill(0);
    answers.forEach((a) => {
      const indices = a.choiceIndices?.length ? a.choiceIndices : [a.choiceIndex];
      indices.forEach((choiceIndex) => {
        if (choiceIndex >= 0 && choiceIndex < distribution.length) distribution[choiceIndex]++;
      });
    });
    const correctIndices = q.correctIndices?.length ? q.correctIndices : [q.correctIndex];
    return {
      index,
      text: q.text,
      choices: q.choices,
      type: q.type || (correctIndices.length > 1 ? 'multiple' : 'single'),
      correctIndices,
      correctIndex: q.correctIndex ?? correctIndices[0],
      answered: answers.length,
      correct,
      successRate: total ? Math.round((correct / total) * 100) : 0,
      distribution,
    };
  });

  return {
    id: session.id,
    quizTitle: session.quizTitle,
    pin: session.pin,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    playerCount: total,
    players,
    questions,
  };
}

async function findOwnedSession(id, userId) {
  const session = await GameSession.findOne({ _id: id, owner: userId });
  if (!session) throw new HttpError(404, 'Session introuvable');
  return session;
}

export async function getResults(req, res) {
  const session = await findOwnedSession(req.params.id, req.user.id);
  res.json({ results: buildResults(session) });
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export async function exportCsv(req, res) {
  const session = await findOwnedSession(req.params.id, req.user.id);
  const r = buildResults(session);
  const lines = [['Rang', 'Pseudo', 'Score', 'Bonnes réponses', 'Nombre de questions'].map(csvCell).join(',')];
  r.players.forEach((p) =>
    lines.push([p.rank, p.nickname, p.score, p.correctAnswers, r.questions.length].map(csvCell).join(','))
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="resultats-${session.pin}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n')); // BOM pour que Excel lise bien les accents
}
