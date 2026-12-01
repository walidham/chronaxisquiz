import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areChoiceIndicesCorrect, computePoints, shuffleChoices } from '../src/utils/scoring.js';
import { questionSchema } from '../src/validators/schemas.js';

test('mauvaise réponse = 0 point', () => {
  assert.equal(computePoints({ correct: false, elapsedMs: 100, durationMs: 20000 }), 0);
});

test('réponse immédiate = 1000 points', () => {
  assert.equal(computePoints({ correct: true, elapsedMs: 0, durationMs: 20000 }), 1000);
});

test('réponse à la dernière seconde = 500 points', () => {
  assert.equal(computePoints({ correct: true, elapsedMs: 20000, durationMs: 20000 }), 500);
});

test('réponse à mi-temps = 750 points', () => {
  assert.equal(computePoints({ correct: true, elapsedMs: 10000, durationMs: 20000 }), 750);
});

test('le temps hors limites est borné', () => {
  assert.equal(computePoints({ correct: true, elapsedMs: 99999, durationMs: 20000 }), 500);
});

test("shuffleChoices conserve la bonne réponse et les 4 choix", () => {
  const q = { text: 'Q ?', choices: ['A', 'B', 'C', 'D'], correctIndex: 2 };
  for (let i = 0; i < 50; i++) {
    const s = shuffleChoices(q);
    assert.equal(s.choices.length, 4);
    assert.deepEqual([...s.choices].sort(), ['A', 'B', 'C', 'D']);
    assert.equal(s.choices[s.correctIndex], 'C');
  }
});

test('shuffleChoices conserve plusieurs bonnes réponses', () => {
  const q = { text: 'Q ?', choices: ['A', 'B', 'C', 'D', 'E'], correctIndices: [1, 4] };
  for (let i = 0; i < 50; i++) {
    const shuffled = shuffleChoices(q);
    assert.deepEqual(
      shuffled.correctIndices.map((index) => shuffled.choices[index]).sort(),
      ['B', 'E'],
    );
  }
});

test('une réponse multiple est correcte uniquement si tous les choix corrects sont sélectionnés', () => {
  assert.equal(areChoiceIndicesCorrect([3, 1], [1, 3]), true);
  assert.equal(areChoiceIndicesCorrect([1], [1, 3]), false);
  assert.equal(areChoiceIndicesCorrect([1, 3, 4], [1, 3]), false);
});

test('les anciennes questions à réponse unique restent valides', () => {
  const parsed = questionSchema.parse({
    text: 'Question historique ?',
    choices: ['A', 'B', 'C', 'D'],
    correctIndex: 2,
  });
  assert.equal(parsed.type, 'single');
});

test('les questions multi-choix valident les indices corrects dans les limites des choix', () => {
  const base = {
    text: 'Question à réponses multiples ?',
    choices: ['A', 'B', 'C', 'D', 'E'],
    type: 'multiple',
    correctIndices: [0, 4],
  };
  assert.equal(questionSchema.safeParse(base).success, true);
  assert.equal(questionSchema.safeParse({ ...base, correctIndices: [0, 5] }).success, false);
  assert.equal(questionSchema.safeParse({ ...base, correctIndices: [0] }).success, false);
  assert.equal(questionSchema.safeParse({ ...base, choices: ['A', 'B'], correctIndices: [0, 1] }).success, true);
  assert.equal(questionSchema.safeParse({ ...base, choices: ['A'], correctIndices: [0] }).success, false);
  assert.equal(
    questionSchema.safeParse({ ...base, choices: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], correctIndices: [0, 7] }).success,
    true,
  );
  assert.equal(
    questionSchema.safeParse({ ...base, choices: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'], correctIndices: [0, 7] }).success,
    false,
  );
});
