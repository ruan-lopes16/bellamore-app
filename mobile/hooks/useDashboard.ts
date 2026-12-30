/**
 * @file useDashboard.ts
 * Dashboard do app — mesmas regras e fontes do Dashboard web (@shared/dashboard,
 * @shared/kpis-financeiros, @shared/dashboard-consultas). Mês navegável (até 12 meses
 * à frente: receita prevista e clientes agendadas); "hoje" sempre em Brasília; "Agenda hoje"
 * não conta cancelados.
 */
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import type { Agendamento, Produto } from '@/types';
import { hojeBRT, limitesDias, limitesMes, uniaoLimites } from '@shared/periodos';
import {
  calcularKpisFinanceiros, variacaoPercentual, resumoComissoesPendentes, receitaAcumuladaPorDia,
  retiradasDoPeriodo, DADOS_VAZIOS,
} from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros, carregarComissoesPendentes, carregarRetiradas } from '@shared/kpis-financeiros-consultas';
import { somaDevolucoesPorRetirada, saldoDevedorTotal } from '@shared/retiradas-socia';
import {
  navegacaoMesDashboard, clientesParaReconquistar, aniversariantesProximos, resumoComandasNaoFechadas, progressoMetaEmpresa,
  estadoTrocaMesDashboard, variacaoMesmoTrecho,
} from '@shared/dashboard';
import {
  carregarComandasNaoFechadas, carregarDespesasVencendo, carregarUltimasVisitas, carregarAniversariantes,
} from '@shared/dashboard-consultas';
import { carregarResumoAgendadas } from '@shared/clientes-agendadas';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { resumoDoDia } from '@shared/agenda';
import { carregarMetaDoMes } from '@shared/metas-mensais';

