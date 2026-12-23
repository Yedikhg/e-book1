const ENV = import.meta.env || {}
const API_HOST = ENV.VITE_API_HOST?.trim()
const BASE = ENV.VITE_API_URL || (API_HOST ? `https://${API_HOST}/api` : '/api')
export const interfacePrivee = ENV.VITE_PRIVATE_MODE === 'true'
let tokenPrive = null
export function configurerAccesPrive(token) { tokenPrive = token || null }
function modePrive() { return interfacePrivee || tokenPrive !== null }
function headersAcces() {
  return tokenPrive ? { Authorization: `Bearer ${tokenPrive}` } : {}
}

// Cache local pour le mode hors ligne
const CACHE_KEY = 'elevage_cache'

function lireCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')
  } catch {
    return {}
  }
}

function ecrireCache(cle, valeur) {
  try {
    const cache = lireCache()
    cache[cle] = { valeur, date: new Date().toISOString() }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Stockage indisponible — continuer sans cache
  }
}

function lireDepuisCache(cle) {
  try {
    const cache = lireCache()
    return cache[cle] || null
  } catch {
    return null
  }
}

// Requêtes en attente (mode hors ligne)
const FILE_ATTENTE_KEY = 'elevage_queue'

export function lireFileAttente() {
  try {
    const file = JSON.parse(localStorage.getItem(FILE_ATTENTE_KEY) || '[]')
    return Array.isArray(file) ? file : []
  } catch {
    return []
  }
}

function ajouterFileAttente(requete) {
  try {
    const file = lireFileAttente()
    file.push({ ...requete, id: requete.id || identifiantRequete(), userId: requete.userId || idUtilisateur() })
    localStorage.setItem(FILE_ATTENTE_KEY, JSON.stringify(file))
    return true
  } catch { return false }
}

function identifiantRequete() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function viderFileAttente() {
  try {
    localStorage.removeItem(FILE_ATTENTE_KEY)
  } catch {}
}

// GET avec cache hors ligne
export async function get(chemin) {
  const cle = 'get:' + chemin
  try {
    const res = await fetch(BASE + chemin, { headers: { 'X-User-ID': idUtilisateur(), ...headersAcces() } })
    if (!res.ok) return { data:null, horsLigne:false, erreur: (await res.json().catch(() => ({}))).erreur || `HTTP ${res.status}` }
    const data = await res.json()
    if (!modePrive()) ecrireCache(cle, data)
    return { data, horsLigne: false, erreur: null }
  } catch {
    const cached = modePrive() ? null : lireDepuisCache(cle)
    if (cached) {
      return { data: cached.valeur, horsLigne: true, dateCache: cached.date, erreur: null }
    }
    return { data: null, horsLigne: true, erreur: 'Impossible de contacter le serveur' }
  }
}

// POST — si hors ligne, met en file d'attente
export async function post(chemin, corps) {
  const id = identifiantRequete()
  const userId = idUtilisateur()
  try {
    const res = await fetch(BASE + chemin, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-ID': userId,
        'Idempotency-Key': id,
        ...headersAcces(),
      },
      body: JSON.stringify(corps),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ erreur: 'Erreur serveur' }))
      return { data: null, erreur: err.erreur || `Erreur ${res.status}`, horsLigne: false }
    }
    const data = await res.json()
    return { data, erreur: null, horsLigne: false }
  } catch {
    if (modePrive()) return { data:null, erreur:'Connexion interrompue: opération non confirmée. Vérifiez avant de réessayer.', horsLigne:true }
    if (!ajouterFileAttente({ chemin, corps, methode: 'POST', id, userId })) {
      return { data:null, erreur:'Connexion interrompue et stockage local indisponible: opération non confirmée', horsLigne:true }
    }
    return {
      data: null,
      erreur: null,
      horsLigne: true,
      enAttente: true,
      message: 'Enregistré — sera synchronisé dès que la connexion revient',
    }
  }
}

function idUtilisateur() {
  try {
    return localStorage.getItem('user_id') || '1'
  } catch {
    return '1'
  }
}

export function setIdUtilisateur(id) {
  try {
    localStorage.setItem('user_id', String(id))
  } catch {}
}

// Formater les centimes en dollars lisibles
export function formatCts(cts) {
  if (cts == null) return '—'
  const dollars = cts / 100
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' }).format(dollars)
}

// Synchroniser la file d'attente quand le réseau revient
let synchronisationEnCours = null

export function synchroniser() {
  if (modePrive()) return Promise.resolve({ synchronise:0, echecs:0 })
  if (synchronisationEnCours) return synchronisationEnCours
  synchronisationEnCours = synchroniserFile().finally(() => {
    synchronisationEnCours = null
  })
  return synchronisationEnCours
}

async function synchroniserFile() {
  const file = lireFileAttente()
  if (file.length === 0) return { synchronise: 0, echecs: 0 }
  // Les anciennes versions utilisaient Date.now(), qui pouvait créer deux IDs identiques.
  const ids = new Set()
  const requetes = file.map(req => {
    const id = req.id != null && /^[A-Za-z0-9_-]{1,128}$/.test(String(req.id)) && !ids.has(String(req.id)) ? req.id : identifiantRequete()
    ids.add(String(id))
    return { ...req, id }
  })
  try {
    localStorage.setItem(FILE_ATTENTE_KEY, JSON.stringify(requetes))
  } catch {
    return { synchronise: 0, echecs: file.length }
  }
  let synchronise = 0
  let echecs = 0
  const reussies = new Set()
  for (const req of requetes) {
    try {
      const res = await fetch(BASE + req.chemin, {
        method: req.methode || 'POST',
        headers: { 'Content-Type': 'application/json', 'X-User-ID': req.userId || idUtilisateur(), 'Idempotency-Key': String(req.id) },
        body: JSON.stringify(req.corps),
      })
      if (res.ok) {
        synchronise++
        reussies.add(req.id)
      } else echecs++
    } catch {
      echecs++
    }
  }
  // Relire la file préserve aussi les opérations ajoutées pendant la synchronisation.
  const restantes = lireFileAttente().filter(req => !reussies.has(req.id))
  if (restantes.length === 0) viderFileAttente()
  else localStorage.setItem(FILE_ATTENTE_KEY, JSON.stringify(restantes))
  return { synchronise, echecs }
}

// Retry after reconnecting or starting the app. One shared in-flight attempt
// avoids duplicate retries from multiple listeners.
export function activerSynchronisation(cible = window, onResult = () => {}) {
  const lancer = () => { synchroniser().then(onResult).catch(() => {}) }
  cible.addEventListener('online', lancer)
  lancer()
  return () => cible.removeEventListener('online', lancer)
}
