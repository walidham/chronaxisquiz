import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradePublicAttempt, toPublicQuiz } from '../src/services/publicQuizService.js';
import { publicAttemptSchema, publicQuizSearchSchema } from '../src/validators/schemas.js';

const quiz = {
  _id: 'quiz-id',
  title: 'Quiz public',
  description: 'Description',
  language: 'fr',
  difficulty: 'facile',
  owner: { name: 'Enseignant' },
  questions: [
    {
      text: 'Question unique ?',
      choices: ['A', 'B', 'C'],
      correctIndex: 1,
      explanation: 'La réponse est B.',
    },
    {
      text: 'Question multiple ?',
      choices: ['A', 'B', 'C', 'D'],
      correctIndices: [0, 3],
      type: 'multiple',
    },
  ],
};

test('le quiz public ne révèle pas les réponses avant la soumission', () => {
  const publicQuiz = toPublicQuiz(quiz);
  assert.equal(publicQuiz.questions.length, 2);
  assert.equal('correctIndex' in publicQuiz.questions[0], false);
  assert.equal('correctIndices' in publicQuiz.questions[0], false);
  assert.equal('explanation' in publicQuiz.questions[0], false);
});

test('les examens publics ne dévoilent aucune question via le détail classique du quiz', () => {
  const exam = toPublicQuiz({ ...quiz, examMode: true });
  assert.equal(exam.questionCount, 2);
  assert.deepEqual(exam.questions, []);
});

test('la correction publique gère les choix uniques et multiples et retourne les explications après soumission', () => {
  const result = gradePublicAttempt(quiz, [[1], [0, 3]]);
  assert.equal(result.score, 2);
  assert.equal(result.percentage, 100);
  assert.deepEqual(result.results[0].correctIndices, [1]);
  assert.equal(result.results[0].explanation, 'La réponse est B.');
  assert.equal(result.results[1].correct, true);
});

test('une réponse multiple doit contenir exactement toutes les bonnes réponses', () => {
  const result = gradePublicAttempt(quiz, [[0], [0]]);
  assert.equal(result.score, 0);
  assert.equal(result.results[1].correct, false);
});

test('la correction rejette une tentative incomplète ou des indices invalides', () => {
  assert.throws(() => gradePublicAttempt(quiz, [[1]]), { status: 400 });
  assert.throws(() => gradePublicAttempt(quiz, [[1], [4]]), { status: 400 });
  assert.throws(() => gradePublicAttempt(quiz, [[1], [0, 0]]), { status: 400 });
});

test('les filtres et réponses publics sont bornés et validés', () => {
  assert.equal(publicQuizSearchSchema.safeParse({ q: 'Scrum', language: 'fr', difficulty: 'moyen' }).success, true);
  assert.equal(publicQuizSearchSchema.safeParse({ language: 'xx' }).success, false);
  assert.equal(publicQuizSearchSchema.safeParse({ q: 'x'.repeat(101) }).success, false);
  assert.equal(publicAttemptSchema.safeParse({ answers: [[0], [1, 2]] }).success, true);
  assert.equal(publicAttemptSchema.safeParse({ answers: [[8]] }).success, false);
});
