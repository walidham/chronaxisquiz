import { AiGenerationJob } from '../models/AiGenerationJob.js';
import { generateQuestions } from './aiService.js';
import { getSubscriptionSummary, reserveAiQuestions, settleAiQuestions } from './subscriptionService.js';
import { HttpError } from '../utils/httpError.js';

const JOB_RETENTION_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 5000;

let workerRunning = false;
let workerRequested = false;

function jobExpiration() {
  return new Date(Date.now() + JOB_RETENTION_MS);
}

function draftFromJob(job, questions) {
  return {
    title: job.input.topic,
    description: '',
    language: job.input.language,
    difficulty: job.input.difficulty,
    source: 'ai',
    questions,
  };
}

async function claimJob() {
  const claims = [
    { status: 'settling_success', nextStatus: 'finalizing_success' },
    { status: 'settling_failure', nextStatus: 'finalizing_failure' },
    { status: 'queued', nextStatus: 'processing' },
    { status: 'preparing', nextStatus: 'reserving' },
  ];

  for (const claim of claims) {
    const job = await AiGenerationJob.findOneAndUpdate(
      { status: claim.status },
      {
        $set: {
          status: claim.nextStatus,
          ...(claim.nextStatus === 'processing' ? { startedAt: new Date() } : {}),
        },
      },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    );
    if (job) return { job, retryStatus: claim.status };
  }
  return null;
}

async function reserveJobQuota(job) {
  try {
    const reservation = await reserveAiQuestions(job.user, job.input.count, job._id.toString());
    const result = await AiGenerationJob.updateOne(
      { _id: job._id, status: 'reserving' },
      {
        $set: {
          status: 'queued',
          subscriptionId: reservation.subscriptionId,
          periodKey: reservation.periodKey,
          reservedCount: reservation.reservedCount,
        },
      }
    );
    if (result.matchedCount !== 1) throw new Error('La tâche IA a changé pendant la réservation du quota.');
  } catch (error) {
    if (error instanceof HttpError && error.status === 402) {
      await AiGenerationJob.updateOne(
        { _id: job._id, status: 'reserving' },
        {
          $set: {
            status: 'failed',
            failureMessage: error.message,
            finishedAt: new Date(),
            expiresAt: jobExpiration(),
          },
          $unset: { input: 1 },
        }
      );
      return;
    }
    throw error;
  }
}

async function generateJobDraft(job) {
  let questions;
  try {
    questions = await generateQuestions(job.input, {
      onProgress: async (generatedCount) => {
        const result = await AiGenerationJob.updateOne(
          { _id: job._id, status: 'processing' },
          { $max: { generatedCount } }
        );
        if (result.matchedCount !== 1) throw new Error('Impossible d’enregistrer la progression de la génération IA.');
      },
    });
  } catch (error) {
    const failureMessage = error instanceof HttpError
      ? error.message
      : 'La génération du QCM a échoué. Réessayez.';
    const result = await AiGenerationJob.updateOne(
      { _id: job._id, status: 'processing' },
      {
        $set: {
          status: 'settling_failure',
          failureMessage: failureMessage.slice(0, 500),
        },
        $unset: { input: 1 },
      }
    );
    if (result.matchedCount !== 1) throw new Error('Impossible d’enregistrer l’échec de la génération IA.');
    return;
  }

  const result = await AiGenerationJob.updateOne(
    { _id: job._id, status: 'processing' },
    {
      $set: {
        status: 'settling_success',
        generatedCount: questions.length,
        draft: draftFromJob(job, questions),
      },
      $unset: { input: 1 },
    }
  );
  if (result.matchedCount !== 1) throw new Error('Impossible d’enregistrer le résultat de la génération IA.');
}

function jobReservation(job) {
  return {
    subscriptionId: job.subscriptionId,
    periodKey: job.periodKey,
    reservedCount: job.reservedCount,
    reservationId: job._id.toString(),
  };
}

async function finalizeSuccessfulJob(job) {
  await settleAiQuestions(jobReservation(job), job.generatedCount);
  const usage = await getSubscriptionSummary(job.user);
  const result = await AiGenerationJob.updateOne(
    { _id: job._id, status: 'finalizing_success' },
    {
      $set: { status: 'completed', usage, finishedAt: new Date(), expiresAt: jobExpiration() },
    }
  );
  if (result.matchedCount !== 1) throw new Error('Impossible de finaliser la génération IA.');
}

async function finalizeFailedJob(job) {
  await settleAiQuestions(jobReservation(job), 0);
  const result = await AiGenerationJob.updateOne(
    { _id: job._id, status: 'finalizing_failure' },
    { $set: { status: 'failed', finishedAt: new Date(), expiresAt: jobExpiration() } }
  );
  if (result.matchedCount !== 1) throw new Error('Impossible de finaliser l’échec de la génération IA.');
}

async function processClaim(claim) {
  switch (claim.job.status) {
    case 'reserving':
      await reserveJobQuota(claim.job);
      break;
    case 'processing':
      await generateJobDraft(claim.job);
      break;
    case 'finalizing_success':
      await finalizeSuccessfulJob(claim.job);
      break;
    case 'finalizing_failure':
      await finalizeFailedJob(claim.job);
      break;
    default:
      throw new Error(`État de tâche IA inattendu : ${claim.job.status}`);
  }
}

async function drainQueue() {
  let activeClaim;
  try {
    do {
      workerRequested = false;
      while (true) {
        activeClaim = await claimJob();
        if (!activeClaim) break;
        await processClaim(activeClaim);
        activeClaim = null;
      }
    } while (workerRequested);
  } catch (error) {
    console.error('Erreur du worker de génération IA :', error?.message);
    if (activeClaim) {
      try {
        await AiGenerationJob.updateOne(
          { _id: activeClaim.job._id, status: activeClaim.job.status },
          { $set: { status: activeClaim.retryStatus } }
        );
      } catch (recoveryError) {
        console.error('Impossible de remettre la tâche IA en file :', recoveryError?.message);
      }
    }
    const retry = setTimeout(wakeAiGenerationWorker, RETRY_DELAY_MS);
    retry.unref();
  } finally {
    workerRunning = false;
    if (workerRequested) wakeAiGenerationWorker();
  }
}

export function wakeAiGenerationWorker() {
  workerRequested = true;
  if (workerRunning) return;
  workerRunning = true;
  setImmediate(() => void drainQueue());
}

export async function startAiGenerationWorker() {
  await AiGenerationJob.updateMany(
    { status: 'processing' },
    { $set: { status: 'queued' } }
  );
  await AiGenerationJob.updateMany(
    { status: 'reserving' },
    { $set: { status: 'preparing' } }
  );
  await AiGenerationJob.updateMany(
    { status: 'finalizing_success' },
    { $set: { status: 'settling_success' } }
  );
  await AiGenerationJob.updateMany(
    { status: 'finalizing_failure' },
    { $set: { status: 'settling_failure' } }
  );
  wakeAiGenerationWorker();
}
