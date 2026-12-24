import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { post } from '../utils/api.js'
import { useEtatArrivage } from '../hooks/useArrivages.js'
import { Spinner } from '../components/Spinner.jsx'
import { BadgeConnexion } from '../components/BadgeConnexion.jsx'
import { PageHeader, Panel, Icon, FormError, FormFooter, ErrorState } from '../components/Ui.jsx'
import { nombre } from '../utils/presentation.js'

export function SaisieMortalite() {
  const {id}=useParams(),navigate=useNavigate()
  const {etat,donnees,horsLigne,dateCache,messageErreur,recharger}=useEtatArrivage(id)
  const [valeur,setValeur]=useState('')
  const [envoi,setEnvoi]=useState(false)
  const [erreur,setErreur]=useState('')
  const [succes,setSucces]=useState(false)
  const vivantes=donnees?.Vivantes??donnees?.vivantes??0
  const quantite=parseInt(valeur,10)||0
  const back={to:`/arrivages/${id}`,label:'Revenir au lot'}
  function appuyerChiffre(c){setValeur(v=>v.length>=10?v:(v==='0'?c:v+c))}
  async function valider(e){
    e?.preventDefault()
    if(envoi||succes)return
    if(!Number.isInteger(quantite)||quantite<=0){setErreur('Entrez un nombre supérieur à zéro');return}
    if(quantite>vivantes){setErreur('La quantité dépasse le stock disponible');return}
    setEnvoi(true);setErreur('')
    const {erreur:err,horsLigne:hl,message}=await post(`/arrivages/${id}/mortalites`,{nombre:quantite})
    setEnvoi(false)
    if(err){setErreur(err);return}
    setSucces(hl?(message||'Opération en attente de synchronisation'):'Mortalité enregistrée.')
    setTimeout(()=>navigate(back.to,{replace:true}),1200)
  }
  const status=<BadgeConnexion etat={etat} horsLigne={horsLigne} dateCache={dateCache}/>
  if(etat==='chargement'||etat==='erreur')return <div className="page"><PageHeader title="Déclarer une mortalité" back={back} status={status}/><Panel>{etat==='chargement'?<Spinner/>:<ErrorState message={messageErreur} onRetry={recharger}/>}</Panel></div>
  return <div className="page">
    <PageHeader title="Déclarer une mortalité" subtitle={`Lot n°${id} · Mettez à jour l’effectif après une perte de bêtes.`} back={back} status={status}/>
    <form className="form-layout" onSubmit={valider}>
      <div className="form-main"><Panel title="Nombre de bêtes perdues" subtitle="Saisissez un nombre au clavier ou avec le pavé numérique.">
        <div className="form-section"><div className="keypad-layout"><div className="champ">
          <label htmlFor="mortalite">Nombre de morts</label><input id="mortalite" className="champ-nombre" value={valeur} onChange={e=>setValeur(e.target.value.replace(/[^0-9]/g,'').slice(0,10))} type="text" inputMode="numeric" pattern="[0-9]+" placeholder="0" required/>
        </div>
        <div className="pave" role="group" aria-label="Pavé numérique">
          {['1','2','3','4','5','6','7','8','9'].map(c=><button type="button" key={c} onClick={()=>appuyerChiffre(c)}>{c}</button>)}
          <button type="button" onClick={()=>setValeur(v=>v.slice(0,-1))} aria-label="Effacer">⌫</button><button type="button" onClick={()=>appuyerChiffre('0')}>0</button><button type="submit" className="key-confirm" aria-label="Valider la mortalité" disabled={!valeur||envoi||!!succes}><Icon name="check" size={20}/></button>
        </div>
        <FormError message={erreur}/>
        {succes&&<div className="notice-success" role="status">{succes}</div>}
        </div></div>
        <FormFooter cancel={back.to}><button type="submit" className="btn-principal" disabled={!valeur||envoi||!!succes}>{envoi?'Enregistrement…':'Enregistrer la mortalité'}</button></FormFooter>
      </Panel></div>
      <aside className="form-side"><Panel title="Impact sur le lot"><div className="panel-body"><div className="summary-list">
        <div className="summary-row"><span>Bêtes vivantes</span><strong>{nombre(vivantes)}</strong></div>
        <div className="summary-row"><span>Mortalité déclarée</span><strong className="text-danger">{quantite>0?nombre(quantite):'—'}</strong></div>
        <div className="summary-row summary-total"><span>Effectif après validation</span><strong>{quantite>0&&quantite<=vivantes?nombre(vivantes-quantite):'—'}</strong></div>
      </div></div></Panel></aside>
    </form>
  </div>
}
