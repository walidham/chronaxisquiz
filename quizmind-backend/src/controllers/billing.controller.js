import { Payment } from '../models/Payment.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { isConfirmedKonnectPayment, PLANS } from '../services/billingRules.js';
import {
  activatePaidSubscription,
  ensureSubscription,
  getPaymentForUser,
  getSubscriptionSummary,
} from '../services/subscriptionService.js';

function requirePaymentConfiguration() {
  if (!env.konnectApiKey || !env.konnectWalletId || !env.publicApiUrl || !env.publicAppUrl) {
    throw new HttpError(503, 'Le paiement en ligne n’est pas encore configuré.');
  }
  let apiUrl;
  let apiOrigin;
  let appOrigin;
  try {
    apiUrl = new URL(env.konnectApiBaseUrl);
    apiOrigin = new URL(env.publicApiUrl);
    appOrigin = new URL(env.publicAppUrl);
  } catch {
    throw new HttpError(503, 'La configuration sécurisée de Konnect ou des URL publiques est invalide.');
  }
  if (
    apiUrl.protocol !== 'https:' ||
    (env.nodeEnv === 'production' && (apiOrigin.protocol !== 'https:' || appOrigin.protocol !== 'https:'))
  ) {
    throw new HttpError(503, 'La configuration sécurisée de Konnect ou des URL publiques est invalide.');
  }
}

function paymentReturnUrl(paymentId, result) {
  const url = new URL('/billing', env.publicAppUrl);
  url.searchParams.set('payment', paymentId.toString());
  if (result) url.searchParams.set('result', result);
  return url.toString();
}

