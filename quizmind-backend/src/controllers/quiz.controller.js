import { Quiz } from '../models/Quiz.js';
import { ExamAttempt } from '../models/ExamAttempt.js';
import { HttpError } from '../utils/httpError.js';
import { extractPdfQuiz } from '../services/pdfImportService.js';
import { gradePublicAttempt, toPublicQuiz } from '../services/publicQuizService.js';
import { publicQuizSearchSchema } from '../validators/schemas.js';

export async function searchPublic(req, res) {
  const parsed = publicQuizSearchSchema.safeParse(req.query);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
    throw new HttpError(400, 'Filtres de recherche invalides', details);
  }
  const { q = '', language, difficulty } = parsed.data;
  const filter = { isPublic: true };
  if (language) filter.language = language;
  if (difficulty) filter.difficulty = difficulty;
  if (q) {
    const escapedQuery = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ title: { $regex: escapedQuery, $options: 'i' } }, { description: { $regex: escapedQuery, $options: 'i' } }];
  }
  const quizzes = await Quiz.find(filter)
    .select('title description language difficulty examMode examDurationMinutes examAccessMode createdAt updatedAt owner questions')
    .populate('owner', 'name')
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
  res.json({
    quizzes: quizzes.map(({ questions, ...quiz }) => ({ ...quiz, questionCount: questions.length })),
  });
}

export async function getPublicQuiz(req, res) {
  const quiz = await Quiz.findOne({ _id: req.params.id, isPublic: true }).populate('owner', 'name');
  if (!quiz) throw new HttpError(404, 'Quiz introuvable');
  res.json({ quiz: toPublicQuiz(quiz) });
}

export async function submitPublicAttempt(req, res) {
  const quiz = await Quiz.findOne({ _id: req.params.id, isPublic: true });
  if (!quiz) throw new HttpError(404, 'Quiz introuvable');
  res.json({ result: gradePublicAttempt(quiz, req.body.answers) });
}

async function findOwned(id, userId) {
  const quiz = await Quiz.findOne({ _id: id, owner: userId });
  if (!quiz) throw new HttpError(404, 'Quiz introuvable');
  return quiz;
}

export async function listMine(req, res) {
  const quizzes = await Quiz.find({ owner: req.user.id })
    .select('-questions.choices -questions.explanation')
    .sort({ updatedAt: -1 });
  res.json({ quizzes });
}

export async function listPublic(_req, res) {
  const quizzes = await Quiz.find({ isPublic: true })
    .select('title description language difficulty examMode examDurationMinutes examAccessMode createdAt owner')
    .populate('owner', 'name')
    .sort({ updatedAt: -1 })
    .limit(50);
  res.json({ quizzes });
}

export async function getOne(req, res) {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz || (!quiz.isPublic && quiz.owner.toString() !== req.user.id)) {
    throw new HttpError(404, 'Quiz introuvable');
  }
  if (quiz.isPublic && quiz.owner.toString() !== req.user.id) {
    res.json({ quiz: toPublicQuiz(quiz) });
    return;
  }
  res.json({ quiz });
}

export async function create(req, res) {
  const quiz = await Quiz.create({ ...req.body, owner: req.user.id });
  res.status(201).json({ quiz });
}

export async function importPdf(req, res) {
  if (!req.file) throw new HttpError(400, 'Sélectionnez un fichier PDF à importer.');
  const { questions, language, warnings } = await extractPdfQuiz(req.file.buffer);
  const title = req.file.originalname.replace(/\.pdf$/i, '').trim().slice(0, 150) || 'Quiz importé';
  res.json({ title, language, source: 'pdf', questions, warnings });
}

export async function update(req, res) {
  const quiz = await findOwned(req.params.id, req.user.id);
  quiz.set(req.body);
  await quiz.save();
  res.json({ quiz });
}

export async function remove(req, res) {
  const quiz = await findOwned(req.params.id, req.user.id);
  await ExamAttempt.deleteMany({ quiz: quiz._id });
  await quiz.deleteOne();
  res.status(204).end();
}

export async function duplicate(req, res) {
  // Un quiz public d'un collègue peut être dupliqué ; un quiz privé seulement par son auteur
  const original = await Quiz.findById(req.params.id);
  if (!original || (!original.isPublic && original.owner.toString() !== req.user.id)) {
    throw new HttpError(404, 'Quiz introuvable');
  }
  const copy = original.toObject();
  delete copy._id;
  delete copy.createdAt;
  delete copy.updatedAt;
  copy.questions = copy.questions.map(({ _id, ...q }) => q);
  const quiz = await Quiz.create({
    ...copy,
    owner: req.user.id,
    title: `${original.title} (copie)`,
    isPublic: false,
    examMode: false,
  });
  res.status(201).json({ quiz });
}
