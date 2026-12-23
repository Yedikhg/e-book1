import { useEffect, useState } from 'react'
import { activerSynchronisation, lireFileAttente, synchroniser, configurerAccesPrive, interfacePrivee, get } from './utils/api.js'
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom'
import { Aujourd_hui } from './pages/Aujourd_hui.jsx'
import { NouvelArrivage } from './pages/NouvelArrivage.jsx'
import { LeLot } from './pages/LeLot.jsx'
import { SaisieMortalite } from './pages/SaisieMortalite.jsx'
import { EnregistrerVente } from './pages/EnregistrerVente.jsx'
import { EnregistrerPaiement } from './pages/EnregistrerPaiement.jsx'
import { ListeVentes } from './pages/ListeVentes.jsx'
import { Parametres } from './pages/Parametres.jsx'

export default function App() {
  const [authorized, setAuthorized] = useState(!interfacePrivee)
  const [token, setToken] = useState('')
  const [loginError, setLoginError] = useState('')
  const [pending, setPending] = useState(lireFileAttente().length)
  const [result, setResult] = useState(null)
  const [syncing, setSyncing] = useState(false)
  function onResult(value) {
    setPending(lireFileAttente().length)
    if (value.synchronise || value.echecs) setResult(value)
  }
  async function retry() {
    setSyncing(true)
    try { onResult(await synchroniser()) } finally { setSyncing(false) }
  }
  useEffect(() => {
    if (interfacePrivee) return undefined
    const stop = activerSynchronisation(window, onResult)
    const timer = setInterval(() => setPending(lireFileAttente().length), 1000)
    return () => { stop(); clearInterval(timer) }
  }, [])
  async function authorize(e) {
    e.preventDefault()
    configurerAccesPrive(token)
    const response = await get('/arrivages')
    if (response.erreur) { configurerAccesPrive(null); setLoginError(response.erreur); return }
    setAuthorized(true);setToken('');setLoginError('')
  }
  if (!authorized) return (
    <main className="page">
      <h1>Accès administrateur</h1>
      <form onSubmit={authorize}>
        <label htmlFor="access-token">Jeton d’accès privé</label>
        <input id="access-token" type="password" autoComplete="off" required minLength={32} value={token} onChange={e => setToken(e.target.value)} />
        <button type="submit" className="btn-principal">Connexion</button>
        {loginError && <p role="alert">{loginError}</p>}
      </form>
    </main>
  )
  return (
    <BrowserRouter>
      {!interfacePrivee && <aside
        role="note"
        style={{
          background: '#fff3cd',
          color: '#664d03',
          padding: '0.75rem 1rem',
          textAlign: 'center',
          fontSize: '0.875rem',
        }}
      >
        Démonstration publique : les données sont partagées. N’y saisissez aucune donnée réelle.
      </aside>}
      {!interfacePrivee && (pending > 0 || result) && <section role="status" style={{ padding: '0.75rem', textAlign: 'center' }}>
        {pending > 0 ? <>{pending} opération(s) non confirmée(s). <button type="button" className="btn-secondaire" style={{ width: 'auto' }} onClick={retry} disabled={syncing}>Réessayer</button></> : result?.synchronise ? 'Opérations synchronisées' : ''}
      </section>}
      <nav aria-label="Navigation principale" style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '1.5rem', padding: '1rem' }}>
        <Link to="/">Aujourd'hui</Link>
        <Link to="/ventes">Ventes</Link>
        <Link to="/parametres">Paramètres</Link>
      </nav>
      {interfacePrivee && <button type="button" className="btn-secondaire" onClick={() => { configurerAccesPrive(null); setAuthorized(false) }}>Déconnexion</button>}
      <Routes>
        <Route path="/" element={<Aujourd_hui />} />
        <Route path="/arrivages/nouveau" element={<NouvelArrivage />} />
        <Route path="/arrivages/:id" element={<LeLot />} />
        <Route path="/arrivages/:id/mortalite" element={<SaisieMortalite />} />
        <Route path="/arrivages/:id/vente" element={<EnregistrerVente />} />
        <Route path="/ventes" element={<ListeVentes />} />
        <Route path="/ventes/:venteId/paiement" element={<EnregistrerPaiement />} />
        <Route path="/parametres" element={<Parametres />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
