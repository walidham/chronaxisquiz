import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { Subscription } from '../models/Subscription.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { addOneCalendarMonth, getFreePeriod, PLANS } from './billingRules.js';

export async function ensureSubscription(userId, now = new Date()) {
  const freePeriod = getFreePeriod(now);
  try {
    await Subscription.updateOne(
      { user: userId },
      {
        $setOnInsert: {
          user: userId,
          plan: 'free',
          status: 'active',
          periodKey: freePeriod.key,
          periodStart: freePeriod.periodStart,
          periodEnd: freePeriod.periodEnd,
          usedQuestions: 0,
          aiReservations: [],
          updateSource: 'system',
        },
      },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  let subscription = await Subscription.findOne({ user: userId });
  if (!subscription) throw new Error('Impossible de créer le forfait de cet enseignant.');

  if (subscription.plan !== 'free' && subscription.periodEnd <= now) {
    await Subscription.updateOne(
      { _id: subscription._id, plan: subscription.plan, periodEnd: { $lte: now } },
      {
        $set: {
          plan: 'free',
          status: 'active',
          periodKey: freePeriod.key,
          periodStart: freePeriod.periodStart,
          periodEnd: freePeriod.periodEnd,
          usedQuestions: 0,
          aiReservations: [],
          updateSource: 'system',
        },
      }
    );
  } else if (subscription.plan === 'free' && subscription.periodKey !== freePeriod.key) {
    await Subscription.updateOne(
      { _id: subscription._id, plan: 'free', periodKey: { $ne: freePeriod.key } },
      {
        $set: {
          status: 'active',
          periodKey: freePeriod.key,
          periodStart: freePeriod.periodStart,
          periodEnd: freePeriod.periodEnd,
          usedQuestions: 0,
          aiReservations: [],
          updateSource: 'system',
        },
      }
    );
  }

  subscription = await Subscription.findOne({ user: userId });
  if (!subscription) throw new Error('Impossible de charger le forfait de cet enseignant.');
  return subscription;
}

export function toSubscriptionSummary(subscription) {
  const plan = PLANS[subscription.plan];
  return {
    plan: subscription.plan,
    planName: plan.name,
    status: subscription.status,
    monthlyQuestionLimit: plan.monthlyQuestionLimit,
    usedQuestions: subscription.usedQuestions,
    remainingQuestions: Math.max(0, plan.monthlyQuestionLimit - subscription.usedQuestions),
    amountTnd: plan.amountMillimes / 1000,
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
  };
}

export async function getSubscriptionSummary(userId, now = new Date()) {
  return toSubscriptionSummary(await ensureSubscription(userId, now));
}

export async function reserveAiQuestions(userId, count, reservationId = new mongoose.Types.ObjectId().toString()) {
  const subscription = await ensureSubscription(userId);
  const limit = PLANS[subscription.plan].monthlyQuestionLimit;

  const existingReservation = subscription.aiReservations.find((reservation) => reservation.reservationId === reservationId);
  if (existingReservation) {
    if (existingReservation.status !== 'reserved') {
      throw new Error('Cette réservation de questions IA a déjà été finalisée.');
    }
    return {
      subscriptionId: subscription._id,
      periodKey: subscription.periodKey,
      reservedCount: existingReservation.reservedCount,
      reservationId,
    };
  }

  const reserved = await Subscription.findOneAndUpdate(
    {
      _id: subscription._id,
      periodKey: subscription.periodKey,
      'aiReservations.reservationId': { $ne: reservationId },
      $expr: { $lte: [{ $add: ['$usedQuestions', count] }, limit] },
    },
    {
      $inc: { usedQuestions: count },
      $push: { aiReservations: { reservationId, reservedCount: count, status: 'reserved' } },
    },
    { returnDocument: 'after' }
  );

  if (!reserved) {
    const currentSubscription = await Subscription.findById(subscription._id);
    const concurrentReservation = currentSubscription?.aiReservations.find((reservation) => reservation.reservationId === reservationId);
    if (concurrentReservation?.status === 'reserved') {
      return {
        subscriptionId: currentSubscription._id,
        periodKey: currentSubscription.periodKey,
        reservedCount: concurrentReservation.reservedCount,
        reservationId,
      };
    }

    const current = await ensureSubscription(userId);
    const summary = toSubscriptionSummary(current);
    throw new HttpError(402, 'Votre quota mensuel de questions IA est insuffisant.', {
      code: 'AI_QUOTA_EXCEEDED',
      plan: summary.plan,
      usedQuestions: summary.usedQuestions,
      monthlyQuestionLimit: summary.monthlyQuestionLimit,
      remainingQuestions: summary.remainingQuestions,
      periodEnd: summary.periodEnd,
    });
  }

  return {
    subscriptionId: reserved._id,
    periodKey: reserved.periodKey,
    reservedCount: count,
    reservationId,
  };
}

export async function settleAiQuestions(reservation, generatedCount) {
  if (!Number.isInteger(generatedCount) || generatedCount < 0 || generatedCount > reservation.reservedCount) {
    throw new Error('Le nombre de questions générées ne correspond pas à la réservation.');
  }

  const result = await Subscription.updateOne(
    {
      _id: reservation.subscriptionId,
      periodKey: reservation.periodKey,
      aiReservations: {
        $elemMatch: {
          reservationId: reservation.reservationId,
          reservedCount: reservation.reservedCount,
          status: 'reserved',
        },
      },
    },
    {
      $inc: { usedQuestions: generatedCount - reservation.reservedCount },
      $set: {
        'aiReservations.$.status': 'settled',
        'aiReservations.$.generatedCount': generatedCount,
        'aiReservations.$.settledAt': new Date(),
      },
    }
  );
  if (result.matchedCount === 1) return;

  const subscription = await Subscription.findById(reservation.subscriptionId).select('periodKey aiReservations');
  const existingReservation = subscription?.aiReservations.find(
    (item) => item.reservationId === reservation.reservationId
  );
  if (!existingReservation) return;
  if (existingReservation.status === 'settled' && existingReservation.generatedCount === generatedCount) return;
  throw new Error('La réservation du quota IA n’a pas pu être finalisée.');
}

export async function activatePaidSubscription(payment) {
  const now = new Date();
  const subscription = await ensureSubscription(payment.user, now);
  if (subscription.lastPayment?.toString() === payment._id.toString()) return subscription;

  if (subscription.lastPayment) {
    const previousPayment = await Payment.findById(subscription.lastPayment).select('createdAt');
    if (previousPayment && previousPayment.createdAt >= payment.createdAt) return subscription;
  }

  const periodEnd = addOneCalendarMonth(now);
  const updated = await Subscription.findOneAndUpdate(
    {
      _id: subscription._id,
      lastPayment: subscription.lastPayment,
      periodKey: subscription.periodKey,
      plan: subscription.plan,
      updateSource: subscription.updateSource,
    },
    {
      $set: {
        plan: payment.plan,
        status: 'active',
        periodKey: `paid-${payment._id}`,
        periodStart: now,
        periodEnd,
        usedQuestions: 0,
        aiReservations: [],
        lastPayment: payment._id,
        lastUpdatedBy: null,
        updateSource: 'konnect',
      },
    },
    { returnDocument: 'after' }
  );
  if (updated) return updated;

  const latest = await Subscription.findById(subscription._id);
  if (latest?.lastPayment?.toString() === payment._id.toString()) return latest;
  if (latest?.lastPayment) {
    const previousPayment = await Payment.findById(latest.lastPayment).select('createdAt');
    if (previousPayment && previousPayment.createdAt >= payment.createdAt) return latest;
  }
  throw new HttpError(409, 'Le forfait a changé pendant la confirmation du paiement.');
}

export async function assignPlanByAdmin(userId, planId, adminId) {
  if (!PLANS[planId]) throw new HttpError(400, 'Forfait invalide.');
  const teacher = await User.findOne({ _id: userId, role: 'teacher' }).select('_id');
  if (!teacher) throw new HttpError(404, 'Enseignant introuvable.');

  const now = new Date();
  const subscription = await ensureSubscription(userId, now);
  const period = planId === 'free'
    ? getFreePeriod(now)
    : { key: `admin-${now.toISOString()}`, periodStart: now, periodEnd: addOneCalendarMonth(now) };
  const updated = await Subscription.findOneAndUpdate(
    { _id: subscription._id },
    {
      $set: {
        plan: planId,
        status: 'active',
        periodKey: period.key,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        usedQuestions: 0,
        aiReservations: [],
        lastUpdatedBy: adminId,
        updateSource: 'admin',
      },
    },
    { returnDocument: 'after' }
  );
  if (!updated) throw new Error('Le forfait de l’enseignant n’a pas pu être modifié.');
  return updated;
}

export async function listTeacherBilling() {
  const teachers = await User.find({ role: 'teacher' })
    .select('name email createdAt')
    .sort({ createdAt: -1 })
    .limit(100);
  const subscriptions = await Promise.all(teachers.map((teacher) => ensureSubscription(teacher._id)));
  const subscriptionByUser = new Map(subscriptions.map((subscription) => [subscription.user.toString(), subscription]));
  const latestPayments = teachers.length
    ? await Payment.aggregate([
        { $match: { user: { $in: teachers.map((teacher) => teacher._id) } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$user',
            plan: { $first: '$plan' },
            status: { $first: '$status' },
            amountMillimes: { $first: '$amountMillimes' },
            createdAt: { $first: '$createdAt' },
          },
        },
      ])
    : [];
  const paymentByUser = new Map(latestPayments.map((payment) => [payment._id.toString(), payment]));

  return teachers.map((teacher) => ({
    id: teacher.id,
    name: teacher.name,
    email: teacher.email,
    createdAt: teacher.createdAt,
    subscription: toSubscriptionSummary(subscriptionByUser.get(teacher.id)),
    latestPayment: paymentByUser.has(teacher.id)
      ? {
          plan: paymentByUser.get(teacher.id).plan,
          status: paymentByUser.get(teacher.id).status,
          amountTnd: paymentByUser.get(teacher.id).amountMillimes / 1000,
          createdAt: paymentByUser.get(teacher.id).createdAt,
        }
      : null,
  }));
}

export async function getPaymentForUser(paymentId, userId) {
  const payment = await Payment.findOne({ _id: paymentId, user: userId }).select('+providerPaymentRef +payUrl');
  if (!payment) throw new HttpError(404, 'Paiement introuvable.');
  return payment;
}
