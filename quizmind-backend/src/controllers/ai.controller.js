import { generateQuestions } from '../services/aiService.js';
import { getSubscriptionSummary, reserveAiQuestions, settleAiQuestions } from '../services/subscriptionService.js';

// Les questions générées ne sont PAS enregistrées : l'enseignant les relit, les modifie,
// puis enregistre le quiz via POST /api/quizzes (source: "ai").
export async function generateQuiz(req, res) {
  const { topic, count, difficulty, language, context } = req.body;
  const reservation = await reserveAiQuestions(req.user.id, count);
  let questions;
  try {
    questions = await generateQuestions({ topic, count, difficulty, language, context });
  } catch (error) {
    await settleAiQuestions(reservation, 0);
    throw error;
  }
  await settleAiQuestions(reservation, questions.length);
  res.json({
    draft: {
      title: topic,
      description: '',
      language,
      difficulty,
      source: 'ai',
      questions,
    },
    usage: await getSubscriptionSummary(req.user.id),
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
