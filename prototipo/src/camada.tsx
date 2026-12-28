import {useContext,useState,type ReactNode,type ComponentProps} from 'react'
import {CalendarDays,ChevronRight,ChevronDown,Clock3,Receipt,UserRound,X,Wallet} from 'lucide-react'
import {horaBRT} from '@shared/periodos'
import {formatarMoeda as brl} from '@shared/moeda'
import {LinhaDesempenho} from '@/components/LinhaDesempenho'
import {Secret,usePrivacy} from '@/components/privacy'
import {Refinar,ir} from './navegar'
import {Janela} from './barra'
import {db} from './db'

const fotos:Record<string, string>={
  'Ana Luísa':'1580489944761','Beatriz Lima':'1531123897727','Lara Mendes':'1534751516642','Leonardo Reis':'1500648767791',
  'Marina Alves':'1544005313','Júlia Costa':'1520813792240','Isabela Lopes':'1524504388940','Heloísa Freitas':'1488426862026',
  'Manuela Santos':'1534528741775','Luana Prado':'1487412720507'
}
/** Mesma foto na agenda, nos resultados e na ficha. Clientes sem foto conservam as iniciais. */
export function Retrato({nome,tam,equipe,children}:{nome:string;tam?:number;equipe?:boolean;children?:ReactNode}){
  const ativo=useContext(Refinar)
  if(!ativo) return children
  const src=window.retratos[fotos[nome]]
  const iniciais=nome?.split(' ').slice(0,2).map(n=>n[0]).join('')
  if(!src && children) return children
  return <span className={'retrato'+(equipe?' equipe':'')} style={{width:tam??'100%',height:tam??'100%'}} aria-hidden>
    {src?<img alt="" src={src}/>:iniciais}
  </span>
}

type Ag={id:string;cliente?:{nome:string};servico?:{nome:string};data_hora_inicio:string;status:string;valor:number}
type AgendaProps={ags:Ag[];children:ReactNode}
const rotulos:Record<string,string>={concluido:'Concluído',confirmado:'Confirmado',agendado:'Agendado',faltou:'Faltou'}
const abertos=(a:Ag)=>['agendado','confirmado'].includes(a.status)
const proximo=(ags:Ag[])=>ags.find(a=>abertos(a) && Date.parse(a.data_hora_inicio)>=Date.now())
function dados(ag:Ag){
  const item=db.agendamentos.find(a=>a.id===ag.id)
  const prof=db.users.find(p=>p.id===item?.profissional_id)?.nome
  const linhas=db.agendamento_servicos.filter(s=>s.agendamento_id===ag.id)
  const servico=linhas.map(s=>db.servicos.find(t=>t.id===s.servico_id)?.nome).filter(Boolean).join(' + ')||ag.servico?.nome
  return {item,prof,servico,nome:ag.cliente?.nome||'Sem nome',hora:horaBRT(ag.data_hora_inicio)}
}

function Detalhe({ag,sair}:{ag:Ag;sair:()=>void}){
  const {item,prof,servico,nome,hora}=dados(ag)
  const concluido=ag.status==='concluido'
  return <Janela titulo="Atendimento de hoje" tipo="detalhe" sair={sair}>
    <div className="janela-topo"><h2>Atendimento de hoje</h2><button className="icone" aria-label="Fechar detalhes" data-dispensar><X size={19}/></button></div>
    <div className="pessoa"><Retrato nome={nome} tam={52}/><div><h3>{nome}</h3><p>{servico}</p></div></div>
    <dl>
      <div><dt><Clock3 size={16}/>Horário</dt><dd>{hora} – {horaBRT(item.data_hora_fim)}</dd></div>
      <div><dt><UserRound size={16}/>Profissional</dt><dd>{prof}</dd></div>
      <div><dt><CalendarDays size={16}/>Situação</dt><dd className={'situacao '+ag.status}>{rotulos[ag.status]}</dd></div>
      <div><dt><Wallet size={16}/>Valor do serviço</dt><dd><Secret>{brl(ag.valor)}</Secret></dd></div>
    </dl>
    {item.observacao && <p className="observacao">{item.observacao}</p>}
    <div className="proximos-passos">
      <button onClick={()=>ir('/clientes/'+item.cliente_id)}>Ver ficha</button>
      {ag.status!=='faltou' && <button onClick={()=>ir('/comanda?atendimento='+encodeURIComponent(ag.id))}><Receipt size={16}/>{concluido?'Ver':'Abrir'} comanda</button>}
    </div>
  </Janela>
}

