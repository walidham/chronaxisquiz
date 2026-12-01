const MEDALS = ['🥇', '🥈', '🥉'];

export default function Leaderboard({ rows, highlight, title }) {
  return (
    <div className="leaderboard">
      {title && <h3>{title}</h3>}
      <ol>
        {rows.map((r) => (
          <li key={r.nickname} className={r.nickname === highlight ? 'me' : ''}>
            <span className="lb-rank">{MEDALS[r.rank - 1] || r.rank}</span>
            <span className="lb-name" dir="auto">
              {r.nickname}
            </span>
            <span className="lb-score">{r.score.toLocaleString('fr-FR')}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Podium({ rows }) {
  const order = [1, 0, 2]; // 2e, 1er, 3e
  const top = rows.slice(0, 3);
  return (
    <div className="podium">
      {order.map((i) =>
        top[i] ? (
          <div key={top[i].nickname} className={`podium-col podium-${i + 1}`}>
            <div className="podium-name" dir="auto">
              {top[i].nickname}
            </div>
            <div className="podium-score">{top[i].score.toLocaleString('fr-FR')}</div>
            <div className="podium-block">{MEDALS[i]}</div>
          </div>
        ) : null
      )}
    </div>
  );
}
