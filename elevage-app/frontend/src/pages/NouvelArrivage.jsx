import {useAuth} from '../context/AuthContext.jsx'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, post, formatCts } from '../utils/api.js'

import { PageHeader, Panel, Icon, FormError, FormFooter } from '../components/Ui.jsx'
import { nombre } from '../utils/presentation.js'

export function NouvelArrivage() {
  const navigate = useNavigate()
  const {session}=useAuth()
  const [proprietaires, setProprietaires] = useState([])
  const [erreurProprietaires,setErreurProprietaires]=useState('')
  const [chargeProprietaires,setChargeProprietaires]=useState(true)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  const [recuLe, setRecuLe] = useState(new Date().toISOString().slice(0, 10))
  const [effectif, setEffectif] = useState('')
  const [prixUnit, setPrixUnit] = useState('')
  const [notes, setNotes] = useState('')
  const [parts, setParts] = useState([{ proprietaireId: '', effectif: '' }])

  useEffect(() => {
    get('/proprietaires').then(({ data,erreur }) => {
      if (data) {setProprietaires(data);if(session.workspace.proprietaire_id!=null&&data.some(p=>String(p.ID??p.id)===String(session.workspace.proprietaire_id)))setParts(p=>p.length===1&&!p[0].proprietaireId?[{...p[0],proprietaireId:String(session.workspace.proprietaire_id)}]:p)}
      if(erreur)setErreurProprietaires(erreur)
      setChargeProprietaires(false)
    })
  }, [])

  function ajouterPart() {
    setParts(p => [...p, { proprietaireId: '', effectif: '' }])
  }

  function mettreAJourPart(i, champ, val) {
    setParts(p => p.map((part, idx) => idx === i ? { ...part, [champ]: val } : part))
  }

  function supprimerPart(i) {
    setParts(p => p.filter((_, idx) => idx !== i))
  }

  async function soumettre(e) {
    e.preventDefault()
    setErreur('')

    const eff = parseInt(effectif, 10)
    const prix = Math.round(parseFloat(prixUnit) * 100)
    if (!eff || eff <= 0) { setErreur('Effectif invalide'); return }
    if (isNaN(prix) || prix < 0) { setErreur('Prix invalide'); return }

    const partsValides = parts.filter(p => p.proprietaireId && p.effectif)
    if(partsValides.length!==parts.length){setErreur('Complétez chaque part ou supprimez-la.');return}
    if (partsValides.length === 0) { setErreur('Ajoutez au moins une part'); return }

    const sommeParts = partsValides.reduce((s, p) => s + parseInt(p.effectif, 10), 0)
    if (sommeParts !== eff) {
      setErreur(`La somme des parts (${sommeParts}) ≠ effectif total (${eff})`)
      return
    }

    setEnvoi(true)
    const { erreur: err } = await post('/arrivages', {
      recu_le: recuLe,
      effectif_initial: eff,
      prix_unitaire_cts: prix,
      notes,
      parts: partsValides.map(p => ({
        proprietaire_id: parseInt(p.proprietaireId, 10),
        effectif: parseInt(p.effectif, 10),
      })),
    })
    setEnvoi(false)
    if (err) { setErreur(err); return }
    navigate('/', { replace: true })
  }

  const sommeParts = parts.reduce((s, p) => s + (parseInt(p.effectif, 10) || 0), 0)
  const eff = parseInt(effectif, 10) || 0

  const prix= Math.round(parseFloat(prixUnit)*100)
  const total=eff>0&&Number.isFinite(prix)&&prix>=0?eff*prix:null
  const pct=eff>0?Math.max(0,Math.min(100,sommeParts/eff*100)):0
  return <div className="page">
    <PageHeader title="Nouvel arrivage" subtitle="Enregistrez un lot et répartissez l’effectif entre ses propriétaires." back={{to:'/',label:'Tous les lots'}}/>
    <form className="form-layout" onSubmit={soumettre}>
      <div className="form-main">
        <Panel title="Informations du lot" subtitle="Saisissez les données de réception.">
          <div className="form-section"><div className="form-grid">
            <div className="champ"><label htmlFor="recu_le">Date d’arrivée</label><input id="recu_le" type="date" value={recuLe} onChange={e=>setRecuLe(e.target.value)} required/></div>
            <div className="champ"><label htmlFor="effectif">Effectif total (bêtes)</label><input id="effectif" type="number" min="1" value={effectif} onChange={e=>setEffectif(e.target.value)} placeholder="Ex. 100" inputMode="numeric" required/></div>
            <div className="champ"><label htmlFor="prix">Prix unitaire (USD)</label><input id="prix" type="number" min="0" step="0.01" value={prixUnit} onChange={e=>setPrixUnit(e.target.value)} placeholder="Ex. 1,50" inputMode="decimal" required/></div>
            <div className="champ"><label htmlFor="notes">Note du lot <span className="small">(facultatif)</span></label><input id="notes" type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Ex. Lot de décembre"/></div>
          </div></div>
        </Panel>
        <Panel title="Répartition des propriétaires" subtitle="L’effectif réparti doit être égal à l’effectif reçu.">
          <div className="form-section">
            {chargeProprietaires&&<p className="small">Chargement des propriétaires…</p>}
            <FormError message={erreurProprietaires}/>
            {!chargeProprietaires&&!erreurProprietaires&&proprietaires.length===0&&<p className="small">Aucun propriétaire. Ajoutez-en un dans Paramètres.</p>}
            {parts.map((p,i)=><div key={i} className="part-row">
              <div className="champ"><label htmlFor={'owner-'+i}>Propriétaire {i+1}</label><select id={'owner-'+i} value={p.proprietaireId} onChange={e=>mettreAJourPart(i,'proprietaireId',e.target.value)} required><option value="">Choisir…</option>{proprietaires.map(pr=><option key={pr.ID??pr.id} value={pr.ID??pr.id}>{pr.Nom??pr.nom}</option>)}</select></div>
              <div className="champ"><label htmlFor={'part-'+i}>Bêtes</label><input id={'part-'+i} type="number" min="1" value={p.effectif} onChange={e=>mettreAJourPart(i,'effectif',e.target.value)} placeholder="Ex. 50" inputMode="numeric" required/></div>
              {parts.length>1&&<button type="button" className="part-remove" aria-label={'Supprimer le propriétaire '+(i+1)} onClick={()=>supprimerPart(i)}>×</button>}
            </div>)}
            <button className="btn-link" type="button" onClick={ajouterPart}><Icon name="plus" size={16}/>Ajouter un propriétaire</button>
            <FormError message={erreur}/>
          </div>
          <FormFooter cancel="/"><button className="btn-principal" type="submit" disabled={envoi||chargeProprietaires||!!erreurProprietaires}>{envoi?'Enregistrement…':"Enregistrer l’arrivage"}</button></FormFooter>
        </Panel>
      </div>
      <aside className="form-side"><Panel title="Récapitulatif">
        <div className="panel-body"><div className="summary-list">
          <div className="summary-row"><span>Effectif total</span><strong>{eff>0?nombre(eff)+' bêtes':'—'}</strong></div>
          <div className="summary-row"><span>Prix unitaire</span><strong>{Number.isFinite(prix)&&prix>=0?formatCts(prix):'—'}</strong></div>
          <div className="summary-row summary-total"><span>Coût initial estimé</span><strong>{total!==null?formatCts(total):'—'}</strong></div>
          <div className="summary-row"><span>Effectif réparti</span><strong>{nombre(sommeParts)} / {nombre(eff)}</strong></div>
          <div className="barre-part"><div className="barre-part-fill" style={{width:pct+'%'}}/></div>
          {eff>0&&<p className={'small '+(sommeParts===eff?'text-green':'text-warning')}>{sommeParts===eff?'Répartition complète.':'Vérifiez la répartition des parts.'}</p>}
        </div></div>
      </Panel></aside>
    </form>
  </div>
}
