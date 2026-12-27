import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expireExamAttemptIfNeeded, gradeExamAttempt, toCandidateAttempt, validateExamAnswer } from '../src/services/examService.js';
import { ExamAttempt } from '../src/models/ExamAttempt.js';
import { createExamAttemptSchema, quizSchema, saveExamAnswerSchema } from '../src/validators/schemas.js';

const questions = [
  {
    text: 'Question unique ?',
    choices: ['A', 'B', 'C'],
    correctIndex: 1,
    explanation: 'La réponse est B.',
  },
  {
    text: 'Question multiple ?',
    choices: ['A', 'B', 'C', 'D'],
    type: 'multiple',
    correctIndices: [0, 3],
  },
];

test('le candidat ne reçoit qu’une question et jamais le corrigé avant la remise', () => {
  const attempt = {
    id: 'attempt-id',
    status: 'in_progress',
    quizTitle: 'Examen',
    durationMinutes: 60,
    questions,
    answers: [{ selectedIndices: [1] }, { selectedIndices: [] }],
  };
  const payload = toCandidateAttempt(attempt, 1);
  assert.equal(payload.questionIndex, 1);
  assert.equal(payload.question.text, questions[1].text);
  assert.equal('correctIndex' in payload.question, false);
  assert.equal('correctIndices' in payload.question, false);
  assert.equal('explanation' in payload.question, false);
  assert.equal('questions' in payload, false);
  assert.equal('answers' in payload, false);
  assert.deepEqual(payload.answeredQuestions, [true, false]);
});

test('la correction des examens gère les réponses uniques, multiples et sans réponse', () => {
  const result = gradeExamAttempt({
    questions,
    answers: [{ selectedIndices: [1] }, { selectedIndices: [0, 3] }],
  });
  assert.equal(result.score, 2);
  assert.equal(result.total, 2);
  assert.equal(result.percentage, 100);
  assert.equal(result.results[0].explanation, 'La réponse est B.');

  const incomplete = gradeExamAttempt({
    questions,
    answers: [{ selectedIndices: [] }, { selectedIndices: [0] }],
  });
  assert.equal(incomplete.score, 0);
});

test('les réponses d’examen rejettent les doublons et les choix hors limites', () => {
  assert.throws(() => validateExamAnswer(questions[0], [1, 1]), { status: 400 });
  assert.throws(() => validateExamAnswer(questions[0], [3]), { status: 400 });
  assert.doesNotThrow(() => validateExamAnswer(questions[0], []));
});

test('une tentative expirée est remise automatiquement et son score est persisté', async () => {
  const attempt = {
    status: 'in_progress',
    expiresAt: new Date('2026-12-26T10:00:00.000Z'),
    questions,
    answers: [{ selectedIndices: [1] }, { selectedIndices: [] }],
    saveCount: 0,
    async save() {
      this.saveCount += 1;
    },
  };
  await expireExamAttemptIfNeeded(attempt, new Date('2026-12-26T10:00:01.000Z'));
  assert.equal(attempt.status, 'expired');
  assert.equal(attempt.score, 1);
  assert.equal(attempt.percentage, 50);
  assert.equal(attempt.submittedAt.toISOString(), '2026-12-26T10:00:01.000Z');
  assert.equal(attempt.saveCount, 1);
  await expireExamAttemptIfNeeded(attempt, new Date('2026-12-26T10:01:00.000Z'));
  assert.equal(attempt.saveCount, 1);
});

test('le snapshot conserve les anciens corrigés à réponse unique', () => {
  const attempt = new ExamAttempt({
    quiz: '507f1f77bcf86cd799439011',
    owner: '507f1f77bcf86cd799439012',
    quizTitle: 'Examen',
    candidate: { firstName: 'Sami', lastName: 'Ali', email: 'sami@example.com' },
    status: 'in_progress',
    questions: [{ text: 'Question unique ?', choices: ['A', 'B'], correctIndex: 1 }],
    answers: [{}],
    durationMinutes: 60,
    accessTokenHash: 'a'.repeat(64),
    consentedAt: new Date(),
  });
  assert.equal(attempt.questions[0].correctIndices, undefined);
  assert.equal(gradeExamAttempt(attempt).score, 0);
  attempt.answers[0].selectedIndices = [1];
  assert.equal(gradeExamAttempt(attempt).score, 1);
});

test('les données de candidature exigent identité, email et consentement explicite', () => {
  const candidate = { firstName: 'Sami', lastName: 'Ben Ali', email: 'SAMI@example.com', consent: true };
  const parsed = createExamAttemptSchema.parse(candidate);
  assert.equal(parsed.email, 'sami@example.com');
  assert.equal(createExamAttemptSchema.safeParse({ ...candidate, consent: false }).success, false);
  assert.equal(createExamAttemptSchema.safeParse({ ...candidate, email: 'invalid' }).success, false);
});

test('la durée et le mode de publication sont validés pour les examens', () => {
  const base = {
    title: 'Examen Scrum',
    isPublic: true,
    examMode: true,
    examDurationMinutes: 60,
    examAccessMode: 'approval',
    questions: [{
      text: 'Question unique ?',
      choices: ['A', 'B'],
      correctIndex: 0,
    }],
  };
  assert.equal(quizSchema.safeParse(base).success, true);
  assert.equal(quizSchema.safeParse({ ...base, isPublic: false }).success, false);
  assert.equal(quizSchema.safeParse({ ...base, examDurationMinutes: 300 }).success, false);
  assert.equal(saveExamAnswerSchema.safeParse({ questionIndex: 0, selectedIndices: [1] }).success, true);
  assert.equal(saveExamAnswerSchema.safeParse({ questionIndex: 100, selectedIndices: [1] }).success, false);
});
