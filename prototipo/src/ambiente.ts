/** Relógio determinístico, armazenamento transitório e ações externas desativadas. */
declare global {
  interface Window {
    demoLogo:string
    retratos:Record<string,string>
    demoStorage: Pick<Storage,'getItem'|'setItem'|'removeItem'>
  }
}
const real = Date
const agora = real.parse('2026-12-17T11:20:00-03:00')
window.Date = new Proxy(real,{
  construct: (D,args)=> Reflect.construct(D, args.length ? args : [agora]),
  apply: () => new real(agora).toString(),
  get: (D,key) => key === 'now' ? () => agora : Reflect.get(D,key)
})
const store = new Map<string,string>()
window.demoStorage = {
  getItem:key => store.get(key) ?? null,
  setItem:(key,value) => store.set(key, String(value)),
  removeItem:key => store.delete(key)
}
export function avisar(texto:string){
  window.dispatchEvent(new CustomEvent('demo-aviso',{detail:texto}))
}
window.open = () => { avisar('Demonstração local. Nenhuma mensagem foi enviada.'); return null }
document.addEventListener('click',event=>{
  if(event.defaultPrevented || !(event.target instanceof Element)) return
  const href=event.target.closest('a')?.getAttribute('href')
  if(!href || /^(#|blob:|data:)/.test(href)) return
  event.preventDefault()
  if(/^\/(?!\/)/.test(href)) location.hash=href
  else avisar('Demonstração local. Nenhum contato foi feito.')
})
