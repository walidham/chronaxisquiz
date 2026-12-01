import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Sparkles, Trash2, Copy, ChevronUp, ChevronDown, RefreshCw, Check, AlertTriangle } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Shape } from '../components/AnswerTile.jsx';
import AiGenerateModal from '../components/AiGenerateModal.jsx';
import Spinner from '../components/Spinner.jsx';

const DURATIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const COLORS = ['red', 'blue', 'yellow', 'green'];

const newKey = () => crypto.randomUUID();
const emptyQuestion = () => ({ _key: newKey(), text: '', choices: ['', '', '', ''], correctIndex: 0, duration: 20, explanation: '' });
const withKey = (q) => ({ ...q, _key: newKey() });

function questionIssue(q) {
  if (q.text.trim().length < 5) return 'Énoncé trop court (5 caractères minimum)';
  const choices = q.choices.map((c) => c.trim());
  if (choices.some((c) => !c)) return 'Les 4 réponses doivent être remplies';
  if (new Set(choices.map((c) => c.toLowerCase())).size < 4) return 'Les 4 réponses doivent être différentes';
  return null;
}

export default function QuizEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState({ title: '', description: '', language: 'fr', difficulty: 'moyen', isPublic: false, source: 'manual' });
  const [questions, setQuestions] = useState([emptyQuestion()]);
  const [selected, setSelected] = useState(0);
  const [aiOpen, setAiOpen] = useState(params.get('ai') === '1');
  const [regenIdx, setRegenIdx] = useState(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    api.quizzes
      .get(id)
      .then(({ quiz }) => {
        setMeta({
          title: quiz.title,
          description: quiz.description || '',
          language: quiz.language,
          difficulty: quiz.difficulty,
          isPublic: quiz.isPublic,
          source: quiz.source,
        });
        setQuestions(quiz.questions.map(({ _id, ...q }) => withKey(q)));
      })
      .catch((err) => {
        toast.error(errorMessage(err));
        navigate('/dashboard', { replace: true });
      })
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate, toast]);

  // Avertit avant de quitter la page avec des modifications non enregistrées
  useEffect(() => {
    if (!dirty) return;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const issues = useMemo(() => questions.map(questionIssue), [questions]);
  const current = questions[selected] || questions[0];

  const touch = () => setDirty(true);
  const setMetaField = (k, v) => {
    setMeta((m) => ({ ...m, [k]: v }));
    touch();
  };
  const updateQuestion = (i, patch) => {
    setQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
    touch();
  };
  const updateChoice = (i, ci, value) => {
    setQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...q, choices: q.choices.map((c, k) => (k === ci ? value : c)) } : q)));
    touch();
  };
  const addQuestion = () => {
    setQuestions((qs) => [...qs, emptyQuestion()]);
    setSelected(questions.length);
    touch();
  };
  const duplicateQuestion = (i) => {
    setQuestions((qs) => [...qs.slice(0, i + 1), withKey(qs[i]), ...qs.slice(i + 1)]);
    setSelected(i + 1);
    touch();
  };
  const removeQuestion = (i) => {
    if (questions.length === 1) return toast.error('Un quiz doit contenir au moins une question.');
    setQuestions((qs) => qs.filter((_, idx) => idx !== i));
    setSelected((s) => Math.max(0, Math.min(s, questions.length - 2)));
    touch();
  };
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= questions.length) return;
    setQuestions((qs) => {
      const copy = [...qs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    setSelected(j);
    touch();
  };

  function onGenerated(draft, topic) {
    const generated = draft.questions.map(withKey);
    // Si l'éditeur ne contient encore qu'une question vide, on la remplace
    const onlyBlank = questions.length === 1 && !questions[0].text.trim();
    setQuestions((qs) => (onlyBlank ? generated : [...qs, ...generated]));
    setSelected(onlyBlank ? 0 : questions.length);
    setMeta((m) => ({
      ...m,
      title: m.title.trim() ? m.title : topic,
      language: draft.language,
      difficulty: draft.difficulty,
      source: 'ai',
    }));
    touch();
    setAiOpen(false);
    toast.success(`${generated.length} questions générées. Relisez-les avant d'enregistrer.`);
  }

  async function regenerate(i) {
    const topic = meta.title.trim() || questions[i].text.trim();
    if (topic.length < 2) return toast.error('Donnez un titre au quiz pour guider l’IA.');
    setRegenIdx(i);
    try {
      const { question } = await api.ai.regenerate({
        topic,
        difficulty: meta.difficulty,
        language: meta.language,
        avoid: questions.filter((_, idx) => idx !== i).map((q) => q.text.trim()).filter(Boolean),
      });
      setQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...withKey(question), _key: q._key } : q)));
      setMeta((m) => ({ ...m, source: 'ai' }));
      touch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRegenIdx(null);
    }
  }

  async function save() {
    if (meta.title.trim().length < 2) return toast.error('Donnez un titre à votre quiz.');
    const firstBad = issues.findIndex(Boolean);
    if (firstBad !== -1) {
      setSelected(firstBad);
      return toast.error(`Question ${firstBad + 1} : ${issues[firstBad]}`);
    }
    const payload = {
      ...meta,
      title: meta.title.trim(),
      description: meta.description.trim(),
      questions: questions.map((q) => ({
        text: q.text.trim(),
        choices: q.choices.map((c) => c.trim()),
        correctIndex: q.correctIndex,
        duration: q.duration,
        explanation: (q.explanation || '').trim(),
      })),
    };
    setSaving(true);
    try {
      if (isEdit) await api.quizzes.update(id, payload);
      else await api.quizzes.create(payload);
      setDirty(false);
      toast.success('Quiz enregistré');
      navigate('/dashboard');
    } catch (err) {
      toast.error(errorMessage(err));
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="container page">
      <div className="editor-top">
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => (!dirty || window.confirm('Quitter sans enregistrer vos modifications ?')) && navigate('/dashboard')}
        >
          <ArrowLeft size={16} /> Retour
        </button>
        <div className="row">
          <button className="btn btn-accent" onClick={() => setAiOpen(true)}>
            <Sparkles size={16} /> Générer avec l'IA
          </button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            <Save size={16} /> {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      <div className="card meta-card">
        <input
          className="input input-title"
          placeholder="Titre du quiz"
          value={meta.title}
          maxLength={150}
          dir="auto"
          onChange={(e) => setMetaField('title', e.target.value)}
        />
        <input
          className="input"
          placeholder="Description (facultatif)"
          value={meta.description}
          maxLength={500}
          dir="auto"
          onChange={(e) => setMetaField('description', e.target.value)}
        />
        <div className="form-row">
          <label className="field">
            <span>Langue</span>
            <select className="input" value={meta.language} onChange={(e) => setMetaField('language', e.target.value)}>
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <label className="field">
            <span>Difficulté</span>
            <select className="input" value={meta.difficulty} onChange={(e) => setMetaField('difficulty', e.target.value)}>
              <option value="facile">Facile</option>
              <option value="moyen">Moyen</option>
              <option value="difficile">Difficile</option>
            </select>
          </label>
          <label className="switch">
            <input type="checkbox" checked={meta.isPublic} onChange={(e) => setMetaField('isPublic', e.target.checked)} />
            <span className="switch-track" />
            <span>Visible par les autres enseignants</span>
          </label>
        </div>
      </div>

      <div className="editor-grid">
        <aside className="q-list card">
          <div className="q-list-head">
            <strong>Questions ({questions.length})</strong>
          </div>
          <ol>
            {questions.map((q, i) => (
              <li key={q._key}>
                <button className={`q-item ${i === selected ? 'active' : ''}`} onClick={() => setSelected(i)}>
                  <span className="q-num">{i + 1}</span>
                  <span className="q-preview" dir="auto">
                    {q.text.trim() || <em className="muted">Nouvelle question</em>}
                  </span>
                  {issues[i] ? <AlertTriangle size={15} className="warn" aria-label="Question incomplète" /> : <Check size={15} className="ok" aria-label="Question valide" />}
                </button>
              </li>
            ))}
          </ol>
          <button className="btn btn-outline btn-block" onClick={addQuestion}>
            <Plus size={16} /> Ajouter une question
          </button>
        </aside>

        {current && (
          <section className="card q-editor" key={current._key}>
            <div className="q-editor-head">
              <h3>Question {selected + 1}</h3>
              <div className="row tight">
                <button className="icon-btn" onClick={() => move(selected, -1)} disabled={selected === 0} aria-label="Monter" title="Monter">
                  <ChevronUp size={16} />
                </button>
                <button className="icon-btn" onClick={() => move(selected, 1)} disabled={selected === questions.length - 1} aria-label="Descendre" title="Descendre">
                  <ChevronDown size={16} />
                </button>
                <button className="icon-btn" onClick={() => regenerate(selected)} disabled={regenIdx !== null} aria-label="Régénérer avec l'IA" title="Régénérer avec l'IA">
                  <RefreshCw size={16} className={regenIdx === selected ? 'spin' : ''} />
                </button>
                <button className="icon-btn" onClick={() => duplicateQuestion(selected)} aria-label="Dupliquer" title="Dupliquer">
                  <Copy size={16} />
                </button>
                <button className="icon-btn danger" onClick={() => removeQuestion(selected)} aria-label="Supprimer" title="Supprimer">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            <textarea
              className="input q-text"
              rows={3}
              placeholder="Écrivez votre question ici…"
              value={current.text}
              maxLength={500}
              dir="auto"
              onChange={(e) => updateQuestion(selected, { text: e.target.value })}
            />

            <div className="choices">
              {current.choices.map((c, ci) => (
                <div key={ci} className={`choice choice-${COLORS[ci]} ${current.correctIndex === ci ? 'is-correct' : ''}`}>
                  <span className="choice-shape">
                    <Shape index={ci} size={20} />
                  </span>
                  <input
                    className="choice-input"
                    placeholder={`Réponse ${ci + 1}`}
                    value={c}
                    maxLength={200}
                    dir="auto"
                    onChange={(e) => updateChoice(selected, ci, e.target.value)}
                  />
                  <button
                    type="button"
                    className={`correct-btn ${current.correctIndex === ci ? 'on' : ''}`}
                    onClick={() => updateQuestion(selected, { correctIndex: ci })}
                    aria-pressed={current.correctIndex === ci}
                    title="Marquer comme bonne réponse"
                  >
                    <Check size={16} />
                  </button>
                </div>
              ))}
            </div>
            <p className="muted small">Cliquez sur ✓ pour désigner la bonne réponse.</p>

            <div className="form-row">
              <label className="field">
                <span>Temps pour répondre</span>
                <select className="input" value={current.duration} onChange={(e) => updateQuestion(selected, { duration: Number(e.target.value) })}>
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} secondes
                    </option>
                  ))}
                </select>
              </label>
              <label className="field grow">
                <span>Explication (affichée après la question)</span>
                <input
                  className="input"
                  value={current.explanation || ''}
                  maxLength={500}
                  dir="auto"
                  placeholder="Facultatif"
                  onChange={(e) => updateQuestion(selected, { explanation: e.target.value })}
                />
              </label>
            </div>
            {issues[selected] && (
              <div className="form-error">
                <AlertTriangle size={15} /> {issues[selected]}
              </div>
            )}
          </section>
        )}
      </div>

      {aiOpen && (
        <AiGenerateModal
          initialTopic={meta.title}
          initialLanguage={meta.language}
          initialDifficulty={meta.difficulty}
          onClose={() => setAiOpen(false)}
          onGenerated={onGenerated}
        />
      )}
    </div>
  );
}
