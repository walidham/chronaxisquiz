import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import Spinner from '../components/Spinner.jsx';

const planOptions = [
  { id: 'free', label: 'Gratuit' },
  { id: 'pro', label: 'Pro' },
  { id: 'pro_max', label: 'Pro Max' },
];

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('fr-FR') : '—';
}

export default function AdminBilling() {
  const toast = useToast();
  const [teachers, setTeachers] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedPlans, setSelectedPlans] = useState({});
  const [savingId, setSavingId] = useState(null);

  const load = useCallback(async () => {
    const result = await api.admin.teachers();
    setTeachers(result.teachers);
    setSelectedPlans(Object.fromEntries(result.teachers.map((teacher) => [teacher.id, teacher.subscription.plan])));
    setLoadError(false);
  }, []);

  useEffect(() => {
    load().catch((err) => {
      setLoadError(true);
      setTeachers([]);
      toast.error(errorMessage(err));
    });
  }, [load, toast]);

  async function savePlan(teacher) {
    setSavingId(teacher.id);
    try {
      const result = await api.admin.updateTeacherPlan(teacher.id, selectedPlans[teacher.id]);
      setTeachers((current) => current.map((item) => item.id === teacher.id ? { ...item, subscription: result.subscription } : item));
      toast.success(`Forfait mis à jour pour ${teacher.name}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingId(null);
    }
  }

  if (!teachers) return <Spinner />;

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Administration des enseignants</h1>
          <p className="muted">Comptes, forfaits et quotas IA. Une modification manuelle démarre une nouvelle période et remet le quota à zéro.</p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => load().catch((err) => {
          setLoadError(true);
          setTeachers([]);
          toast.error(errorMessage(err));
        })}>
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {teachers.length === 0 ? (
        <section className="card center muted">{loadError ? 'Impossible de charger les comptes. Réessayez.' : 'Aucun compte enseignant.'}</section>
      ) : (
        <section className="card table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Enseignant</th>
                  <th>Forfait</th>
                  <th>Questions utilisées</th>
                  <th>Échéance</th>
                  <th>Dernier paiement</th>
                  <th>Modifier le forfait</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((teacher) => (
                  <tr key={teacher.id}>
                    <td>
                      <strong>{teacher.name}</strong>
                      <div className="muted small">{teacher.email}</div>
                    </td>
                    <td>{teacher.subscription.planName}</td>
                    <td>{teacher.subscription.usedQuestions} / {teacher.subscription.monthlyQuestionLimit}</td>
                    <td>{formatDate(teacher.subscription.periodEnd)}</td>
                    <td>
                      {teacher.latestPayment
                        ? <>{teacher.latestPayment.amountTnd} TND · {teacher.latestPayment.status}<div className="muted small">{formatDate(teacher.latestPayment.createdAt)}</div></>
                        : 'Aucun'}
                    </td>
                    <td>
                      <div className="row tight">
                        <select
                          className="input admin-plan-select"
                          aria-label={`Forfait de ${teacher.name}`}
                          value={selectedPlans[teacher.id] || teacher.subscription.plan}
                          onChange={(event) => setSelectedPlans((plans) => ({ ...plans, [teacher.id]: event.target.value }))}
                        >
                          {planOptions.map((plan) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
                        </select>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => savePlan(teacher)}
                          disabled={savingId !== null || selectedPlans[teacher.id] === teacher.subscription.plan}
                        >
                          <Check size={15} /> {savingId === teacher.id ? 'Enregistrement…' : 'Appliquer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