/** A ação seguinte permanece ao alcance, mesmo com o relatório mensal longo. */
export function ResumoHoje({ags,children}:AgendaProps){
  const novo=useContext(Refinar)
  const [aberto,abrir]=useState(false)
  if(!novo) return children
  const ag=proximo(ags)
  const prox=ag && dados(ag)
  return <>
    <div className="hoje-titulo"><h2>Hoje no estúdio</h2><Clock3 size={15}/><time>11:20</time></div>
    <div className="hoje-itens">
      {children}
    </div>
    {ag && prox ? <button className="seguinte" onClick={()=>abrir(true)}><Retrato nome={prox.nome} tam={39}/>
      <span><small>Próximo horário · {prox.hora}</small><strong>{prox.nome}</strong><span>{prox.servico}</span></span><ChevronRight size={17}/>
    </button> : <button className="seguinte" onClick={()=>ir('/agenda')}>Ver agenda<ChevronRight size={16}/></button>}
    {ag && aberto && <Detalhe ag={ag} sair={()=>abrir(false)}/>}
  </>
}

/** Prioriza horários pendentes e oferece o histórico do dia na mesma lista. */
export function Fila({ags,children}:AgendaProps){
  const novo=useContext(Refinar)
  const [ativo,selecionar]=useState<Ag|null>(null)
  const [tudo,expandir]=useState(false)
  if(!novo || !ags.length) return children
  const pendentes=ags.filter(abertos)
  const filas=tudo || !pendentes.length ? ags : pendentes
  const falta=ags.length-pendentes.length
  return <>
    <ul className="horarios">
      {filas.map(a=>{
        const {nome,servico,prof,hora}=dados(a)
        return <li key={a.id}><button onClick={()=>selecionar(a)}>
          <time>{hora}</time><Retrato nome={nome} tam={34}/>
          <span className="cliente-hora"><strong>{nome}</strong><small>{servico}</small></span>
          <span className="prof-hora">{prof}</span>
          <span className="valor-hora"><Secret>{brl(a.valor)}</Secret></span>
          <span className={'situacao '+a.status}>{rotulos[a.status]}</span>
          <ChevronRight size={15}/>
        </button></li>
      })}
    </ul>
    {!!falta && !!pendentes.length && <button aria-expanded={tudo} className="ver-dia" onClick={()=>expandir(!tudo)}>
      {tudo?'Só horários em aberto':'Ver todos os horários do dia'}<ChevronDown size={16}/>
    </button>}
    {ativo && <Detalhe ag={ativo} sair={()=>selecionar(null)}/>}
  </>
}

