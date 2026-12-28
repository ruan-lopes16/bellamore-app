'use client';

/**
 * @file estoque/page.tsx
 * Gestão de produtos e movimentações de estoque.
 *
 * ## Tabelas utilizadas
 * - `produtos`           — catálogo de produtos com estoque_atual e estoque_minimo
 * - `estoque_movimentos` — log de entradas/saídas (trigger no banco atualiza estoque_atual)
 *
 * ## Abas
 * - Hoje          — Comprei, Usei, Vendi, Perdi ou venceu + lista de compras (HojeEstoque)
 * - Produtos      — nível de cada produto; tocar abre a ficha (ProdutoModal)
 * - Movimentações — histórico do mês por dia, com filtro por tipo e por para onde foi
 * - Dinheiro      — parado, pago, a pagar e para onde foi (DinheiroEstoque; exige financeiro.ver)
 *
 * ## Fluxo de movimentação
 * 1. "Entrada"/"Saída" na linha do produto, ou "Usei"/"Perdi" em Hoje → abre MovimentoModal já nesse tipo
 * 2. Informa quantidade; na saída, o motivo é obrigatório (shared/estoque-motivos.ts). "Vendi" leva
 *    para Vendas: saída avulsa ficaria fora do faturamento
 * 3. A função do banco confere o saldo e devolve o novo; a lista é atualizada sem nova consulta
 *
 * ## Compra
 * "Comprei" (CompraModal) grava entrada, custo médio e despesa numa função só (112).
 *
 * ## Unidades especiais (pct e cx)
 * Quando unidade = 'pct' ou 'cx', o campo `qtd_por_unidade` indica quantas unidades há dentro de cada
 * pacote/caixa. A tela mostra "3 pct (36 un)" quando qtd_por_unidade > 1 (`textoSaldo`).
 *
 * ## Teclado
 * C comprei, U usei, P perdi, N novo produto, / buscar; setas andam pelas listas (README, Teclado).
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Fragment, useState, useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDown, ArrowUp, CalendarDays, Package, PackagePlus, PackageSearch, Ruler, Search, X } from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoEstoqueProdutos, definicaoEstoqueMovimentacoes } from '@shared/exportacao/estoque';
import { createClient } from '@/lib/supabase/client';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela, BotaoCriar } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { SearchSelect } from '@/components/SearchSelect';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Vazio } from '@/components/Vazio';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import {
  rotuloStatusEstoque, statusEstoque, rotuloCategoriaProduto, formatarQuantidadeBR, resumoProdutos, resumoMovimentos,
} from '@shared/estoque';
import {
  carregarProdutosEstoque, carregarMovimentosMes, carregarUnidadesVisiveis, carregarComprasDisponiveis,
  type ProdutoEstoque, type MovimentoEstoque,
} from '@shared/estoque-consultas';
import { movimentoNoFiltro, type FiltroMovimento } from '@shared/estoque-motivos';
import { chaveDiaBRT, chaveMesBRT, hojeBRT, somarMeses, rotuloDiaCurto, rotuloMesAno } from '@shared/periodos';
import { usePermissoes } from '@/components/PermissoesProvider';
import { UnidadesModal } from './UnidadesModal';
import { CompraModal } from './CompraModal';
import { ProdutoModal } from './ProdutoModal';
import { MovimentoModal } from './MovimentoModal';
import { HojeEstoque } from './HojeEstoque';
import { DinheiroEstoque } from './DinheiroEstoque';
import { Desenho, ErroDeCarga, LinhaMovimento, LinhasCarregando, Nivel, textoSaldo } from './pecas';

const supabase = createClient();

type Produto = ProdutoEstoque;
type MovItem = MovimentoEstoque;
type Aba = 'hoje' | 'produtos' | 'dinheiro' | 'movimentacoes';
type ModalMovState = { produto: Produto | null; tipo: 'entrada' | 'saida'; grupo?: 'uso' | 'perda' };

const getStatus = (p: Produto) => statusEstoque(p.estoque_atual, p.estoque_minimo);

/** Movimentações por vez; "Mostrar mais" soma outra leva. */
const PASSO_MOV = 30;

