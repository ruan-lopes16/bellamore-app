/** Compila as telas existentes em memória. Nenhum arquivo do web é gravado. */
import {build} from 'esbuild'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import path from 'node:path'

const base = fileURLToPath(new URL('.', import.meta.url))
const local = (...parts) => path.resolve(base,...parts)
const site = (...parts) => local('../web',...parts)
const requireWeb = createRequire(site('package.json'))
const {default:tailwind} = await import(pathToFileURL(requireWeb.resolve('@tailwindcss/postcss')).href)
const read = file=>readFileSync(file,'utf8').replaceAll('\r\n','\n')
const data = (type, file) => 'data:'+type+';base64,'+readFileSync(file).toString('base64')
const assets = local('assets')
const fotos = Object.fromEntries(readdirSync(assets).filter(f=>f.endsWith('.webp')).map(f=>[f.split('-')[0],data('image/webp',local('assets',f))]))
const icon = data('image/png',site('app/icon.png'))
const fontDir = local('node_modules/@fontsource-variable/schibsted-grotesk')
const fonte = data('font/woff2',path.join(fontDir,'files/schibsted-grotesk-latin-wght-normal.woff2'))

// Pontos de extensão pequenos e verificados para comparar as versões sem replicar as telas.
function ajustar(file,code) {
  const replace = (from,to) => {
    if(!code.includes(from)) throw Error('Ponto de integração mudou em '+file+' · '+from.slice(0,70))
    code = code.replace(from,to)
  }
  const importUI = 'import {Retrato, Fila, Curva, ResumoHoje} from "demo:camada";\n'
  if (file.endsWith('/dashboard/page.tsx')) {
    code=importUI+code
    replace('return <DashboardProfissionalView supabase={supabase} empresaId={empresaId} userId={user.id} empresa={empresa} mes={mes} />;',
      'return DashboardProfissionalView({supabase, empresaId, userId:user.id, empresa, mes});')
    replace('<LinhaDesempenho tema="claro"', '<Curva tema="claro"')
    replace('const cartoesMes       = cartoesKpiDashboard(kpis, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt });',
      `const cartoesMes = cartoesKpiDashboard(kpis, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt }).map(c => {
        if (c.id==='cancelamento') return {...c, rotulo:'Faltas e cancelamentos', valor:c.valor.replace('.',','),
          sub:kpis.perdidos ? kpis.perdidos + (kpis.perdidos===1?' horário perdido':' horários perdidos') : null};
        if (c.id==='comissoes' && c.subDestaque) return {...c, sub:'A pagar '+fmt(kpis.comissoesPendentes)};
        return c;
      });`)
    replace('${agsConcluidos.length} concluído(s)',"${agsConcluidos.length} ${agsConcluidos.length===1?'concluído':'concluídos'}")
    replace('<TituloPainel>Hoje</TituloPainel>', '<ResumoHoje ags={agsHoje}><TituloPainel>Hoje</TituloPainel>')
    replace('</dl>', '</dl></ResumoHoje>')
    replace('{agsHoje.length > 0 ? (','<Fila ags={agsHoje}>{agsHoje.length > 0 ? (')
    replace('        </section>\n\n        <section className={`${PAINEL} overflow-hidden`} aria-label="Pendências">',
      '        </Fila></section>\n\n        <section className={`${PAINEL} overflow-hidden`} aria-label="Pendências">')
  }
  if(file.endsWith('/dashboard/DashboardProfissionalView.tsx')){
    code=importUI+code
    replace('className="bm-page max-w-5xl', 'className="painel-pessoal bm-page max-w-5xl')
    replace('<LinhaDesempenho atual=', '<Curva atual=')
    replace('{ags.length === 0 ? (','<Fila ags={ags}>{ags.length === 0 ? (')
    replace('        )}\n      </div>\n\n      {(emRisco.length', '        )}</Fila>\n      </div>\n\n      {(emRisco.length')
    replace("label: 'Fat. hoje'", "label: 'Previsto hoje'")
    replace('const cartoes = [', "const concluidos = ags.filter(a => a.status === 'concluido').length;\n  const cartoes = [")
    replace("${ags.filter(a => a.status === 'concluido').length} concluído(s)", "${concluidos} ${concluidos===1?'concluído':'concluídos'}")
    replace('${fmt(inicio.comissaoPendente)} pendente','A receber ${fmt(inicio.comissaoPendente)}')
    replace("inicio.deltaBruto !== null && (","inicio.deltaBruto !== null && Math.abs(inicio.deltaBruto) >= .5 && (")
  }
  if(file.endsWith('/clientes/page.tsx') || file.endsWith('/equipe/page.tsx')){
    code=importUI+code
    replace('{iniciais(nome)}','<Retrato nome={nome}>{iniciais(nome)}</Retrato>')
  }
  if(file.endsWith('/clientes/[id]/page.tsx')){
    code=importUI+code
    replace('{iniciais(cliente.nome)}','<Retrato nome={cliente.nome}>{iniciais(cliente.nome)}</Retrato>')
  }
  if(file.endsWith('/agenda/page.tsx')){
    code=importUI+code
    replace('top - 100', 'top - 143')
    replace('<div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">',
      '<div className="legenda-dia flex flex-wrap items-center gap-x-3 gap-y-1 px-1">')
    replace('{categoriasPresentes.map(c => {', `{agoraTop !== null && <button type="button" className="ir-agora" onClick={()=>scrollRef.current?.scrollTo({top:Math.max(0,agoraTop-143),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}>Agora · {horaBRT(new Date().toISOString())}</button>}
          {categoriasPresentes.map(c => {`)
    replace('title={prof.nome}>','title={prof.nome}><Retrato nome={prof.nome} tam={26} equipe/>')
    replace('const [modal,       setModal]      = useState(false);',
      'const [modal, setModal] = useState(() => new URLSearchParams(location.hash.split("?")[1]).has("novo"));')
  }
  if(file.endsWith('/vendas/page.tsx')){
    code='import {Embalagem,indicarCarrinho} from "demo:vitrine";\n'+code
    replace('onClick={() => setCart(prev => adicionarAoCarrinho(prev, p))}',
      'onClick={e=>{if(e.detail && (noCart?.quantidade??0)<p.estoque_atual) indicarCarrinho(e.currentTarget); setCart(prev=>adicionarAoCarrinho(prev,p))}}')
    replace('<div className="flex-1 min-w-0 sm:flex-none sm:w-full">','<Embalagem nome={p.nome}/><div className="flex-1 min-w-0 sm:flex-none sm:w-full">')
    replace('>Carrinho</h2>',' data-destino>Carrinho</h2>')
    replace('onClick={() => carrinhoRef.current?.scrollIntoView','data-destino onClick={() => carrinhoRef.current?.scrollIntoView')
    replace('className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: \'var(--color-green-soft)\' }}',
      'className="bm-sucesso relative w-12 h-12 rounded-full flex items-center justify-center" style={{ background: \'var(--color-green-soft)\' }}')
  }
  if(file.endsWith('/servicos/page.tsx')){
    replace("const [busca,       setBusca]       = useState('');",
      'const [busca,setBusca] = useState(() => new URLSearchParams(location.hash.split("?")[1]).get("busca") || "");')
  }
  if(file.endsWith('/comanda/page.tsx')){
    code=importUI+'import {useContext as contextoVisual} from "react";import {Refinar} from "demo:navegar";\n'+code
    replace('{iniciais(cliente.nome)}','<Retrato nome={cliente.nome}>{iniciais(cliente.nome)}</Retrato>')
    replace('{iniciais(clienteSel.nome)}','<Retrato nome={clienteSel.nome}>{iniciais(clienteSel.nome)}</Retrato>')
    replace('{iniciais(sucesso.nome)}','<Retrato nome={sucesso.nome}>{iniciais(sucesso.nome)}</Retrato>')
    // No telefone o recibo usa o painel da comanda, mesmo depois de desfazer a seleção.
    replace('  // Avança automaticamente para a próxima comanda em aberto após fechar a atual',`
  const proposta=contextoVisual(Refinar)
  const reciboAberto=proposta && !!sucesso
  const [avancar,definirAvanco]=useState(()=>window.demoStorage.getItem('proxima')==='sim')
  const verLista=()=>{setSucesso(null);setProximoCliente(null)}`)
    replace("if (!sucesso || !proximoCliente) return;", "if (!sucesso || !proximoCliente || (proposta && !avancar)) return;")
    replace("}, 1800);", "}, proposta ? 5000 : 1800);")
    replace("}, [sucesso, proximoCliente]);","}, [sucesso, proximoCliente, proposta, avancar]);")
    replace("clienteSel ? 'hidden lg:flex'","clienteSel || reciboAberto ? 'hidden lg:flex'")
    replace("!clienteSel ? 'hidden lg:flex'","!clienteSel && !reciboAberto ? 'hidden lg:flex'")
    replace("function abrirComanda(cliente: ClienteComanda) {","function abrirComanda(cliente: ClienteComanda) { if(reciboAberto) verLista();")
    replace("async function abrirComandaFechada(cliente: ClienteComanda) {","async function abrirComandaFechada(cliente: ClienteComanda) { if(reciboAberto) verLista();")
    replace('className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-surface px-6 py-6 overflow-y-auto"',
      'className="recibo absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-surface px-6 py-6 overflow-y-auto"')
    replace('{/* Check que se desenha uma vez */}', `
      {reciboAberto && <button autoFocus className="fechar-recibo" aria-label="Comanda fechada. Voltar à lista de comandas" onClick={verLista}><X size={18}/></button>}
      {/* Check que se desenha uma vez */}`)
    replace('{proximoCliente && (\n              <p className="text-xs text-text-3 text-center">', `
            {proximoCliente && proposta && <label className="proxima-automatica">
              <input type="checkbox" checked={avancar} onChange={e=>{
                definirAvanco(e.target.checked)
                window.demoStorage.setItem('proxima',e.target.checked?'sim':'nao')
              }}/>
              Avançar automaticamente em 5 s
            </label>}
            {proximoCliente && !proposta && (
              <p className="text-xs text-text-3 text-center">`)
    replace('  // ── Abrir comanda para um cliente (nova)',`
  // Chegada pelo painel. Localizar o cartão pelo ID evita ambiguidade entre homônimas.
  const abriuAtalho=useRef(false)
  useEffect(()=>{
    const id=new URLSearchParams(location.hash.split('?')[1]).get('atendimento')
    if(!id || abriuAtalho.current || loading || !meuUserId) return
    const c=clientesDia.find(c=>c.agendamentos.some(a=>a.id===id))
    if(!c || temAtendimentoDeOutra(c)) return
    abriuAtalho.current=true
    if(c.comandaId && podeEditarFechada) abrirComandaFechada(c)
    if(!c.comandaId && podeFechar) abrirComanda(c)
  },[clientesDia,meuUserId,loading])`)
  }
  if(file.endsWith('/comissoes/ComissoesGestorView.tsx')){
    code=importUI+code.replaceAll('{iniciais(prof.nome)}','<Retrato nome={prof.nome}>{iniciais(prof.nome)}</Retrato>')
  }
  if(file.endsWith('/login/page.tsx')){
    replace('type="button" onClick={() => setVerSenha', 'aria-label="Alternar visibilidade da senha" type="button" onClick={() => setVerSenha')
    replace('</form>', '</form><a className="esqueci" href="/esqueci-senha">Esqueci minha senha</a>')
  }
  if(file.endsWith('/verificar-email/page.tsx')) replace('<a href="/login"', '<a className="esqueci" href="/criar-empresa">Simular confirmação do e-mail</a><a href="/login"')
  if(file.endsWith('/esqueci-senha/page.tsx')) replace('<a href="/login"', '<a className="esqueci" href="/redefinir-senha">Simular abertura do link</a><a href="/login"')
  if(file.endsWith('/offline/page.tsx')) replace('window.location.reload()', "location.hash='/dashboard'")
  return code
    .replaceAll('window.location.search', '(location.hash.split("?")[1] || "")')
    .replaceAll('window.location.reload()', 'window.dispatchEvent(new Event("demo-refresh"))')
    .replaceAll('localStorage.', 'window.demoStorage.')
    .replaceAll('Notification.requestPermission()', 'Promise.resolve("denied")')
    .replaceAll('src="/icon.png"','src={window.demoLogo}')
    .replaceAll('>✦</span>', '><img src={window.demoLogo} width="56" height="56" alt="Bellamore"/></span>')
    .replaceAll("window.location.assign('/dashboard')","location.hash='/dashboard'")
}

