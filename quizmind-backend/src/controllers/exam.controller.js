import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ExamAttempt } from '../models/ExamAttempt.js';
import { Quiz } from '../models/Quiz.js';
import { HttpError } from '../utils/httpError.js';
import {
  expireExamAttemptIfNeeded,
  finishExamAttempt,
  toCandidateAttempt,
  validateExamAnswer,
} from '../services/examService.js';

export async function getPublicExamInfo(req, res) {
  const quiz = await Quiz.findOne({ _id: req.params.quizId, isPublic: true, examMode: true })
    .select('title description language difficulty owner examDurationMinutes examAccessMode questions')
    .populate('owner', 'name');
  if (!quiz) throw new HttpError(404, 'Examen introuvable ou non publié.');
  res.json({
    quiz: {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      language: quiz.language,
      difficulty: quiz.difficulty,
      owner: quiz.owner,
      questionCount: quiz.questions.length,
      examDurationMinutes: quiz.examDurationMinutes,
      examAccessMode: quiz.examAccessMode,
      examMode: true,
    },
  });
}
function hashAccessToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function findCandidateAttempt(req) {
  const token = req.get('x-exam-attempt-token');
  if (!token || !/^[a-f\d]{64}$/i.test(token)) throw new HttpError(401, 'Jeton de tentative manquant ou invalide.');
  const attempt = await ExamAttempt.findById(req.params.id).select('+accessTokenHash');
  if (!attempt) throw new HttpError(404, 'Tentative introuvable.');
  const storedHash = Buffer.from(attempt.accessTokenHash, 'hex');
  const suppliedHash = Buffer.from(hashAccessToken(token), 'hex');
  if (storedHash.length !== suppliedHash.length || !timingSafeEqual(storedHash, suppliedHash)) {
    throw new HttpError(403, 'Jeton de tentative invalide.');
  }
  return attempt;
}

async function findTeacherAttempt(id, userId) {
  const attempt = await ExamAttempt.findOne({ _id: id, owner: userId });
  if (!attempt) throw new HttpError(404, 'Tentative introuvable.');
  return attempt;
}

function teacherAttemptPayload(attempt) {
  return {
    id: attempt.id,
    quizId: attempt.quiz,
    quizTitle: attempt.quizTitle,
    candidate: attempt.candidate,
    status: attempt.status,
    durationMinutes: attempt.durationMinutes,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    score: attempt.score,
    percentage: attempt.percentage,
    total: attempt.questions.length,
    createdAt: attempt.createdAt,
  };
}

export async function createAttempt(req, res) {
  const quiz = await Quiz.findOne({ _id: req.params.quizId, isPublic: true, examMode: true });
  if (!quiz) throw new HttpError(404, 'Examen introuvable ou non publié.');

  const accessToken = randomBytes(32).toString('hex');
  const now = new Date();
  const status = quiz.examAccessMode === 'approval' ? 'pending' : 'in_progress';
  const attempt = await ExamAttempt.create({
    quiz: quiz._id,
    owner: quiz.owner,
    quizTitle: quiz.title,
    candidate: {
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      email: req.body.email,
    },
    status,
    questions: quiz.questions.map((question) => question.toObject()),
    answers: quiz.questions.map(() => ({ selectedIndices: [] })),
    durationMinutes: quiz.examDurationMinutes,
    accessTokenHash: hashAccessToken(accessToken),
    consentedAt: now,
    ...(status === 'in_progress'
      ? {
          startedAt: now,
          expiresAt: new Date(now.getTime() + quiz.examDurationMinutes * 60 * 1000),
        }
      : {}),
  });

  res.status(201).json({ attempt: toCandidateAttempt(attempt), accessToken });
}

export async function getCandidateAttempt(req, res) {
  const attempt = await findCandidateAttempt(req);
  await expireExamAttemptIfNeeded(attempt);
  const questionIndex = req.query.questionIndex === undefined ? 0 : Number(req.query.questionIndex);
  if (!Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= attempt.questions.length) {
    throw new HttpError(400, 'Question demandée invalide.');
  }
  res.json({ attempt: toCandidateAttempt(attempt, questionIndex) });
}

export async function saveAnswer(req, res) {
  const attempt = await findCandidateAttempt(req);
  const now = new Date();
  await expireExamAttemptIfNeeded(attempt, now);
  if (attempt.status !== 'in_progress') {
    throw new HttpError(409, 'Cette tentative ne peut plus être modifiée.');
  }
  const { questionIndex, selectedIndices } = req.body;
  const question = attempt.questions[questionIndex];
  if (!question) throw new HttpError(400, 'Question invalide.');
  validateExamAnswer(question, selectedIndices);
  const updated = await ExamAttempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress', expiresAt: { $gt: now } },
    { $set: { [`answers.${questionIndex}.selectedIndices`]: selectedIndices } },
  );
  if (!updated) throw new HttpError(409, 'Le temps est écoulé ou cette tentative est terminée.');
  res.json({ saved: true });
}

export async function submitAttempt(req, res) {
  const attempt = await findCandidateAttempt(req);
  await expireExamAttemptIfNeeded(attempt);
  if (attempt.status === 'in_progress') await finishExamAttempt(attempt);
  if (attempt.status !== 'submitted' && attempt.status !== 'expired') {
    throw new HttpError(409, 'Cette tentative ne peut pas être terminée dans son état actuel.');
  }
  res.json({ attempt: toCandidateAttempt(attempt) });
}

export async function listTeacherAttempts(req, res) {
  const now = new Date();
  const expiredAttempts = await ExamAttempt.find({
    owner: req.user.id,
    status: 'in_progress',
    expiresAt: { $lte: now },
  });
  for (const attempt of expiredAttempts) await expireExamAttemptIfNeeded(attempt, now);

  const attempts = await ExamAttempt.find({ owner: req.user.id }).sort({ createdAt: -1 }).limit(200);
  res.json({ attempts: attempts.map(teacherAttemptPayload) });
}

export async function approveAttempt(req, res) {
  const attempt = await findTeacherAttempt(req.params.id, req.user.id);
  if (attempt.status !== 'pending') throw new HttpError(409, 'Cette demande a déjà été traitée.');
  const now = new Date();
  const updated = await ExamAttempt.findOneAndUpdate(
    { _id: attempt._id, owner: req.user.id, status: 'pending' },
    {
      $set: {
        status: 'in_progress',
        startedAt: now,
        expiresAt: new Date(now.getTime() + attempt.durationMinutes * 60 * 1000),
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw new HttpError(409, 'Cette demande a déjà été traitée.');
  res.json({ attempt: teacherAttemptPayload(updated) });
}

export async function rejectAttempt(req, res) {
  const attempt = await findTeacherAttempt(req.params.id, req.user.id);
  if (attempt.status !== 'pending') throw new HttpError(409, 'Cette demande a déjà été traitée.');
  const updated = await ExamAttempt.findOneAndUpdate(
    { _id: attempt._id, owner: req.user.id, status: 'pending' },
    { $set: { status: 'rejected' } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new HttpError(409, 'Cette demande a déjà été traitée.');
  res.json({ attempt: teacherAttemptPayload(updated) });
}
