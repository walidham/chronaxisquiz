import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.AI_PROVIDER = 'ollama';
process.env.OLLAMA_BASE_URL = 'http://ollama.test/';
process.env.OLLAMA_MODEL = 'qwen3.5:4b';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/quizmind-test';
process.env.JWT_SECRET ||= 'test-only-secret';

const { generateQuestions } = await import('../src/services/aiService.js');

test('génère et valide des questions via Ollama', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl;
  let requestBody;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestBody = JSON.parse(options.body);
    return new Response(
      JSON.stringify({
        message: {
          content: JSON.stringify([
            {
              text: 'Quelle est la capitale de la Tunisie ?',
              choices: ['Tunis', 'Sfax', 'Sousse', 'Gabès'],
              correctIndex: 0,
              explanation: 'Tunis est la capitale de la Tunisie.',
            },
          ]),
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const questions = await generateQuestions({ topic: 'La Tunisie', count: 1 });

    assert.equal(requestUrl, 'http://ollama.test/api/chat');
    assert.equal(requestBody.model, 'qwen3.5:4b');
    assert.equal(requestBody.stream, false);
    assert.equal(requestBody.format.type, 'array');
    assert.equal(requestBody.format.items.properties.choices.minItems, 4);
    assert.equal(questions.length, 1);
    assert.equal(questions[0].text, 'Quelle est la capitale de la Tunisie ?');
    assert.equal(questions[0].choices.length, 4);
    assert.equal(questions[0].duration, 20);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