async function requestKonnect(path, options = {}) {
  requirePaymentConfiguration();
  let response;
  try {
    response = await fetch(`${env.konnectApiBaseUrl.replace(/\/+$/, '')}${path}`, {
      ...options,
      headers: {
        'x-api-key': env.konnectApiKey,
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    console.error('Échec de connexion à Konnect :', error?.message);
    throw new HttpError(502, 'Le service de paiement est momentanément indisponible.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    console.error('Réponse Konnect en erreur :', response.status);
    throw new HttpError(502, 'Konnect n’a pas pu traiter la demande de paiement.');
  }
  return data;
}

function getPaymentDetailsUrl(paymentRef) {
  return `/payments/${encodeURIComponent(paymentRef)}`;
}

async function applyConfirmedPayment(payment) {
  if (payment.entitlementAppliedAt) return payment;
  await activatePaidSubscription(payment);
  await Payment.updateOne(
    { _id: payment._id, entitlementAppliedAt: null },
    { $set: { entitlementAppliedAt: new Date() }, $unset: { activeCheckoutUser: 1 } }
  );
  return Payment.findById(payment._id);
}

async function verifyPayment(payment) {
  if (!payment.providerPaymentRef) {
    throw new HttpError(409, 'La référence Konnect de ce paiement est manquante.');
  }

  const response = await requestKonnect(getPaymentDetailsUrl(payment.providerPaymentRef));
  const providerPayment = response?.payment;
  if (!providerPayment) throw new HttpError(502, 'Konnect a retourné une réponse de paiement invalide.');

  if (providerPayment.status !== 'completed') {
    if (payment.status === 'pending' && payment.expiresAt <= new Date()) {
      await Payment.updateOne(
        { _id: payment._id, status: 'pending' },
        { $set: { status: 'expired' }, $unset: { activeCheckoutUser: 1 } }
      );
      return Payment.findById(payment._id);
    }
    return payment;
  }

  if (
    !isConfirmedKonnectPayment(providerPayment, {
      paymentRef: payment.providerPaymentRef,
      orderId: payment._id.toString(),
      amountMillimes: payment.amountMillimes,
    }) ||
    (payment.status !== 'pending' && payment.status !== 'paid' && payment.status !== 'review')
  ) {
    await Payment.updateOne(
      { _id: payment._id, status: { $in: ['pending', 'paid', 'review', 'expired', 'failed'] } },
      { $set: { status: 'review', verifiedAt: new Date() }, $unset: { activeCheckoutUser: 1 } }
    );
    console.error(`Paiement Konnect à vérifier manuellement : ${payment._id}`);
    return Payment.findById(payment._id);
  }

  await Payment.updateOne(
    { _id: payment._id, status: { $in: ['pending', 'paid', 'review'] } },
    {
      $set: { status: 'paid', verifiedAt: payment.verifiedAt || new Date() },
    }
  );
  const paidPayment = await Payment.findById(payment._id);
  return applyConfirmedPayment(paidPayment);
}

async function beginKonnectCheckout(payment, user) {
  const publicApiUrl = new URL(env.publicApiUrl);
  const body = {
    receiverWalletId: env.konnectWalletId,
    token: 'TND',
    amount: payment.amountMillimes,
    type: 'immediate',
    description: `ChronaxisQuiz - ${PLANS[payment.plan].name} mensuel`,
    acceptedPaymentMethods: ['bank_card', 'e-DINAR'],
    lifespan: 15,
    checkoutForm: true,
    addPaymentFeesToAmount: false,
    email: user.email,
    orderId: payment._id.toString(),
    webhook: new URL('/api/billing/konnect/webhook', publicApiUrl).toString(),
    silentWebhook: true,
    successUrl: paymentReturnUrl(payment._id, 'success'),
    failUrl: paymentReturnUrl(payment._id, 'failed'),
  };

  const data = await requestKonnect('/payments/init-payment', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (typeof data?.paymentRef !== 'string' || typeof data?.payUrl !== 'string') {
    throw new HttpError(502, 'Konnect n’a pas retourné de lien de paiement valide.');
  }

  const payUrl = new URL(data.payUrl);
  if (
    payUrl.protocol !== 'https:' ||
    (payUrl.hostname !== 'konnect.network' && !payUrl.hostname.endsWith('.konnect.network'))
  ) {
    throw new HttpError(502, 'Konnect a retourné une URL de paiement invalide.');
  }
  return { paymentRef: data.paymentRef, payUrl: payUrl.toString() };
}

export async function getMyBilling(req, res) {
  res.json({ subscription: await getSubscriptionSummary(req.user.id) });
}

export async function startCheckout(req, res) {
  const { plan } = req.body;
  await ensureSubscription(req.user.id);

  await Payment.updateMany(
    { user: req.user.id, status: 'pending', expiresAt: { $lte: new Date() } },
    { $set: { status: 'expired' }, $unset: { activeCheckoutUser: 1 } }
  );
  const existing = await Payment.findOne({
    user: req.user.id,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  }).select('+payUrl');
  if (existing) {
    if (existing.plan !== plan || !existing.payUrl) {
      throw new HttpError(409, 'Un paiement est déjà en cours. Terminez-le ou attendez son expiration.');
    }
    return res.json({ paymentId: existing.id, payUrl: existing.payUrl });
  }

  const planInfo = PLANS[plan];
  const now = new Date();
  let payment;
  try {
    payment = await Payment.create({
      user: req.user.id,
      plan,
      amountMillimes: planInfo.amountMillimes,
      currency: 'TND',
      status: 'pending',
      activeCheckoutUser: req.user.id,
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const pending = await Payment.findOne({
      user: req.user.id,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).select('+payUrl');
    if (pending?.plan === plan && pending.payUrl) {
      return res.json({ paymentId: pending.id, payUrl: pending.payUrl });
    }
    throw new HttpError(409, 'Un paiement est déjà en cours.');
  }

  try {
    const checkout = await beginKonnectCheckout(payment, req.user);
    payment.providerPaymentRef = checkout.paymentRef;
    payment.payUrl = checkout.payUrl;
    await payment.save();
  } catch (error) {
    await Payment.updateOne(
      { _id: payment._id, status: 'pending' },
      { $set: { status: 'failed' }, $unset: { activeCheckoutUser: 1 } }
    );
    throw error;
  }

  res.status(201).json({ paymentId: payment.id, payUrl: payment.payUrl });
}

export async function getPaymentStatus(req, res) {
  let payment = await getPaymentForUser(req.params.id, req.user.id);
  if (
    payment.status === 'pending' ||
    payment.status === 'review' ||
    (payment.status === 'paid' && !payment.entitlementAppliedAt)
  ) {
    payment = await verifyPayment(payment);
  }

  res.json({
    payment: {
      id: payment.id,
      plan: payment.plan,
      status: payment.status,
      amountTnd: payment.amountMillimes / 1000,
      currency: payment.currency,
      createdAt: payment.createdAt,
      expiresAt: payment.expiresAt,
    },
    subscription: await getSubscriptionSummary(req.user.id),
  });
}

export async function konnectWebhook(req, res) {
  const paymentRef = req.query.payment_ref;
  if (typeof paymentRef !== 'string' || paymentRef.length < 8 || paymentRef.length > 128) {
    throw new HttpError(400, 'Référence de paiement Konnect manquante ou invalide.');
  }
  const payment = await Payment.findOne({ providerPaymentRef: paymentRef }).select('+providerPaymentRef');
  if (!payment) throw new HttpError(404, 'Paiement Konnect introuvable.');
  const updated = await verifyPayment(payment);
  res.json({ received: true, status: updated.status });
}
