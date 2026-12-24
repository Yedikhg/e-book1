import { connectionPresentation } from '../utils/presentation.js'
export function BadgeConnexion({ etat='rempli', horsLigne, dateCache }) {
  const {label,variant}=connectionPresentation({etat,horsLigne,dateCache})
  const time = dateCache ? new Date(dateCache).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}) : ''
  return <span className={'badge connection '+variant} title={time && variant==='warning' ? 'Dernière synchronisation : '+time : undefined}><span className="status-dot" aria-hidden="true"/>{label}{variant==='warning'&&time ? ' · '+time : ''}</span>
}