const aliases = {
  'next/navigation':'navegar.tsx','next/link':'link.tsx','next/image':'imagem.tsx',
  '@/lib/supabase/client':'db.ts','@/lib/supabase/client.ts':'db.ts','@/lib/auth/server-context':'db.ts',
  '@/components/SwRegister':'navegar.tsx','demo:camada':'camada.tsx','demo:vitrine':'vitrine.tsx','demo:navegar':'navegar.tsx'
}
const compiled = await build({
  absWorkingDir:base,entryPoints:['src/main.tsx'],bundle:true,write:false,target:'es2022',
  platform:'browser',jsx:'automatic',minify:true,legalComments:'inline',charset:'utf8',
  nodePaths:[site('node_modules')],tsconfig:local('tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'simulacao-local',setup(b){
    b.onResolve({filter:/.*/}, ({path:key})=> {
      if (Object.hasOwn(aliases,key)) return {path:local('src',aliases[key])}
      if(key.startsWith('@supabase/') || key.startsWith('next/')) throw Error('Integração externa sem adaptador: '+key)
    })
    b.onLoad({filter:/\.[jt]sx?$/},({path:p})=>{
      if (!p.startsWith(site()+path.sep) || p.includes('node_modules')) return
      return {contents:ajustar(p.replaceAll('\\','/'),read(p)),loader:p.endsWith('x')?'tsx':'ts'}
    })
  }}]
})
const css = await requireWeb('postcss')([tailwind({base:site(),optimize:true})]).process(
  read(site('app/globals.css')).replace('@import "tailwindcss";','@import "tailwindcss" source(none);\n@source "./";\n@source "../components";\n@source "../lib";\n@source "../../shared";'),
  {from:site('app/globals.css')})
const html=`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Bellamore · Protótipo</title>
<!-- ${read(path.join(fontDir,'LICENSE')).replaceAll('--','—')} -->
<link rel="icon" href="${icon}">
<style>@font-face{font-family:Schibsted;src:url("${fonte}") format("woff2");font-weight:400 900;font-display:swap}
${css.css}
${read(local('src/estudio.css'))}</style></head>
<body><div id="app"></div>
<script>window.demoLogo=document.querySelector('link[rel=icon]').href;window.retratos=${JSON.stringify(fotos)};</script>
<script>${compiled.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script>
</body></html>`
writeFileSync(local('Bellamore.html'),html)
console.log('Bellamore.html · '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MB')
