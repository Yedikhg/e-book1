import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { get, post, formatCts } from '../utils/api.js'
import { Spinner } from '../components/Spinner.jsx'
import { PageHeader, Panel, Icon, FormError, FormFooter, ErrorState } from '../components/Ui.jsx'

export function EnregistrerPaiement() {
  const { venteId } = useParams()
  const navigate = useNavigate()

  const [vente, setVente] = useState(null)
  const [chargement, setChargement] = useState(true)
  const [erreurChargement, setErreurChargement] = useState('')

  const [montant, setMontant] = useState('')
  const [mode, setMode] = useState('especes')
  const [reference, setReference] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  function charger() {
    setChargement(true);setErreurChargement('')
    get(`/ventes/${venteId}`).then(({ data, erreur: err }) => {
      setChargement(false)
      if (err || !data) { setErreurChargement(err || 'Vente introuvable'); return }
      setVente(data)
      // Pré-remplir avec le reste à payer
      const reste = data.ResteCts ?? data.reste_cts ?? 0
      setMontant((reste / 100).toFixed(2))
    })
  }
  useEffect(() => { charger() }, [venteId])

  const back={to:'/ventes',label:'Historique des ventes'}
  if(chargement||erreurChargement||!vente) return <div className="page"><PageHeader title="Encaisser un paiement" back={back}/><Panel>{chargement?<Spinner/>:<ErrorState message={erreurChargement||'Vente introuvable'} onRetry={charger}/>}</Panel></div>

  const totalCts = vente.TotalCts ?? vente.total_cts ?? 0
  const payeCts = vente.PayeCts ?? vente.paye_cts ?? 0
  const resteCts = vente.ResteCts ?? vente.reste_cts ?? 0
  const clientNom = vente.ClientNom ?? vente.client_nom ?? 'Client inconnu'

  async function soumettre(e) {
    e.preventDefault()
    setErreur('')

    const montantCts = Math.round(parseFloat(montant) * 100)
    if (isNaN(montantCts) || montantCts <= 0) { setErreur('Montant invalide'); return }
    if (montantCts > resteCts) { setErreur(`Le montant dépasse le reste dû (${formatCts(resteCts)})`); return }

    setEnvoi(true)
    const { erreur: err } = await post(`/ventes/${venteId}/paiements`, {
      montant_cts: montantCts,
      mode_paiement: mode,
      reference: reference || undefined,
    })
    setEnvoi(false)
    if (err) { setErreur(err); return }
    navigate("/ventes",{replace:true})
  }

  const montantCts = Math.round(parseFloat(montant) * 100) || 0
  const pct = totalCts > 0 ? Math.max(0,Math.min(100, (payeCts / totalCts) * 100)) : 0

  return <div className="page">
    <PageHeader title="Encaisser un paiement" subtitle={`Vente n°${venteId} · Enregistrez le règlement reçu du client.`} back={back}/>
    <form className="form-layout" onSubmit={soumettre}>
      <div className="form-main"><Panel title="Règlement reçu" subtitle="Indiquez le montant et le moyen de paiement effectivement utilisé.">
        <div className="form-section"><div className="form-grid">
          <div className="champ"><label htmlFor="montant">Montant encaissé (USD)</label><input id="montant" type="number" min="0.01" max={resteCts/100} step="0.01" value={montant} onChange={e=>setMontant(e.target.value)} placeholder="0.00" inputMode="decimal" required/></div>
          <div className="champ"><label htmlFor="mode">Mode de paiement</label><select id="mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="especes">Espèces</option><option value="mobile_money">Mobile money</option><option value="virement">Virement bancaire</option><option value="cheque">Chèque</option></select></div>
          {mode!=='especes'&&<div className="champ span-full"><label htmlFor="reference">Référence / numéro de transaction <span className="small">(facultatif)</span></label><input id="reference" type="text" value={reference} onChange={e=>setReference(e.target.value)} placeholder="Ex. DEMO-0001"/></div>}
        </div><FormError message={erreur}/></div>
        <FormFooter cancel="/ventes"><button type="submit" className="btn-principal" disabled={envoi||!montant||resteCts<=0}>{envoi?'Enregistrement…':`Encaisser ${montantCts>0?formatCts(montantCts):''}`}</button></FormFooter>
      </Panel></div>
      <aside className="form-side"><Panel title="Situation de la créance" subtitle={clientNom}><div className="panel-body"><div className="summary-list">
        <div className="summary-row"><span>Total de la vente</span><strong>{formatCts(totalCts)}</strong></div>
        <div className="summary-row"><span>Déjà payé</span><strong className="text-green">{formatCts(payeCts)}</strong></div>
        <div className="barre-part" role="progressbar" aria-label="Montant déjà payé" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><div className="barre-part-fill" style={{width:pct+'%'}}/></div>
        <p className="small">{pct.toFixed(0)} % déjà réglé</p>
        <div className="summary-row summary-total"><span>Reste dû</span><strong>{formatCts(resteCts)}</strong></div>
        {montantCts>0&&montantCts<=resteCts&&<div className="summary-row"><span>Reste après ce règlement</span><strong>{formatCts(resteCts-montantCts)}</strong></div>}
      </div></div></Panel></aside>
    </form>
  </div>
}
