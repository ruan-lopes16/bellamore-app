'use client';

/**
 * @file servicos/page.tsx
 * Catálogo de serviços: busca, filtro por categoria, lista (ListaServicos), cadastro (ServicoGaveta),
 * categorias (CategoriasGaveta) e a aba Observações (115). As abas de pacotes ficam em /pacotes.
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Palette, Scissors, SearchX } from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { CampoBusca } from '@/components/CampoBusca';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { ExportButton } from '@/components/ExportButton';
import { ParametroDeEntrada } from '@/components/ParametroDeEntrada';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Vazio } from '@/components/Vazio';
import { ModelosObservacao } from '@/components/observacoes/ModelosObservacao';
import { atualizarModelos, useModelosObs } from '@/components/observacoes/useObservacoes';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import { casaBusca, compararNome } from '@shared/busca';
import { gruposDeCategoria, resolverCategoriaServico, type CategoriaCustom, type CategoriaServico } from '@shared/categorias';
import { formatarDuracao } from '@shared/dominio';
import { mensagemErroBanco } from '@shared/erros';
import { definicaoServicos } from '@shared/exportacao/servicos';
import { excluirServicoConferido } from '@shared/servicos-consultas';
import { CategoriasGaveta } from './CategoriasGaveta';
import { ListaServicos } from './ListaServicos';
import { ServicoGaveta, type EdicaoServico } from './ServicoGaveta';
import { ServicosSkeleton } from './ServicosSkeleton';
import type { Servico } from './tipos';

const supabase = createClient();

export default function ServicosPage() {
  const router = useRouter();
  const empresaAtiva = useEmpresaAtiva();
  const [servicos,    setServicos]    = useState<Servico[]>([]);
  const [categorias,  setCategorias]  = useState<CategoriaCustom[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [empresaId,   setEmpresaId]   = useState<string | null>(null);
  const [edicao,      setEdicao]      = useState<EdicaoServico | null>(null);
  const [busca,       setBusca]       = useState('');
  const [filtroCat,   setFiltroCat]   = useState<string>('todos');
  const [verCategorias, setVerCategorias] = useState(false);
  const [aviso,       setAviso]       = useState<AvisoDeTela | null>(null);
  const [erroCarga,   setErroCarga]   = useState('');
  const campoBusca = useRef<HTMLInputElement>(null);
  const contaAvisos = useRef(0);
  const avisar = (texto: string, extra?: Partial<AvisoDeTela>) => setAviso({ chave: ++contaAvisos.current, texto, ...extra });

  const { pode } = usePermissoes();
  const podeGerenciar = pode('servicos.gerenciar');
  /** Aba Observações: campos por categoria e serviço. Só com a 115 e para quem gerencia serviços. */
  const { disponivel: temObs } = useModelosObs();
  const [aba, setAba] = useState<'servicos' | 'observacoes'>('servicos');
  const [servicoObs, setServicoObs] = useState<string | null>(null);
  const vendoObs = aba === 'observacoes' && podeGerenciar && temObs;

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const membro = { empresa_id: empresaAtiva.empresaId };
      setEmpresaId(membro.empresa_id);
      const [{ data: servs, error: errServs }, { data: cats, error: errCats }] = await Promise.all([
        supabase.from('servicos').select('*')
          .eq('empresa_id', membro.empresa_id).order('categoria').order('nome'),
        supabase.from('categorias_servico').select('*')
          .eq('empresa_id', membro.empresa_id).order('nome'),
      ]);
      if (!ativo) return;
      if (errServs || errCats) {
        // Sem a lista certa, nunca mostra zeros nem "Nenhum serviço" (e categorias faltando
        // jogariam serviços de categoria personalizada no grupo errado).
        setErroCarga(errServs
          ? mensagemErroBanco(errServs, 'carregar os serviços')
          : mensagemErroBanco(errCats, 'carregar as categorias'));
        setLoading(false);
        return;
      }
      setErroCarga('');
      setServicos((servs ?? []) as Servico[]);
      setCategorias((cats ?? []) as CategoriaCustom[]);
      setLoading(false);
    })();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId]);

  /** Devolve o motivo quando não dá para excluir (a gaveta mostra e, se já foi usado, oferece desativar). */
  async function excluirServico(s: Servico): Promise<string | null> {
    if (!empresaId) return 'Não foi possível excluir o serviço.';
    try {
      await excluirServicoConferido(supabase, empresaId, s.id);
    } catch (e) {
      return e instanceof Error ? e.message : 'Não foi possível excluir o serviço.';
    }
    setServicos(prev => prev.filter(x => x.id !== s.id));
    setEdicao(null);
    void atualizarModelos();
    avisar(`Serviço "${s.nome}" excluído.`);
    return null;
  }

  /** Muda na hora e volta atrás se o banco recusar. */
  async function toggleAtivo(s: Servico, desfazendo = false) {
    const ativo = !s.ativo;
    const marcar = (valor: boolean) => setServicos(prev => prev.map(x => x.id === s.id ? { ...x, ativo: valor } : x));
    marcar(ativo);
    const { data: alterados, error } = await supabase.from('servicos').update({ ativo }).eq('id', s.id).select('id');
    if (error || !alterados || alterados.length === 0) {
      marcar(s.ativo);
      avisar(mensagemErroBanco(error ?? { code: '42501' }, 'alterar o serviço'), { erro: true });
      return;
    }
    void atualizarModelos();
    if (desfazendo) { setAviso(null); return; }
    avisar(`Serviço "${s.nome}" ${ativo ? 'ativado' : 'desativado'}.`, { desfazer: () => void toggleAtivo({ ...s, ativo }, true) });
  }

  async function recarregarCategorias() {
    if (!empresaId) return;
    const { data, error } = await supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId).order('nome');
    if (error) avisar(mensagemErroBanco(error, 'atualizar as categorias'), { erro: true });
    else setCategorias((data ?? []) as CategoriaCustom[]);
  }

  function onSalvo(salvo: Servico, novo: boolean) {
    void atualizarModelos();
    // Sugestão escolhida no cadastro: o banco criou a categoria junto com o serviço (118).
    if (salvo.categoria_id && !categorias.some(c => c.id === salvo.categoria_id)) void recarregarCategorias();
    setServicos(prev => (prev.some(x => x.id === salvo.id) ? prev.map(x => x.id === salvo.id ? salvo : x) : [...prev, salvo]));
    setEdicao(null);
    avisar(novo ? `Serviço "${salvo.nome}" criado.` : `Serviço "${salvo.nome}" atualizado.`);
  }

  const total  = servicos.length;
  const ativos = servicos.filter(s => s.ativo).length;

  const grupos = gruposDeCategoria(categorias, servicos);
  const ordemGrupo = new Map(grupos.map((g, i) => [g.chave, i]));
  const comCategoria = servicos.map(s => ({ s, cat: resolverCategoriaServico(s.categoria, s.categoria_id, categorias) }));
  const contagem: Record<string, number> = {};
  for (const { cat } of comCategoria) contagem[cat.chave] = (contagem[cat.chave] ?? 0) + 1;
  // Filtros: só as categorias com serviço (a escolhida continua aparecendo mesmo vazia).
  const chips = grupos.filter(g => (contagem[g.chave] ?? 0) > 0 || g.chave === filtroCat);

  // Busca por nome do serviço ou da categoria; agrupado pela ordem das categorias e A → Z dentro de cada uma.
  const termo = busca.trim();
  const visiveis = comCategoria
    .filter(({ cat }) => filtroCat === 'todos' || cat.chave === filtroCat)
    .filter(({ s, cat }) => casaBusca(busca, s.nome, cat.label))
    .sort((a, b) => ((ordemGrupo.get(a.cat.chave) ?? 99) - (ordemGrupo.get(b.cat.chave) ?? 99)) || compararNome(a.s.nome, b.s.nome));

  const pronto = !loading && !erroCarga;
  const abrir = (s: Servico) => setEdicao({ modo: 'editar', servico: s });
  const novoServico = () => setEdicao(filtroCat === 'todos'
    ? { modo: 'criar' }
    : (grupos.find(g => g.chave === filtroCat)?.categoriaId
      ? { modo: 'criar', categoriaId: filtroCat }
      : { modo: 'criar', categoria: filtroCat as CategoriaServico }));

  useAtalhos({
    '/': !vendoObs && (() => campoBusca.current?.focus()),
    n: podeGerenciar && !vendoObs && !!empresaId && novoServico,
  });

  return (
    <div className="bm-page" onKeyDown={vendoObs ? undefined : e => percorrerItens(e)}>
      <Suspense fallback={null}>
        <ParametroDeEntrada parametro="busca" abrir={valor => {
          setFiltroCat('todos');
          setBusca(valor);
        }} />
        <ParametroDeEntrada parametro="servico" abrir={setServicoObs} />
        <ParametroDeEntrada parametro="aba" abrir={valor => { if (valor === 'observacoes') setAba('observacoes'); }} />
      </Suspense>
      <CabecalhoTela titulo="Serviços e pacotes"
        apoio={pronto ? `${ativos} ${ativos === 1 ? 'serviço ativo' : 'serviços ativos'}${total - ativos > 0 ? `, ${total - ativos} ${total - ativos === 1 ? 'inativo' : 'inativos'}` : ''}` : undefined}
        acoesTopo={
          <ExportButton
            disabled={!pronto}
            variant="icone"
            definicao={definicaoServicos()}
            getLinhas={() => servicos.map(s => ({ nome: s.nome, categoria: resolverCategoriaServico(s.categoria, s.categoria_id, categorias).label, duracao: formatarDuracao(s.duracao_minutos), preco: s.preco, custo: s.custo, ativo: s.ativo }))}
          />
        }
        abas={
          // Serviços e pacotes numa tela só: as abas de pacotes ficam em /pacotes.
          <SmoothTabs variant="underline" aria-label="Serviços e pacotes"
            tabs={[
              { key: 'servicos',  label: 'Serviços' },
              { key: 'catalogo',  label: 'Pacotes' },
              { key: 'vendidos',  label: 'Pacotes vendidos' },
              ...(podeGerenciar && temObs ? [{ key: 'observacoes', label: 'Observações' }] : []),
              { key: 'relatorio', label: 'Relatório' },
            ]}
            active={vendoObs ? 'observacoes' : 'servicos'}
            onChange={key => { if (key === 'servicos' || key === 'observacoes') { setServicoObs(null); setAba(key); } else router.push(key === 'catalogo' ? '/pacotes' : `/pacotes?aba=${key}`); }}
          />
        }>
        {!vendoObs && (
          <CampoBusca valor={busca} onChange={setBusca} campoRef={campoBusca} rotulo="Buscar serviço ou categoria" dica="Buscar serviço ou categoria"
            aoEnter={() => { if (termo && podeGerenciar && visiveis[0]) abrir(visiveis[0].s); }}/>
        )}
        {podeGerenciar && !vendoObs && (
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className="cmd-botao" onClick={() => setVerCategorias(true)} disabled={!pronto}><Palette size={17}/>Categorias</button>
            <BotaoCriar rotulo="Novo serviço" onClick={novoServico}/>
          </div>
        )}
      </CabecalhoTela>

      {erroCarga ? (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/><p>{erroCarga}</p>
          <button type="button" className="cmd-botao" onClick={() => window.location.reload()}>Tentar de novo</button>
        </div>
      ) : vendoObs ? (
        <ModelosObservacao key={servicoObs ?? ''} categorias={grupos} servicoInicial={servicoObs} />
      ) : loading ? (
        <ServicosSkeleton/>
      ) : servicos.length === 0 ? (
        <section className="pc-painel">
          <Vazio icone={Scissors} titulo="Nenhum serviço cadastrado ainda" acao={podeGerenciar && (
            <button type="button" className="cmd-botao cheio" onClick={() => setEdicao({ modo: 'criar' })}>Cadastrar o primeiro serviço</button>
          )}>Com preço e duração, eles já aparecem na hora de agendar.</Vazio>
        </section>
      ) : (<>
        <div className="pc-filtros cat-filtros" role="group" aria-label="Filtrar por categoria">
          {[{ chave: 'todos', label: 'Todos', n: total }, ...chips.map(g => ({ chave: g.chave, label: g.label, n: contagem[g.chave] ?? 0 }))].map(({ chave, label, n }) => (
            <button key={chave} type="button" aria-pressed={filtroCat === chave} onClick={() => setFiltroCat(chave)}>{label}<small>{n}</small></button>
          ))}
        </div>
        {visiveis.length === 0 ? (
          <section className="pc-painel">
            {termo ? (
              <Vazio icone={SearchX} titulo={`Nenhum serviço encontrado para “${termo}”`}
                acao={filtroCat !== 'todos' && <button type="button" className="cmd-botao" onClick={() => setFiltroCat('todos')}>Buscar em todas as categorias</button>}/>
            ) : <Vazio icone={Scissors} titulo="Nenhum serviço nesta categoria"/>}
          </section>
        ) : <ListaServicos linhas={visiveis} podeGerenciar={podeGerenciar} onAbrir={abrir} onAlternar={s => void toggleAtivo(s)}/>}
      </>)}

      {verCategorias && empresaId && (
        <CategoriasGaveta empresaId={empresaId} grupos={grupos} contagem={contagem} customs={categorias} onClose={() => setVerCategorias(false)}
          onSalva={(c, nova) => setCategorias(prev => (nova ? [...prev, c] : prev.map(x => x.id === c.id ? c : x)).sort((a, b) => compararNome(a.nome, b.nome)))}
          onExcluida={id => {
            setCategorias(prev => prev.filter(x => x.id !== id));
            if (filtroCat === id) setFiltroCat('todos');
            setServicos(prev => prev.map(s => s.categoria_id === id ? { ...s, categoria_id: null, categoria: null } : s));
            if (filtroCat === id) setFiltroCat('todos');
          }}/>
      )}

      {edicao && empresaId && (
        <ServicoGaveta key={edicao.modo === 'editar' ? edicao.servico.id : 'novo'} empresaId={empresaId} edicao={edicao} customs={categorias}
          onClose={() => setEdicao(null)} onSalvo={onSalvo} onExcluir={excluirServico}
          onDesativar={s => { setEdicao(null); void toggleAtivo(s); }}
          onCustomCriada={c => setCategorias(prev => [...prev, c].sort((a, b) => compararNome(a.nome, b.nome)))}
          onObservacoes={podeGerenciar && edicao.modo === 'editar' ? () => { setServicoObs(edicao.servico.id); setAba('observacoes'); setEdicao(null); } : undefined}/>
      )}

      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
