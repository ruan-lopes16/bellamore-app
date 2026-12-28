import {useContext, type AnchorHTMLAttributes} from 'react'
import {Refinar,ir} from './navegar'
/** Aplica a navegação por fragmentos inclusive em arquivos locais. */
export default function Link({href='',onClick,prefetch:_,scroll,replace,...props}:AnchorHTMLAttributes<HTMLAnchorElement>&{prefetch?:boolean;scroll?:boolean;replace?:boolean}){
  const refinar=useContext(Refinar)
  const to=refinar && href==='/agenda' && props.className?.includes('bm-criar') ? '/agenda?novo=1':href
  return <a {...props} href={to.startsWith('/')?'#'+to:to} onClick={e=>{
    onClick?.(e)
    if(e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (to.startsWith('/')){ e.preventDefault();ir(to,{scroll},replace) }
  }}/>
}
