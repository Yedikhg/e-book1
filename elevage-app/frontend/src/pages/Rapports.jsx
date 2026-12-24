import {useState} from 'react'
import {Link} from 'react-router-dom'
import {useRegistre} from '../hooks/useRegistre.js'
import {BadgeConnexion} from '../components/BadgeConnexion.jsx'
import {PageHeader,Panel,Stat,Icon,ErrorState,EmptyState} from '../components/Ui.jsx'
import {Spinner} from '../components/Spinner.jsx'
import {formatCts} from '../utils/api.js'
import {dateFr,nombre} from '../utils/presentation.js'
import {totalsLots,rapportCSV} from '../utils/exploitation.js'
export function Rapports(){
 const r=useRegistre('/rapports/lots')
 const [filtre,setFiltre]=useState('tous')
 const ok=r.etat==='rempli'||r.etat==='hors_ligne'
 const lots=r.data.filter(l=>filtre==='tous'||(filtre==='actifs'?l.vivantes>0:l.vivantes===0))
 const t=totalsLots(lots)
 const format=v=>ok?formatCts(v):'—'
 const download=()=>{
  const url=URL.createObjectURL(new Blob([rapportCSV(lots)],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='rapport-elevage-'+filtre+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 return <div className="page">
 <PageHeader title="Rapports d’exploitation" subtitle="Comparez tous vos lots, les coûts et les encaissements." status={<BadgeConnexion etat={r.etat} horsLigne={r.horsLigne} dateCache={r.dateCache}/>} action={<button className="btn-principal" disabled={!ok||!lots.length} onClick={download}><Icon name="download"/>Exporter CSV</button>}/>
 <div className="stat-grid four">
 <Stat label="Ventes enregistrées" value={format(t.ventes)} detail="Inclut les ventes à crédit" icon="sales"/>
 <Stat label="Encaissements" value={format(t.encaisse)} detail={ok? formatCts(t.creances)+' restant à recevoir':'Paiements confirmés'} icon="wallet" kind="primary"/>
 <Stat label="Coûts enregistrés" value={format(t.achat+t.depenses)} detail={ok?formatCts(t.depenses)+' de dépenses':'Achats et dépenses'} icon="box"/>
 <Stat label="Résultat enregistré" value={format(t.resultat)} detail="Ventes − coûts saisis" icon="chart" kind={t.resultat<0?'warning':''}/>
 </div>
 <aside className="demo-banner"><Icon name="info"/><span>Le résultat des lots encore en cours est <strong>provisoire</strong>. Il ne valorise pas le stock vivant, ni les charges non saisies. Les créances ne sont pas de l’argent encaissé.</span></aside>
 <Panel title="Historique des lots" subtitle="Consultez aussi les lots terminés." action={<button className="btn-link" onClick={r.recharger}><Icon name="refresh" size={16}/>Actualiser</button>}>
 <div className="panel-body"><div className="pills report-filter">{[['tous','Tous'],['actifs','En cours'],['termines','Terminés']].map(([id,label])=><button key={id} className={'pill '+(filtre===id?'active':'')} aria-pressed={filtre===id} onClick={()=>setFiltre(id)}>{label}</button>)}</div></div>
 {r.etat==='chargement'?<Spinner/>:r.etat==='erreur'?<ErrorState message={r.error} onRetry={r.recharger}/>:lots.length===0?<EmptyState title="Aucun lot dans cette sélection" description="Les arrivages enregistrés apparaîtront ici."/>:<div className="table-wrap"><table className="data-table reports-table">
 <thead><tr><th>Lot</th><th>État / pertes</th><th>Ventes</th><th>Coûts</th><th>Créances</th><th>Résultat</th><th>Conduite</th></tr></thead>
 <tbody>{lots.map(l=><tr key={l.id}>
 <td className="mobile-full"><Link to={'/arrivages/'+l.id} className="cell-title">{l.notes||'Lot n°'+l.id}</Link><span className="cell-subtitle">{dateFr(l.date)} · n°{l.id}</span></td>
 <td data-label="État"><span className={'badge '+(l.vivantes?'success':'neutral')}>{l.vivantes?'En cours':'Terminé'}</span><span className="cell-subtitle">{nombre(l.vivantes)}/{nombre(l.effectif_initial)} vivantes · {l.mortalites} pertes</span></td>
 <td data-label="Ventes">{formatCts(l.ventes_cts)}</td><td data-label="Coûts">{formatCts(l.achat_cts+l.depenses_cts)}</td><td data-label="Créances">{formatCts(l.creances_cts)}</td>
 <td data-label="Résultat"><strong className={l.resultat_cts<0?'text-danger':'text-green'}>{formatCts(l.resultat_cts)}</strong><span className="cell-subtitle">{l.vivantes?'Provisoire':'Sur charges saisies'}</span></td>
 <td data-label="Conduite"><span>{nombre(l.aliment_g/1000)} kg</span><span className="cell-subtitle">{l.dernier_poids_g==null?'Poids non saisi':nombre(l.dernier_poids_g)+' g'}</span></td>
 </tr>)}</tbody></table></div>}
 </Panel>
 </div>
}
