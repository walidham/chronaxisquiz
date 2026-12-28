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
    const event = JSON.stringify({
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
      }) + '\n';
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(event.slice(0, 35)));
        controller.enqueue(new TextEncoder().encode(event.slice(35)));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
  };

  try {
    const progress = [];
    const questions = await generateQuestions({ topic: 'La Tunisie', count: 1 }, {
      onProgress: async (count) => progress.push(count),
    });

    assert.equal(requestUrl, 'http://ollama.test/api/chat');
    assert.equal(requestBody.model, 'qwen3.5:4b');
    assert.equal(requestBody.stream, true);
    assert.equal(requestBody.options.num_predict, 550);
    assert.equal(requestBody.format.type, 'array');
    assert.equal(requestBody.format.items.properties.choices.minItems, 4);
    assert.equal(questions.length, 1);
    assert.equal(questions[0].text, 'Quelle est la capitale de la Tunisie ?');
    assert.equal(questions[0].choices.length, 4);
    assert.equal(questions[0].duration, 20);
    assert.deepEqual(progress, [1]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
