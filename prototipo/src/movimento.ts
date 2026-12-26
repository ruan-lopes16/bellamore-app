/** O ponto de contato explica a origem da ficha. Sem cursor, o centro do botão é a origem. */
let ponto:{x:number;y:number;t:number}|undefined
export function origem(el:HTMLElement){
  if (!ponto || performance.now()-ponto.t>600) return
  const b=el.getBoundingClientRect()
  const x=Math.max(0,Math.min(b.width,ponto.x-b.left))
  const y=Math.max(0,Math.min(b.height,ponto.y-b.top))
  el.style.transformOrigin=x+'px '+y+'px'
  el.style.setProperty('--dx',Math.round((ponto.x-b.left-b.width/2)*.065)+'px')
  el.style.setProperty('--dy',Math.round((ponto.y-b.top-b.height/2)*.065)+'px')
}

/** Feedback por delegação, sem iniciar novas animações em cada render do React. */
export function registrarMovimento(){
  const raiz=document.documentElement
  const reduzir=matchMedia('(prefers-reduced-motion: reduce)')
  const ativo=()=>!reduzir.matches && raiz.dataset.visual==='novo'
  document.addEventListener('keydown',()=>{ponto=undefined},true)
  document.addEventListener('pointerdown',e=>{
    if(!ativo() || !(e.target instanceof Element) || e.button!==0) return
    ponto={x:e.clientX,y:e.clientY,t:performance.now()}
    const botao=e.target.closest<HTMLElement>('button:not(:disabled), .bm-criar, [role=tab]')
    if(!botao || botao.closest('[role=listbox]'))return
    const b=botao.getBoundingClientRect()
    if(b.width>300 || b.height>80) return
    botao.style.setProperty('--toque',(e.clientX-b.left)+'px '+(e.clientY-b.top)+'px')
    botao.classList.add('resposta')
  },true)
  function limpar(){
    document.querySelectorAll('.resposta').forEach(el=>el.classList.remove('resposta'))
  }
  addEventListener('pointerup',limpar,true)
  addEventListener('pointercancel',limpar,true)
  addEventListener('blur',limpar)
  // Modais reaproveitados das telas originais também nascem do acionador.
  new MutationObserver(changes=>{
    if(!ativo()) return
    for(const c of changes) for(const node of c.addedNodes){
      if(!(node instanceof HTMLElement) || node.tagName==='DIALOG') continue
      const target='.bm-modal > .relative, .bm-modal-mobile > .relative, .bm-entra-modal'
      const modal=node.matches(target)?node:node.querySelector<HTMLElement>(target)
      if(modal) origem(modal)
    }
  }).observe(document.getElementById('app')!,{childList:true,subtree:true})
}
