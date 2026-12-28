import mongoose from 'mongoose';
import { AiGenerationJob } from '../models/AiGenerationJob.js';
import { wakeAiGenerationWorker } from '../services/aiGenerationQueue.js';
import { generateQuestions } from '../services/aiService.js';
import { getSubscriptionSummary, reserveAiQuestions, settleAiQuestions } from '../services/subscriptionService.js';
import { HttpError } from '../utils/httpError.js';

// Les questions générées ne sont PAS enregistrées : l'enseignant les relit, les modifie,
// puis enregistre le quiz via POST /api/quizzes (source: "ai").
export async function generateQuiz(req, res) {
  const { topic, count, difficulty, language, context } = req.body;
  const job = await AiGenerationJob.create({
    user: req.user.id,
    status: 'preparing',
    input: { topic, count, difficulty, language, context },
  });

  res.status(202).json({ jobId: job.id, status: 'queued' });
  wakeAiGenerationWorker();
}

export async function getGenerationJob(req, res) {
  res.set('Cache-Control', 'no-store');
  if (!mongoose.isValidObjectId(req.params.jobId)) throw new HttpError(404, 'Tâche de génération introuvable.');
  const job = await AiGenerationJob.findOne({ _id: req.params.jobId, user: req.user.id }).lean();
  if (!job) throw new HttpError(404, 'Tâche de génération introuvable.');

  if (job.status === 'completed') {
    return res.json({ jobId: job._id, status: job.status, draft: job.draft, usage: job.usage });
  }
  if (job.status === 'failed') {
    return res.json({
      jobId: job._id,
      status: job.status,
      message: job.failureMessage || 'La génération du QCM a échoué. Réessayez.',
    });
  }

  const status = ['preparing', 'reserving', 'queued'].includes(job.status) ? 'queued' : 'processing';
  res.json({
    jobId: job._id,
    status,
    generatedCount: job.generatedCount || 0,
    requestedCount: job.reservedCount || job.input?.count || 0,
  });
}

export async function regenerateQuestion(req, res) {
  const { topic, difficulty, language, context, avoid } = req.body;
  const reservation = await reserveAiQuestions(req.user.id, 1);
  let questions;
  try {
    questions = await generateQuestions({ topic, count: 1, difficulty, language, context, avoid });
  } catch (error) {
    await settleAiQuestions(reservation, 0);
    throw error;
  }
  await settleAiQuestions(reservation, questions.length);
  res.json({ question: questions[0], usage: await getSubscriptionSummary(req.user.id) });
}
