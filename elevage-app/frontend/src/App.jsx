import { useEffect, useState } from 'react'
import { activerSynchronisation, lireFileAttente, synchroniser, configurerAccesPrive, interfacePrivee, get } from './utils/api.js'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { Brand, Icon } from './components/Ui.jsx'
import { Aujourd_hui } from './pages/Aujourd_hui.jsx'
import { NouvelArrivage } from './pages/NouvelArrivage.jsx'
import { LeLot } from './pages/LeLot.jsx'
import { SaisieMortalite } from './pages/SaisieMortalite.jsx'
import { EnregistrerVente } from './pages/EnregistrerVente.jsx'
import { EnregistrerPaiement } from './pages/EnregistrerPaiement.jsx'
import { ListeVentes } from './pages/ListeVentes.jsx'
import { Rapports } from './pages/Rapports.jsx'
import { SuiviLot } from './pages/SuiviLot.jsx'
import { Parametres } from './pages/Parametres.jsx'

const navItems = [
  {to:'/', label:'Vue d’ensemble', short:'Accueil', icon:'dashboard', active: p => p==='/'||p.startsWith('/arrivages')},
  {to:'/ventes', label:'Ventes & créances', short:'Ventes', icon:'sales', active: p => p.startsWith('/ventes')},
  {to:'/rapports', label:'Rapports', short:'Rapports', icon:'chart', active: p => p.startsWith('/rapports')},
  {to:'/parametres', label:'Paramètres', short:'Paramètres', icon:'settings', active: p => p.startsWith('/parametres')},
]
function Navigation({mobile=false}) {
  const {pathname}=useLocation()
  return <nav className={mobile?'mobile-nav':'nav-list'} aria-label={mobile?'Navigation mobile':'Navigation principale'}>
    {navItems.map(item => {const active=item.active(pathname); return <Link key={item.to} to={item.to} className={'nav-item'+(active?' active':'')} aria-current={active?'page':undefined}><Icon name={item.icon} size={20}/><span>{mobile?item.short:item.label}</span></Link>})}
  </nav>
}
function Shell({children,logout}) {
  const {pathname}=useLocation()
  const selected=navItems.find(item=>item.active(pathname))||navItems[0]
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand/>
      <p className="nav-group-label">Gestion quotidienne</p>
      <Navigation/>
      <div className="sidebar-bottom">
        <strong>Élevage · {interfacePrivee?'Administrateur':'Démonstration'}</strong>
        <p>{interfacePrivee?'Espace privé de gestion.':'Espace de découverte, données fictives.'}</p>
        {interfacePrivee&&<button className="btn-link" onClick={logout}><Icon name="logout" size={16}/>Déconnexion</button>}
      </div>
    </aside>
    <main className="workspace">
      <div className="topbar">
        <span className="topbar-brand"><Brand/></span>
        <span className="breadcrumb">Gestion quotidienne <Icon name="arrow" size={14}/> <b>{selected.label}</b></span>
        {interfacePrivee ? <button className="btn-link top-tag" onClick={logout}><Icon name="logout" size={16}/>Déconnexion</button>:<span className="top-tag"><Icon name="bird" size={17}/>Poulets de chair</span>}
      </div>
      <div className="content-area">{children}</div>
    </main>
    <Navigation mobile/>
  </div>
}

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
    <main className="login-page">
      <section className="login-aside">
        <div className="brand"><span className="brand-mark"><Icon name="bird" size={25}/></span><span><b>Élevage</b><small>Gestion avicole</small></span></div>
        <div><h2>La gestion de votre élevage, au quotidien.</h2><p className="login-message">Suivez vos lots, vos ventes et vos encaissements depuis un espace sécurisé.</p></div>
      </section>
      <section className="login-main"><div className="login-box">
        <h1>Accès administrateur</h1><p className="page-subtitle">Connectez-vous à votre espace privé.</p>
        <form onSubmit={authorize} style={{marginTop:22}}><div className="champ">
          <label htmlFor="access-token">Jeton d’accès privé</label>
          <input id="access-token" type="password" autoComplete="off" required minLength={32} value={token} onChange={e => setToken(e.target.value)}/>
        </div>
        {loginError&&<p className="form-error" role="alert">{loginError}</p>}
        <button type="submit" className="btn-principal">Connexion</button></form>
      </div></section>
    </main>
  )
  return (
    <BrowserRouter>
      <Shell logout={()=>{configurerAccesPrive(null);setAuthorized(false)}}>
      {!interfacePrivee&&<aside className="demo-banner" role="note"><Icon name="info" size={18}/><span><strong>Démonstration publique.</strong> Données fictives et partagées. N’y saisissez aucune donnée réelle ou personnelle.</span></aside>}
      {!interfacePrivee&&(pending>0||result?.synchronise>0)&&<section role="status" className={'sync-note'+(pending>0?' pending':'')}><span>{pending>0? pending+' opération(s) non confirmée(s).':'Opérations synchronisées.'}</span>{pending>0&&<button className="btn-secondaire btn-small" type="button" onClick={retry} disabled={syncing}><Icon name="refresh" size={15}/>{syncing?'Synchronisation…':'Réessayer'}</button>}</section>}
      <Routes>
        <Route path="/" element={<Aujourd_hui />} />
        <Route path="/arrivages/nouveau" element={<NouvelArrivage />} />
        <Route path="/arrivages/:id" element={<LeLot />} />
        <Route path="/arrivages/:id/mortalite" element={<SaisieMortalite />} />
        <Route path="/arrivages/:id/vente" element={<EnregistrerVente />} />
        <Route path="/ventes" element={<ListeVentes />} />
        <Route path="/ventes/:venteId/paiement" element={<EnregistrerPaiement />} />
        <Route path="/rapports" element={<Rapports/>} />
        <Route path="/arrivages/:id/suivi" element={<SuiviLot/>} />
        <Route path="/parametres" element={<Parametres />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Shell>
    </BrowserRouter>
  )
}
