import {useState,useEffect,useRef,useLayoutEffect,type ReactNode} from 'react'
import {Bell,Search,ChevronDown,ChevronRight,ArrowUpRight,Check,X,UserRound,CalendarPlus,PanelsTopLeft,LogOut,Tag,ShoppingBag} from 'lucide-react'
import {SETORES_NAV,RODAPE_NAV} from '@/lib/navegacao'
import {pode} from '@shared/permissoes'
import {casaBusca} from '@shared/busca'
import {db,getPermissions,getUserId,visibleRows} from './db'
import {ir} from './navegar'
import {Retrato} from './camada'
import {origem} from './movimento'

export const perfis={
  owner:{nome:'Ana Luísa', papel:'Proprietária'},
  gestor:{nome:'Leonardo Reis',papel:'Gestor'},
  profissional:{nome:'Beatriz Lima',papel:'Profissional'}
}
export type Perfil=keyof typeof perfis
export function modulos(){
  const permissions=getPermissions()
  return [...SETORES_NAV.flatMap(s=>s.itens),{href:'/pacotes',label:'Pacotes',icon:ShoppingBag},...RODAPE_NAV]
    .filter(item=>!('permissao' in item) || !item.permissao || pode(permissions,item.permissao))
}

/** Diálogo nativo mantém foco, Escape e retorno ao botão que abriu. O navegador pode interromper a transição. */
export function Janela({titulo,tipo,sair,children,instantanea=false}:{
  titulo:string;tipo:string;sair:()=>void;children:ReactNode;instantanea?:boolean
}){
  const box=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const el=box.current!
    el.showModal()
    origem(el)
    el.querySelector('input')?.focus()
    return ()=>el.close()
  },[])
  function dispensar(){
    const el=box.current
    if(!el || instantanea) return sair()
    if(el.classList.contains('saindo')) return
    // Retoma a posição intermediária caso a usuária feche durante a entrada.
    el.classList.add('saindo')
    const saida=el.getAnimations().find(a=>a instanceof CSSTransition && a.transitionProperty==='opacity')
    if(saida) saida.finished.then(sair,()=>{if(el.open)sair()})
    else sair()
  }
  return <dialog ref={box} aria-label={titulo} className={'janela '+tipo+(instantanea?' direta':'')}
    onClickCapture={e=>{if((e.target as Element).closest('[data-dispensar]')){e.stopPropagation();dispensar()}}}
    onCancel={e=>{e.preventDefault();dispensar()}} onClick={e=>{
      if(e.target!==box.current) return
      const b=box.current!.getBoundingClientRect()
      if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) dispensar()
    }}>
    {children}
  </dialog>
}

function Busca({sair,instantanea}:{sair:()=>void;instantanea:boolean}){
  const [q,setQ]=useState('')
  const [foco,mover]=useState(0)
  const txt=q.trim()
  const itens=modulos()
  const links=itens.filter(m=>casaBusca(txt,m.label)).map(m=>({...m,grupo:'Tela'}))
  const clientes=visibleRows('clientes').filter(c=>!c.arquivado && !c.arquivado_em && casaBusca(txt,c.nome,c.telefone,c.email)).slice(0,7)
    .map(c=>({grupo:'Cliente',label:c.nome,href:'/clientes/'+c.id,icon:UserRound}))
  const servicos=db.servicos.filter(s=>s.ativo && casaBusca(txt,s.nome)).slice(0,6)
    .map(s=>({grupo:'Serviço',label:s.nome,href:'/servicos?busca='+encodeURIComponent(s.nome),icon:Tag}))
  const resultados=txt ? [...links,...clientes,...servicos] : [
    {label:'Agendar horário',href:'/agenda?novo=1',icon:CalendarPlus,grupo:'Ação'},
    ...links.filter(l=>['/agenda','/comanda','/clientes','/vendas','/servicos','/financeiro'].includes(l.href))]
  function abrir(n:number){ if(resultados[n]){sair();ir(resultados[n].href)} }
  useLayoutEffect(()=>{document.getElementById('item-'+foco)?.scrollIntoView({block:'nearest'})},[foco])
  return <Janela titulo="Busca geral" tipo="buscador" sair={sair} instantanea={instantanea}>
    <div className="campo-global"><Search size={21}/><input autoComplete="off" placeholder="Buscar cliente, serviço ou tela"
      aria-label="Buscar cliente, serviço ou tela" aria-expanded="true" aria-autocomplete="list"
      role="combobox" aria-controls="achados" aria-activedescendant={resultados.length?'item-'+foco:undefined}
      value={q} onChange={e=>{setQ(e.target.value);mover(0)}} onKeyDown={e=>{
        if(!resultados.length || e.nativeEvent.isComposing) return
        if(e.key==='Enter'){e.preventDefault(); abrir(foco)}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault()
          mover((foco+resultados.length+(e.key==='ArrowDown'?1:-1))%resultados.length)
        }
      }}/><button className="icone" aria-label="Fechar busca" data-dispensar><X size={18}/></button></div>
    <div id="achados" role="listbox" aria-label="Resultados">
      {resultados.map(({href,label,grupo,icon:Icon},i)=>
        <button key={href} id={'item-'+i} role="option" aria-selected={foco===i} tabIndex={-1}
          onPointerMove={e=>{if(e.pointerType==='mouse')mover(i)}} onClick={()=>abrir(i)}>
          {grupo==='Cliente'?<Retrato nome={label} tam={28}/>:<Icon size={17}/>}
          <span>{label}</span><small>{grupo}</small><ArrowUpRight size={15}/>
        </button>)}
      {!resultados.length && <p className="sem-resultados">Nenhum resultado. Tente parte do nome ou o telefone da cliente.</p>}
    </div>
  </Janela>
}

