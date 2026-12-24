import { useEffect, useState, useCallback, useRef } from 'react'
import { configurerAccesPrive, configurerExpirationSession, lireJeton, sessionValide, mutationEnCours, get, post } from './utils/api.js'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthContext,useAuth } from './context/AuthContext.jsx'
import { Brand, Icon } from './components/Ui.jsx'
import { Spinner } from './components/Spinner.jsx'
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
function Shell({children}) {
  const {pathname}=useLocation();const {session,owner,logout,switchWorkspace,switching,switchError}=useAuth()
  const selected=navItems.find(item=>item.active(pathname))||navItems[0]
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand/>
      <p className="nav-group-label">Gestion quotidienne</p>
      <Navigation/>
      <div className="sidebar-bottom">
        <strong>{session.workspace.nom}</strong>
        <p>{session.account.nom} · {owner?'Propriétaire':'Lecture seule'}</p>
        <button className="btn-link" onClick={logout}><Icon name="logout" size={16}/>Déconnexion</button>
      </div>
    </aside>
    <main className="workspace">
      <div className="topbar">
        <span className="topbar-brand"><Brand/></span>
        <span className="breadcrumb">Gestion quotidienne <Icon name="arrow" size={14}/> <b>{selected.label}</b></span>
        <button className="btn-link top-tag" onClick={logout}><Icon name="logout" size={16}/>Déconnexion</button>
      </div>
      <div className="content-area">
        <section className="workspace-context" aria-label="Exploitation active">
          <div><strong>{session.workspace.nom}</strong><span className={'badge '+(owner?'success':'neutral')}>{owner?'Propriétaire':'Lecture seule'}</span></div>
          {session.workspaces.length>1&&<label className="workspace-picker">Changer d’exploitation <select aria-label="Changer d’exploitation" value={String(session.workspace.id)} disabled={switching} onChange={e=>switchWorkspace(Number(e.target.value))}>{session.workspaces.map(w=><option key={w.id} value={w.id}>{w.nom} · {w.role==='owner'?'Propriétaire':'Lecture seule'}</option>)}</select></label>}
          {switchError&&<p className="form-error" role="alert">{switchError}</p>}
        </section>
        {children}
      </div>
    </main>
    <Navigation mobile/>
  </div>
}
function Login({onAuthenticated,initialError=''}){
  const [mode,setMode]=useState('login'),[form,setForm]=useState({nom:'',email:'',password:'',exploitation:'',invitation:''}),[invite,setInvite]=useState(false),[error,setError]=useState(initialError),[busy,setBusy]=useState(false)
  const field=(key,value)=>setForm(f=>({...f,[key]:value}))
  function choose(value){setMode(value);setError('');field('password','')}
  useEffect(()=>{setError(initialError)},[initialError])
  async function submit(e){
    e.preventDefault();setError('');const email=form.email.trim(), password=form.password
    if(mode==='register'){
      const bytes=new TextEncoder().encode(password).length
      if(bytes<12||bytes>72){setError('Le mot de passe doit contenir 12 à 72 octets.');return}
      if(invite&&!/^[A-Za-z0-9_-]{43}$/.test(form.invitation.trim())){setError('Code d’invitation invalide (43 caractères).');return}
    }
    setBusy(true)
    try {
      const body=mode==='login'?{email,password}:{nom:form.nom.trim(),email,password,exploitation:invite?'':form.exploitation.trim(),...(invite?{invitation:form.invitation.trim()}:{})}
      const r=await post('/auth/'+mode,body)
      if(r.erreur){setError(r.erreur);return}
      if(!sessionValide(r.data)){setError('Réponse de session incomplète. Reconnectez-vous.');return}
      field('password','');field('invitation','');onAuthenticated(r.data)
    } finally {setBusy(false)}
  }
  return <main className="login-page">
    <section className="login-aside"><div className="brand"><span className="brand-mark"><Icon name="bird" size={25}/></span><span><b>Élevage</b><small>Gestion avicole</small></span></div><div><h2>La gestion de votre élevage, au quotidien.</h2><p className="login-message">Suivez vos lots, vos ventes et vos encaissements depuis un espace sécurisé.</p></div></section>
    <section className="login-main"><div className="login-box">
      <h1>{mode==='login'?'Connexion':'Créer un compte'}</h1><p className="page-subtitle">Votre exploitation, vos données privées.</p>
      <div className="pills" style={{marginTop:18}}><button className={'pill '+(mode==='login'?'active':'')} type="button" aria-pressed={mode==='login'} onClick={()=>choose('login')} disabled={busy}>Se connecter</button><button className={'pill '+(mode==='register'?'active':'')} type="button" aria-pressed={mode==='register'} onClick={()=>choose('register')} disabled={busy}>S’inscrire</button></div>
      <form onSubmit={submit} style={{marginTop:22}}>
        {mode==='register'&&<div className="champ"><label htmlFor="account-name">Votre nom</label><input id="account-name" autoComplete="name" required value={form.nom} onChange={e=>field('nom',e.target.value)} maxLength={120}/></div>}
        <div className="champ"><label htmlFor="account-email">Adresse e-mail</label><input id="account-email" type="email" autoComplete="username" required value={form.email} onChange={e=>field('email',e.target.value)} maxLength={254}/></div>
        <div className="champ"><label htmlFor="account-password">Mot de passe</label><input id="account-password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='register'?12:undefined} maxLength={72} value={form.password} onChange={e=>field('password',e.target.value)}/>{mode==='register'&&<p className="small">12 à 72 octets. Les caractères accentués peuvent occuper plusieurs octets.</p>}</div>
        {mode==='register'&&<><label className="invite-option"><input type="checkbox" checked={invite} onChange={e=>setInvite(e.target.checked)}/> J’ai un code d’invitation</label>{invite?<div className="champ"><label htmlFor="invite-code">Code d’invitation</label><input id="invite-code" autoComplete="off" value={form.invitation} onChange={e=>field('invitation',e.target.value)} required maxLength={43}/><p className="small">Le code est lié à votre e-mail et est utilisable une seule fois pendant 48 h.</p></div>:<div className="champ"><label htmlFor="workspace-name">Nom de l’exploitation</label><input id="workspace-name" value={form.exploitation} onChange={e=>field('exploitation',e.target.value)} required maxLength={160}/></div>}</>}
        {error&&<p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn-principal" disabled={busy}>{busy?'Connexion…':mode==='login'?'Connexion':invite?'Rejoindre l’exploitation':'Créer mon exploitation'}</button>
      </form>
    </div></section>
  </main>
}
function RequireOwner({children}){const {owner}=useAuth();return owner?children:<Navigate to="/" replace/>}
function SessionApp(){
  const navigate=useNavigate();const navigateRef=useRef(navigate);navigateRef.current=navigate
  const [session,setSession]=useState(null),[restoring,setRestoring]=useState(true),[loginError,setLoginError]=useState(''),[switching,setSwitching]=useState(false),[switchError,setSwitchError]=useState(''),[revision,setRevision]=useState(0)
  const clear=useCallback((message='')=>{configurerAccesPrive(null);setSession(null);setRestoring(false);setLoginError(message);setSwitchError('');navigateRef.current('/login',{replace:true})},[])
  const apply=useCallback(data=>{if(!sessionValide(data))return false;configurerAccesPrive(data.token,data.workspace.role);setSession({account:data.account,workspace:data.workspace,workspaces:data.workspaces});setRevision(r=>r+1);setLoginError('');setSwitchError('');setRestoring(false);navigateRef.current('/',{replace:true});return true},[])
  useEffect(()=>{
    let alive=true;configurerExpirationSession(()=>{if(alive)clear('Session expirée. Reconnectez-vous.')})
    const saved=lireJeton();if(!saved){configurerAccesPrive(null);setRestoring(false);navigateRef.current('/login',{replace:true});return ()=>{alive=false;configurerExpirationSession(()=>{})}}
    configurerAccesPrive(saved)
    get('/auth/me').then(r=>{if(!alive)return;if(!r.erreur&&sessionValide(r.data,false)){configurerAccesPrive(saved,r.data.workspace.role);setSession({account:r.data.account,workspace:r.data.workspace,workspaces:r.data.workspaces});setRestoring(false);if(window.location.pathname==='/login')navigateRef.current('/',{replace:true})}else clear(r.erreur||'Session invalide. Reconnectez-vous.')})
    return ()=>{alive=false;configurerExpirationSession(()=>{})}
  },[clear])
  // A revoked reader with an already rendered page is signed out promptly.
  // Existing requests are left intact; only 401 expires the current token.
  useEffect(()=>{
    if(!session)return
    let checking=false,alive=true
    async function check(){
      if(!alive||checking||document.visibilityState==='hidden')return
      checking=true
      try{await get('/auth/me')}finally{checking=false}
    }
    window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check)
    const timer=setInterval(check,30000)
    return()=>{alive=false;window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);clearInterval(timer)}
  },[session?.workspace.id,revision])
  async function logout(){setSession(null);setRestoring(true);try{await post('/auth/logout',{})}finally{clear()}}
  async function changeWorkspace(path,body){
    if(mutationEnCours())return {erreur:'Attendez la confirmation de l’opération en cours.'}
    setSwitching(true);setSwitchError('')
    try{const r=await post(path,body);if(r.erreur)return r;if(!apply(r.data)){clear('Réponse de session invalide. Reconnectez-vous.');return {erreur:'Réponse de session invalide. Reconnectez-vous.'}};return r}finally{setSwitching(false)}
  }
  async function switchWorkspace(id){if(!Number.isSafeInteger(id)||id<=0)return;const r=await changeWorkspace('/auth/switch',{workspace_id:id});if(r.erreur)setSwitchError(r.erreur)}
  async function acceptInvitation(code){return changeWorkspace('/auth/invitations/accept',{code:code.trim()})}
  if(restoring)return <main className="login-page"><section className="login-main"><Spinner/><p className="small">Vérification de votre session…</p></section></main>
  if(!session)return <Login initialError={loginError} onAuthenticated={apply}/>
  const context={session,owner:session.workspace.role==='owner',switchWorkspace,acceptInvitation,switching,switchError,logout}
  return <AuthContext.Provider value={context}><Shell><div key={session.workspace.id+':'+revision}><Routes>
    <Route path="/" element={<Aujourd_hui/>}/>
    <Route path="/arrivages/nouveau" element={<RequireOwner><NouvelArrivage/></RequireOwner>}/>
    <Route path="/arrivages/:id" element={<LeLot/>}/>
    <Route path="/arrivages/:id/mortalite" element={<RequireOwner><SaisieMortalite/></RequireOwner>}/>
    <Route path="/arrivages/:id/vente" element={<RequireOwner><EnregistrerVente/></RequireOwner>}/>
    <Route path="/ventes" element={<ListeVentes/>}/>
    <Route path="/ventes/:venteId/paiement" element={<RequireOwner><EnregistrerPaiement/></RequireOwner>}/>
    <Route path="/rapports" element={<Rapports/>}/>
    <Route path="/arrivages/:id/suivi" element={<SuiviLot/>}/>
    <Route path="/parametres" element={<Parametres/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></div></Shell></AuthContext.Provider>
}
export default function App(){return <BrowserRouter><SessionApp/></BrowserRouter>}
