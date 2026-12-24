import { useState, useEffect, useCallback } from 'react'
import { get, post } from '../utils/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { GestionAcces } from './GestionAcces.jsx'
import { Spinner } from '../components/Spinner.jsx'
import { PageHeader, Panel, Icon, EmptyState, ErrorState, FormError } from '../components/Ui.jsx'

function SectionContacts({type}) {
  const {owner:canEdit}=useAuth()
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
    if(!canEdit||!nomNouveau.trim())return
    setAjout(true);setErreur('');setMessage('')
    const nom=nomNouveau.trim()
    const telephone=!owner?telephoneNouveau.trim()||undefined:undefined
    const {data,erreur:err}=await post(endpoint,owner?{nom}:{nom,telephone})
    setAjout(false)
    if(err){setErreur(err);return}
    if(data){setListe(l=>[...l,{...data,Nom:nom,Telephone:telephone}]);setMessage('Contact ajouté.')}

    setNomNouveau('');setTelephoneNouveau('')
  }
  const placeholder=owner?'Nom du propriétaire':'Nom du client'
  return <Panel title={title} subtitle={owner?'Associés et propriétaires des lots.':'Clients utilisés pour les ventes à crédit.'} action={<button className="btn-link" onClick={charger}><Icon name="refresh" size={16}/>Actualiser</button>}>
    {chargement?<Spinner/>:erreurListe?<ErrorState message={erreurListe} onRetry={charger}/>:<div className="panel-body">
      {liste.length===0?<p className="small">Aucun {owner?'propriétaire':'client'} enregistré.</p>:<ul className="reference-list">{liste.map((p,i)=><li key={p.ID??p.id??i}><span className="table-avatar"><Icon name="users" size={18}/></span><span><strong>{p.Nom??p.nom}</strong>{!owner&&(p.Telephone??p.telephone)&&<span className="cell-subtitle">{p.Telephone??p.telephone}</span>}</span></li>)}</ul>}
    </div>}
    {canEdit&&<div className="form-section" style={{borderTop:'1px solid var(--bord)'}}>
      <h3 style={{marginBottom:13}}>Ajouter {owner?'un propriétaire':'un client'}</h3>
      <form className="inline-form" onSubmit={ajouter}>
        <div className="champ"><label htmlFor={type+'-nom'}>Nom {owner?'du propriétaire':'du client'}</label><input id={type+'-nom'} type="text" value={nomNouveau} onChange={e=>setNomNouveau(e.target.value)} placeholder={placeholder} required/></div>
        {!owner&&<div className="champ"><label htmlFor="client-phone">Téléphone (facultatif)</label><input id="client-phone" type="tel" value={telephoneNouveau} onChange={e=>setTelephoneNouveau(e.target.value)} placeholder="+243…"/></div>}
        <button className="btn-principal" type="submit" disabled={ajout||!nomNouveau.trim()}><Icon name="plus" size={16}/>{ajout?'Ajout…':'Ajouter'}</button>
      </form>
      <FormError message={erreur}/>{message&&<p className="notice-success" role="status">{message}</p>}
    </div>}
  </Panel>
}
export function Parametres(){
 const {owner}=useAuth()
 return <div className="page"><PageHeader title="Paramètres" subtitle={owner?"Gérez les référentiels nécessaires au suivi de votre activité.":"Consultez les référentiels de cette exploitation."}/>
    <div className="two-cols"><SectionContacts type="proprietaires"/><SectionContacts type="clients"/></div>
    <GestionAcces/>
  </div>
}
