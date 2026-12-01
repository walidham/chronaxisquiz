import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfQuiz, parseQuestionLines } from '../src/services/pdfImportService.js';

const line = (text, fontName = 'regular') => ({
  text,
  runs: [{ text, fontName }],
});

test('parses choices, bold answer keys, and explanations', () => {
  const { questions } = parseQuestionLines([
    { text: 'Question 1 of 10', runs: [{ text: 'Question', fontName: 'regular' }, { text: '1', fontName: 'bold' }] },
    line('Which answer is correct?'),
    { text: ' First choice', runs: [{ text: '', fontName: 'bullet' }, { text: 'First choice', fontName: 'regular' }] },
    { text: ' Second choice', runs: [{ text: '', fontName: 'bullet' }, { text: 'Second choice', fontName: 'bold' }] },
    line('Correct'),
    line('The second choice is correct.'),
  ]);

  assert.deepEqual(questions[0], {
    text: 'Which answer is correct?',
    choices: ['First choice', 'Second choice'],
    type: 'single',
    correctIndices: [1],
    duration: 20,
    explanation: 'The second choice is correct.',
  });
});

test('does not infer answers when all choices use the question-number font', () => {
  const { questions } = parseQuestionLines([
    { text: 'Question 1 of 10', runs: [{ text: 'Question', fontName: 'regular' }, { text: '1', fontName: 'regular' }] },
    line('Select all that apply.'),
    { text: ' First choice', runs: [{ text: '', fontName: 'bullet' }, { text: 'First choice', fontName: 'regular' }] },
    { text: ' Second choice', runs: [{ text: '', fontName: 'bullet' }, { text: 'Second choice', fontName: 'regular' }] },
  ]);

  assert.equal(questions[0].type, 'multiple');
  assert.deepEqual(questions[0].correctIndices, []);
});

test('reports gaps in question numbering', () => {
  const result = parseQuestionLines([
    { text: 'Question 1 of 10', runs: [{ text: '1', fontName: 'regular' }] },
    line('First question'),
    line(' One'),
    line(' Two'),
    { text: 'Question 3 of 10', runs: [{ text: '3', fontName: 'regular' }] },
    line('Third question'),
    line(' Three'),
    line(' Four'),
  ]);

  assert.deepEqual(result.missingQuestionNumbers, [2]);
});

test('rejects non-PDF input with a client-facing error', async () => {
  await assert.rejects(() => extractPdfQuiz(Buffer.from('not a PDF')), {
    status: 400,
    message: 'Le fichier envoyé ne semble pas être un PDF valide.',
  });
});
