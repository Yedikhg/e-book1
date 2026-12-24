// Display only values returned by the API; nullish checks preserve a real zero.
const stock = a => a.vivantes ?? a.Vivantes ?? a.effectif_initial ?? a.EffectifInitial ?? 0
const initial = a => a.effectif_initial ?? a.EffectifInitial ?? 0
const total = v => v.TotalCts ?? v.total_cts ?? 0
const paid = v => v.PayeCts ?? v.paye_cts ?? 0
const due = v => v.ResteCts ?? v.reste_cts ?? 0

export const nombre = value => Number(value).toLocaleString('fr-FR')
export function dateFr(value, long = false) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR', {
    day: 'numeric', month: long ? 'long' : 'short', year: 'numeric',
  })
}
export function stockSummary(arrivages) {
  return arrivages.reduce((s, a) => ({ lots: s.lots + 1, current: s.current + stock(a), initial: s.initial + initial(a) }), {lots:0,current:0,initial:0})
}
export function salesSummary(ventes) {
  return ventes.reduce((s, v) => ({ total: s.total + total(v), paid: s.paid + paid(v), due: s.due + due(v), unpaid: s.unpaid + (due(v)>0 ? 1 : 0), count: s.count + 1 }), {total:0,paid:0,due:0,unpaid:0,count:0})
}
export function saleStatus(v) { return due(v) <= 0 ? 'Soldée' : paid(v)>0 ? 'Partiel' : 'À encaisser' }
export function connectionPresentation({etat, horsLigne=false, dateCache}) {
  if (etat === 'chargement') return {label:'Chargement',variant:'neutral'}
  if (etat === 'erreur') return {label:horsLigne ? 'Service inaccessible' : 'Service indisponible',variant:'danger'}
  if (etat === 'hors_ligne' || horsLigne) return {label:'Hors ligne',variant:'warning',dateCache}
  return {label:'Connecté',variant:'success'}
}
