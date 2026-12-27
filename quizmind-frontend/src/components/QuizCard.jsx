import { Sparkles, ListChecks } from 'lucide-react';
import { DIFFICULTY, LANGUAGES, formatDate } from '../lib/format.js';

export default function QuizCard({ quiz, actions, author }) {
  return (
    <article className="card quiz-card">
      <div className="quiz-card-top">
        <div className="badges">
          <span className={`badge badge-${quiz.difficulty}`}>{DIFFICULTY[quiz.difficulty]}</span>
          <span className="badge">{LANGUAGES[quiz.language]}</span>
          {quiz.source === 'ai' && (
            <span className="badge badge-ai">
              <Sparkles size={12} /> IA
            </span>
          )}
          {quiz.isPublic && <span className="badge">Public</span>}
          {quiz.examMode && <span className="badge badge-exam">Examen · {quiz.examDurationMinutes} min</span>}
        </div>
        <h3 className="quiz-title" dir="auto">
          {quiz.title}
        </h3>
        {quiz.description && (
          <p className="muted clamp" dir="auto">
            {quiz.description}
          </p>
        )}
      </div>
      <div className="quiz-meta muted">
        {(quiz.questions || quiz.questionCount !== undefined) && (
          <span>
            <ListChecks size={14} /> {quiz.questions?.length ?? quiz.questionCount} question{(quiz.questions?.length ?? quiz.questionCount) > 1 ? 's' : ''}
          </span>
        )}
        {author && <span>par {author}</span>}
        <span>{formatDate(quiz.updatedAt || quiz.createdAt)}</span>
      </div>
      <div className="quiz-actions">{actions}</div>
    </article>
  );
}