/** Receita acumulada exata por dia, com comparação sob o ponteiro, toque ou setas. */
export function Curva(props:ComponentProps<typeof LinhaDesempenho>){
  const novo=useContext(Refinar)
  const {hidden}=usePrivacy()
  const {atual,anterior,totalDias,rotuloAtual,rotuloAnterior,tema='escuro'}=props
  const [dia,marcar]=useState<number|null>(null)
  if(!novo) return <LinhaDesempenho {...props}/>
  const max=Math.max(1,...atual,...anterior)*1.08
  const fim=Math.max(totalDias,anterior.length)-1
  const x=(i:number)=>i/fim*600, y=(v:number)=>143-v/max*141
  // Tangentes limitadas à tendência das amostras, sem picos artificiais nos dias sem receita.
  function linha(d:number[]){
    function inclinacao(i:number){
      if(i===0 || i===d.length-1) return 0
      const a=d[i]-d[i-1],b=d[i+1]-d[i]
      return a*b<=0 ? 0 : 2*a*b/(a+b)
    }
    return d.map((v,i)=>{
      if(!i)return 'M0 '+y(v)
      return 'C'+x(i-2/3)+' '+y(d[i-1]+inclinacao(i-1)/3)+' '+x(i-1/3)+' '+y(v-inclinacao(i)/3)+' '+x(i)+' '+y(v)
    }).join(' ')
  }
  const d=Math.max(0,Math.min(dia??atual.length-1,fim))
  const dado=(v:number|undefined)=>v==null?'—':brl(v)
  const v=atual[d]??anterior[d]
  const anteriorNome=rotuloAnterior.slice(0,3)
  const atualNome=rotuloAtual.slice(0,3)
  return <div className={'curva '+tema} data-privado={hidden}>
    <div className="grafico" role="slider" tabIndex={hidden?-1:0} aria-label="Receita acumulada por dia" aria-hidden={hidden}
      aria-valuemin={1} aria-valuemax={fim+1} aria-valuenow={d+1}
      aria-valuetext={hidden?'Oculto':'Dia '+(d+1)+', '+rotuloAtual+' '+dado(atual[d])+', '+rotuloAnterior+' '+dado(anterior[d])}
      onKeyDown={e=>{
        if(e.key==='Escape') marcar(null)
        if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
          e.preventDefault()
          marcar(e.key==='Home'?0:e.key==='End'?fim:Math.max(0,Math.min(fim,d+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1))))
        }
      }}
      onPointerMove={e=>{if(e.pointerType==='mouse')marcar(Math.max(0,Math.min(fim,Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth*fim))))}}
      onPointerLeave={e=>{if(e.pointerType==='mouse')marcar(null)}}
      onPointerDown={e=>{e.currentTarget.focus();marcar(Math.max(0,Math.min(fim,Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth*fim))))}}
      onBlur={()=>marcar(null)}>
      <svg viewBox="0 0 600 144" preserveAspectRatio="none" aria-hidden>
        {[8,53,98,143].map(n=><path key={n} d={'M0 '+n+'H600'} stroke="var(--grade)" strokeDasharray="3 4"/>)}
        {anterior.length>0 && <path d={linha(anterior)} fill="none" stroke="var(--passada)" strokeWidth="1.8" strokeDasharray="5 5"/>}
        {atual.length>0 && <g className="serie" key={rotuloAtual}>
          <path d={linha(atual)+' V143H0Z'} fill="var(--tinta)" opacity=".085"/>
          <path d={linha(atual)} fill="none" stroke="var(--tinta)" strokeWidth="2.7" strokeLinecap="round"/>
        </g>}
      </svg>
      {v!=null && <i className="ponto" style={{left:x(d)/6+'%',top:y(v)/1.44+'%'}}/>}
      {dia!==null && !hidden && <>
        <div className="cursor-dia" style={{left:x(d)/6+'%'}}/>
        <div className="valor-dia" style={{left:'clamp(0px, calc('+x(d)/6+'% - 76px), calc(100% - 154px))'}}>
          <strong>Dia {d+1}</strong><div>{atualNome}<span>{dado(atual[d])}</span></div><div>{anteriorNome}<span>{dado(anterior[d])}</span></div>
        </div>
      </>}
    </div>
    <div className="datas">{[1,5,10,15,20,25,fim+1].map(n=><span key={n} style={{left:x(n-1)/6+'%'}}>{String(n).padStart(2,'0')}</span>)}</div>
    <div className="legendas"><span>{rotuloAtual}</span><span>{rotuloAnterior}</span></div>
  </div>
}
