'use client';

/**
 * @file relatorios/page.tsx
 * Módulo de Relatórios — análise de desempenho por período selecionável.
 *
 * ## Métricas principais (calculadas client-side via useMemo)
 * Todos os números financeiros (bruto, taxas, comissões, despesas, lucro, ticket,
 * comparecimento, deltas, séries, rankings, retorno de clientes) vêm das funções
 * ÚNICAS de `shared/` — as mesmas do Financeiro, Dashboard e app mobile. Períodos e
 * datas em Brasília via `shared/periodos`.
 *
 * ## Queries (sem N+1)
 * 1. carregarDadosFinanceiros — período + anterior numa busca só (paginada, com erro explícito)
 * 2. comissoes (lista detalhada da aba Comissões, created_at) — paginado
 * 3. estoque_movimentos saídas — lazy, só ao abrir a aba Estoque
 * 4. avaliacoes — lazy, só ao abrir a aba Avaliações
 *
 * ## Rankings gerados
 * Serviços · Equipe · Top clientes · Insumos consumidos
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Package, ChevronDown, DollarSign, Star } from 'lucide-react';
import { carregarContagemAgendadas, type ContagemAgendadas } from '@shared/clientes-agendadas';
import { variacaoPercentual } from '@shared/kpis-financeiros';
import { ROTULO_COMPARACAO } from '@shared/periodos';
import { ExportButton } from '@/components/ExportButton';
import { definicaoRelatorio } from '@shared/exportacao/relatorios';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { KpiCardSkeleton } from './RelatoriosSkeleton';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  PERIODOS_RELATORIO, limitesDoPeriodo, rotuloDoPeriodo, uniaoLimites, hojeBRT, chaveDiaBRT, rotuloDataBR,
  type PeriodoRelatorio, type OpcoesPeriodo,
} from '@shared/periodos';
import {
  calcularKpisFinanceiros, recortarDados, serieFaturamento, rankingAtendimentos, metricasRetorno,
  clientesAtendidosNoPeriodo, retiradasDoPeriodo, clientesSumidas, DADOS_VAZIOS,
  notaAvulsasNoFechamento, type DadosFinanceiros, type ItemRanking,
} from '@shared/kpis-financeiros';
import {
  carregarDadosFinanceiros, carregarClientesComHistoricoAntes, carregarRetiradas,
} from '@shared/kpis-financeiros-consultas';
import { carregarInicioDosRegistros } from '@shared/kpis-financeiros-consultas';
import {
  ABAS_RELATORIO, cartoesKpiRelatorio, linhasResumoFinanceiro, linhasAtendimentosRelatorio, rankingDespesasPorCategoria, comissaoPorProfissional,
  resumoInsumos, resumoAvaliacoes, type AbaRelatorio, type CartaoKpiRelatorio, type MovEstoqueRow, type AvaliacaoRow,
} from '@shared/relatorios';
import { carregarSaidasEstoque, carregarAvaliacoes } from '@shared/relatorios-consultas';
import {
  normalizarComissoes, comissoesPorProfissional, resumoComissoes, textoConfirmarPagamento, MENSAGEM_PAGAMENTO_PARCIAL,
  type ComissaoItem,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { carregarUltimasVisitas } from '@shared/dashboard-consultas';
import { datasDasUltimasVisitas } from '@shared/dashboard';
import type { RetiradaSociaRow, RetiradaSociaDevolucaoRow } from '@shared/retiradas-socia';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { usePermissoes } from '@/components/PermissoesProvider';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type Periodo = PeriodoRelatorio;

/** Item genérico de ranking (serviços, equipe, clientes) */
type RankItem = { nome: string; valor: number; qtd: number; pct: number };

// ── Constantes ────────────────────────────────────────────────

const ABA_OPTS = ABAS_RELATORIO;
type Aba = AbaRelatorio;
/** Rótulo exibido na aba (a exportação continua com o rótulo de shared). */
const ROTULO_ABA: Partial<Record<Aba, string>> = { financeiro: 'Visão geral' };
/** Os 4 números da faixa do topo; os demais cartões ficam em "Outros indicadores". */
const KPIS_FAIXA: CartaoKpiRelatorio['id'][] = ['bruto', 'lucro', 'ticket', 'comparecimento'];

const PAINEL = 'rounded-[10px] border border-border bg-surface';

// ── Helpers ───────────────────────────────────────────────────

/** Iniciais (até 2 letras) */
function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}

// ── Componentes auxiliares ────────────────────────────────────

/** Uma célula da faixa de números (rótulo, valor, variação/complemento). */
function KpiCard({
  label, value, sub, loading, delta = null, rotuloDelta, negativo = false,
}: {
  label: string; value: string;
  sub?: string; loading: boolean;
  delta?: number | null; rotuloDelta?: string; negativo?: boolean;
}) {
  if (loading) return <KpiCardSkeleton />;
  return (
    <div className="px-4 py-3.5 min-w-0">
      <p className="text-[12px] text-text-3 break-words">{label}</p>
      <p className="mt-1 text-[15px] sm:text-[20px] font-semibold leading-tight whitespace-nowrap overflow-hidden"
        style={{ color: negativo ? 'var(--color-red)' : 'var(--color-ink)', letterSpacing: '-0.01em' }}>
        <Secret>{value}</Secret>
      </p>
      {(delta !== null || sub) && (
        <p className="mt-0.5 text-[11.5px] text-text-3 break-words">
          {delta !== null && (
            <span className="font-medium" style={{ color: delta >= 0 ? 'var(--color-green)' : 'var(--color-red)' }}>
              <Secret>{delta >= 0 ? '+' : '−'}{Math.abs(delta)}%</Secret>
            </span>
          )}
          {delta !== null && rotuloDelta && <> {rotuloDelta}</>}
          {delta === null && sub && <Secret>{sub}</Secret>}
        </p>
      )}
    </div>
  );
}

/** Faixa de números: células separadas por linhas finas dentro de um painel só. */
function Faixa({ children, cols }: { children: React.ReactNode; cols: string }) {
  return (
    <div className={`${PAINEL} grid ${cols} overflow-hidden divide-x divide-[var(--color-border-soft)]`}>
      {children}
    </div>
  );
}

/** Cabeçalho de painel: título + apoio à direita. */
function CabecalhoPainel({ titulo, apoio }: { titulo: string; apoio?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-2.5">
      <h2 className="text-[14.5px] font-semibold text-text">{titulo}</h2>
      {apoio && <span className="text-[12px] text-text-3 break-words">{apoio}</span>}
    </div>
  );
}

/**
 * Linha de ranking: nome (com complemento), barra proporcional e valor.
 * Usada em todas as abas de ranking.
 */
