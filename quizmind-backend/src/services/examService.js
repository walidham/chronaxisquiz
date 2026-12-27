import { areChoiceIndicesCorrect } from '../utils/scoring.js';
import { HttpError } from '../utils/httpError.js';

export function sanitizeExamQuestion(question) {
  return {
    text: question.text,
    choices: question.choices,
    type: question.type,
  };
}

export function gradeExamAttempt(attempt) {
  const results = attempt.questions.map((question, index) => {
    const selectedIndices = attempt.answers[index]?.selectedIndices || [];
    const correctIndices = question.correctIndices ?? [question.correctIndex];
    return {
      text: question.text,
      choices: question.choices,
      selectedIndices,
      correctIndices,
      correct: areChoiceIndicesCorrect(selectedIndices, correctIndices),
      explanation: question.explanation,
    };
  });
  const score = results.filter((result) => result.correct).length;
  return {
    score,
    total: results.length,
    percentage: Math.round((score / results.length) * 100),
    results,
  };
}

export async function finishExamAttempt(attempt, status = 'submitted', now = new Date()) {
  if (attempt.status === 'submitted' || attempt.status === 'expired') return attempt;
  const result = gradeExamAttempt(attempt);
  attempt.status = status;
  attempt.score = result.score;
  attempt.percentage = result.percentage;
  attempt.submittedAt = now;
  await attempt.save();
  return attempt;
}

export async function expireExamAttemptIfNeeded(attempt, now = new Date()) {
  if (attempt.status === 'in_progress' && attempt.expiresAt <= now) {
    return finishExamAttempt(attempt, 'expired', now);
  }
  return attempt;
}

export function toCandidateAttempt(attempt, questionIndex = 0) {
  const payload = {
    id: attempt.id,
    status: attempt.status,
    quizTitle: attempt.quizTitle,
    durationMinutes: attempt.durationMinutes,
    questionCount: attempt.questions.length,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
  };
  if (attempt.status === 'in_progress') {
    const question = attempt.questions[questionIndex];
    if (!question) throw new HttpError(400, 'Question demandée invalide.');
    payload.questionIndex = questionIndex;
    payload.question = sanitizeExamQuestion(question);
    payload.selectedIndices = attempt.answers[questionIndex].selectedIndices;
    payload.answeredQuestions = attempt.answers.map((answer) => answer.selectedIndices.length > 0);
  }
  if (attempt.status === 'submitted' || attempt.status === 'expired') {
    payload.result = gradeExamAttempt(attempt);
  }
  return payload;
}

export function validateExamAnswer(question, selectedIndices) {
  if (
    new Set(selectedIndices).size !== selectedIndices.length ||
    selectedIndices.some((choiceIndex) => choiceIndex >= question.choices.length)
  ) {
    throw new HttpError(400, 'La réponse contient un choix invalide.');
  }
}
