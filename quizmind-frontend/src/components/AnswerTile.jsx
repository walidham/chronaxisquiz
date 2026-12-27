import { Check, X } from 'lucide-react';

const COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'teal', 'pink'];

// Une forme par réponse : l'information ne repose pas sur la couleur seule (accessibilité)
export function Shape({ index, size = 26 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true };
  switch (index % 4) {
    case 0:
      return (
        <svg {...common}>
          <path d="M12 3 22 20H2z" />
        </svg>
      );
    case 1:
      return (
        <svg {...common}>
          <path d="M12 2 22 12 12 22 2 12z" />
        </svg>
      );
    case 2:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
        </svg>
      );
  }
}

/**
 * state : undefined | 'selected' | 'correct' | 'wrong' | 'dim'
 * count : nombre de joueurs ayant choisi cette réponse (écran de résultat)
 */
export default function AnswerTile({ index, text, onClick, disabled, state, count, big = false }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      className={`tile tile-${COLORS[index % COLORS.length]} ${state || ''} ${big ? 'tile-big' : ''}`}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      disabled={onClick ? disabled : undefined}
    >
      <span className="tile-shape">
        <Shape index={index} size={big ? 32 : 24} />
      </span>
      <span className="tile-text" dir="auto">
        {text}
      </span>
      {state === 'correct' && <Check className="tile-mark" size={28} />}
      {state === 'wrong' && <X className="tile-mark" size={28} />}
      {count !== undefined && <span className="tile-count">{count}</span>}
    </Tag>
  );
}