const FILTROS_MOV: { key: FiltroMovimento; label: string }[] = [
  { key: 'todos',   label: 'Todas' },
  { key: 'entrada', label: 'Entradas' },
  { key: 'saida',   label: 'Saídas' },
  { key: 'venda',   label: 'Vendas' },
  { key: 'uso',     label: 'Usei' },
  { key: 'perda',   label: 'Perdi ou venceu' },
];

export default function EstoquePage() {
  const empresaAtiva = useEmpresaAtiva();
  const { pode } = usePermissoes();

  // ── Estado: aba ───────────────────────────────────────────────
  const [aba, setAba] = useState<Aba>('hoje');
  const podeDinheiro = pode('financeiro.ver');
  const podeVender = pode('vendas.acessar');

  // ── Estado: produtos ──────────────────────────────────────────
  const [produtos,  setProdutos]  = useState<Produto[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [busca,     setBusca]     = useState('');
  const campoBusca = useRef<HTMLInputElement>(null);
  // Um filtro só (os cartões de resumo viraram filtros no redesign Fichário).
  const [filtro,    setFiltro]    = useState<'todos' | 'alertas' | 'material' | 'venda'>('todos');
  /** Ficha aberta (`produto`) ou cadastro novo (`produto: null`), já com o nome buscado. */
  const [modalProd, setModalProd] = useState<{ produto: Produto | null; nome?: string } | null>(null);
  // Entrada/Saída abrem a mesma gaveta já no tipo escolhido na linha.
  const [modalMov,  setModalMov]  = useState<ModalMovState | null>(null);
  // Compra com valor e despesa (só com a migration 112); a lista traz os produtos já escolhidos.
  const [compras,     setCompras]     = useState(false);
  const [modalCompra, setModalCompra] = useState<Produto[] | null>(null);
  /** Sobe a cada gravação: a aba Dinheiro refaz a consulta. */
  const [versao,      setVersao]      = useState(0);
  const [mesDinheiro, setMesDinheiro] = useState(() => chaveMesBRT(new Date()));

  // ── Estado: unidades de medida (ajuste exige a migration 088) ──
  const [visiveis,           setVisiveis]           = useState<string[] | null>(null);
  const [unidadesDisponivel, setUnidadesDisponivel] = useState(false);
  const [modalUnidades,      setModalUnidades]      = useState(false);

  // ── Estado: movimentações ─────────────────────────────────────
  const [movimentos,   setMovimentos]   = useState<MovItem[]>([]);
  const [loadingMov,   setLoadingMov]   = useState(false);
  const [movCarregado, setMovCarregado] = useState(false);
  const [erroMov,      setErroMov]      = useState('');
  const [mesMov,       setMesMov]       = useState(() => chaveMesBRT(new Date()));
  const reqMov = useRef(0);
  const [filtroTipo,   setFiltroTipo]   = useState<FiltroMovimento>('todos');
  const [filtroProdId, setFiltroProdId] = useState('');
  const [limiteMov,    setLimiteMov]    = useState(PASSO_MOV);
  const [aviso,        setAviso]        = useState<AvisoDeTela | null>(null);

  const avisar = (texto: string) => setAviso({ chave: Date.now(), texto });

  // ── Busca movimentações (a aba Hoje usa as do mês atual) ───────
  async function carregarMovimentos(empId: string, mes: string) {
    const req = ++reqMov.current;
    setLoadingMov(true); setErroMov('');
    try {
      const lista = await carregarMovimentosMes(supabase, empId, mes);
      if (req !== reqMov.current) return;
      setMovimentos(lista);
      setMovCarregado(true);
    } catch (e) {
      if (req !== reqMov.current) return;
      setMovimentos([]);
      setErroMov(e instanceof Error ? e.message : 'Não foi possível carregar as movimentações.');
    } finally {
      if (req === reqMov.current) setLoadingMov(false);
    }
  }

  // A troca de mês atualiza apenas as movimentações, sem buscar o catálogo inteiro.
  const [tentativa, setTentativa] = useState(0);
  const iniciarMovimentos = useEffectEvent((id: string) => carregarMovimentos(id, mesMov));
  useEffect(() => {
    let ativo = true;
    const id = empresaAtiva.empresaId;
    async function carregarInicial() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!ativo || !user) return;
        setEmpresaId(id);
        void iniciarMovimentos(id);
        const [prods, un, comprasOk] = await Promise.all([
          carregarProdutosEstoque(supabase, id),
          carregarUnidadesVisiveis(supabase, id),
          carregarComprasDisponiveis(supabase, id),
        ]);
        if (!ativo) return;
        setCompras(comprasOk);
        setProdutos(prods);
        setVisiveis(un.unidades);
        setUnidadesDisponivel(un.disponivel);
      } catch (e) {
        if (ativo) setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar o estoque.');
      } finally {
        if (ativo) setLoading(false);
      }
    }
    void carregarInicial();
    return () => { ativo = false; reqMov.current += 1; };
  }, [empresaAtiva.empresaId, tentativa]);

  function abrirAbaMovimentacoes() {
    setAba('movimentacoes');
    if (!movCarregado && empresaId) carregarMovimentos(empresaId, mesMov);
  }

  /** Hoje mostra sempre o mês atual, mesmo depois de navegar por outros meses em Movimentações. */
  function trocarAba(nova: Aba) {
    if (nova === 'movimentacoes') { abrirAbaMovimentacoes(); return; }
    setAba(nova);
    const atual = chaveMesBRT(new Date());
    if (nova === 'hoje' && empresaId && (mesMov !== atual || !movCarregado)) {
      setMesMov(atual);
      carregarMovimentos(empresaId, atual);
    }
  }

  /** Compra gravada: saldo e custo mudaram no banco. Relê sem trocar a tela pelo esqueleto. */
  async function onCompraSalva(mensagem: string) {
    setModalCompra(null); setVersao(v => v + 1); setMovCarregado(false);
    avisar(mensagem);
    if (!empresaId) return;
    if (aba === 'hoje' || aba === 'movimentacoes') carregarMovimentos(empresaId, mesMov);
    try { setProdutos(await carregarProdutosEstoque(supabase, empresaId)); }
    catch { setErroCarga('A compra foi registrada, mas não foi possível atualizar a lista de produtos.'); }
  }

  function abrirHistoricoProduto(p: Produto) {
    setModalProd(null);
    filtrarMov({ produto: p.id, tipo: 'todos' });
    abrirAbaMovimentacoes();
  }

  /** Todo filtro novo volta para a primeira leva da lista. */
  function filtrarMov(f: { tipo?: FiltroMovimento; produto?: string }) {
    if (f.tipo !== undefined) setFiltroTipo(f.tipo);
    if (f.produto !== undefined) setFiltroProdId(f.produto);
    setLimiteMov(PASSO_MOV);
  }

  function navMes(dir: number) {
    const novo = somarMeses(mesMov, dir > 0 ? 1 : -1);
    if (novo > chaveMesBRT(new Date())) return;
    setMesMov(novo);
    setMovCarregado(false);
    setLimiteMov(PASSO_MOV);
    if (empresaId) carregarMovimentos(empresaId, novo);
  }

  /** "Comprei": com a 112 grava valor e despesa; sem ela, só a entrada. */
  const comprar = (iniciais: Produto[] = []) => (compras ? setModalCompra(iniciais) : setModalMov({ produto: iniciais[0] ?? null, tipo: 'entrada' }));

  function irParaBusca() {
    if (aba !== 'produtos') flushSync(() => trocarAba('produtos'));
    campoBusca.current?.focus();
  }

  const pronto = !loading && !erroCarga && !!empresaId;
  useAtalhos({
    c: pronto && (() => comprar()),
    u: pronto && (() => setModalMov({ produto: null, tipo: 'saida', grupo: 'uso' })),
    p: pronto && (() => setModalMov({ produto: null, tipo: 'saida', grupo: 'perda' })),
    n: pronto && (() => setModalProd({ produto: null })),
    '/': pronto && irParaBusca,
  });

  const alertas = useMemo(
    () => produtos.filter(p => getStatus(p) !== 'ok'),
    [produtos],
  );

  const porId = useMemo(() => new Map(produtos.map(p => [p.id, p])), [produtos]);

  const resumo = useMemo(() => resumoProdutos(produtos), [produtos]);

  const filtrados = useMemo(() => {
    let r = produtos;
    if (busca.trim()) {
      const q = busca.trim().toLowerCase();
      r = r.filter(p =>
        p.nome.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        rotuloCategoriaProduto(p.categoria).toLowerCase().includes(q));
    }
    if (filtro === 'alertas') r = r.filter(p => getStatus(p) !== 'ok');
    if (filtro === 'material' || filtro === 'venda') r = r.filter(p => p.tipo === filtro);
    return r;
  }, [produtos, busca, filtro]);

  function onProdutoSalvo(p: Produto) {
    setProdutos(prev => {
      const existe = prev.find(x => x.id === p.id);
      if (existe) return prev.map(x => x.id === p.id ? p : x);
      return [...prev, p].sort(
        (a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'),
      );
    });
    avisar(porId.has(p.id) ? `${p.nome} atualizado.` : `${p.nome} cadastrado.`);
    setModalProd(null);
    setMovCarregado(false); // nome do produto nas movimentações pode ter mudado
  }

  function onProdutoExcluido(id: string) {
    const produto = produtos.find(p => p.id === id);
    setProdutos(prev => prev.filter(p => p.id !== id));
    setModalProd(null);
    avisar(`${produto?.nome ?? 'Produto'} saiu do estoque.`);
  }

  function onMovSalvo(produto: Produto, novoEstoque: number, tipo: 'entrada' | 'saida', qtd: number) {
    setProdutos(prev =>
      prev.map(p => p.id === produto.id ? { ...p, estoque_atual: novoEstoque } : p),
    );
    // Movimentações já carregadas ficam velhas: marca para recarregar (já, se a aba estiver visível)
    setMovCarregado(false);
    if ((aba === 'hoje' || aba === 'movimentacoes') && empresaId) carregarMovimentos(empresaId, mesMov);
    setVersao(v => v + 1);
    setModalMov(null);
    const un = produto.unidade;
    avisar(`${tipo === 'entrada' ? 'Entraram' : 'Saíram'} ${formatarQuantidadeBR(qtd)} ${un} de ${produto.nome}. Agora há ${formatarQuantidadeBR(novoEstoque)} ${un}.`);
  }

  // ── Movimentos filtrados ──────────────────────────────────────
  // Recorte só por produto (independe do filtro de tipo): dá as contagens dos filtros e o resumo do mês.
  const movDoProduto = useMemo(
    () => filtroProdId ? movimentos.filter(m => m.produto_id === filtroProdId) : movimentos,
    [movimentos, filtroProdId],
  );
  const contagemMov = useMemo(
    () => Object.fromEntries(FILTROS_MOV.map(f => [f.key, movDoProduto.filter(m => movimentoNoFiltro(m, f.key)).length])) as Record<FiltroMovimento, number>,
    [movDoProduto],
  );
  const movFiltrados = useMemo(() => movDoProduto.filter(m => movimentoNoFiltro(m, filtroTipo)), [movDoProduto, filtroTipo]);
  const resumoMov = useMemo(() => resumoMovimentos(movDoProduto), [movDoProduto]);

  // Nome do produto selecionado no filtro (aviso "Mostrando: ...")
  const produtoFiltradoNome = porId.get(filtroProdId)?.nome ?? '';
  const mesAtual = chaveMesBRT(new Date());
  const limparBusca = () => { setBusca(''); setFiltro('todos'); };

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e, aba === 'hoje')}>
      {/* Cabeçalho: Exportar e Unidades no canto; na linha 2, o que a aba precisa (busca, mês), com "Novo" por último. */}
      <CabecalhoTela titulo="Estoque"
        apoio={loading || erroCarga ? undefined : <>{produtos.length} {produtos.length === 1 ? 'produto' : 'produtos'}, <Secret>{fmtBRL(resumo.valorTotal)}</Secret> em estoque</>}
        acoesTopo={<>
          {aba === 'produtos' && (
            <ExportButton
              disabled={loading || !!erroCarga}
              variant="icone"
              definicao={definicaoEstoqueProdutos()}
              getLinhas={() => filtrados.map(p => ({ nome: p.nome, categoria: rotuloCategoriaProduto(p.categoria), unidade: p.unidade, estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo, precoCusto: p.preco_custo, status: rotuloStatusEstoque(getStatus(p)) }))}
            />
          )}
          {aba === 'movimentacoes' && (
            <ExportButton
              disabled={loadingMov || !!erroMov}
              variant="icone"
              definicao={definicaoEstoqueMovimentacoes(mesMov)}
              getLinhas={() => movFiltrados.map(m => ({ criadoEm: m.created_at, produto: m.produto?.nome ?? '—', tipo: m.tipo, quantidade: m.quantidade, unidade: m.produto?.unidade ?? '', motivo: m.motivo }))}
            />
          )}
          {pode('estoque.acessar') && unidadesDisponivel && (
            <button type="button" onClick={() => setModalUnidades(true)} aria-label="Unidades de medida" title="Unidades de medida" className="es-unidades-bt">
              <Ruler size={16} strokeWidth={2}/><span className="hidden sm:inline">Unidades</span>
            </button>
          )}
        </>}
        abas={
          <SmoothTabs
            variant="underline"
            aria-label="Partes do Estoque"
            tabs={[
              { key: 'hoje',          label: <>Hoje{!loading && alertas.length > 0 && <span className="es-conta" title="Precisam de reposição">{alertas.length}</span>}</> },
              { key: 'produtos',      label: 'Produtos' },
              { key: 'movimentacoes', label: 'Movimentações' },
              ...(podeDinheiro ? [{ key: 'dinheiro', label: 'Dinheiro' }] : []),
            ]}
            active={aba}
            onChange={key => trocarAba(key as Aba)}
          />
        }>
        {aba === 'produtos' && (
          <div className="bm-mobile-stock-actions es-barra">
            <div className="ag-busca pc-busca relative sm:max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
              <input ref={campoBusca} data-busca type="search" value={busca} onChange={e => setBusca(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(''); }
                  else if (e.key === 'Enter' && busca.trim() && filtrados[0] && !e.nativeEvent.isComposing) setModalProd({ produto: filtrados[0] });
                }}
                placeholder="Buscar produto ou categoria" aria-label="Buscar produto ou categoria" autoComplete="off"
                className="w-full pl-9 pr-3 border border-border bg-surface text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
              <kbd aria-hidden>/</kbd>
            </div>
            {!erroCarga && <>
              <button type="button" className="cmd-botao ml-auto" disabled={loading} onClick={() => comprar()}><PackagePlus size={17}/>Comprei</button>
              <BotaoCriar rotulo="Novo produto" onClick={() => setModalProd({ produto: null })}/>
            </>}
          </div>
        )}
        {aba === 'movimentacoes' && <>
          <SeletorMes rotulo={rotuloMesAno(mesMov)}
            onAnterior={() => navMes(-1)}
            onSeguinte={mesMov >= chaveMesBRT(new Date()) ? null : () => navMes(1)}/>
          <SearchSelect className="es-qual" variante="filtro" aria-label="Filtrar por produto"
            options={[
              { value: '', label: 'Todos os produtos' },
              ...produtos.map(p => ({ value: p.id, label: p.nome })),
            ]}
            value={filtroProdId}
            onChange={v => filtrarMov({ produto: v })}
            placeholder="Filtrar por produto"/>
        </>}
        {aba === 'dinheiro' && (
          <SeletorMes rotulo={rotuloMesAno(mesDinheiro)} onAnterior={() => setMesDinheiro(m => somarMeses(m, -1))}
            onSeguinte={mesDinheiro >= mesAtual ? null : () => setMesDinheiro(m => somarMeses(m, 1))}/>
        )}
      </CabecalhoTela>

      {erroCarga && (
        <ErroDeCarga tentar={() => { setErroCarga(''); setLoading(true); setTentativa(n => n + 1); }}>{erroCarga}</ErroDeCarga>
      )}

      {aba === 'hoje' && !erroCarga && (
        <HojeEstoque
          loading={loading} alertas={alertas} produtos={porId}
          movimentos={movimentos} loadingMov={loadingMov} erroMov={erroMov}
          compras={compras} podeVender={podeVender}
          onComprar={setModalCompra}
          onEntrada={() => setModalMov({ produto: null, tipo: 'entrada' })}
          onSaida={grupo => setModalMov({ produto: null, tipo: 'saida', grupo })}
          onVerMovimentos={() => { filtrarMov({ produto: '', tipo: 'todos' }); abrirAbaMovimentacoes(); }}
          onTentarMov={() => empresaId && carregarMovimentos(empresaId, mesMov)}/>
      )}

      {aba === 'dinheiro' && podeDinheiro && empresaId && (
        <DinheiroEstoque empresaId={empresaId} mes={mesDinheiro} versao={versao} produtos={produtos} valorParado={loading || erroCarga ? null : resumo.valorTotal}/>
      )}

      {/* ── ABA: PRODUTOS ──────────────────────────────────────── */}
      {aba === 'produtos' && <>
        {erroCarga ? null : loading ? (
          <div className="mb-3.5 flex gap-2 overflow-hidden">{[88, 152, 160, 118].map(w => <Sk key={w} className="h-9 flex-none rounded-full" style={{ width: w }}/>)}</div>
        ) : (
          <div className="pc-filtros mb-3.5" role="group" aria-label="Filtrar produtos">
            {([
              { key: 'todos',    label: 'Todos',                 n: produtos.length },
              { key: 'alertas',  label: 'Precisam de reposição', n: resumo.alertas },
              { key: 'material', label: 'Uso em atendimento',    n: resumo.materiais },
              { key: 'venda',    label: 'Para vender',           n: resumo.venda },
            ] as const).filter(f => f.key !== 'alertas' || f.n > 0 || filtro === 'alertas').map(({ key, label, n }) => (
              <button key={key} type="button" aria-pressed={filtro === key} onClick={() => setFiltro(key)}>{label} <small>{n}</small></button>
            ))}
          </div>
        )}

        {erroCarga ? null : loading ? <section className="pc-painel"><LinhasCarregando n={7}/></section>
          : filtrados.length === 0 ? (
            <section className="pc-painel">
              {busca.trim() || filtro !== 'todos' ? (
                <Vazio icone={PackageSearch} titulo="Nenhum produto encontrado"
                  acao={<div className="es-saidas">
                    <button type="button" className="cmd-botao" onClick={limparBusca}>Limpar filtros</button>
                    {busca.trim() && <button type="button" className="cmd-botao cheio" onClick={() => setModalProd({ produto: null, nome: busca.trim() })}>Cadastrar “{busca.trim()}”</button>}
                  </div>}>Tente outro nome, categoria ou filtro.</Vazio>
              ) : (
                <Vazio icone={Package} titulo="Nenhum produto cadastrado ainda"
                  acao={<button type="button" className="cmd-botao cheio" onClick={() => setModalProd({ produto: null })}>Cadastrar primeiro produto</button>}>
                  Ou registre a primeira compra: o produto já nasce com custo e quantidade.
                </Vazio>
              )}
            </section>
          ) : (
            <section className="pc-painel" aria-label="Produtos">
              <ul className="pc-lista">
                {filtrados.map(p => {
                  const status = getStatus(p);
                  return (
                    <li key={p.id} className="es-linha">
                      <Desenho produto={p}/>
                      <div className="es-nome">
                        <button type="button" data-item onClick={() => setModalProd({ produto: p })}>{p.nome}</button>
                        <small>{rotuloCategoriaProduto(p.categoria)}, {p.tipo === 'venda' ? 'para vender' : 'uso em atendimento'}</small>
                      </div>
                      <div className="es-saldo">
                        <p>
                          <b className={status}>{textoSaldo(p)}</b>
                          <small>{status === 'critico' ? 'acabou' : p.estoque_minimo > 0 ? `mínimo ${formatarQuantidadeBR(p.estoque_minimo)}` : 'sem mínimo'}</small>
                        </p>
                        <Nivel atual={p.estoque_atual} minimo={p.estoque_minimo}/>
                      </div>
                      <div className="es-valor">
                        {p.preco_custo > 0 ? <>
                          <b><Secret>{fmtBRL(Math.max(p.estoque_atual, 0) * p.preco_custo)}</Secret></b>
                          <small><Secret>{fmtBRL(p.preco_custo)}</Secret> cada</small>
                        </> : <small>Sem custo</small>}
                      </div>
                      <div className="es-mexer">
                        <button type="button" className="es-entra" onClick={() => setModalMov({ produto: p, tipo: 'entrada' })} title="Registrar entrada" aria-label={`Registrar entrada de ${p.nome}`}><ArrowUp size={17}/><span>Entrada</span></button>
                        <button type="button" className="es-sai" onClick={() => setModalMov({ produto: p, tipo: 'saida' })} title="Registrar saída" aria-label={`Registrar saída de ${p.nome}`}><ArrowDown size={17}/><span>Saída</span></button>
                        <button type="button" onClick={() => abrirHistoricoProduto(p)} title="Histórico" aria-label={`Histórico de ${p.nome}`}><CalendarDays size={17}/></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {filtrados.length < produtos.length && <div className="pc-rodape">Mostrando {filtrados.length} de {produtos.length}</div>}
            </section>
          )}
      </>}

      {/* ── ABA: MOVIMENTAÇÕES ─────────────────────────────────── */}
      {aba === 'movimentacoes' && <>
        {erroMov && <ErroDeCarga tentar={() => empresaId && carregarMovimentos(empresaId, mesMov)}>{erroMov}</ErroDeCarga>}

        {/* Filtros com a contagem do mês (com erro, nada: não afirmar "mês vazio") */}
        {erroMov ? null : loadingMov ? (
          <div className="mb-3.5 flex gap-2 overflow-hidden">{[92, 112, 98, 104].map(w => <Sk key={w} className="h-9 flex-none rounded-full" style={{ width: w }}/>)}</div>
        ) : <>
          <div className="pc-filtros mb-3" role="group" aria-label="Filtrar por tipo">
            {FILTROS_MOV.filter(f => ['todos', 'entrada', 'saida', filtroTipo].includes(f.key) || contagemMov[f.key] > 0).map(({ key, label }) => (
              <button key={key} type="button" aria-pressed={filtroTipo === key} onClick={() => filtrarMov({ tipo: key })}>{label} <small>{contagemMov[key]}</small></button>
            ))}
          </div>
          <p className="es-resumo-mes">
            {filtroProdId && produtoFiltradoNome && (
              <span className="pc-selo marca">{produtoFiltradoNome}
                <button type="button" onClick={() => filtrarMov({ produto: '' })} aria-label="Limpar filtro de produto"><X size={14} strokeWidth={2.4}/></button>
              </span>
            )}
            <span>Entraram <b><Secret>{formatarQuantidadeBR(resumoMov.qtdEntradas)}</Secret></b> e saíram <b><Secret>{formatarQuantidadeBR(resumoMov.qtdSaidas)}</Secret></b> unidades no mês</span>
          </p>
        </>}

        {erroMov ? null : loadingMov ? <section className="pc-painel"><LinhasCarregando n={6}/></section>
          : movFiltrados.length === 0 ? (
            <section className="pc-painel">
              {movimentos.length === 0
                ? <Vazio icone={PackageSearch} titulo="Nenhuma movimentação neste mês">Compras, usos, vendas e perdas aparecem aqui.</Vazio>
                : <Vazio icone={PackageSearch} titulo="Nada com esses filtros"
                    acao={<button type="button" className="cmd-botao" onClick={() => filtrarMov({ tipo: 'todos', produto: '' })}>Limpar filtros</button>}>Troque o tipo ou o produto.</Vazio>}
            </section>
          ) : (
            <section className="pc-painel" aria-label="Movimentações do mês">
              <ul className="pc-lista">
                {movFiltrados.slice(0, limiteMov).map((m, i, lista) => {
                  const dia = chaveDiaBRT(m.created_at);
                  return (
                    <Fragment key={m.id}>
                      {(i === 0 || dia !== chaveDiaBRT(lista[i - 1].created_at)) && (
                        <li className="pc-dia"><h2>{dia === hojeBRT() ? 'Hoje' : rotuloDiaCurto(dia)}</h2></li>
                      )}
                      <LinhaMovimento m={m} produto={porId.get(m.produto_id)} soHora comCusto={podeDinheiro}/>
                    </Fragment>
                  );
                })}
              </ul>
              <div className="pc-rodape">
                <span>Mostrando {Math.min(limiteMov, movFiltrados.length)} de {movFiltrados.length}</span>
                {movFiltrados.length > limiteMov && <button type="button" className="pc-link" onClick={() => setLimiteMov(n => n + PASSO_MOV)}>Mostrar mais</button>}
              </div>
            </section>
          )}
      </>}

      {/* Gavetas */}
      {modalProd && empresaId && (
        <ProdutoModal
          key={modalProd.produto?.id ?? 'novo'}
          empresaId={empresaId}
          produto={modalProd.produto}
          nomeInicial={modalProd.nome}
          visiveis={visiveis}
          onClose={() => setModalProd(null)}
          onSalvo={onProdutoSalvo}
          onExcluido={onProdutoExcluido}
          onMovimentar={(produto, tipo) => { setModalProd(null); setModalMov({ produto, tipo }); }}
          onHistorico={abrirHistoricoProduto}/>
      )}
      {modalUnidades && empresaId && (
        <UnidadesModal
          empresaId={empresaId}
          visiveis={visiveis}
          onClose={() => setModalUnidades(false)}
          onSalvo={lista => { setVisiveis(lista); setModalUnidades(false); avisar('Unidades atualizadas.'); }}/>
      )}
      {modalMov && (
        <MovimentoModal
          produto={modalMov.produto}
          produtos={produtos}
          tipoInicial={modalMov.tipo}
          grupo={modalMov.grupo}
          podeVender={podeVender}
          onComprar={compras ? p => { setModalMov(null); setModalCompra(p ? [p] : []); } : undefined}
          onClose={() => setModalMov(null)}
          onSalvo={onMovSalvo}/>
      )}
      {modalCompra && empresaId && (
        <CompraModal
          empresaId={empresaId}
          produtos={produtos}
          visiveis={visiveis}
          iniciais={modalCompra}
          podeLancarDespesa={pode('despesas.gerenciar')}
          onClose={() => setModalCompra(null)}
          onSalvo={onCompraSalva}/>
      )}
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
