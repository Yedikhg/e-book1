import {useAuth} from '../context/AuthContext.jsx'
import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { get, formatCts } from '../utils/api.js'
import { BadgeConnexion } from '../components/BadgeConnexion.jsx'
import { Spinner } from '../components/Spinner.jsx'
import { PageHeader, Panel, Stat, Icon, EmptyState, ErrorState } from '../components/Ui.jsx'
import { salesSummary, saleStatus, dateFr, nombre } from '../utils/presentation.js'

export function ListeVentes() {
 const {owner}=useAuth()
  const [ventes, setVentes] = useState([])
  const [etat,setEtat]=useState('chargement')
  const [erreur,setErreur]=useState('')
  const [horsLigne,setHorsLigne]=useState(false)
  const [dateCache,setDateCache]=useState(null)
  const [filtre,setFiltre]=useState('toutes')
  const charger=useCallback(async()=>{
    setEtat('chargement');setErreur('')
    const {data,horsLigne:hl,dateCache:dc,erreur:err}=await get('/ventes')
    setHorsLigne(hl);setDateCache(dc||null)
    if(err){setErreur(err);setEtat('erreur');return}
    setVentes(Array.isArray(data)?data:[])
    setEtat(hl?'hors_ligne':'rempli')
  },[])
  useEffect(()=>{charger()},[charger])
  const summary=salesSummary(ventes)
  const disponible=etat==='rempli'||etat==='hors_ligne'
  const filtrees=ventes.filter(v=>filtre==='toutes'||(filtre==='impayees'?(v.ResteCts??v.reste_cts??0)>0:(v.ResteCts??v.reste_cts??0)<=0))
  return <div className="page">
    <PageHeader title="Ventes & créances" subtitle="Suivez les ventes, les encaissements et les soldes de vos clients." status={<BadgeConnexion etat={etat} horsLigne={horsLigne} dateCache={dateCache}/>} action={owner&&<Link className="btn-principal" to="/"><Icon name="plus" size={18}/>Nouvelle vente</Link>}/>
    <div className="stat-grid">
      <Stat label="Montant des ventes" value={disponible?formatCts(summary.total):'—'} detail={disponible?`${nombre(summary.count)} vente(s) enregistrée(s)`:'Toutes les ventes'} icon="sales"/>
      <Stat label="Déjà encaissé" value={disponible?formatCts(summary.paid):'—'} detail="Paiements confirmés" icon="wallet" kind="primary"/>
      <Stat label="Créances à recouvrer" value={disponible?formatCts(summary.due):'—'} detail={disponible?`${nombre(summary.unpaid)} vente(s) avec solde restant`:'Solde des ventes non soldées'} icon="alert" kind="warning"/>
    </div>
    <Panel title="Historique des ventes" subtitle="Les montants sont exprimés en dollars américains." action={<button className="btn-link" onClick={charger}><Icon name="refresh" size={16}/>Actualiser</button>}>
      {etat==='chargement'&&<Spinner/>}
      {etat==='erreur'&&<ErrorState message={erreur} onRetry={charger}/>}
      {disponible&&<>
        <div className="panel-body" style={{paddingTop:13,paddingBottom:13,display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <div className="pills" role="group" aria-label="Filtrer les ventes">
            {[['toutes','Toutes'],['impayees','Impayées'],['soldees','Soldées']].map(([v,label])=><button type="button" key={v} aria-pressed={filtre===v} className={'pill'+(filtre===v?' active':'')} onClick={()=>setFiltre(v)}>{label}</button>)}
          </div>
          <span className="small">{nombre(filtrees.length)} résultat(s)</span>
        </div>
        {filtrees.length===0?<EmptyState icon="sales" title={filtre==='impayees'?'Aucune créance en cours':filtre==='soldees'?'Aucune vente soldée':'Aucune vente enregistrée'} description={filtre==='toutes'?'Enregistrez une vente depuis un lot actif.':'Les ventes correspondantes apparaîtront ici.'}/>:<div className="table-wrap"><table className="data-table">
          <thead><tr><th scope="col">Vente / Client</th><th scope="col">Date</th><th scope="col">Quantité</th><th scope="col" className="right">Montant</th><th scope="col" className="right">Solde</th><th scope="col">Statut</th><th scope="col" className="right">Action</th></tr></thead>
          <tbody>{filtrees.map((v,i)=>{
            const id=v.ID??v.id??i, due=v.ResteCts??v.reste_cts??0,status=saleStatus(v)
            return <tr key={id}>
              <td className="mobile-full"><span className="cell-title">{v.ClientNom??v.client_nom??'Vente au comptant'}</span><span className="cell-subtitle">Vente n°{id}</span></td>
              <td data-label="Date">{dateFr(v.DateVente??v.date_vente)}</td>
              <td data-label="Quantité" className="numeric">{nombre(v.Nombre??v.nombre??0)} bêtes</td>
              <td data-label="Montant" className="right numeric"><strong>{formatCts(v.TotalCts??v.total_cts)}</strong></td>
              <td data-label="Solde" className={'right numeric '+(due>0?'text-warning':'text-green')}>{formatCts(due)}</td>
              <td data-label="Statut"><span className={'badge '+(due>0?'warning':'success')}>{status}</span></td>
              <td className="actions-cell">{due>0?(owner?<Link className="btn-secondaire btn-small" to={`/ventes/${id}/paiement`}><Icon name="wallet" size={16}/>Encaisser</Link>:<span className="small">En attente</span>):<span className="small"><Icon name="check" size={15}/> Réglée</span>}</td>
            </tr>
          })}</tbody>
        </table></div>}
      </>}
    </Panel>
  </div>
}
