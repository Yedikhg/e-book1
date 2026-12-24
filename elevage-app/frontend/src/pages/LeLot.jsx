import {useAuth} from '../context/AuthContext.jsx'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useEtatArrivage } from '../hooks/useArrivages.js'
import { Spinner } from '../components/Spinner.jsx'
import { BadgeConnexion } from '../components/BadgeConnexion.jsx'
import { formatCts, post } from '../utils/api.js'
import { PageHeader, Panel, Stat, Icon, EmptyState, ErrorState } from '../components/Ui.jsx'
import { dateFr, nombre } from '../utils/presentation.js'

const mouvementLabels={mortalite:'Mortalité',vente:'Vente',don:'Don',consommation:'Consommation'}
export function LeLot() {
 const {owner}=useAuth()
  const {id}=useParams()
  const [feedback,setFeedback]=useState(''), [pending,setPending]=useState(false), [failed,setFailed]=useState(false)
  const {etat,donnees,horsLigne,dateCache,messageErreur,recharger}=useEtatArrivage(id)
  const back={to:'/rapports',label:'Tous les lots'}
  const status=<BadgeConnexion etat={etat} horsLigne={horsLigne} dateCache={dateCache}/>
  if(etat==='chargement'||etat==='erreur'||!donnees) return <div className="page"><PageHeader title={'Lot n°'+id} back={back} status={status}/><Panel>{etat==='chargement'?<Spinner/>:<ErrorState message={messageErreur||'Arrivage introuvable'} onRetry={recharger}/>}</Panel></div>
  async function annuler(m){
    if(!owner)return
    if(!window.confirm('Annuler ce mouvement et réintégrer les bêtes dans le stock ?'))return
    setPending(true);setFeedback('');setFailed(false)
    try{
      const r=await post('/corrections',{mouvement_id:m.ID??m.id})
      setFailed(!!r.erreur)
      setFeedback(r.erreur||'Mouvement annulé.')
      if(!r.erreur)recharger()
    }finally{setPending(false)}
  }
  const d=donnees
  const vivantes=d.Vivantes??d.vivantes??0, effectif=d.EffectifInitial??d.effectif_initial??0, mortalites=d.Mortalites??d.mortalites??0
  const coutTotal=d.CoutTotalCts??d.cout_total_cts??0,valeur=d.ValeurParBeteCts??d.valeur_par_bete_cts??0
  const parts=d.Parts??d.parts??[], derniers=d.DerniersMovts??d.derniers_movts??[], credits=d.VentesCredit??d.ventes_credit??[]
  const recu=d.RecuLe??d.recu_le
  const taux=effectif>0?((mortalites/effectif)*100).toFixed(1)+' %':'—'
  const ratio=effectif>0?Math.max(0,Math.min(100,vivantes/effectif*100)):0
  return <div className="page">
    <PageHeader title={'Lot n°'+id} subtitle={`Arrivé le ${dateFr(recu,true)} · ${nombre(effectif)} bêtes à l’arrivée`} back={back} status={status} action={<><Link className="btn-secondaire" to={`/arrivages/${id}/suivi`}><Icon name="calendar" size={17}/>Suivi et dépenses</Link>{owner&&vivantes>0&&<><Link className="btn-secondaire" to={`/arrivages/${id}/mortalite`}><Icon name="minus" size={17}/>Mortalité</Link><Link className="btn-principal" to={`/arrivages/${id}/vente`}><Icon name="plus" size={18}/>Enregistrer une vente</Link></>}</>}/>
    <div className="stat-grid four">
      <Stat label="Bêtes vivantes" value={nombre(vivantes)} detail={`sur ${nombre(effectif)} à l’arrivée`} icon="bird" kind="primary"/>
      <Stat label="Valeur par bête" value={formatCts(valeur)} detail="Valeur calculée du lot" icon="wallet"/>
      <Stat label="Coût total" value={formatCts(coutTotal)} detail="Achats et dépenses" icon="sales"/>
      <Stat label="Taux de mortalité" value={taux} detail={`${nombre(mortalites)} bêtes perdues`} icon="alert" kind="warning"/>
    </div>
    <div className="two-cols">
      <Panel title="Répartition du lot" subtitle="Effectif restant par propriétaire.">
        <div className="panel-body">
          <div className="summary-row"><strong>Effectif restant</strong><strong>{nombre(vivantes)} / {nombre(effectif)}</strong></div>
          <div className="barre-part" style={{margin:'10px 0 18px'}} role="progressbar" aria-label="Effectif restant" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio)}><div className="barre-part-fill" style={{width:ratio+'%'}}/></div>
          {parts.length===0?<p className="small">Aucune répartition disponible.</p>:parts.map((p,i)=>{
            const v=p.Vivantes??p.vivantes_part??0,pct=vivantes>0?Math.max(0,Math.min(100,v/vivantes*100)):0
            return <div key={p.ProprietaireID??p.proprietaire_id??i} style={{marginBottom:i===parts.length-1?0:17}}><div className="summary-row"><strong>{p.ProprietaireNom??p.proprietaire_nom??'Propriétaire '+(i+1)}</strong><span>{nombre(v)} bêtes · {Math.round(pct)} %</span></div><div className="barre-part" style={{marginTop:7}}><div className="barre-part-fill" style={{width:pct+'%'}}/></div></div>
          })}
        </div>
      </Panel>
      <Panel title="Créances à recouvrer" subtitle="Encaissements restant dus pour ce lot.">
        {credits.length===0?<EmptyState title="Aucune créance" description="Les ventes à crédit de ce lot apparaîtront ici." icon="wallet"/>:<div className="movement-list">{credits.map((v,i)=><div className="mouvement-ligne" key={v.VenteID??v.vente_id??i}><div><p className="mouvement-type">{v.ClientNom??v.client_nom??'Client inconnu'}</p><p className="small">Payé {formatCts(v.PayeCts??v.paye_cts)} sur {formatCts(v.TotalCts??v.total_cts)}</p><strong className="text-warning">{formatCts(v.ResteCts??v.reste_cts)} restant</strong></div>{owner&&<Link className="btn-secondaire btn-small" to={`/ventes/${v.VenteID??v.vente_id}/paiement`}>Encaisser</Link>}</div>)}</div>}
      </Panel>
    </div>
    <Panel title="Derniers mouvements" subtitle="Suivi des entrées de vente, mortalité et autres sorties." action={<button className="btn-link" onClick={recharger}><Icon name="refresh" size={16}/>Actualiser</button>}>
      {feedback&&<p role="status" className={failed?"panel-body form-error":"panel-body notice-success"}>{feedback}</p>}
      {derniers.length===0?<EmptyState title="Aucun mouvement" description="Les opérations de ce lot apparaîtront ici."/>:<div className="table-wrap"><table className="data-table"><thead><tr><th>Type d’opération</th><th>Date</th><th className="right">Quantité</th>{owner&&<th className="right">Correction</th>}</tr></thead><tbody>{derniers.map((m,i)=>{const type=m.Type??m.type;return <tr key={i}><td className="mobile-full"><span className={'badge '+(type==='mortalite'?'danger':'neutral')}>{mouvementLabels[type]??type}</span></td><td data-label="Date">{dateFr(m.Date??m.date)}</td><td data-label="Quantité" className="right numeric">{nombre(m.Nombre??m.nombre??0)} bêtes</td>{owner&&<td className="actions-cell">{type!=='vente'&&(m.ID??m.id)?<button className="btn-secondaire btn-small" disabled={pending} onClick={()=>annuler(m)}>Annuler</button>:<span className="small">—</span>}</td>}</tr>})}</tbody></table></div>}
    </Panel>
  </div>
}
