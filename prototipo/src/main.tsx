import './ambiente'
import {useState,useEffect,useMemo,useLayoutEffect,useSyncExternalStore,type ComponentType,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Providers} from '@/app/providers'
import {EmpresaAtivaProvider} from '@/components/EmpresaAtivaProvider'
import {PermissoesProvider} from '@/components/PermissoesProvider'
import {PrivacyProvider} from '@/components/privacy'
import Sidebar from '@/components/Sidebar'
import Inicio from '@/app/(app)/dashboard/page'
import Agenda from '@/app/(app)/agenda/page'
import Clientes from '@/app/(app)/clientes/page'
import Ficha from '@/app/(app)/clientes/[id]/page'
import Comanda from '@/app/(app)/comanda/page'
import Vendas from '@/app/(app)/vendas/page'
import Financeiro from '@/app/(app)/financeiro/page'
import Comissoes from '@/app/(app)/comissoes/page'
import Relatorios from '@/app/(app)/relatorios/page'
import Equipe from '@/app/(app)/equipe/page'
import Servicos from '@/app/(app)/servicos/page'
import Pacotes from '@/app/(app)/pacotes/page'
import Estoque from '@/app/(app)/estoque/page'
import Notificacoes from '@/app/(app)/notificacoes/page'
import Configuracoes from '@/app/(app)/configuracoes/page'
import Login from '@/app/login/page'
import Cadastro from '@/app/cadastro/page'
import Convite from '@/app/convite/aceitar/page'
import Empresa from '@/app/criar-empresa/CriarEmpresaForm'
import Esqueci from '@/app/esqueci-senha/page'
import Redefinir from '@/app/redefinir-senha/page'
import Verificar from '@/app/verificar-email/page'
import Offline from '@/app/offline/page'
import {Rota,Refinar,ir,rotaAtual} from './navegar'
import {db,getPermissions,setRole} from './db'
import {Barra,modulos,perfis, type Perfil} from './barra'
import {registrarMovimento} from './movimento'
import {instalarRespostas} from './respostas'

const internos:Record<string,ComponentType>={
  '/agenda':Agenda,'/comanda':Comanda,'/clientes':Clientes,'/ficha':Ficha,'/vendas':Vendas,
  '/financeiro':Financeiro,'/relatorios':Relatorios,'/equipe':Equipe,'/servicos':Servicos,
  '/pacotes':Pacotes,'/estoque':Estoque,'/notificacoes':Notificacoes,'/configuracoes':Configuracoes
}
const acesso:Record<string,ComponentType>={
  '/login':Login,'/cadastro':Cadastro,'/convite/aceitar':Convite,'/criar-empresa':Empresa,
  '/esqueci-senha':Esqueci,'/redefinir-senha':Redefinir,'/verificar-email':Verificar,'/offline':Offline
}
const observar=(fn:()=>void)=>{
  addEventListener('hashchange',fn)
  return ()=>removeEventListener('hashchange',fn)
}

/** Aguarda as duas páginas normalmente compostas pelo servidor, ignorando respostas antigas. */
function Servidor({url}:{url:string}){
  const [tela,definir]=useState<ReactNode>(null)
  useEffect(()=>{
    let ativa=true
    const mes=new URLSearchParams(url.split('?')[1]).get('mes') ?? undefined
    const conteudo=url.startsWith('/comissoes') ? Comissoes() : Inicio({searchParams:Promise.resolve({mes})})
    conteudo.then(view=>{if(ativa) definir(view)}).catch(err=>{
      console.error(err)
      if(ativa) definir(<p role="alert">Erro ao abrir o cenário.</p>)
    })
    return ()=>{ativa=false}
  },[url])
  return tela
}

function Aviso(){
  const [texto,alterar]=useState('')
  useEffect(()=>{
    let timer=0
    const mostrar=(e:Event)=>{
      alterar((e as CustomEvent).detail)
      clearTimeout(timer)
      timer=window.setTimeout(()=>alterar(''),3200)
    }
    addEventListener('demo-aviso',mostrar)
    return ()=>{removeEventListener('demo-aviso',mostrar);clearTimeout(timer)}
  },[])
  return texto ? <div className="demo-aviso bm-entra-aviso" role="status">{texto}</div> : null
}

