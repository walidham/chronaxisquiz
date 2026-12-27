import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, CreditCard, RefreshCw, Sparkles } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import Spinner from '../components/Spinner.jsx';

const plans = [
  { id: 'free', name: 'Gratuit', questions: 20, price: 0 },
  { id: 'pro', name: 'Pro', questions: 200, price: 5 },
  { id: 'pro_max', name: 'Pro Max', questions: 500, price: 10 },
];

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('fr-FR') : '—';
}

export default function Billing() {
  const toast = useToast();
  const location = useLocation();
  const paymentId = new URLSearchParams(location.search).get('payment');
  const [subscription, setSubscription] = useState(null);
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState(null);

  const loadBilling = useCallback(async () => {
    const data = await api.billing.me();
    setSubscription(data.subscription);
    if (paymentId) {
      const status = await api.billing.payment(paymentId);
      setPayment(status.payment);
      setSubscription(status.subscription);
    }
  }, [paymentId]);

  useEffect(() => {
    loadBilling()
      .then(() => setLoadError(false))
      .catch((err) => {
        setLoadError(true);
        toast.error(errorMessage(err));
      })
      .finally(() => setLoading(false));
  }, [loadBilling, toast]);

  async function refreshPayment() {
    setRefreshing(true);
    try {
      await loadBilling();
      setLoadError(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function checkout(plan) {
    if (
      activePaidPlan &&
      !window.confirm('Le paiement remplacera immédiatement votre forfait actuel et votre quota restant sera perdu. Continuer ?')
    ) {
      return;
    }
    setCheckoutPlan(plan);
    try {
      const result = await api.billing.checkout(plan);
      window.location.assign(result.payUrl);
    } catch (err) {
      toast.error(errorMessage(err));
      setCheckoutPlan(null);
    }
  }

  if (loading) return <Spinner />;

  if (!subscription) {
    return (
      <div className="container page">
        <section className="card center">
          <h1>Mon forfait</h1>
          <p className="muted">{loadError ? 'Impossible de charger votre forfait.' : 'Aucune information de forfait disponible.'}</p>
          <button className="btn btn-outline" onClick={refreshPayment} disabled={refreshing}>
            <RefreshCw size={15} /> Réessayer
          </button>
        </section>
      </div>
    );
  }

  const activePaidPlan = subscription?.plan !== 'free' && subscription?.status === 'active';

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Mon forfait</h1>
          <p className="muted">Les crédits correspondent aux questions IA générées, pas aux tokens du modèle.</p>
        </div>
      </div>

      {subscription && (
        <section className="card billing-usage" aria-label="Utilisation actuelle">
          <div>
            <span className="badge badge-ai">{subscription.planName}</span>
            <h2>{subscription.remainingQuestions} questions restantes</h2>
            <p className="muted">
              {subscription.usedQuestions} utilisées sur {subscription.monthlyQuestionLimit} · période jusqu’au {formatDate(subscription.periodEnd)}
            </p>
          </div>
          <Sparkles size={28} aria-hidden="true" />
        </section>
      )}

      {payment && (
        <section className={`card billing-payment billing-payment-${payment.status}`} aria-live="polite">
          <div>
            <strong>
              {payment.status === 'paid'
                ? 'Paiement confirmé'
                : payment.status === 'review'
                  ? 'Paiement en vérification'
                  : payment.status === 'expired' || payment.status === 'failed'
                    ? 'Paiement non terminé'
                    : 'Paiement en attente'}
            </strong>
            <p className="muted">
              {payment.status === 'paid'
                ? 'Votre forfait est activé.'
                : payment.status === 'review'
                  ? 'Le paiement nécessite une vérification par l’administration. Contactez le support si le statut ne change pas.'
                  : `Montant : ${payment.amountTnd} TND · vous pouvez actualiser le statut après le paiement.`}
            </p>
          </div>
          {payment.status === 'pending' && (
            <button className="btn btn-outline btn-sm" onClick={refreshPayment} disabled={refreshing}>
              <RefreshCw size={15} /> Actualiser
            </button>
          )}
        </section>
      )}

      <div className="billing-plan-grid">
        {plans.map((plan) => {
          const current = subscription?.plan === plan.id;
            const canBuy = plan.id !== 'free';
          return (
            <section className={`card billing-plan ${current ? 'billing-plan-current' : ''}`} key={plan.id}>
              <div>
                {current && <span className="badge badge-ai">Forfait actuel</span>}
                <h2>{plan.name}</h2>
                <p className="billing-price">
                  {plan.price === 0 ? 'Gratuit' : `${plan.price} TND`}
                  {plan.price > 0 && <span className="muted small"> / mois</span>}
                </p>
                <p>{plan.questions} questions IA par mois</p>
              </div>
              {canBuy ? (
                <button className="btn btn-primary btn-block" onClick={() => checkout(plan.id)} disabled={checkoutPlan !== null}>
                  <CreditCard size={16} />
                  {checkoutPlan === plan.id
                    ? 'Préparation du paiement…'
                    : activePaidPlan
                      ? current ? 'Renouveler maintenant' : 'Changer de forfait'
                      : 'Payer avec Konnect'}
                </button>
              ) : (
                <div className="muted small">
                  {current ? <><CheckCircle2 size={15} /> Forfait actif</> : activePaidPlan ? 'Le renouvellement manuel sera disponible à l’échéance.' : 'Forfait de base'}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <p className="muted small billing-note">
        Renouvellement manuel mensuel. Acheter ou changer un forfait avant l’échéance démarre immédiatement une nouvelle période et remplace le quota restant. Le paiement est traité par Konnect ; ChronaxisQuiz ne stocke aucune donnée de carte.
      </p>
    </div>
  );
}
