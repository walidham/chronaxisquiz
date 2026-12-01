import { useEffect, useState } from 'react';

/** Compte à rebours basé sur l'horloge locale (endsAt = Date.now() local + durée à la réception). */
export default function Countdown({ endsAt, duration }) {
  const total = duration * 1000;
  const [left, setLeft] = useState(total);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, endsAt - Date.now()));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [endsAt]);

  const ratio = Math.max(0, Math.min(1, left / total));
  const urgent = left <= 5000;
  return (
    <div className={`timer ${urgent ? 'timer-urgent' : ''}`} aria-label={`${Math.ceil(left / 1000)} secondes restantes`}>
      <span className="timer-num">{Math.ceil(left / 1000)}</span>
      <div className="timer-bar">
        <i style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  );
}
