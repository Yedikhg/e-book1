import {useAuth} from '../context/AuthContext.jsx'
import {useState} from 'react'
import {useParams,Link} from 'react-router-dom'
import {useRegistre} from '../hooks/useRegistre.js'
import {useEtatArrivage} from '../hooks/useArrivages.js'
import {PageHeader,Panel,Stat,Icon,ErrorState,EmptyState,FormError} from '../components/Ui.jsx'
import {Spinner} from '../components/Spinner.jsx'
import {formatCts,post} from '../utils/api.js'
import {dateFr,nombre} from '../utils/presentation.js'
import {kgToGrams} from '../utils/exploitation.js'
const categories={aliment:'Alimentation',soins:'Soins et pharmacie',eau_energie:'Eau et énergie',litiere:'Litière',transport:'Transport',main_oeuvre:'Main-d’œuvre',equipement:'Équipement',autre:'Autre'}
const today=()=>new Date().toISOString().slice(0,10)
const fresh=()=>({date:today(),categorie:'aliment',libelle:'',montant:'',aliment:'',poids:'',soins:'',observations:'',type:'don',nombre:''})
export function SuiviLot(){
 const {owner}=useAuth()
 const {id}=useParams()
 const lot=useEtatArrivage(id), dep=useRegistre('/arrivages/'+id+'/depenses'), journal=useRegistre('/arrivages/'+id+'/journal')
 const [tab,setTab]=useState('conduite'), [form,setForm]=useState(fresh),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const set=(key,value)=>setForm(f=>({...f,[key]:value}))
 const dateMin=lot.donnees?.RecuLe?.slice(0,10)
 const vivantes=lot.donnees?.Vivantes
 const available=lot.etat==='rempli'||lot.etat==='hors_ligne'
 const switchTab=t=>{setTab(t);setForm(fresh());setError('');setNotice('')}
 async function save(e){
  e.preventDefault();if(!owner)return;setBusy(true);setError('');setNotice('')
  try{
   let suffix,body
   if(tab==='conduite'){
    const g=kgToGrams(form.aliment);if(g==null){setError('Quantité d’aliment invalide.');return}
    suffix='journal';body={date:form.date,aliment_g:g,poids_moyen_g:Number(form.poids)||0,soins:form.soins,observations:form.observations}
    if(!g&&!body.poids_moyen_g&&!form.soins.trim()&&!form.observations.trim()){setError('Renseignez au moins une observation ou mesure.');return}
   }else if(tab==='depenses'){
    suffix='depenses';body={date:form.date,categorie:form.categorie,libelle:form.libelle,montant_cts:Math.round(Number(form.montant)*100)}
   }else{
    suffix='sorties';body={date:form.date,type:form.type,nombre:Number(form.nombre)}
   }
   const r=await post('/arrivages/'+id+'/'+suffix,body)
   if(r.erreur){setError(r.erreur);return}
   setNotice('Opération enregistrée.')
   setForm(fresh())
   lot.recharger();dep.recharger();journal.recharger()
  }finally{setBusy(false)}
 }
 const depOK=dep.etat==='rempli'||dep.etat==='hors_ligne', journalOK=journal.etat==='rempli'||journal.etat==='hors_ligne'
 const totalDep=dep.data.reduce((s,d)=>s+d.montant_cts,0)
 const feed=journal.data.reduce((s,j)=>s+j.aliment_g,0)
 const poids=journal.data.find(j=>j.poids_moyen_g>0)?.poids_moyen_g
 function status(r){return r.etat==='chargement'?<Spinner/>:r.etat==='erreur'?<ErrorState message={r.error} onRetry={r.recharger}/>:null}
 return <div className="page">
 <PageHeader title={'Suivi du lot n°'+id} subtitle="Conduite quotidienne, dépenses et sorties hors vente." back={{to:'/arrivages/'+id,label:'Retour au lot'}} action={<Link className="btn-secondaire" to="/rapports"><Icon name="chart"/>Rapports</Link>}/>
 {!available?<Panel>{lot.etat==='chargement'?<Spinner/>:<ErrorState message={lot.messageErreur} onRetry={lot.recharger}/>}</Panel>:<>
 <div className="stat-grid">
 <Stat label="Aliment distribué" value={journalOK?nombre(feed/1000)+' kg':'—'} detail="Quantité enregistrée" icon="box"/>
 <Stat label="Dernier poids moyen" value={journalOK&&poids?nombre(poids)+' g':'—'} detail="Dernière mesure saisie" icon="chart"/>
 <Stat label="Dépenses" value={depOK?formatCts(totalDep):'—'} detail="Hors coût d’achat des bêtes" icon="wallet" kind="primary"/>
 </div>
 {(lot.horsLigne||dep.horsLigne||journal.horsLigne)&&<p className="demo-banner">Connexion interrompue. Les données privées ne sont pas disponibles hors connexion.</p>}
 <div className="pills suivi-tabs">{[['conduite','Journal quotidien'],['depenses','Dépenses'],['sorties','Autres sorties']].map(([key,label])=><button className={'pill '+(tab===key?'active':'')} key={key} aria-pressed={tab===key} onClick={()=>switchTab(key)}>{label}</button>)}</div>
 <div className={owner?"form-layout":""}>
 {owner&&<Panel title={tab==='conduite'?'Nouvelle entrée du journal':tab==='depenses'?'Nouvelle dépense':'Don ou consommation'} subtitle={tab==='conduite'?'Enregistrez ce qui a été observé ou réellement distribué.':tab==='depenses'?'Saisissez une charge réellement engagée.':'Retirez les bêtes du stock sans créer de vente.'}>
 <form onSubmit={save}><div className="panel-body">
 <div className="champ"><label htmlFor="suivi-date">Date</label><input id="suivi-date" type="date" min={dateMin} max={today()} required value={form.date} onChange={e=>set('date',e.target.value)}/></div>
 {tab==='conduite'?<>
 <div className="form-grid"><div className="champ"><label htmlFor="feed-kg">Aliment distribué (kg)</label><input id="feed-kg" type="number" min="0" max="1000000" step="0.001" value={form.aliment} onChange={e=>set('aliment',e.target.value)} placeholder="Ex. 12,5"/></div>
 <div className="champ"><label htmlFor="weight-g">Poids moyen mesuré (g)</label><input id="weight-g" type="number" min="0" max="100000" step="1" value={form.poids} onChange={e=>set('poids',e.target.value)} placeholder="Ex. 950"/></div></div>
 <div className="champ" style={{marginTop:16}}><label htmlFor="care">Soins ou vaccination effectués</label><textarea id="care" rows={2} maxLength={500} placeholder="Nom du soin, nature de l’intervention…" value={form.soins} onChange={e=>set('soins',e.target.value)}/><small className="field-help">Journal de suivi uniquement, pas de prescription vétérinaire.</small></div>
 <div className="champ"><label htmlFor="observations">Observations</label><textarea id="observations" rows={3} maxLength={1000} value={form.observations} onChange={e=>set('observations',e.target.value)} placeholder="État du lot, température observée, eau, comportement…"/></div>
 </>:tab==='depenses'?<>
 <div className="champ"><label htmlFor="category">Catégorie</label><select id="category" value={form.categorie} onChange={e=>set('categorie',e.target.value)}>{Object.entries(categories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
 <div className="champ"><label htmlFor="expense-label">Libellé de la dépense</label><input id="expense-label" maxLength={200} required value={form.libelle} onChange={e=>set('libelle',e.target.value)} placeholder="Achat de sacs d’aliment"/></div>
 <div className="champ"><label htmlFor="expense-money">Montant (USD)</label><input id="expense-money" type="number" required min="0.01" max="10000000000" step="0.01" value={form.montant} onChange={e=>set('montant',e.target.value)}/></div></>:<>
 <div className="champ"><label htmlFor="exit-type">Type de sortie</label><select id="exit-type" value={form.type} onChange={e=>set('type',e.target.value)}><option value="don">Don</option><option value="consommation">Consommation</option></select></div>
 <div className="champ"><label htmlFor="exit-count">Nombre de bêtes</label><input id="exit-count" type="number" required min="1" max={vivantes} step="1" value={form.nombre} onChange={e=>set('nombre',e.target.value)}/><small className="field-help">{nombre(vivantes??0)} bêtes disponibles.</small></div></>}
 <FormError message={error}/>{notice&&<div role="status" className="notice-success">{notice}</div>}
 </div><div className="form-footer"><button className="btn-principal" disabled={busy||(tab==='sorties'&&vivantes<=0)} type="submit">{busy?'Enregistrement…':'Enregistrer'}</button></div></form>
 </Panel>}
 <div className="form-side">
 {tab==='conduite'?<Panel title="Historique du journal">{status(journal)||(journal.data.length===0?<EmptyState title="Aucune entrée"/>:<div className="movement-list">{journal.data.map(j=><article className="suivi-entry" key={j.id}><strong>{dateFr(j.date,true)}</strong><div className="suivi-tags">{j.aliment_g>0&&<span className="badge neutral">{nombre(j.aliment_g/1000)} kg</span>}{j.poids_moyen_g>0&&<span className="badge success">{nombre(j.poids_moyen_g)} g</span>}</div>{j.soins&&<p><b>Soins :</b> {j.soins}</p>}{j.observations&&<p>{j.observations}</p>}</article>)}</div>)}</Panel>:tab==='depenses'?<Panel title="Dépenses enregistrées">{status(dep)||(dep.data.length===0?<EmptyState title="Aucune dépense"/>:<div className="movement-list">{dep.data.map(d=><div className="mouvement-ligne" key={d.id}><div><strong>{d.libelle}</strong><p className="small">{dateFr(d.date)} · {categories[d.categorie]??d.categorie}</p></div><b className="numeric">{formatCts(d.montant_cts)}</b></div>)}</div>)}</Panel>:<Panel title="Stock disponible"><div className="panel-body"><strong className="stat-value">{nombre(vivantes??0)}</strong><p className="small">Bêtes vivantes. Les dons et consommations sont enregistrés dans le journal des mouvements et ne créent aucun chiffre d’affaires.</p><Link className="btn-secondaire" style={{marginTop:16}} to={'/arrivages/'+id}>Voir les mouvements</Link></div></Panel>}
 </div>
 </div>
 </>}
 </div>
}
