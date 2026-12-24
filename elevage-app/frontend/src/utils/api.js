const ENV = import.meta.env || {}
const API_HOST = ENV.VITE_API_HOST?.trim()
const BASE = ENV.VITE_API_URL || (API_HOST ? `https://${API_HOST}/api` : '/api')
const TOKEN_KEY='elevage_session_token'
const legacyKeys=['elevage_cache','elevage_queue','user_id','elevage_token','elevage_access_token','elevage_session','access-token','token']
let tokenPrive=null, rolePrive=null, generation=0, onExpired=()=>{}, mutations=0
let controller=new AbortController()
export const interfacePrivee=true
function purgeLegacy(){
 for(const name of ['localStorage','sessionStorage']) {
  try { const storage=globalThis[name];for(const key of legacyKeys) storage?.removeItem(key) } catch { /* storage may be blocked by browser */ }
 }
 try{globalThis.localStorage?.removeItem(TOKEN_KEY)}catch{}
}
export function lireJeton(){try{return globalThis.sessionStorage?.getItem(TOKEN_KEY)||null}catch{return null}}
export function configurerAccesPrive(token,role=null){
 generation++;controller.abort();controller=new AbortController();tokenPrive=typeof token==='string'&&token.trim()?token:null;rolePrive=role;purgeLegacy();
 try{if(tokenPrive)globalThis.sessionStorage?.setItem(TOKEN_KEY,tokenPrive);else globalThis.sessionStorage?.removeItem(TOKEN_KEY)}catch{}
}
export function configurerExpirationSession(handler){onExpired=typeof handler==='function'?handler:()=>{}}
export function mutationEnCours(){return mutations>0}
export function sessionValide(obj,requireToken=true){
 const workspace=obj?.workspace, account=obj?.account
 return !!(obj && (!requireToken||typeof obj.token==='string'&&obj.token.length>0) && account?.id!=null && typeof account.nom==='string' && typeof account.email==='string' && workspace?.id!=null && typeof workspace.nom==='string' && ['owner','viewer'].includes(workspace.role) && Array.isArray(obj.workspaces) && obj.workspaces.some(w=>String(w.id)===String(workspace.id)&&w.role===workspace.role) && obj.workspaces.every(w=>w?.id!=null&&typeof w.nom==='string'&&['owner','viewer'].includes(w.role)))
}
function identifiantRequete(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`}
const publicAuth=new Set(['/auth/login','/auth/register'])
const viewerAuth=new Set(['/auth/logout','/auth/switch','/auth/invitations/accept'])
const failure=(erreur,status=0,horsLigne=false)=>({data:null,erreur,status,horsLigne})
async function request(chemin,method='GET',corps){
 const open=method==='POST'&&publicAuth.has(chemin)
 if(typeof chemin!=='string'||!chemin.startsWith('/')||chemin.startsWith('//'))return failure('Chemin invalide',400)
 if(!open&&!tokenPrive)return failure('Connectez-vous à votre espace privé.',401)
 if(method!=='GET'&&!open&&rolePrive!=='owner'&&!viewerAuth.has(chemin))return failure('Votre accès est en lecture seule.',403)
 const before=generation, token=tokenPrive, signal=controller.signal
 const requestSignal=chemin==='/auth/logout'&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,AbortSignal.timeout(10000)]):signal
 const headers={Accept:'application/json',...(!open&&token?{Authorization:`Bearer ${token}`}:{})}
 const mutation=method!=='GET'&&!chemin.startsWith('/auth/')
 if(method!=='GET'){headers['Content-Type']='application/json';headers['Idempotency-Key']=identifiantRequete()}
 if(mutation)mutations++
 try{
  const res=await fetch(BASE+chemin,{method,headers,cache:'no-store',signal:requestSignal,...(method!=='GET'?{body:JSON.stringify(corps??{})}:{})})
  const data=await res.json().catch(()=>null)
  if(before!==generation)return failure('Espace changé. Actualisez les données.',409)
  if(res.status===401&&!open){configurerAccesPrive(null);onExpired();return failure(data?.erreur||'Session expirée. Reconnectez-vous.',401)}
  if(!res.ok)return failure(data?.erreur||data?.error||`Erreur ${res.status}`,res.status)
  if(data===null&&res.status!==204)return failure('Réponse du serveur invalide.',502)
  return {data,erreur:null,horsLigne:false,status:res.status}
 }catch{
  if(before!==generation)return failure('Espace changé. Actualisez les données.',409)
  return failure(method==='GET'?'Impossible de contacter le serveur. Aucune donnée privée conservée hors connexion.':'Connexion interrompue : opération non confirmée. Vérifiez avant de réessayer.',0,true)
 }finally{if(mutation)mutations--}
}
export const get=chemin=>request(chemin)
export const post=(chemin,corps)=>request(chemin,'POST',corps)
// Compatibility only: the private application never queues, caches, or replays transactions.
export function lireFileAttente(){return []}
export function viderFileAttente(){purgeLegacy()}
export function synchroniser(){purgeLegacy();return Promise.resolve({synchronise:0,echecs:0})}
export function activerSynchronisation(){purgeLegacy();return ()=>{}}
export function formatCts(cts){if(cts==null)return '—';return new Intl.NumberFormat('fr-FR',{style:'currency',currency:'USD'}).format(cts/100)}
