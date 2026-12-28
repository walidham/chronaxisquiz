const BASE = import.meta.env.VITE_API_URL || '';

export const getToken = () => localStorage.getItem('qm_token');
export const setToken = (t) => (t ? localStorage.setItem('qm_token', t) : localStorage.removeItem('qm_token'));
export const apiBase = BASE;

async function request(path, { method = 'GET', body, raw = false, formData = false, examToken, cache } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (examToken) headers['X-Exam-Attempt-Token'] = examToken;
  if (body !== undefined && !formData) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : formData ? body : JSON.stringify(body),
      cache,
    });
  } catch {
    throw new Error('Impossible de joindre le serveur. Vérifiez que le backend est démarré.');
  }

  if (res.status === 401 && token) {
    setToken(null);
    window.dispatchEvent(new Event('qm:logout'));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.message || `Erreur ${res.status}`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

/** Message lisible à partir d'une erreur API (détails de validation inclus). */
export function errorMessage(err) {
  if (err?.details?.length) {
    return err.details.map((d) => (d.path ? `${d.path} : ${d.message}` : d.message)).join(' · ');
  }
  return err?.message || 'Une erreur est survenue';
}

export const api = {
  auth: {
    register: (b) => request('/api/auth/register', { method: 'POST', body: b }),
    login: (b) => request('/api/auth/login', { method: 'POST', body: b }),
    me: () => request('/api/auth/me'),
  },
  quizzes: {
    list: () => request('/api/quizzes'),
    listPublic: () => request('/api/quizzes/public'),
    discover: (filters = {}) => {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      return request(`/api/quizzes/discover${params.size ? `?${params}` : ''}`);
    },
    getPublic: (id) => request(`/api/quizzes/discover/${id}`),
    submitPublicAttempt: (id, answers) => request(`/api/quizzes/discover/${id}/submit`, { method: 'POST', body: { answers } }),
    get: (id) => request(`/api/quizzes/${id}`),
    create: (b) => request('/api/quizzes', { method: 'POST', body: b }),
    importPdf(file) {
      const body = new FormData();
      body.append('file', file);
      return request('/api/quizzes/import-pdf', { method: 'POST', body, formData: true });
    },
    update: (id, b) => request(`/api/quizzes/${id}`, { method: 'PUT', body: b }),
    remove: (id) => request(`/api/quizzes/${id}`, { method: 'DELETE' }),
    duplicate: (id) => request(`/api/quizzes/${id}/duplicate`, { method: 'POST' }),
  },
  exams: {
    getPublicInfo: (quizId) => request(`/api/exams/quizzes/${quizId}`),
    createAttempt: (quizId, body) => request(`/api/exams/quizzes/${quizId}/attempts`, { method: 'POST', body }),
    getAttempt: (id, examToken, questionIndex) => {
      const params = questionIndex === undefined ? '' : `?questionIndex=${questionIndex}`;
      return request(`/api/exams/attempts/${id}${params}`, { examToken });
    },
    saveAnswer: (id, examToken, questionIndex, selectedIndices) =>
      request(`/api/exams/attempts/${id}/answers`, { method: 'PUT', examToken, body: { questionIndex, selectedIndices } }),
    submit: (id, examToken) => request(`/api/exams/attempts/${id}/submit`, { method: 'POST', examToken }),
    teacherAttempts: () => request('/api/exams/teacher/attempts'),
    approve: (id) => request(`/api/exams/teacher/attempts/${id}/approve`, { method: 'POST' }),
    reject: (id) => request(`/api/exams/teacher/attempts/${id}/reject`, { method: 'POST' }),
  },
  ai: {
    generate: (b) => request('/api/ai/generate-quiz', { method: 'POST', body: b }),
    generation: (id) => request(`/api/ai/generate-quiz/${encodeURIComponent(id)}`, { cache: 'no-store' }),
    regenerate: (b) => request('/api/ai/regenerate-question', { method: 'POST', body: b }),
  },
  billing: {
    me: () => request('/api/billing/me'),
    checkout: (plan) => request('/api/billing/checkout', { method: 'POST', body: { plan } }),
    payment: (id) => request(`/api/billing/payments/${id}`),
  },
  admin: {
    teachers: () => request('/api/admin/teachers'),
    updateTeacherPlan: (id, plan) => request(`/api/admin/teachers/${id}/plan`, { method: 'PATCH', body: { plan } }),
  },
  sessions: {
    create: (quizId) => request('/api/sessions', { method: 'POST', body: { quizId } }),
    list: () => request('/api/sessions'),
    pinInfo: (pin) => request(`/api/sessions/pin/${encodeURIComponent(pin)}`),
    results: (id) => request(`/api/sessions/${id}/results`),
    async downloadCsv(id, pin) {
      const res = await request(`/api/sessions/${id}/export.csv`, { raw: true });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `resultats-${pin}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
  },
};
