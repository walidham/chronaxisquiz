import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addOneCalendarMonth, getFreePeriod, isConfirmedKonnectPayment, PLANS } from '../src/services/billingRules.js';
import { toSubscriptionSummary } from '../src/services/subscriptionService.js';
import { adminPlanSchema, checkoutSchema } from '../src/validators/schemas.js';

test('les forfaits exposent les quotas et montants confirmés en TND', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(PLANS).map(([id, plan]) => [id, [plan.monthlyQuestionLimit, plan.amountMillimes]])),
    { free: [20, 0], pro: [200, 5000], pro_max: [500, 10000] }
  );
});

test('le quota gratuit suit le mois civil UTC', () => {
  const period = getFreePeriod(new Date('2026-12-27T12:00:00.000Z'));
  assert.equal(period.key, 'free-2026-12');
  assert.equal(period.periodStart.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(period.periodEnd.toISOString(), '2027-01-01T00:00:00.000Z');
});

test('une période payante ajoute un mois sans déborder la fin du mois', () => {
  assert.equal(addOneCalendarMonth(new Date('2027-01-31T12:30:00.000Z')).toISOString(), '2027-02-28T12:30:00.000Z');
});

test('le résumé d’abonnement calcule le solde de questions restant', () => {
  const summary = toSubscriptionSummary({
    plan: 'pro',
    status: 'active',
    usedQuestions: 199,
    periodStart: new Date('2026-12-01T00:00:00.000Z'),
    periodEnd: new Date('2027-01-01T00:00:00.000Z'),
  });
  assert.equal(summary.remainingQuestions, 1);
  assert.equal(summary.monthlyQuestionLimit, 200);
  assert.equal(summary.amountTnd, 5);
});

test('un paiement Konnect n’est confirmé qu’avec statut, référence, commande, montant et devise exacts', () => {
  const payment = {
    id: 'provider-ref',
    orderId: 'local-order',
    status: 'completed',
    token: 'TND',
    amount: 5000,
    reachedAmount: 5000,
  };
  const expected = { paymentRef: 'provider-ref', orderId: 'local-order', amountMillimes: 5000 };
  assert.equal(isConfirmedKonnectPayment(payment, expected), true);
  assert.equal(isConfirmedKonnectPayment({ ...payment, orderId: 'other-order' }, expected), false);
  assert.equal(isConfirmedKonnectPayment({ ...payment, reachedAmount: 4999 }, expected), false);
  assert.equal(isConfirmedKonnectPayment({ ...payment, token: 'EUR' }, expected), false);
  assert.equal(isConfirmedKonnectPayment({ ...payment, status: 'pending' }, expected), false);
});

test('les endpoints de facturation acceptent uniquement les forfaits payants au checkout', () => {
  assert.equal(checkoutSchema.safeParse({ plan: 'pro' }).success, true);
  assert.equal(checkoutSchema.safeParse({ plan: 'free' }).success, false);
  assert.equal(checkoutSchema.safeParse({ plan: 'enterprise' }).success, false);
  assert.equal(adminPlanSchema.safeParse({ plan: 'free' }).success, true);
  assert.equal(adminPlanSchema.safeParse({ plan: 'pro_max' }).success, true);
});
