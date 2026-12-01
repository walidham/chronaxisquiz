import { generateQuestions } from '../services/aiService.js';

// Les questions générées ne sont PAS enregistrées : l'enseignant les relit, les modifie,
// puis enregistre le quiz via POST /api/quizzes (source: "ai").
export async function generateQuiz(req, res) {
  const { topic, count, difficulty, language, context } = req.body;
  const questions = await generateQuestions({ topic, count, difficulty, language, context });
  res.json({
    draft: {
      title: topic,
      description: '',
      language,
      difficulty,
      source: 'ai',
      questions,
    },
  });
}

export async function regenerateQuestion(req, res) {
  const { topic, difficulty, language, context, avoid } = req.body;
  const [question] = await generateQuestions({ topic, count: 1, difficulty, language, context, avoid });
  res.json({ question });
}
