export default function Spinner({ label = 'Chargement…', inline = false }) {
  return (
    <div className={inline ? 'spinner-inline' : 'spinner-wrap'} role="status">
      <span className="spinner" />
      {label && <span className="muted">{label}</span>}
    </div>
  );
}
