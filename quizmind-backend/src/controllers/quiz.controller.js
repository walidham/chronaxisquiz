import { Quiz } from '../models/Quiz.js';
import { HttpError } from '../utils/httpError.js';
import { extractPdfQuiz } from '../services/pdfImportService.js';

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
    .select('title description language difficulty createdAt owner')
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
  const quiz = await Quiz.create({ ...copy, owner: req.user.id, title: `${original.title} (copie)`, isPublic: false });
  res.status(201).json({ quiz });
}
