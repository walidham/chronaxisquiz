import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { AiGenerationJob } from '../src/models/AiGenerationJob.js';

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/quizmind-test';
process.env.JWT_SECRET ||= 'test-only-secret';

const { getGenerationJob } = await import('../src/controllers/ai.controller.js');

const userId = new mongoose.Types.ObjectId().toString();

test('le statut completed retourne le brouillon uniquement au propriétaire', async () => {
  const jobId = new mongoose.Types.ObjectId().toString();
  const draft = { title: 'Test', questions: [] };
  const usage = { remainingQuestions: 18 };
  const originalFindOne = AiGenerationJob.findOne;
  let response;
  const headers = {};
  AiGenerationJob.findOne = (filter) => {
    assert.deepEqual(filter, { _id: jobId, user: userId });
    return { lean: async () => ({ _id: jobId, status: 'completed', draft, usage }) };
  };

  try {
    await getGenerationJob(
      { params: { jobId }, user: { id: userId } },
      {
        set: (name, value) => { headers[name] = value; },
        json: (body) => { response = body; },
      }
    );
    assert.deepEqual(response, { jobId, status: 'completed', draft, usage });
    assert.equal(headers['Cache-Control'], 'no-store');
  } finally {
    AiGenerationJob.findOne = originalFindOne;
  }
});

test('un identifiant valide appartenant à un autre compte est introuvable', async () => {
  const jobId = new mongoose.Types.ObjectId().toString();
  const originalFindOne = AiGenerationJob.findOne;
  AiGenerationJob.findOne = () => ({ lean: async () => null });

  try {
    await assert.rejects(
      getGenerationJob(
        { params: { jobId }, user: { id: userId } },
        { set() {}, json() {} }
      ),
      { status: 404 }
    );
  } finally {
    AiGenerationJob.findOne = originalFindOne;
  }
});

test('le statut en cours expose une progression sans révéler le brouillon', async () => {
  const jobId = new mongoose.Types.ObjectId().toString();
  const originalFindOne = AiGenerationJob.findOne;
  let response;
  AiGenerationJob.findOne = () => ({
    lean: async () => ({
      _id: jobId,
      status: 'processing',
      input: { count: 5 },
      reservedCount: 5,
      generatedCount: 2,
    }),
  });

  try {
    await getGenerationJob(
      { params: { jobId }, user: { id: userId } },
      { set() {}, json: (body) => { response = body; } }
    );
    assert.deepEqual(response, {
      jobId,
      status: 'processing',
      generatedCount: 2,
      requestedCount: 5,
    });
  } finally {
    AiGenerationJob.findOne = originalFindOne;
  }
});