export function Barra({perfil,trocar,original}:{perfil:Perfil;trocar:(p:Perfil)=>void;original:()=>void}){
  const [menu,mostrar]=useState<'perfil'|'busca'|'atalho'|null>(null)
  const [pendente,marcar]=useState(false)
  useEffect(()=>{
    function atualizar(){
      marcar((db.notificacoes??[]).some(n=>(!n.user_id || n.user_id===getUserId()) && !n.lida && !n.lida_em))
    }
    atualizar()
    function teclado(e:KeyboardEvent){
      if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k'){
        e.preventDefault()
        if(!document.querySelector('.bm-modal, .detalhe, .bm-modal-mobile')) mostrar(m=>m==='atalho'||m==='busca'?null:'atalho')
      }
    }
    window.addEventListener('keydown',teclado)
    window.addEventListener('bm:sino-atualizar',atualizar)
    return ()=>{window.removeEventListener('keydown',teclado);window.removeEventListener('bm:sino-atualizar',atualizar)}
  },[])
  const sair=()=>mostrar(null)
  const pessoa=perfis[perfil]
  return <header className="barra">
    <div className="barra-dentro">
      <button className="pesquisar" onClick={()=>mostrar('busca')} aria-label="Busca geral" aria-keyshortcuts="Control+K Meta+K">
        <Search size={18}/><span>Buscar <span className="estendido">cliente, serviço ou tela</span></span><kbd>Ctrl K</kbd>
      </button>
      <button className="icone avisos" aria-label={pendente?'Notificações, há avisos novos':'Notificações'} title="Notificações" onClick={()=>ir('/notificacoes')}><Bell size={20}/>{pendente && <i/>}</button>
      <button className="identidade" aria-label="Perfil e opções do protótipo" aria-haspopup="dialog" onClick={()=>mostrar('perfil')}>
        <Retrato nome={pessoa.nome} tam={34}/>
        <span>{pessoa.nome}<small>{pessoa.papel}</small></span>
        <ChevronDown size={15}/>
      </button>
    </div>
    {menu==='perfil' && <Janela titulo="Opções do protótipo" tipo="perfil" sair={sair}>
      <div className="janela-topo"><h2>Testar como</h2><button className="icone" aria-label="Fechar" data-dispensar><X size={17}/></button></div>
      {(Object.keys(perfis) as Perfil[]).map(id=>
        <button key={id} aria-pressed={perfil===id} onClick={()=>{sair();trocar(id)}}>
          <Retrato nome={perfis[id].nome} tam={34}/><span>{perfis[id].nome}<small>{perfis[id].papel}</small></span>
          {perfil===id && <Check size={17}/>}
        </button>)}
      <hr/>
      <button onClick={original}><PanelsTopLeft size={17}/>Comparar com o original<ChevronRight size={16}/></button>
      <button onClick={()=>ir('/login')}><LogOut size={17}/>Tela de entrada</button>
      <p>Dados de exemplo de 17/12/2026. Recarregue para restaurar o cenário.</p>
    </Janela>}
    {(menu==='busca'||menu==='atalho') && <Busca sair={sair} instantanea={menu==='atalho'}/>}
  </header>
}