function RankRow({
  pos, nome, valor, qtd, qtdSuffix = 'x', pct, extra,
}: {
  pos: number; nome: string; valor: string; qtd: number;
  qtdSuffix?: string; pct: number; extra?: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
      <div className="min-w-0">
        <p className="text-[13.5px] text-text break-words"><span className="text-text-4 mr-1.5">{pos}</span>{nome}</p>
        <p className="text-[12px] text-text-3 break-words"><Secret>{qtd}{qtdSuffix}{extra ? ` · ${extra}` : ''}</Secret></p>
      </div>
      <div className="hidden sm:block h-2 rounded-full bg-bg overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%`, background: 'var(--color-primary)' }} />
      </div>
      <p className="text-[13.5px] font-medium text-text text-right whitespace-nowrap"><Secret>{valor}</Secret></p>
    </div>
  );
}

/** Barra vertical para o gráfico de evolução de faturamento (a do período em curso, hachurada). */
function ChartBar({ label, value, maxValue, emCurso = false }: { label: string; value: number; maxValue: number; emCurso?: boolean }) {
  const heightPct = maxValue > 0 ? (value / maxValue) * 100 : 0;
  // self-stretch + min-h-0 na cadeia: sem isso o `height: %` da barra resolvia
  // contra um pai sem altura definida e todas colapsavam para o minHeight.
  return (
    <div className="flex-1 self-stretch flex flex-col items-center gap-1 min-w-0">
      <div className="flex-1 min-h-0 flex flex-col justify-end w-full">
        <div className="w-full rounded-t-[4px] transition-all duration-500"
          title={fmtBRL(value)}
          style={{
            height: `${heightPct}%`,
            minHeight: value > 0 ? 3 : 0,
            background: emCurso
              ? 'repeating-linear-gradient(135deg, var(--color-primary-soft) 0 5px, color-mix(in srgb, var(--color-primary) 35%, transparent) 5px 10px)'
              : 'var(--color-primary)',
          }}
        />
      </div>
      <span className="text-[11px] text-text-3 break-words w-full text-center">{label}</span>
    </div>
  );
}

// ── Página principal ──────────────────────────────────────────

