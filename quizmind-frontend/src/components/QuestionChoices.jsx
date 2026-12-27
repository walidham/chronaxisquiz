import { Check, X } from 'lucide-react';

const COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'teal', 'pink'];

export default function QuestionChoices({
  choices,
  type = 'single',
  name,
  selectedIndices = [],
  correctIndices,
  onChange,
  disabled = false,
}) {
  return (
    <fieldset className="question-choice-list" disabled={disabled}>
      <legend className="sr-only">{type === 'multiple' ? 'Sélectionnez une ou plusieurs réponses' : 'Sélectionnez une réponse'}</legend>
      {choices.map((choice, index) => {
        const selected = selectedIndices.includes(index);
        const correct = correctIndices?.includes(index);
        const state = correct ? 'correct' : correctIndices && selected ? 'wrong' : '';
        const inputId = `${name}-${index}`;

        return (
          <label key={inputId} className={`question-choice ${state} ${selected ? 'selected' : ''}`}>
            <input
              id={inputId}
              type={type === 'multiple' ? 'checkbox' : 'radio'}
              name={name}
              value={index}
              checked={selected}
              disabled={disabled || !onChange}
              onChange={() => onChange?.(index)}
            />
            <span className="question-choice-control" aria-hidden="true" />
            <span className="question-choice-text" dir="auto">{choice}</span>
            {correct && <Check className="question-choice-mark" size={20} aria-label="Bonne réponse" />}
            {state === 'wrong' && <X className="question-choice-mark" size={20} aria-label="Votre réponse" />}
          </label>
        );
      })}
    </fieldset>
  );
}
