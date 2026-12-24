import { useState, useEffect, useCallback } from 'react'
import { get, post, interfacePrivee } from '../utils/api.js'
import { Spinner } from '../components/Spinner.jsx'
import { PageHeader, Panel, Icon, EmptyState, ErrorState, FormError } from '../components/Ui.jsx'

function SectionContacts({type}) {
  const owner=type==='proprietaires'
  const title=owner?'Propriétaires':'Clients'
  const endpoint='/'+type
  const [liste,setListe]=useState([])
  const [chargement,setChargement]=useState(true)
  const [erreurListe,setErreurListe]=useState('')
  const [nomNouveau,setNomNouveau]=useState('')
  const [telephoneNouveau,setTelephoneNouveau]=useState('')
  const [ajout,setAjout]=useState(false)
  const [erreur,setErreur]=useState('')
  const [message,setMessage]=useState('')
  const charger=useCallback(async()=>{
    setChargement(true);setErreurListe('')
    const {data,erreur:err}=await get(endpoint)
    if(err)setErreurListe(err)
    else setListe(Array.isArray(data)?data:[])
    setChargement(false)
  },[endpoint])
  useEffect(()=>{charger()},[charger])
  async function ajouter(e) {
    e.preventDefault()
    if(!nomNouveau.trim())return
    setAjout(true);setErreur('');setMessage('')
    const nom=nomNouveau.trim()
    const telephone=!owner&&interfacePrivee?telephoneNouveau.trim()||undefined:undefined
    const {data,erreur:err,horsLigne}=await post(endpoint,owner?{nom}:{nom,telephone})
    setAjout(false)
    if(err){setErreur(err);return}
    if(data){setListe(l=>[...l,{...data,Nom:nom,Telephone:telephone}]);setMessage('Contact ajouté.')}
    if(horsLigne)setMessage('Opération en attente de synchronisation.')
    setNomNouveau('');setTelephoneNouveau('')
  }
  const placeholder=owner?'Ex. Ferme fictive A':'Ex. Client fictif A'
  return <Panel title={title} subtitle={owner?'Associés et propriétaires des lots.':'Clients utilisés pour les ventes à crédit.'} action={<button className="btn-link" onClick={charger}><Icon name="refresh" size={16}/>Actualiser</button>}>
    {chargement?<Spinner/>:erreurListe?<ErrorState message={erreurListe} onRetry={charger}/>:<div className="panel-body">
      {liste.length===0?<p className="small">Aucun {owner?'propriétaire':'client'} enregistré.</p>:<ul className="reference-list">{liste.map((p,i)=><li key={p.ID??p.id??i}><span className="table-avatar"><Icon name="users" size={18}/></span><span><strong>{p.Nom??p.nom}</strong>{!owner&&interfacePrivee&&(p.Telephone??p.telephone)&&<span className="cell-subtitle">{p.Telephone??p.telephone}</span>}</span></li>)}</ul>}
    </div>}
    <div className="form-section" style={{borderTop:'1px solid var(--bord)'}}>
      <h3 style={{marginBottom:13}}>Ajouter {owner?'un propriétaire':'un client'}</h3>
      <form className="inline-form" onSubmit={ajouter}>
        <div className="champ"><label htmlFor={type+'-nom'}>Nom {owner?'du propriétaire':'du client'}</label><input id={type+'-nom'} type="text" value={nomNouveau} onChange={e=>setNomNouveau(e.target.value)} placeholder={placeholder} required/></div>
        {!owner&&interfacePrivee&&<div className="champ"><label htmlFor="client-phone">Téléphone (facultatif)</label><input id="client-phone" type="tel" value={telephoneNouveau} onChange={e=>setTelephoneNouveau(e.target.value)} placeholder="+243…"/></div>}
        <button className="btn-principal" type="submit" disabled={ajout||!nomNouveau.trim()}><Icon name="plus" size={16}/>{ajout?'Ajout…':'Ajouter'}</button>
      </form>
      <FormError message={erreur}/>{message&&<p className="notice-success" role="status">{message}</p>}
    </div>
  </Panel>
}
function SectionPIN(){
  const [ancienPIN,setAncienPIN]=useState(''),[nouveauPIN,setNouveauPIN]=useState('')
  const [envoi,setEnvoi]=useState(false),[message,setMessage]=useState(''),[erreur,setErreur]=useState('')
  async function changer(e){
    e.preventDefault()
    if(nouveauPIN.length<4){setErreur('Le PIN doit avoir au moins 4 chiffres');return}
    setEnvoi(true);setErreur('');setMessage('')
    const {erreur:err}=await post('/utilisateurs/moi/pin',{ancien_pin:ancienPIN,nouveau_pin:nouveauPIN})
    setEnvoi(false)
    if(err){setErreur(err);return}
    setMessage('PIN mis à jour avec succès');setAncienPIN('');setNouveauPIN('')
  }
  return <Panel title="Sécurité" subtitle="Modifiez votre PIN d’administrateur."><div className="form-section"><form onSubmit={changer}>
    <div className="form-grid">
      <div className="champ"><label htmlFor="ancien_pin">PIN actuel</label><input id="ancien_pin" type="password" inputMode="numeric" pattern="[0-9]*" value={ancienPIN} onChange={e=>setAncienPIN(e.target.value)} maxLength={8} required/></div>
      <div className="champ"><label htmlFor="nouveau_pin">Nouveau PIN</label><input id="nouveau_pin" type="password" inputMode="numeric" pattern="[0-9]*" value={nouveauPIN} onChange={e=>setNouveauPIN(e.target.value)} minLength={4} maxLength={8} required/></div>
    </div>
    <FormError message={erreur}/>{message&&<p className="notice-success" role="status">{message}</p>}
    <button className="btn-principal" type="submit" disabled={envoi} style={{marginTop:14}}>{envoi?'Mise à jour…':'Changer le PIN'}</button>
  </form></div></Panel>
}
export function Parametres(){
  return <div className="page"><PageHeader title="Paramètres" subtitle="Gérez les référentiels nécessaires au suivi de votre activité."/>
    <div className="two-cols"><SectionContacts type="proprietaires"/><SectionContacts type="clients"/></div>
    {interfacePrivee&&<SectionPIN/>}
    {!interfacePrivee&&<Panel title="Confidentialité de la démonstration"><div className="panel-body"><p className="muted">Les données sont partagées. Utilisez uniquement des noms fictifs ; aucun numéro de téléphone ni donnée personnelle ne doit être saisi.</p></div></Panel>}
  </div>
}
