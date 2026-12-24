import {useCallback,useEffect,useState} from 'react'
import {get} from '../utils/api.js'
export function useRegistre(path){
 const [state,setState]=useState({etat:'chargement',data:[],error:null})
 const charger=useCallback(async()=>{
  setState({etat:'chargement',data:[],error:null})
  const r=await get(path)
  setState({etat:r.erreur?'erreur':r.horsLigne?'hors_ligne':'rempli',data:r.data??[],error:r.erreur,dateCache:r.dateCache,horsLigne:r.horsLigne})
 },[path])
 useEffect(()=>{charger()},[charger])
 return {...state,recharger:charger}
}
