import {useAuth} from '../context/AuthContext.jsx'
import { Link } from 'react-router-dom'
import { useArrivages } from '../hooks/useArrivages.js'
import { BadgeConnexion } from '../components/BadgeConnexion.jsx'
import { Spinner } from '../components/Spinner.jsx'
import { PageHeader, Panel, Stat, Icon, EmptyState, ErrorState } from '../components/Ui.jsx'
import { stockSummary, nombre, dateFr } from '../utils/presentation.js'

export function Aujourd_hui() {
 const {owner}=useAuth()
  const { etat, arrivages, horsLigne, dateCache, messageErreur, recharger } = useArrivages()
  const summary = stockSummary(arrivages)
  const disponible = etat==='rempli'||etat==='hors_ligne'||etat==='vide'
  const date=new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})
  const action=owner?<Link className="btn-principal" to="/arrivages/nouveau"><Icon name="plus" size={18}/>Nouvel arrivage</Link>:null
  return <div className="page">
    <PageHeader title="Vue d’ensemble" eyebrow={date} subtitle="Suivez les lots actifs et les opérations de votre élevage." status={<BadgeConnexion etat={etat} horsLigne={horsLigne} dateCache={dateCache}/>} action={action}/>
    <div className="stat-grid">
      <Stat label="Bêtes vivantes" value={disponible?nombre(summary.current):'—'} detail="Effectif restant des lots actifs" icon="bird" kind="primary"/>
      <Stat label="Lots actifs" value={disponible?nombre(summary.lots):'—'} detail="Arrivages encore en cours" icon="lots"/>
      <Stat label="Effectif initial" value={disponible?nombre(summary.initial):'—'} detail="Bêtes reçues dans ces lots" icon="box"/>
    </div>
    <Panel title="Lots en cours" subtitle={owner?"Consultez le stock et enregistrez les mouvements par lot.":"Consultez le stock et les mouvements par lot."} action={<button className="btn-link" onClick={recharger}><Icon name="refresh" size={16}/>Actualiser</button>}>
      {etat==='chargement'&&<Spinner/>}
      {etat==='erreur'&&<ErrorState message={messageErreur} onRetry={recharger}/>}
      {etat==='vide'&&<EmptyState icon="bird" title="Aucun lot en cours" description="Déclarez un nouvel arrivage pour commencer le suivi de votre élevage." action={action}/>}
      {(etat==='rempli'||etat==='hors_ligne')&&<div className="table-wrap"><table className="data-table">
        <thead><tr><th scope="col">Lot / arrivage</th><th scope="col">Reçu le</th><th scope="col">Effectif initial</th><th scope="col">En stock</th><th scope="col" className="right">Actions</th></tr></thead>
        <tbody>{arrivages.map(a=>{
          const id=a.id??a.ID, initial=a.effectif_initial??a.EffectifInitial??0, stock=a.vivantes??a.Vivantes??initial, ratio=initial>0?Math.max(0,Math.min(100,stock/initial*100)):0
          return <tr key={id}>
            <td className="mobile-full"><div className="table-icon"><span className="table-avatar"><Icon name="bird" size={18}/></span><span><Link className="cell-title" to={'/arrivages/'+id}>{a.notes||`Lot #${id}`}</Link><span className="cell-subtitle">Lot n°{id}</span></span></div></td>
            <td data-label="Reçu le">{dateFr(a.recu_le??a.RecuLe)}</td>
            <td data-label="Effectif initial" className="numeric">{nombre(initial)}</td>
            <td data-label="En stock"><div className="stock-meter"><strong className="numeric">{nombre(stock)} bêtes</strong><div className="barre-part" role="progressbar" aria-label="Part de l'effectif initial restant" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio)}><div className="barre-part-fill" style={{width:ratio+'%'}}/></div></div></td>
            <td className="actions-cell"><div className="table-actions"><Link className="btn-secondaire" to={`/arrivages/${id}`}>Voir le lot<Icon name="arrow" size={15}/></Link>{owner&&<><Link className="btn-secondaire" to={`/arrivages/${id}/mortalite`}>Mortalité</Link><Link className="btn-principal" to={`/arrivages/${id}/vente`}>Vendre</Link></>}</div></td>
          </tr>
        })}</tbody>
      </table></div>}
    </Panel>
    <Panel title="Suivi et rentabilité" subtitle="Accédez aux coûts, encaissements et à l’historique complet des lots, y compris les terminés."><div className="panel-body"><Link className="btn-secondaire" to="/rapports"><Icon name="chart" size={17}/>Consulter les rapports<Icon name="arrow" size={15}/></Link></div></Panel>
    <section className="two-cols">
      <Panel title="Ventes & créances" subtitle="Retrouvez les encaissements et les sommes restant dues."><div className="panel-body"><Link className="btn-secondaire" to="/ventes"><Icon name="sales" size={17}/>Consulter les ventes<Icon name="arrow" size={15}/></Link></div></Panel>
      <Panel title="Référentiels" subtitle="Gérez les propriétaires des lots et les clients de l’élevage."><div className="panel-body"><Link className="btn-secondaire" to="/parametres"><Icon name="users" size={17}/>{owner?'Gérer les contacts':'Consulter les contacts'}<Icon name="arrow" size={15}/></Link></div></Panel>
    </section>
  </div>
}
