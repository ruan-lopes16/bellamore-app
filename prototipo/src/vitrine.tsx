import {useContext} from 'react'
import {Refinar} from './navegar'

/** Ilustrações vetoriais próprias para distinguir visualmente as embalagens do catálogo. */
const produtos:Record<string,[string,string,number]>={
  'Balm labial':['#fae4ec','#b24063',0],
  'Espuma para cílios':['#ebe5fe','#6544b0',1],
  'Gel de limpeza':['#dbf2ee','#227e77',2],
  'Gel de sobrancelhas':['#f2e6df','#9c604a',3],
  'Óleo de cutículas':['#fff0d5','#99521f',4],
  'Sérum facial':['#f8e4f7','#963c91',5]
}
const desenhos=[
  <><path d="M22 29V17q0-2 2-3l8-3q2-1 2 2v16" fill="currentColor"/><rect x="20" y="25" width="16" height="20" rx="3"/><path d="M20 31h16M25 35v6"/></>,
  <><rect x="18" y="22" width="20" height="24" rx="5"/><rect x="23" y="15" width="10" height="7" rx="1"/><path d="M28 15v-5h12l1 2M21 28h14v11H21z"/><circle cx="15" cy="13" r="3"/><circle cx="9" cy="20" r="1.5"/></>,
  <><path d="M16 11h24l-4 29H20z"/><rect x="20" y="40" width="16" height="5" rx="1.5"/><path d="M17 15h22M23 32h10M24 35h8"/><path d="M28 19q-7 9 0 9t0-9" fill="currentColor"/></>,
  <><rect x="15" y="22" width="11" height="24" rx="3"/><path d="M17 22v-5h7v5M15 29h11M15 40h11"/><g transform="rotate(14 37 26)"><rect x="33" y="8" width="9" height="15" rx="2" fill="currentColor"/><path d="M37.5 23v21M35 35h5m-5 3h5m-5 3h5"/></g></>,
  <><rect x="17" y="23" width="22" height="22" rx="4"/><path d="M23 23V11h10v12" fill="currentColor"/><path d="M22 27h12M28 30q-8 10 0 10t0-10"/></>,
  <><rect x="17" y="23" width="22" height="23" rx="6"/><path d="M24 17v-4a4 4 0 0 1 8 0v4"/><rect x="21" y="17" width="14" height="6" rx="1.5" fill="currentColor"/><path d="M21 30h14v10H21zM25 35h6"/></>
]
export function Embalagem({nome}:{nome:string}){
  const nova=useContext(Refinar)
  if(!nova || !produtos[nome])return null
  const [background,color,index]=produtos[nome]
  return <span aria-hidden className="embalagem" style={{background,color}}>
    <svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{desenhos[index]}</svg>
  </span>
}

/** Usa o mesmo gesto para indicar o carrinho fixo no telefone e o lateral no computador.
 * A quantidade já mudou antes do efeito. Tocar de novo interrompe o trajeto anterior. */
export function indicarCarrinho(botao:HTMLElement){
  const imagem=botao.querySelector<HTMLElement>('.embalagem')
  if(!imagem || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const origem=imagem.getBoundingClientRect()
  requestAnimationFrame(()=>{
    const destino=Array.from(document.querySelectorAll<HTMLElement>('[data-destino]'))
      .map(e=>e.getBoundingClientRect()).find(b=>b.width && b.top>0 && b.top<innerHeight)
    if(!destino || !botao.isConnected)return
    document.querySelector('.a-caminho')?.remove()
    const voo=imagem.cloneNode(true) as HTMLElement
    voo.classList.add('a-caminho')
    Object.assign(voo.style,{top:origem.top+'px',left:origem.left+'px',width:origem.width+'px',height:origem.height+'px'})
    document.body.append(voo)
    const x=destino.x+destino.width/2-origem.x-origem.width/2
    const y=destino.y+destino.height/2-origem.y-origem.height/2
    const frames=Array.from({length:13},(_,i)=>{
      const t=i/12
      const arco=4*t*(1-t)
      return {transform:'translate('+(x*t+arco*18)+'px,'+(y*t-arco*54)+'px) scale('+(1-t*.76)+') rotate('+(arco*-12)+'deg)',opacity:Math.min(.9,(1-t)*4)}
    })
    const anim=voo.animate(frames,{duration:320,easing:'cubic-bezier(.32,.72,0,1)'})
    anim.onfinish=anim.oncancel=()=>voo.remove()
  })
}