export default function RelatoriosPage() {
  const empresaAtiva = useEmpresaAtiva();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar` (igual ao app e às outras telas de pagar).
  const permissoes = usePermissoes();
  const podePagarComissoes = permissoes.pode('comissoes.pagar');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = avisoExtrasSoProprias(permissoes);


  // ── Estado
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [chaveCarregada, setChaveCarregada] = useState('');
  const [toastErro, setToastErro] = useState('');

  function showErro(msg: string) {
    setToastErro(msg);
    setTimeout(() => setToastErro(''), 4000);
  }
  const [periodo,   setPeriodo]   = useState<Periodo>('mes');
  const [aba,       setAba]       = useState<Aba>('financeiro');
  // Deslocamento em semanas a partir de hoje — só usado quando periodo === 'semana'
  const [semanaOffset, setSemanaOffset] = useState(0);
  // Deslocamento em anos a partir de hoje — só usado quando periodo === 'ano'
  const [anoOffset, setAnoOffset] = useState(0);
  // Intervalo personalizado (yyyy-MM-dd) — só usado quando periodo === 'custom'
  const [customIni, setCustomIni] = useState(() => hojeBRT().replace(/\d{2}$/, '01'));
  const [customFim, setCustomFim] = useState(() => hojeBRT());

  // Visão Geral: do primeiro registro (carregado ao abrir) até hoje, com as datas ajustáveis.
  const [geralIni, setGeralIni] = useState('');
  const [geralFim, setGeralFim] = useState(() => hojeBRT());
  const [inicioRegistros, setInicioRegistros] = useState('');
  useEffect(() => {
    if (periodo !== 'geral' || !empresaId || inicioRegistros) return;
    carregarInicioDosRegistros(supabase, empresaId, hojeBRT())
      .then(d => { setInicioRegistros(d); setGeralIni(d); })
      .catch(() => { const d = `${hojeBRT().slice(0, 4)}-01-01`; setInicioRegistros(d); setGeralIni(d); });
  }, [periodo, empresaId, inicioRegistros]);

  function atualizarCustomIni(v: string) {
    setCustomIni(v);
    if (v > customFim) setCustomFim(v);
  }
  function atualizarCustomFim(v: string) {
    const hojeStr = hojeBRT();
    const clamped = v > hojeStr ? hojeStr : v;
    setCustomFim(clamped);
    if (clamped < customIni) setCustomIni(clamped);
  }

  // ── Dados brutos carregados do Supabase
  const [dados, setDados] = useState<DadosFinanceiros>(DADOS_VAZIOS);
  const [historicoClientes, setHistoricoClientes] = useState<Set<string>>(() => new Set());
  // Falha na carga principal: mostra aviso e nenhum número (nunca valores zerados como se fossem reais).
  const [erroPeriodo, setErroCarga] = useState('');
  // Contadores de requisição: descartam respostas de cargas antigas (troca rápida de período).
  const reqRef = useRef(0);
  const reqRetiradasRef = useRef(0);
  const [comissoes,  setComissoes]  = useState<ComissaoItem[]>([]);
  const [movs,       setMovs]       = useState<MovEstoqueRow[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<AvaliacaoRow[]>([]);
  // Clientes sumidas (+60d) até o fim do período; null = ainda não carregou / falhou.
  const [sumidas, setSumidas] = useState<number | null>(null);
  // Clientes agendadas no período e no anterior (delta); null = ainda não carregou / falhou.
  const [agendadas, setAgendadas] = useState<{ atual: ContagemAgendadas; anterior: ContagemAgendadas } | null>(null);
  // Retiradas/empréstimos da dona — só o owner enxerga (RLS + guarda de UI).
  const [empresaDaDona, setEmpresaDaDona] = useState<string | null>(null);
  const isOwner = !!empresaId && empresaDaDona === empresaId;
  const [retiradas, setRetiradas] = useState<{
    empresaId: string; rows: RetiradaSociaRow[]; devs: RetiradaSociaDevolucaoRow[];
  } | null>(null);

  // Abas de baixo uso (Estoque/Avaliações) carregam sob demanda — evita buscar
  // dados que a maioria das visitas ao relatório nunca chega a abrir.
  const [loadingAba,   setLoadingAba]   = useState(false);
  const [estoqueChave, setEstoqueChave] = useState('');    // `${empId}-${periodo}` já carregado
  const [avalChave,    setAvalChave]    = useState('');

  // Mantém a verificação do vínculo de propriedade específica da empresa ativa.
  useEffect(() => {
    let ativo = true;
    const id = empresaAtiva.empresaId;
    async function iniciar() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      setEmpresaId(id);
      const { data: emp } = await supabase.from('empresas').select('owner_id').eq('id', id).single();
      if (ativo) setEmpresaDaDona(emp?.owner_id === user.id ? id : null);
    }
    void iniciar();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId]);

  // Opções que parametrizam o período selecionado — memoizado para não recriar o objeto
  // a cada render (evitaria re-disparar os efeitos abaixo, que o têm como dependência).
  const periodoOpts = useMemo<OpcoesPeriodo>(
    () => ({ semanaOffset, anoOffset, custom: { ini: customIni, fim: customFim }, geral: { ini: geralIni, fim: geralFim } }),
    [semanaOffset, anoOffset, customIni, customFim, geralIni, geralFim],
  );

  // ── Período (Brasília) e comparação
  const { atual, anterior } = useMemo(
    () => limitesDoPeriodo(periodo, hojeBRT(), periodoOpts),
    [periodo, periodoOpts],
  );
  const labelPeriodo = rotuloDoPeriodo(periodo, atual);

  // A troca de período oculta os valores e erros da consulta anterior antes do próximo efeito.
  const chavePeriodo = `${empresaId}-${periodo}-${atual.startDate}-${atual.endDate}-${anterior.startDate}-${anterior.endDate}`;
  const loading = chaveCarregada !== chavePeriodo;
  const erroCarga = loading ? '' : erroPeriodo;

  // Carrega o período e o anterior juntos. A visão geral aguarda o primeiro registro.
  useEffect(() => {
    if (!empresaId || (periodo === 'geral' && !geralIni)) return;
    const req = ++reqRef.current;
    const lAtual = atual;
    const lAnterior = anterior;
    async function carregar(empId: string) {
      try {
        const [d, rCom, ultimas, agAtual, agAnterior] = await Promise.all([
          carregarDadosFinanceiros(supabase, empId, uniaoLimites(lAnterior, lAtual)),
          carregarComissoesDoPeriodo(supabase, empId, lAtual),
          carregarUltimasVisitas(supabase, empId, lAtual.endIso),
          carregarContagemAgendadas(supabase, empId, lAtual),
          carregarContagemAgendadas(supabase, empId, lAnterior),
        ]);
        if (req !== reqRef.current) return;   // resposta velha
        const ids = clientesAtendidosNoPeriodo(recortarDados(d, lAtual).agendamentos);
        const hist = await carregarClientesComHistoricoAntes(supabase, empId, ids, lAtual.startIso);
        if (req !== reqRef.current) return;
        setErroCarga('');
        setDados(d);
        setComissoes(normalizarComissoes(rCom));
        setSumidas(clientesSumidas(datasDasUltimasVisitas(ultimas), lAtual.endIso));
        setHistoricoClientes(hist);
        setAgendadas({ atual: agAtual, anterior: agAnterior });
      } catch (e) {
        if (req !== reqRef.current) return;
        const msg = `Erro ao carregar o relatório: ${e instanceof Error ? e.message : String(e)}`;
        setDados(DADOS_VAZIOS);
        setComissoes([]);
        setSumidas(null);
        setAgendadas(null);
        setHistoricoClientes(new Set());
        setErroCarga(msg); // o banner do topo já mostra o erro geral (sem toast repetido)
      }
      if (req === reqRef.current) setChaveCarregada(chavePeriodo);
    }
    void carregar(empresaId);
    return () => { reqRef.current = req + 1; };
  }, [empresaId, periodo, geralIni, atual, anterior, chavePeriodo]);

  // Retiradas/empréstimos da dona. O cálculo abaixo só usa dados do vínculo confirmado.
  useEffect(() => {
    if (!empresaId || !isOwner) return;
    const reqR = ++reqRetiradasRef.current;
    carregarRetiradas(supabase, empresaId)
      .then(r => {
        if (reqR === reqRetiradasRef.current) setRetiradas({ empresaId, rows: r.rows, devs: r.devs });
      })
      .catch(e => {
        if (reqR !== reqRetiradasRef.current) return;
        setRetiradas(null);
        showErro(`Erro ao carregar retiradas: ${e instanceof Error ? e.message : String(e)}`);
      });
    return () => { reqRetiradasRef.current = reqR + 1; };
  }, [empresaId, isOwner]);

  // ── Aba Estoque: carrega sob demanda (sai da query principal)
  useEffect(() => {
    if (aba !== 'estoque' || !empresaId) return;
    const chave = `${empresaId}-${periodo}-${semanaOffset}-${anoOffset}-${customIni}-${customFim}-${geralIni}-${geralFim}`;
    if (estoqueChave === chave) return;
    // Guarda: resposta de período/aba antigo não pode sobrescrever o estado atual.
    let ativo = true;
    (async () => {
      setLoadingAba(true);
      try {
        const rows = await carregarSaidasEstoque(supabase, empresaId, atual);
        if (!ativo) return;
        setMovs(rows);
        setEstoqueChave(chave);
      } catch (e) {
        if (!ativo) return;
        setMovs([]);
        showErro(`Erro ao carregar o estoque: ${(e as Error).message}`);
      }
      if (ativo) setLoadingAba(false);
    })();
    return () => { ativo = false; };
  }, [aba, empresaId, periodo, semanaOffset, anoOffset, customIni, customFim, geralIni, geralFim, periodoOpts, estoqueChave, atual]);

  // ── Aba Avaliações: carrega sob demanda (sai da query principal)
  useEffect(() => {
    if (aba !== 'avaliacoes' || !empresaId) return;
    const chave = `${empresaId}-${periodo}-${semanaOffset}-${anoOffset}-${customIni}-${customFim}-${geralIni}-${geralFim}`;
    if (avalChave === chave) return;
    // Guarda: resposta de período/aba antigo não pode sobrescrever o estado atual.
    let ativo = true;
    (async () => {
      setLoadingAba(true);
      try {
        const rows = await carregarAvaliacoes(supabase, empresaId, atual);
        if (!ativo) return;
        setAvaliacoes(rows);
        setAvalChave(chave);
      } catch (e) {
        if (!ativo) return;
        setAvaliacoes([]);
        showErro(`Erro ao carregar as avaliações: ${(e as Error).message}`);
      }
      if (ativo) setLoadingAba(false);
    })();
    return () => { ativo = false; };
  }, [aba, empresaId, periodo, semanaOffset, anoOffset, customIni, customFim, geralIni, geralFim, periodoOpts, avalChave, atual]);

  // ── Números únicos (mesmas funções do Financeiro, Dashboard e app mobile)
  const dadosPeriodo = useMemo(() => recortarDados(dados, atual), [dados, atual]);
  const kpis    = useMemo(() => calcularKpisFinanceiros(dados, atual),    [dados, atual]);
  const kpisAnt = useMemo(() => calcularKpisFinanceiros(dados, anterior), [dados, anterior]);
  // Concluídos + serviços extras da comanda (linha padrão da exportação da aba Financeiro, igual ao app).
  const linhasAtendimentos = useMemo(() => linhasAtendimentosRelatorio(dadosPeriodo, kpis.mesesComFechamento), [dadosPeriodo, kpis.mesesComFechamento]);

  const bruto = kpis.bruto;
  const comTot = kpis.comissoes;

  // Retiradas da dona no período — linha ADITIVA, não muda o "Lucro real".
  const retiradasPeriodo = useMemo(
    () => isOwner && retiradas?.empresaId === empresaId ? retiradasDoPeriodo(retiradas.rows, retiradas.devs, atual) : 0,
    [isOwner, empresaId, retiradas, atual],
  );
  const cartoes = cartoesKpiRelatorio(kpis, kpisAnt, { periodo, isOwner, retiradasPeriodo, fmt: fmtBRL });
  const linhasResumo = linhasResumoFinanceiro(kpis, { isOwner, retiradasPeriodo });

  // ── Rankings (quantidade = concluídos; receita = só sem pacote)
  const paraRank = (lista: ItemRanking[]): RankItem[] =>
    lista.map(r => ({ nome: r.nome, valor: r.receita, qtd: r.quantidade, pct: r.percentual }));
  const rankServicos = useMemo(() => paraRank(rankingAtendimentos(dadosPeriodo.agendamentos, 'servico', dadosPeriodo.servicosExtras)), [dadosPeriodo]);
  // Comissão por profissional: mesma fonte do KPI (linhas de comissoes do período).
  const comPorProf = useMemo(() => comissaoPorProfissional(dadosPeriodo.comissoes), [dadosPeriodo]);
  const rankEquipe = useMemo<(RankItem & { comissao: number })[]>(() => {
    return rankingAtendimentos(dadosPeriodo.agendamentos, 'profissional', dadosPeriodo.servicosExtras).map(r => ({
      nome: r.nome, valor: r.receita, qtd: r.quantidade, pct: r.percentual, comissao: comPorProf[r.chave] ?? 0,
    }));
  }, [dadosPeriodo, comPorProf]);
  const rankClientes = useMemo(
    () => paraRank(rankingAtendimentos(dadosPeriodo.agendamentos, 'cliente', dadosPeriodo.servicosExtras).slice(0, 10)),
    [dadosPeriodo],
  );

  // Fechamento importado só tem totais: detalhamentos mostram apenas os lançamentos ao vivo.
  const notaFechamento = kpis.mesesComFechamento.length > 0 ? (
    <p className="text-xs text-text-3 mt-3">
      Período inclui mês com fechamento importado — detalhamentos mostram só os lançamentos ao vivo.
    </p>
  ) : null;

  const rankDespCat = useMemo(() => rankingDespesasPorCategoria(dadosPeriodo.despesas), [dadosPeriodo]);
  const insumos = useMemo(() => resumoInsumos(movs, kpis.atendimentos), [movs, kpis.atendimentos]);
  const aval = useMemo(() => resumoAvaliacoes(avaliacoes), [avaliacoes]);
  const comissoesPorProf = useMemo(() => comissoesPorProfissional(comissoes), [comissoes]);
  const resumoCom = useMemo(() => resumoComissoes(comissoes), [comissoes]);

  // ── Marcar comissões como pagas (optimistic UI) — só as pendentes do período exibido
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  async function marcarComoPago(profissionalId: string) {
    if (pagandoId || !podePagarComissoes) return;
    const prof = comissoesPorProf.find(p => p.profissionalId === profissionalId);
    if (!empresaId || !prof) return;
    const ids = prof.idsPendentes;
    if (ids.length === 0) return;
    if (!confirm(textoConfirmarPagamento(prof.nome, fmtBRL(prof.pendente), labelPeriodo))) return;

    // Sem flip otimista: só marca como paga o que o banco confirmou (mesmo comportamento das outras telas de pagar).
    const marcar = (idsAlvo: string[], status: 'pago') => {
      setComissoes(prev => prev.map(c => idsAlvo.includes(c.id) ? { ...c, status } : c));
      setDados(prev => ({
        ...prev,
        comissoes: prev.comissoes.map(c => idsAlvo.includes(c.id) ? { ...c, status } : c),
      }));
    };
    const req = reqRef.current;
    // pagarComissoes confere as linhas afetadas.
    setPagandoId(profissionalId);
    let r: Awaited<ReturnType<typeof pagarComissoes>>;
    try { r = await pagarComissoes(supabase, empresaId, ids); } finally { setPagandoId(null); }
    // Se o período mudou durante a chamada, a tela já recarregou com o estado do banco.
    if (req === reqRef.current) marcar(r.confirmados, 'pago');
    const confirmados = new Set(r.confirmados);
    const naoConfirmados = ids.filter(id => !confirmados.has(id));
    if (naoConfirmados.length > 0 || r.erro) {
      showErro(r.erro ? `Erro ao atualizar comissões: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
    }
  }

  // Estado de accordion: profissionais com detalhes expandidos
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  function toggleExpandido(id: string) {
    setExpandidos(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── Série do gráfico (bruto completo, com vendas e taxas; semana no domingo)
  const serieGrafico = useMemo(
    () => serieFaturamento(dados, atual).map(p => ({ chave: p.chave, label: p.rotulo, valor: p.valor })),
    [dados, atual],
  );

  const maxGrafico = useMemo(() => Math.max(...serieGrafico.map(s => s.valor), 1), [serieGrafico]);

  // ── Retenção: "retornou" = atendida no período E antes dele (regra única web + mobile)
  const { atendidas: clientesUnicos, retornaram, novas, pctRetorno } = useMemo(
    () => metricasRetorno(dadosPeriodo.agendamentos, historicoClientes),
    [dadosPeriodo, historicoClientes],
  );

  // ── Render ────────────────────────────────────────────────────

  /** Linha padrão da aba exibida (mesmos arrays que alimentam a tela). */
  const linhasExportacao: unknown[] =
    aba === 'servicos' ? rankServicos.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor })) :
    aba === 'equipe' ? rankEquipe.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor, comissao: (r as { comissao?: number }).comissao ?? 0 })) :
    aba === 'clientes' ? rankClientes.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor })) :
    aba === 'estoque' ? insumos.ranking.map(r => ({ nome: r.nome, quantidade: r.qtd, custo: r.custo })) :
    aba === 'comissoes' ? comissoes.map(c => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), cliente: c.clienteNome, servico: c.servicoNome, valorAtendimento: c.valorAtendimento, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' })) :
    linhasAtendimentos;

  const cartoesFaixa = KPIS_FAIXA.map(id => cartoes.find(c => c.id === id)).filter((c): c is CartaoKpiRelatorio => !!c);
  const outrosCartoes = cartoes.filter(c => !KPIS_FAIXA.includes(c.id));
  // Barra do período em curso hachurada (ainda não fechou; não é queda).
  const hojeChave = hojeBRT();
  const periodoEmCurso = atual.endDate >= hojeChave;
  const idxEmCurso = periodoEmCurso ? serieGrafico.reduce((ult, s, i) => (s.chave <= hojeChave ? i : ult), -1) : -1;
  const tdH = 'px-4 py-2.5 text-[12px] font-medium text-text-3';

  return (
    <div className="bm-page">
      {/* Toast de erro */}
      {toastErro && (
        <div className="bm-entra-aviso-topo fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red text-on-solid px-5 py-3 rounded-full shadow-lg font-semibold text-sm pointer-events-none">
          {toastErro}
        </div>
      )}

      <CabecalhoTela titulo="Relatórios"
        acoesTopo={!loading && !erroCarga && aba !== 'avaliacoes' ? (
          <ExportButton
            disabled={loading || loadingAba || !!erroCarga}
            variant="icone"
            definicao={definicaoRelatorio(aba, ABA_OPTS.find(a => a.key === aba)?.label ?? '', labelPeriodo)}
            getLinhas={() => linhasExportacao}
          />
        ) : undefined}>
        {/* Período: uma linha de opções + navegação/intervalo */}
        <div className="inline-flex h-10 p-1 rounded-lg border border-border bg-surface overflow-x-auto no-scrollbar max-w-full">
          {PERIODOS_RELATORIO.map(p => (
            <button key={p.key} type="button" aria-pressed={periodo === p.key}
              onClick={() => {
                setPeriodo(p.key as Periodo);
                if (p.key === 'semana') setSemanaOffset(0);
                if (p.key === 'ano') setAnoOffset(0);
              }}
              className={`px-3 rounded-md text-[13px] font-medium whitespace-nowrap transition ${periodo === p.key ? 'text-on-solid' : 'text-text-3 hover:text-text'}`}
              style={periodo === p.key ? { background: 'var(--color-primary)' } : undefined}>
              {p.label}
            </button>
          ))}
        </div>
        {periodo === 'geral' ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <input type="date" value={geralIni} min={inicioRegistros || undefined} max={geralFim} onChange={e => { setGeralIni(e.target.value); if (e.target.value > geralFim) setGeralFim(e.target.value); }}
              aria-label="Data inicial da visão geral"
              className="h-10 text-[13.5px] text-text-2 bg-surface border border-border rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-primary/20" />
            <span className="bm-faixa-apoio text-text-4 text-[12.5px]">até</span>
            <input type="date" value={geralFim} min={geralIni} max={hojeBRT()} onChange={e => setGeralFim(e.target.value > hojeBRT() ? hojeBRT() : e.target.value)}
              aria-label="Data final da visão geral"
              className="h-10 text-[13.5px] text-text-2 bg-surface border border-border rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-primary/20" />
            {(geralIni !== inicioRegistros || geralFim !== hojeBRT()) && inicioRegistros && (
              <button type="button" onClick={() => { setGeralIni(inicioRegistros); setGeralFim(hojeBRT()); }}
                className="h-10 px-2 text-[13px] font-semibold" style={{ color: 'var(--color-primary)' }}>
                Desde o início
              </button>
            )}
          </div>
        ) : periodo === 'custom' ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <input type="date" value={customIni} max={customFim} onChange={e => atualizarCustomIni(e.target.value)}
              aria-label="Data inicial"
              className="h-10 text-[13.5px] text-text-2 bg-surface border border-border rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-primary/20" />
            <span className="bm-faixa-apoio text-text-4 text-[12.5px]">até</span>
            <input type="date" value={customFim} min={customIni} max={hojeBRT()} onChange={e => atualizarCustomFim(e.target.value)}
              aria-label="Data final"
              className="h-10 text-[13.5px] text-text-2 bg-surface border border-border rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-primary/20" />
          </div>
        ) : periodo === 'semana' ? (
          <SeletorMes rotulo={labelPeriodo}
            onAnterior={() => setSemanaOffset(o => o - 1)}
            onSeguinte={semanaOffset >= 0 ? null : () => setSemanaOffset(o => Math.min(o + 1, 0))}/>
        ) : periodo === 'ano' ? (
          <SeletorMes rotulo={labelPeriodo}
            onAnterior={() => setAnoOffset(o => o - 1)}
            onSeguinte={anoOffset >= 0 ? null : () => setAnoOffset(o => Math.min(o + 1, 0))}/>
        ) : (
          <span className="bm-faixa-texto inline-flex items-center h-10 px-1 text-[13.5px] font-semibold text-text capitalize">{labelPeriodo}</span>
        )}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="rounded-lg px-4 py-3 mb-4 text-[13px] text-red" style={{ background: 'var(--color-red-soft)' }}>
          {erroCarga}
        </div>
      )}

      {/* ── Abas ── */}
      <div role="tablist" aria-label="Relatórios" className="flex gap-5 border-b border-border mb-4 overflow-x-auto no-scrollbar">
        {ABA_OPTS.map(a => (
          <button key={a.key} type="button" role="tab" aria-selected={aba === a.key} tabIndex={aba === a.key ? 0 : -1} onClick={() => setAba(a.key)}
            className={`pb-2.5 -mb-px text-[13.5px] whitespace-nowrap border-b-2 transition ${aba === a.key ? 'border-[var(--color-primary)] text-text font-semibold' : 'border-transparent text-text-3 hover:text-text'}`}>
            {ROTULO_ABA[a.key] ?? a.label}
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════════════
          TAB: VISÃO GERAL (financeiro)
      ════════════════════════════════════════════════════════ */}
      {aba === 'financeiro' && !erroCarga && (
        <div className="flex flex-col gap-4">
          {/* Os 4 números principais, com a comparação embutida */}
          <Faixa cols="grid-cols-2 md:grid-cols-4">
            {cartoesFaixa.map(c => (
              <KpiCard key={c.id} label={c.rotulo} value={c.valor}
                sub={c.sub ?? undefined} delta={c.delta} rotuloDelta={c.rotuloDelta ?? undefined}
                negativo={c.negativo && c.id === 'lucro'} loading={loading} />
            ))}
          </Faixa>
          {avisoExtras && <p className="text-[12px] text-text-3 -mt-2">{avisoExtras}</p>}

          <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4">
            {/* Gráfico de evolução de faturamento */}
            <section className={PAINEL}>
              <CabecalhoPainel titulo="Faturamento" apoio={<span className="capitalize">{labelPeriodo}</span>} />
              <div className="px-4 pb-4">
                {loading ? (
                  <div className="flex items-end gap-2" style={{ height: 160 }}>
                    {[70, 50, 85, 40, 65, 55].map((h, i) => (
                      <Sk key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%` }} />
                    ))}
                  </div>
                ) : serieGrafico.every(s => s.valor === 0) ? (
                  <p className="text-[13px] text-text-3 text-center py-12">Sem faturamento no período</p>
                ) : (
                  <div className="flex items-stretch gap-2" style={{ height: 160 }}>
                    {serieGrafico.map((s, i) => (
                      <ChartBar key={i} label={s.label} value={s.valor} maxValue={maxGrafico}
                        emCurso={i === idxEmCurso} />
                    ))}
                  </div>
                )}
                {!loading && notaFechamento}
              </div>
            </section>

            {/* Serviços que mais faturam */}
            <section className={`${PAINEL} overflow-hidden`}>
              <CabecalhoPainel titulo="Serviços que mais faturam" />
              {loading ? (
                <div className="px-4 pb-4 flex flex-col gap-2">{[1, 2, 3, 4].map(i => <Sk key={i} className="h-8" />)}</div>
              ) : rankServicos.length === 0 ? (
                <p className="text-[13px] text-text-3 text-center py-10">Sem atendimentos concluídos no período</p>
              ) : rankServicos.slice(0, 6).map((s, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,1fr)_80px_auto] items-center gap-3 px-4 py-2 border-t border-[var(--color-border-soft)]">
                  <span className="text-[13px] text-text break-words">{s.nome}</span>
                  <span className="h-1.5 rounded-full bg-bg overflow-hidden">
                    <span className="block h-full rounded-full" style={{ width: `${Math.min(s.pct / Math.max(rankServicos[0].pct, 1) * 100, 100)}%`, background: 'var(--color-primary)' }} />
                  </span>
                  <span className="text-[13px] font-medium text-text text-right whitespace-nowrap"><Secret>{fmtBRL(s.valor)}</Secret></span>
                </div>
              ))}
            </section>
          </div>

          {/* Resumo + Despesas + Outros indicadores */}
          {!loading && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className={`${PAINEL} overflow-hidden`}>
                <CabecalhoPainel titulo="Resumo financeiro" />
                <div>
                  {linhasResumo.map(l => (
                    <div key={l.id}>
                      <div className={`flex items-center justify-between px-4 py-2.5 border-t border-[var(--color-border-soft)] ${l.tipo === 'total' ? 'bg-bg' : ''}`}>
                        <span className={l.tipo === 'resultado' || l.tipo === 'total' ? 'text-[13.5px] font-semibold text-text' : 'text-[13.5px] text-text-2'}>{l.rotulo}</span>
                        <span className={`whitespace-nowrap ${l.tipo === 'resultado' ? 'text-[15px] font-semibold' : 'text-[13.5px] font-medium'}`}
                          style={{ color: l.tipo === 'resultado' ? (l.valor >= 0 ? 'var(--color-green)' : 'var(--color-red)') : l.tipo === 'saida' ? 'var(--color-ink2)' : 'var(--color-ink)' }}>
                          <Secret>{l.tipo === 'saida' && l.valor > 0 ? '− ' : ''}{fmtBRL(l.valor)}</Secret>
                        </span>
                      </div>
                      {l.id === 'bruto' && kpis.mesesComFechamento.length > 0 && (
                        <p className="text-[12px] text-text-3 px-4 pb-2">{notaAvulsasNoFechamento(kpis)}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className={`${PAINEL} overflow-hidden`}>
                <CabecalhoPainel titulo="Despesas por categoria" apoio="só as pagas" />
                {rankDespCat.length === 0 ? (
                  <div className="text-center px-4 py-8">
                    <p className="text-[13px] text-text-3">Nenhuma despesa paga no período</p>
                    <p className="text-[12px] text-text-4 mt-1">As pendentes ficam no Financeiro.</p>
                  </div>
                ) : rankDespCat.slice(0, 6).map((d, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_70px_auto] items-center gap-3 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
                    <span className="text-[13px] text-text-2 break-words">{d.nome}</span>
                    <span className="h-1.5 rounded-full bg-bg overflow-hidden">
                      <span className="block h-full rounded-full" style={{ width: `${d.pct}%`, background: 'var(--color-ink3)' }} />
                    </span>
                    <span className="text-[13px] font-medium text-text text-right whitespace-nowrap"><Secret>{fmtBRL(d.valor)}</Secret></span>
                  </div>
                ))}
              </section>

              <section className={`${PAINEL} overflow-hidden`}>
                <CabecalhoPainel titulo="Outros indicadores" />
                {outrosCartoes.map(c => (
                  <div key={c.id} className="flex items-start justify-between gap-3 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
                    <div className="min-w-0">
                      <p className="text-[13.5px] text-text-2">{c.rotulo}</p>
                      {(c.sub || c.delta !== null) && (
                        <p className="text-[11.5px] text-text-3 break-words">
                          {c.delta !== null
                            ? <><Secret>{c.delta >= 0 ? '+' : '−'}{Math.abs(c.delta)}%</Secret> {c.rotuloDelta}</>
                            : <Secret>{c.sub}</Secret>}
                        </p>
                      )}
                    </div>
                    <span className="text-[13.5px] font-medium whitespace-nowrap" style={{ color: c.negativo && c.id === 'aposRetiradas' ? 'var(--color-red)' : 'var(--color-ink)' }}>
                      <Secret>{c.valor}</Secret>
                    </span>
                  </div>
                ))}
                {/* Pessoas diferentes com horário no período (sem cancelados); período futuro = já agendado. */}
                <div className="flex items-start justify-between gap-3 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-text-2">Clientes agendadas</p>
                    {agendadas && (
                      <p className="text-[11.5px] text-text-3 break-words">
                        {agendadas.atual.horarios} horários
                        {(() => { const d = variacaoPercentual(agendadas.atual.clientes, agendadas.anterior.clientes); return d === null ? null : <> · {d >= 0 ? '+' : '−'}{Math.abs(d)}% {ROTULO_COMPARACAO[periodo]}</>; })()}
                      </p>
                    )}
                  </div>
                  <span className="text-[13.5px] font-medium text-text">{agendadas ? agendadas.atual.clientes : '—'}</span>
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: SERVIÇOS
      ════════════════════════════════════════════════════════ */}
      {aba === 'servicos' && !erroCarga && (
        <section className={`${PAINEL} overflow-hidden`}>
          <CabecalhoPainel titulo="Serviços por receita" apoio={`${rankServicos.length} serviços`} />
          {loading ? (
            <div className="px-4 pb-4 flex flex-col gap-2">{[1, 2, 3, 4, 5].map(i => <Sk key={i} className="h-11" />)}</div>
          ) : rankServicos.length === 0 ? (
            <p className="text-[13px] text-text-3 text-center py-10">Sem atendimentos concluídos no período</p>
          ) : (
            <>
              {rankServicos.map((s, i) => (
                <RankRow key={i} pos={i + 1} nome={s.nome} valor={fmtBRL(s.valor)}
                  qtd={s.qtd} qtdSuffix=" atend." pct={s.pct}
                  extra={`ticket ${fmtBRL(s.qtd > 0 ? s.valor / s.qtd : 0)}`} />
              ))}
              <div className="px-4 py-3 border-t border-border flex items-center justify-between bg-bg">
                <span className="text-[13px] text-text-3">Total</span>
                <span className="text-[13.5px] font-semibold text-text"><Secret>{fmtBRL(bruto)}</Secret></span>
              </div>
              {notaFechamento && <div className="px-4 pb-3">{notaFechamento}</div>}
            </>
          )}
        </section>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: EQUIPE
      ════════════════════════════════════════════════════════ */}
      {aba === 'equipe' && !erroCarga && (
        <section className={`${PAINEL} overflow-hidden`}>
          <CabecalhoPainel titulo="Desempenho por profissional" apoio="receita e comissões do período" />
          {loading ? (
            <div className="px-4 pb-4 flex flex-col gap-2">{[1, 2, 3].map(i => <Sk key={i} className="h-12" />)}</div>
          ) : rankEquipe.length === 0 ? (
            <p className="text-[13px] text-text-3 text-center py-10">Sem dados de equipe no período</p>
          ) : (
            <>
              {rankEquipe.map((prof, i) => (
                <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,200px)_minmax(0,1fr)_auto] items-center gap-x-3 sm:gap-x-4 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
                  <span className="w-8 h-8 rounded-full flex items-center justify-center text-[11.5px] font-semibold flex-shrink-0"
                    style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                    {iniciais(prof.nome)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-text break-words">{prof.nome}</p>
                    <p className="text-[12px] text-text-3 break-words">
                      {prof.qtd} atend. · {prof.pct.toFixed(1).replace('.', ',')}%
                      {prof.comissao > 0 && <> · comissão <Secret>{fmtBRL(prof.comissao)}</Secret></>}
                    </p>
                  </div>
                  <div className="hidden sm:block h-2 rounded-full bg-bg overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${prof.pct}%`, background: 'var(--color-primary)' }} />
                  </div>
                  <span className="text-[13.5px] font-medium text-text whitespace-nowrap"><Secret>{fmtBRL(prof.valor)}</Secret></span>
                </div>
              ))}
              {comTot > 0 && (
                <div className="px-4 py-3 border-t border-border flex items-center justify-between bg-bg">
                  <span className="text-[13px] text-text-3">Total de comissões no período</span>
                  <span className="text-[13.5px] font-semibold text-text"><Secret>{fmtBRL(comTot)}</Secret></span>
                </div>
              )}
              {notaFechamento && <div className="px-4 pb-3">{notaFechamento}</div>}
            </>
          )}
        </section>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: CLIENTES
      ════════════════════════════════════════════════════════ */}
      {aba === 'clientes' && !erroCarga && (
        <div className="flex flex-col gap-4">
          {!loading && (
            <Faixa cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { l: 'Clientes atendidas', v: String(clientesUnicos) },
                { l: 'Retornaram', v: String(retornaram) },
                { l: 'Novas', v: String(novas) },
                { l: 'Taxa de retorno', v: clientesUnicos > 0 ? `${pctRetorno}%` : '—' },
                { l: 'Sumidas +60d', v: sumidas == null ? '—' : String(sumidas) },
              ].map(x => <KpiCard key={x.l} label={x.l} value={x.v} loading={false} />)}
            </Faixa>
          )}

          <section className={`${PAINEL} overflow-hidden`}>
            <CabecalhoPainel titulo="Clientes que mais gastaram" apoio={`top ${rankClientes.length}`} />
            {loading ? (
              <div className="px-4 pb-4 flex flex-col gap-2">{[1, 2, 3, 4, 5].map(i => <Sk key={i} className="h-11" />)}</div>
            ) : rankClientes.length === 0 ? (
              <p className="text-[13px] text-text-3 text-center py-8">Sem atendimentos concluídos no período</p>
            ) : rankClientes.map((c, i) => (
              <RankRow key={i} pos={i + 1} nome={c.nome} valor={fmtBRL(c.valor)}
                qtd={c.qtd} qtdSuffix=" visitas" pct={c.pct}
                extra={`ticket ${fmtBRL(c.qtd > 0 ? c.valor / c.qtd : 0)}`} />
            ))}
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: ESTOQUE
      ════════════════════════════════════════════════════════ */}
      {aba === 'estoque' && (
        <div className="flex flex-col gap-4">
          {!loading && !loadingAba && insumos.ranking.length > 0 && (
            <Faixa cols="grid-cols-2">
              <KpiCard label="Custo total de insumos" value={fmtBRL(insumos.custoTotal)} loading={false} />
              <KpiCard label="Custo médio por atendimento" loading={false}
                value={insumos.custoMedioPorAtendimento != null ? fmtBRL(insumos.custoMedioPorAtendimento) : '—'} />
            </Faixa>
          )}
          <section className={`${PAINEL} overflow-hidden`}>
            <CabecalhoPainel titulo="Insumos consumidos" apoio="materiais (produtos de venda não entram)" />
            {loading || loadingAba ? (
              <div className="px-4 pb-4 flex flex-col gap-2">{[1, 2, 3, 4, 5].map(i => <Sk key={i} className="h-11" />)}</div>
            ) : insumos.ranking.length === 0 ? (
              <div className="text-center px-4 py-10">
                <Package className="mx-auto mb-2 text-text-4" size={22} />
                <p className="text-[13px] text-text-3">Nenhum material consumido no período</p>
                <p className="text-[12px] text-text-4 mt-1">Os materiais baixados nos atendimentos aparecem aqui</p>
              </div>
            ) : insumos.ranking.map((e, i) => (
              <RankRow key={i} pos={i + 1} nome={e.nome} valor={fmtBRL(e.custo)}
                qtd={Number(e.qtd % 1 === 0 ? e.qtd : e.qtd.toFixed(2))} qtdSuffix=" un." pct={e.pct} />
            ))}
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: COMISSÕES
      ════════════════════════════════════════════════════════ */}
      {aba === 'comissoes' && !erroCarga && (
        <div className="flex flex-col gap-4">
          {!loading && comissoesPorProf.length > 0 && (
            // No celular a contagem desce: em três colunas o valor em reais era cortado.
            <Faixa cols="grid-cols-2 sm:grid-cols-3 max-sm:[&>*:nth-child(2)]:border-r-0">
              <KpiCard label="A pagar" value={fmtBRL(resumoCom.pendente)} loading={false} />
              <KpiCard label="Já pago" value={fmtBRL(resumoCom.pago)} loading={false} />
              <div className="col-span-2 sm:col-span-1 max-sm:border-t border-[var(--color-border-soft)]">
                <KpiCard label="Comissões no período" value={String(resumoCom.quantidade)} loading={false} />
              </div>
            </Faixa>
          )}

          {loading ? (
            <div className={`${PAINEL} p-4 flex flex-col gap-2`}>{[1, 2, 3].map(i => <Sk key={i} className="h-12"/>)}</div>
          ) : comissoesPorProf.length === 0 ? (
            <div className={`${PAINEL} px-4 py-10 text-center`}>
              <DollarSign size={22} className="mx-auto mb-2 text-text-4"/>
              <p className="text-[13px] text-text-3">Nenhuma comissão gerada no período.</p>
              <p className="text-[12px] text-text-4 mt-1">Comissões são criadas ao concluir agendamentos.</p>
            </div>
          ) : (
            <section className={`${PAINEL} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
              {comissoesPorProf.map(prof => (
                <div key={prof.profissionalId}>
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className="w-8 h-8 rounded-full flex items-center justify-center text-[11.5px] font-semibold flex-shrink-0"
                      style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                      {iniciais(prof.nome)}
                    </span>
                    <div className="flex-1 min-w-[150px]">
                      <p className="text-[13.5px] font-semibold text-text break-words">{prof.nome}</p>
                      <p className="text-[12px] text-text-3">
                        {prof.pendente > 0 && <>a pagar <Secret>{fmtBRL(prof.pendente)}</Secret> ({prof.itens.filter(c => c.status === 'pendente').length}×)</>}
                        {prof.pendente > 0 && prof.pago > 0 && ' · '}
                        {prof.pago > 0 && <>pago <Secret>{fmtBRL(prof.pago)}</Secret> ({prof.itens.filter(c => c.status === 'pago').length}×)</>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
                      {prof.pendente > 0 && podePagarComissoes && (
                        <button
                          onClick={() => marcarComoPago(prof.profissionalId)}
                          disabled={pagandoId !== null}
                          className="press h-8 px-3.5 rounded-md text-on-solid text-[12.5px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                          style={{ background: 'var(--color-primary)' }}>
                          Pagar <Secret>{fmtBRL(prof.pendente)}</Secret>
                        </button>
                      )}
                      <button
                        onClick={() => toggleExpandido(prof.profissionalId)}
                        aria-expanded={expandidos.has(prof.profissionalId)}
                        className="h-8 px-3 rounded-md border border-border text-[12.5px] font-medium text-text-2 hover:bg-bg transition flex items-center gap-1">
                        {expandidos.has(prof.profissionalId) ? 'Ocultar' : 'Detalhar'}
                        <ChevronDown size={13} className={`transition-transform ${expandidos.has(prof.profissionalId) ? 'rotate-180' : ''}`}/>
                      </button>
                    </div>
                  </div>

                  {expandidos.has(prof.profissionalId) && (
                    <div className="border-t border-[var(--color-border-soft)] overflow-x-auto">
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--color-border-soft)]">
                            <th className={`${tdH} text-left whitespace-nowrap`}>Data</th>
                            <th className={`${tdH} text-left`}>Cliente</th>
                            <th className={`${tdH} text-left`}>Serviço</th>
                            <th className={`${tdH} text-right whitespace-nowrap`}>Valor</th>
                            <th className={`${tdH} text-right`}>%</th>
                            <th className={`${tdH} text-right whitespace-nowrap`}>Comissão</th>
                            <th className={`${tdH} text-left`}>Situação</th>
                          </tr>
                        </thead>
                        <tbody>
                          {prof.itens.map(c => (
                            <tr key={c.id} className="border-b border-[var(--color-border-soft)] last:border-0">
                              <td className="px-4 py-2.5 text-text-2 whitespace-nowrap">{rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm))}</td>
                              <td className="px-4 py-2.5 text-text break-words max-w-[160px]">{c.clienteNome}</td>
                              <td className="px-4 py-2.5 text-text-2 break-words max-w-[160px]">{c.servicoNome}</td>
                              <td className="px-4 py-2.5 text-right text-text-2 whitespace-nowrap">{c.valorAtendimento != null ? fmtBRL(c.valorAtendimento) : '—'}</td>
                              <td className="px-4 py-2.5 text-right text-text-3">{c.percentual}%</td>
                              <td className="px-4 py-2.5 text-right font-medium text-text whitespace-nowrap">{fmtBRL(c.valorComissao)}</td>
                              <td className="px-4 py-2.5">
                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px]"
                                  style={c.status === 'pago' ? { background: 'var(--color-green-soft)', color: 'var(--color-green)' } : { background: 'var(--color-amber-soft)', color: 'var(--color-amber)' }}>
                                  {c.status === 'pago' ? 'Pago' : 'Pendente'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-bg">
                            <td colSpan={5} className="px-4 py-2.5 text-[12px] text-text-3">Total · {prof.itens.length} comissões</td>
                            <td className="px-4 py-2.5 text-right font-semibold text-text whitespace-nowrap">{fmtBRL(prof.total)}</td>
                            <td/>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          TAB: AVALIAÇÕES
      ════════════════════════════════════════════════════════ */}
      {aba === 'avaliacoes' && (
        <div className="flex flex-col gap-4">
          <Faixa cols="grid-cols-3">
            <KpiCard loading={loading || loadingAba} label="Nota média"
              value={aval.notaMedia != null ? aval.notaMedia.toFixed(1).replace('.', ',') : '—'}
              sub={aval.total > 0 ? `${aval.total} avaliaç${aval.total !== 1 ? 'ões' : 'ão'}` : 'Nenhuma ainda'}/>
            <KpiCard loading={loading || loadingAba} label="Profissionais avaliadas" value={String(aval.ranking.length)}/>
            <KpiCard loading={loading || loadingAba} label="Com nota 5" value={String(aval.comNota5)}
              sub={aval.pctNota5 != null ? `${aval.pctNota5}% das avaliações` : undefined}/>
          </Faixa>

          {aval.ranking.length > 0 && (
            <section className={`${PAINEL} overflow-hidden`}>
              <CabecalhoPainel titulo="Nota média por profissional" />
              {aval.ranking.map((p, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-t border-[var(--color-border-soft)]">
                  <span className="flex-1 text-[13.5px] text-text break-words"><span className="text-text-4 mr-1.5">{i + 1}</span>{p.nome}</span>
                  <Estrelas nota={Math.round(p.media)} />
                  <span className="text-[13.5px] font-semibold text-text w-8 text-right">{p.media.toFixed(1).replace('.', ',')}</span>
                  <span className="text-[12px] text-text-4 w-8">({p.qtd})</span>
                </div>
              ))}
            </section>
          )}

          {avaliacoes.length > 0 ? (
            <section className={`${PAINEL} overflow-hidden`}>
              <CabecalhoPainel titulo="Avaliações recentes" />
              {avaliacoes.slice(0, 20).map((av, i) => (
                <div key={i} className="px-4 py-3 border-t border-[var(--color-border-soft)]">
                  <div className="flex items-center gap-2 justify-between">
                    <p className="text-[13.5px] text-text break-words">
                      <span className="font-medium">{av.cliente?.nome ?? '—'}</span>
                      {av.profissional?.user?.nome && <span className="text-text-3"> · {av.profissional.user.nome}</span>}
                    </p>
                    <Estrelas nota={av.nota} />
                  </div>
                  {av.comentario && <p className="text-[13px] text-text-2 mt-1">“{av.comentario}”</p>}
                  <p className="text-[12px] text-text-4 mt-0.5">{format(parseISO(av.created_at), "dd/MM/yyyy", { locale: ptBR })}</p>
                </div>
              ))}
            </section>
          ) : !loading && !loadingAba ? (
            <div className={`${PAINEL} px-4 py-10 text-center`}>
              <Star size={22} className="mx-auto mb-2 text-text-4" strokeWidth={1.5}/>
              <p className="text-[13px] text-text-3">Nenhuma avaliação registrada neste período.</p>
              <p className="text-[12px] text-text-4 mt-1">As avaliações são coletadas ao marcar um atendimento como concluído na Agenda.</p>
            </div>
          ) : null}
        </div>
      )}

    </div>
  );
}

/** Cinco estrelas (cheias até a nota). */
function Estrelas({ nota }: { nota: number }) {
  return (
    <span className="flex gap-0.5 flex-shrink-0" aria-label={`${nota} de 5`}>
      {[1, 2, 3, 4, 5].map(s => (
        <Star key={s} size={12} strokeWidth={1.5}
          fill={s <= nota ? 'var(--color-amber)' : 'none'}
          style={{ color: s <= nota ? 'var(--color-amber)' : 'var(--color-border)' }}/>
      ))}
    </span>
  );
}
