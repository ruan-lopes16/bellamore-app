import {createContext,useContext,useMemo} from 'react'
import {avisar} from './ambiente'
export const Rota = createContext('/dashboard')
export const Refinar = createContext(true)
export const usePathname = () => useContext(Rota).split('?')[0]
export function useSearchParams(){
  const url=useContext(Rota)
  return useMemo(()=>new URLSearchParams(url.split('?')[1] ?? (url==='/verificar-email'?'email=ana%40example.test':'')),[url])
}
export function useParams(){ return {id:usePathname().split('/').at(-1)} }
export const rotaAtual = () => location.hash.slice(1) || '/dashboard'
/** Preserva o histórico e impede navegação para fora da maquete. */
export function ir(path:string, options?:{scroll?:boolean},replace=false) {
  if(!/^\/(?!\/)/.test(path)) return
  if(rotaAtual() === path) return
  if(replace) history.replaceState(null,'','#'+path)
  else history.pushState(null,'','#'+path)
  window.dispatchEvent(new Event('hashchange'))
  if(options?.scroll!==false) window.scrollTo(0,0)
}
const router = {
  push:(p:string,opts?:{scroll?:boolean})=>ir(p,opts),
  replace:(p:string,opts?:{scroll?:boolean})=>ir(p,opts,true),
  back:()=>history.back(),refresh:()=>window.dispatchEvent(new Event('demo-refresh')),
  prefetch:()=>Promise.resolve()
}
export function useRouter(){return router}
export const sincronizarPushSeAtivo = async()=>{}
export const desinscreverPushDoNavegador = async()=>{}
export const registrarEInscrever = async()=>avisar('As notificações são simuladas neste protótipo.')