/** A mesma árvore preserva filtros e formulários durante a comparação visual. */
function Estudio(){
  const url=useSyncExternalStore(observar,rotaAtual)
  const path=url.split('?')[0]
  const chave=path.startsWith('/clientes/')?'/ficha':path
  const [perfil,mudar]=useState<Perfil>('owner')
  const [versao,atualizar]=useState(0)
  const [refino,ver]=useState(true)
  const permissoes=useMemo(()=>getPermissions(),[perfil,versao,url])
  const empresa=db.empresas[0]
  const acessivel=chave==='/ficha' || modulos().some(m=>m.href===path)
  const Acesso=acesso[path], Tela=internos[chave]
  function trocar(p:Perfil){
    setRole(p)
    mudar(p)
    if(!modulos().some(m=>m.href===path) && chave!=='/ficha') ir('/dashboard')
  }
  useEffect(()=>{
    const recarregar=()=>atualizar(n=>n+1)
    const atalhos=(e:KeyboardEvent)=>{
      if(e.altKey && e.shiftKey && ['ArrowLeft','ArrowRight'].includes(e.key) && parent!==window){
        e.preventDefault()
        parent.postMessage({type:'bellamore:step',delta:e.key==='ArrowLeft'?-1:1},'*')
      }
    }
    addEventListener('demo-refresh',recarregar)
    addEventListener('keydown',atalhos)
    return ()=>{removeEventListener('demo-refresh',recarregar);removeEventListener('keydown',atalhos)}
  },[])
  useLayoutEffect(()=>{
    document.documentElement.dataset.rota=chave.slice(1)
    document.documentElement.dataset.visual=refino?'novo':'original'
    document.title='Bellamore · '+(modulos().find(m=>m.href===path)?.label ?? (chave==='/ficha'?'Ficha da cliente':'Acesso'))
    if(parent!==window) parent.postMessage({type:'bellamore:route',path:url},'*')
  },[chave,path,url,refino,perfil])
  const scope=perfil+versao
  return <Rota.Provider value={url}><Refinar.Provider value={refino}>
    <Providers key={scope}>
      {Acesso ? <div className="entrada" key={path}>
        <Acesso/>
        <div className="entrada-ajuda">Use dados fictícios
          <button onClick={()=>ir('/dashboard')}>Entrar na demonstração</button>
        </div>
      </div> :
      <EmpresaAtivaProvider value={{empresaId:empresa.id,role:perfil,isOwner:perfil==='owner'}}>
        <PermissoesProvider value={permissoes}><PrivacyProvider>
          <Sidebar empresaId={empresa.id} empresaNome={empresa.nome} empresaLogo={empresa.logo_url}
            empresaSegmento={empresa.segmento} permissoes={permissoes} vinculos={[]}/>
          <div className="espaco">
            {refino ? <Barra perfil={perfil} trocar={trocar} original={()=>ver(false)} key={'barra:'+url}/> :
              <button className="voltar-novo" onClick={()=>ver(true)}>Ver proposta</button>}
            <main className="area" key={chave==='/dashboard'?chave:url}>
              {!acessivel ? <div className="restrito"><h1>Área restrita</h1><p>Esta tela está fora das permissões de {perfis[perfil].nome}.</p>
                <button onClick={()=>trocar('owner')}>Ver como proprietária</button></div> :
                Tela ? <Tela/> : <Servidor url={url}/>}
            </main>
          </div>
        </PrivacyProvider></PermissoesProvider>
      </EmpresaAtivaProvider>}
      <Aviso/>
    </Providers>
  </Refinar.Provider></Rota.Provider>
}
db.empresas[0].logo_url=window.demoLogo
instalarRespostas()
registrarMovimento()
createRoot(document.getElementById('app')!).render(<Estudio/>)
