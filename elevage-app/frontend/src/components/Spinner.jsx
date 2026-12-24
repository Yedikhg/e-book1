export function Spinner({ label='Chargement des données…' }) {
  return <div className="etat-chargement" role="status" aria-label={label}><span className="spinner" aria-hidden="true"/><span>{label}</span></div>
}
