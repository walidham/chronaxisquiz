export default function Logo({ size = 28 }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7a6bff" />
            <stop offset="1" stopColor="#4a3be6" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#lg)" />
        <path d="M20 22h24v6H20zM20 32h16v6H20z" fill="#fff" />
        <circle cx="44" cy="43" r="7" fill="#ffd166" />
      </svg>
      <span>ChronaxisQuiz</span>
    </span>
  );
}
