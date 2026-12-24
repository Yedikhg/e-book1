import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { get, post, formatCts } from '../utils/api.js'
import { useEtatArrivage } from '../hooks/useArrivages.js'
import { Spinner } from '../components/Spinner.jsx'

import { PageHeader, Panel, Icon, FormError, FormFooter, ErrorState } from '../components/Ui.jsx'
import { nombre as nombreFr } from '../utils/presentation.js'

export function EnregistrerVente() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { etat, donnees, messageErreur, recharger } = useEtatArrivage(id)

  const [clients, setClients] = useState([])
  const [clientId, setClientId] = useState('')
  const [nombre, setNombre] = useState('')
  const [prixUnitCts, setPrixUnitCts] = useState('')
  const [estCredit, setEstCredit] = useState(false)
  const [dateVente, setDateVente] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    get('/clients').then(({ data }) => {
      if (data) setClients(data)
    })
  }, [])

  const back={to:`/arrivages/${id}`,label:'Revenir au lot'}
  if (etat==='chargement'||etat==='erreur') return <div className="page"><PageHeader title="Enregistrer une vente" back={back}/><Panel>{etat==='chargement'?<Spinner/>:<ErrorState message={messageErreur} onRetry={recharger}/>}</Panel></div>

  const vivantes = donnees?.Vivantes ?? donnees?.vivantes ?? 0

  async function soumettre(e) {
    e.preventDefault()
    setErreur('')

    const nb = parseInt(nombre, 10)
    if (!nb || nb <= 0) { setErreur('Nombre invalide'); return }
    if (nb > vivantes) { setErreur(`Impossible : seulement ${vivantes} bêtes vivantes`); return }

    const prix = Math.round(parseFloat(prixUnitCts) * 100)
    if (isNaN(prix) || prix < 0) { setErreur('Prix invalide'); return }

    if (estCredit && !clientId) { setErreur('Sélectionnez un client pour une vente à crédit'); return }

    setEnvoi(true)
    const { erreur: err } = await post(`/arrivages/${id}/ventes`, {
      nombre: nb,
      prix_unitaire_cts: prix,
      est_credit: estCredit,
      client_id: clientId ? parseInt(clientId, 10) : null,
      date_vente: dateVente,
      notes,
    })
    setEnvoi(false)
    if (err) { setErreur(err); return }
    navigate(`/arrivages/${id}`, { replace: true })
  }

  const quantite=parseInt(nombre,10)
  const prix=Math.round(parseFloat(prixUnitCts)*100)
  const total=Number.isFinite(quantite)&&quantite>0&&Number.isFinite(prix)&&prix>=0?quantite*prix:null
  return <div className="page">
    <PageHeader title="Enregistrer une vente" subtitle={`Lot n°${id} · Enregistrez une sortie de stock et son règlement.`} back={back}/>
    <form className="form-layout" onSubmit={soumettre}>
      <div className="form-main"><Panel title="Détails de la vente" subtitle="Les quantités et montants sont contrôlés avant validation.">
        <div className="form-section"><div className="form-grid">
          <div className="champ"><label htmlFor="date_vente">Date de vente</label><input id="date_vente" type="date" value={dateVente} onChange={e=>setDateVente(e.target.value)} required/></div>
          <div className="champ"><label htmlFor="nombre">Nombre de bêtes vendues</label><input id="nombre" type="number" min="1" max={vivantes} value={nombre} onChange={e=>setNombre(e.target.value)} placeholder="Ex. 20" inputMode="numeric" required/><span className="field-help">{nombreFr(vivantes)} bêtes disponibles</span></div>
          <div className="champ"><label htmlFor="prix">Prix unitaire (USD)</label><input id="prix" type="number" min="0" step="0.01" value={prixUnitCts} onChange={e=>setPrixUnitCts(e.target.value)} placeholder="Ex. 3,50" inputMode="decimal" required/></div>
          <div className="champ"><label htmlFor="notes">Note <span className="small">(facultatif)</span></label><input id="notes" type="text" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Ex. Marché central"/></div>
        </div></div>
        <div className="form-section"><div className="form-section-title"><h3>Mode de règlement</h3><p>Par défaut, la vente est réglée immédiatement en espèces.</p></div>
          <div className="check-field"><input id="credit" type="checkbox" checked={estCredit} onChange={e=>setEstCredit(e.target.checked)}/><label htmlFor="credit" className="field-label">Vente à crédit<span className="field-help">Le client pourra régler ultérieurement.</span></label></div>
          {estCredit&&<div className="champ" style={{marginTop:15}}><label htmlFor="client">Client</label><select id="client" value={clientId} onChange={e=>setClientId(e.target.value)} required><option value="">Choisir un client…</option>{clients.map(c=><option key={c.ID??c.id} value={c.ID??c.id}>{c.Nom??c.nom}</option>)}</select>{clients.length===0&&<span className="field-help">Aucun client disponible. Ajoutez-en dans Paramètres.</span>}</div>}
          <FormError message={erreur}/>
        </div>
        <FormFooter cancel={back.to}><button type="submit" className="btn-principal" disabled={envoi}>{envoi?'Enregistrement…':'Enregistrer la vente'}</button></FormFooter>
      </Panel></div>
      <aside className="form-side"><Panel title="Récapitulatif de vente"><div className="panel-body"><div className="summary-list">
        <div className="summary-row"><span>Stock disponible</span><strong className="text-green">{nombreFr(vivantes)} bêtes</strong></div>
        <div className="summary-row"><span>Quantité vendue</span><strong>{quantite>0?nombreFr(quantite):'—'}</strong></div>
        <div className="summary-row"><span>Prix unitaire</span><strong>{Number.isFinite(prix)&&prix>=0?formatCts(prix):'—'}</strong></div>
        <div className="summary-row"><span>Règlement</span><strong>{estCredit?'À crédit':'Au comptant'}</strong></div>
        <div className="summary-row summary-total"><span>Total estimé</span><strong>{total!==null?formatCts(total):'—'}</strong></div>
      </div></div></Panel></aside>
    </form>
  </div>
}
