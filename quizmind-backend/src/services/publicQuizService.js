import { areChoiceIndicesCorrect } from '../utils/scoring.js';
import { HttpError } from '../utils/httpError.js';

function getCorrectIndices(question) {
  return question.correctIndices ?? [question.correctIndex];
}

export function toPublicQuiz(quiz) {
  return {
    _id: quiz._id,
    title: quiz.title,
    description: quiz.description,
    language: quiz.language,
    difficulty: quiz.difficulty,
    examMode: quiz.examMode,
    examDurationMinutes: quiz.examDurationMinutes,
    examAccessMode: quiz.examAccessMode,
    owner: quiz.owner,
    createdAt: quiz.createdAt,
    questionCount: quiz.questions.length,
    questions: quiz.examMode
      ? []
      : quiz.questions.map((question) => ({
          _id: question._id,
          text: question.text,
          choices: question.choices,
          type: question.type,
        })),
  };
}

export function gradePublicAttempt(quiz, answers) {
  if (answers.length !== quiz.questions.length) {
    throw new HttpError(400, 'Une réponse est requise pour chaque question.');
  }

  const results = quiz.questions.map((question, index) => {
    const selectedIndices = answers[index];
    if (
      new Set(selectedIndices).size !== selectedIndices.length ||
      selectedIndices.some((choiceIndex) => choiceIndex >= question.choices.length)
    ) {
      throw new HttpError(400, `Réponse invalide pour la question ${index + 1}.`);
    }

    const correctIndices = getCorrectIndices(question);
    return {
      text: question.text,
      choices: question.choices,
      selectedIndices,
      correctIndices,
      correct: areChoiceIndicesCorrect(selectedIndices, correctIndices),
      explanation: question.explanation,
    };
  });

  const correctCount = results.filter((result) => result.correct).length;
  return {
    score: correctCount,
    total: results.length,
    percentage: Math.round((correctCount / results.length) * 100),
    results,
  };
}