/** Permissões vêm da tela (mesma regra do web): sem elas as consultas nem rodam. */
export function useDashboard(
  mesSolicitado: string | null = null,
  { podeVerFinanceiro = false, podeFecharComanda = false }: { podeVerFinanceiro?: boolean; podeFecharComanda?: boolean } = {},
) {
  const { empresaAtiva, isOwner } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  const hoje    = hojeBRT();
  const nav     = navegacaoMesDashboard(mesSolicitado, hoje);
  const limHoje = limitesDias(hoje, hoje);
  const limMes  = limitesMes(nav.chave);
  const limAnt  = limitesMes(nav.anterior);

  // Agendamentos de hoje com joins
  const agendamentosHoje = useQuery({
    queryKey: ['agendamentos-hoje', empresaId, hoje],
    enabled: !!empresaId,
    staleTime: 1000 * 60, // 1 min
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agendamentos')
        .select(`
          *,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome),
          profissional:users!agendamentos_profissional_id_fkey(id, nome),
          servico:servicos(id, nome, duracao_minutos),
          agendamento_servicos(ordem, servico:servicos(id, nome))
        `)
        .eq('empresa_id', empresaId!)
        .gte('data_hora_inicio', limHoje.startIso)
        .lte('data_hora_inicio', limHoje.endIso)
        .neq('status', 'cancelado')
        .order('data_hora_inicio', { ascending: true });

      if (error) throw error;
      return data as (Omit<Agendamento, 'cliente' | 'profissional' | 'servico'> & {
        pacote_cliente_id: string | null;
        agendamento_servicos: { ordem: number; servico: { id: string; nome: string } | null }[];
        cliente: { id: string; nome: string; foto_url?: string };
        profissional: { id: string; nome: string };
        servico: { id: string; nome: string; duracao_minutos: number };
      })[];
    },
  });

  // Mês exibido + anterior (delta) numa busca só. O dado carrega o próprio mês (`chave`): ao
  // trocar de mês, o anterior fica na tela (keepPreviousData) calculado com OS LIMITES DELE,
  // esmaecido e marcado, até o novo chegar — nunca números de outro mês sob o rótulo novo.
  const financeiro = useQuery({
    queryKey: ['dash-financeiro', empresaId, nav.chave],
    enabled: !!empresaId && podeVerFinanceiro,
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60,
    queryFn: async () => ({ chave: nav.chave, dados: await carregarDadosFinanceiros(supabase, empresaId!, uniaoLimites(limAnt, limMes)) }),
  });
  // Mês dos números em tela (o pedido, ou o anterior enquanto o novo carrega).
  const navDados = navegacaoMesDashboard(financeiro.data?.chave ?? nav.chave, hoje);
  const limMesDados = limitesMes(navDados.chave);
  const limAntDados = limitesMes(navDados.anterior);
  const trocaMes = estadoTrocaMesDashboard({
    mesPedido: nav.chave,
    mesDosDados: financeiro.data?.chave ?? null,
    carregando: financeiro.isPlaceholderData && financeiro.isFetching,
  });
  // "Receita hoje" quando o mês exibido não é o atual (mesma regra do web).
  const financeiroHoje = useQuery({
    queryKey: ['dash-financeiro', empresaId, 'hoje', hoje],
    enabled: !!empresaId && podeVerFinanceiro && !nav.isMesAtual,
    staleTime: 1000 * 60,
    queryFn: () => carregarDadosFinanceiros(supabase, empresaId!, limHoje),
  });

  // Clientes agendadas (mesma regra do web): dia/semana de hoje no mês atual; nos outros meses vale o mês.
  const agendadas = useQuery({
    queryKey: ['dash-agendadas', empresaId, nav.chave, hoje],
    enabled: !!empresaId && podeVerFinanceiro,
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60,
    queryFn: async () => ({
      chave: nav.chave,
      resumo: await carregarResumoAgendadas(supabase, empresaId!, nav.isMesAtual ? hoje : `${nav.chave}-01`),
    }),
  });
  // Mês futuro: receita prevista = o que já está agendado (mesma regra do "Receita prevista" da Agenda).
  const previsto = useQuery({
    queryKey: ['dash-previsto', empresaId, nav.chave],
    enabled: !!empresaId && podeVerFinanceiro && nav.isFuturo,
    staleTime: 1000 * 60,
    queryFn: async () => {
      const ags = await buscarTodasOuLancar<{ status: string; profissional_id: string; valor: number | null; pacote_cliente_id: string | null }>((de, ate) =>
        supabase.from('agendamentos').select('status,profissional_id,valor,pacote_cliente_id')
          .eq('empresa_id', empresaId!).neq('status', 'cancelado')
          .gte('data_hora_inicio', limMes.startIso).lte('data_hora_inicio', limMes.endIso)
          .order('data_hora_inicio').order('id').range(de, ate));
      return resumoDoDia(ags).receitaPrevista;
    },
  });

  // Comissões pendentes — TODAS, de qualquer mês (mesma regra do alerta do web)
  const comissoesPendentes = useResumoComissoesPendentes(podeVerFinanceiro);

  // Produtos com estoque baixo
  const estoqueBaixo = useQuery({
    queryKey: ['estoque-baixo', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('v_produtos_estoque_baixo')
        .select('id, nome, estoque_atual, estoque_minimo')
        .eq('empresa_id', empresaId!)
        .eq('ativo', true);

      if (error) throw error;
      return data as Pick<Produto, 'id' | 'nome' | 'estoque_atual' | 'estoque_minimo'>[];
    },
  });

  const comandasNaoFechadas = useQuery({
    queryKey: ['comandas-nao-fechadas', empresaId],
    enabled: !!empresaId && podeFecharComanda,
    staleTime: 1000 * 60,
    queryFn: async () => resumoComandasNaoFechadas(await carregarComandasNaoFechadas(supabase, empresaId!, new Date().toISOString())),
  });
  const despesasVencendo = useQuery({
    queryKey: ['despesas-vencendo', empresaId, hoje],
    enabled: !!empresaId && podeVerFinanceiro,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarDespesasVencendo(supabase, empresaId!, hoje),
  });
  const reconquista = useQuery({
    queryKey: ['dash-reconquista', empresaId, hoje],
    enabled: !!empresaId && podeVerFinanceiro,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => clientesParaReconquistar(await carregarUltimasVisitas(supabase, empresaId!), hoje),
  });
  const aniversariantes = useQuery({
    queryKey: ['dash-aniversariantes', empresaId, hoje],
    enabled: !!empresaId && podeVerFinanceiro,
    staleTime: 1000 * 60 * 30,
    queryFn: async () => aniversariantesProximos(await carregarAniversariantes(supabase, empresaId!), hoje),
  });
  // Meta lida do banco (o web lê a empresa a cada carga; o store do app pode estar velho).
  const meta = useQuery({
    queryKey: ['dash-meta', empresaId, navDados.chave],
    enabled: !!empresaId && podeVerFinanceiro,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase.from('empresas').select('meta_mensal').eq('id', empresaId!).single();
      if (error) throw error;
      // Meta própria do mês exibido (116) ou a geral.
      return carregarMetaDoMes(supabase, empresaId!, navDados.chave, (data as { meta_mensal: number | string | null } | null)?.meta_mensal);
    },
  });
  // Retiradas da dona (owner-only) — mesma chave/consulta do Financeiro.
  const retiradas = useQuery({
    queryKey: ['fin-retiradas', empresaId],
    enabled: !!empresaId && podeVerFinanceiro && isOwner,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarRetiradas(supabase, empresaId!),
  });

  const dados    = financeiro.data?.dados ?? DADOS_VAZIOS;
  const kpisMes  = calcularKpisFinanceiros(dados, limMesDados);
  const kpisAnt  = calcularKpisFinanceiros(dados, limAntDados);
  const kpisHoje = calcularKpisFinanceiros(navDados.isMesAtual ? dados : (financeiroHoje.data ?? DADOS_VAZIOS), limHoje);
  const rowsRet  = retiradas.data?.rows ?? [];
  const devsRet  = retiradas.data?.devs ?? [];

  // Só as consultas ATIVAS contam para erro e para atualizar: refetch() ignora `enabled`.
  const ativas = [
    agendamentosHoje, estoqueBaixo,
    ...(podeVerFinanceiro ? [financeiro, comissoesPendentes, despesasVencendo, reconquista, aniversariantes, meta, agendadas] : []),
    ...(podeVerFinanceiro && nav.isFuturo ? [previsto] : []),
    ...(podeVerFinanceiro && !nav.isMesAtual ? [financeiroHoje] : []),
    ...(podeVerFinanceiro && isOwner ? [retiradas] : []),
    ...(podeFecharComanda ? [comandasNaoFechadas] : []),
  ];

  const sparkline = financeiro.data ? receitaAcumuladaPorDia(dados, limMesDados, navDados.isMesAtual ? hoje : limMesDados.endDate) : [];
  const sparklineAnterior = financeiro.data ? receitaAcumuladaPorDia(dados, limAntDados, limAntDados.endDate) : [];

  return {
    nav,
    agendamentosHoje: agendamentosHoje.data ?? [],
    kpisMes,
    kpisAnt,
    receitaHoje: kpisHoje.bruto,
    receitaMes: kpisMes.bruto,
    // Mês em curso: contra o MESMO trecho do anterior (dia 17 contra dia 17), como no web.
    variacaoReceitaMes: !financeiro.data ? null
      : navDados.isMesAtual ? variacaoMesmoTrecho(sparkline, sparklineAnterior) : variacaoPercentual(kpisMes.bruto, kpisAnt.bruto),
    sparkline,
    /** Acumulado por dia do mês anterior (linha tracejada da Linha de desempenho). */
    sparklineAnterior,
    /** Dias do mês exibido (eixo X da Linha de desempenho). */
    diasDoMes: Number(limMesDados.endDate.slice(8, 10)),
    meta: progressoMetaEmpresa(kpisMes.bruto, meta.data ?? 0),
    metaValor: meta.data ?? 0,
    metaPronta: meta.isSuccess && financeiro.isSuccess,
    /** Mês dos números em tela (o hero usa este rótulo; difere de `nav.chave` durante a troca). */
    mesDosNumeros: navDados.chave,
    /** Troca de mês em curso: números esmaecidos + "Atualizando… · mostrando X". */
    trocaMes,
    isOwner,
    retiradasMes: retiradasDoPeriodo(rowsRet, devsRet, limMes),
    emprestimosAbertos: saldoDevedorTotal(rowsRet, somaDevolucoesPorRetirada(devsRet)),
    comissoesPendentes: comissoesPendentes.data ?? { quantidade: 0, total: 0 },
    estoqueBaixo: estoqueBaixo.data ?? [],
    comandasNaoFechadas: comandasNaoFechadas.data ?? { quantidade: 0, maisAntiga: null },
    despesasVencendo: despesasVencendo.data ?? [],
    reconquista: reconquista.data ?? [],
    aniversariantes: aniversariantes.data ?? [],
    // Sem dado nenhum (1ª carga) ou com erro a tela mostra '—'. Na troca de mês os números do
    // mês anterior seguem visíveis, calculados com os limites dele e marcados por `trocaMes`.
    financeiroPronto: financeiro.isSuccess,
    hojePronto: navDados.isMesAtual ? financeiro.isSuccess : financeiroHoje.isSuccess,
    comissoesPendentesPronto: comissoesPendentes.isSuccess,
    /** Clientes agendadas do mês em tela (null = carregando/erro → '—'). Só vale se for do mês pedido. */
    agendadas: agendadas.data && agendadas.data.chave === nav.chave && !agendadas.isPlaceholderData ? agendadas.data.resumo : null,
    /** Mês futuro: receita prevista (null fora do futuro ou carregando). */
    receitaPrevista: nav.isFuturo && previsto.isSuccess ? previsto.data : null,
    isLoading: agendamentosHoje.isLoading || financeiro.isLoading,
    isError: ativas.some(q => q.isError),
    erro: (ativas.find(q => q.isError)?.error ?? null) as Error | null,
    refetch: () => Promise.all(ativas.map(q => q.refetch())),
  };
}

/** TODAS as comissões pendentes da empresa (alerta do Dashboard e badge do menu "Mais"). */
export function useResumoComissoesPendentes(ativa = true) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  return useQuery({
    queryKey: ['comissoes-pendentes', empresaId],
    enabled: !!empresaId && ativa,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => resumoComissoesPendentes(await carregarComissoesPendentes(supabase, empresaId!)),
  });
}
