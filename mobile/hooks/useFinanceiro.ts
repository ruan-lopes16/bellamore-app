/**
 * @file useFinanceiro.ts
 * Dados do Financeiro do app. Os números vêm de @shared/kpis-financeiros sobre
 * as linhas de @shared/kpis-financeiros-consultas — exatamente as mesmas
 * funções do Financeiro web. Receita NÃO vem de `pagamentos` (só taxa de
 * cartão e formas de pagamento). Mês em Brasília (@shared/periodos).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import type { TaxaCancelamento, TaxaReserva } from '@/types';
import { recorrentesParaLancarNoMes, montarLancamentosRecorrentes, chaveDespesa, fimDoMesAnterior, type DespesaRecorrenteTemplate } from '@shared/despesas';
import { carregarHistoricoRecorrentesMensais, lancarRecorrentesMensais, carregarChavesPuladas, pularMesRecorrente, encerrarSerieRecorrente } from '@shared/despesas-consultas';
import { limitesMes, somarMeses, uniaoLimites, chaveDoMesExibido } from '@shared/periodos';
import {
  calcularKpisFinanceiros, recortarDados, evolucaoMensal, rankingAtendimentos,
  retiradasDoPeriodo, listarRetiradasDoPeriodo, resultadoAposRetiradas,
  DADOS_VAZIOS, cartoesReceitasAvulsas, notaAvulsasNoFechamento, type CartaoReceitaAvulsa, type PontoEvolucao,
} from '@shared/kpis-financeiros';
import {
  carregarDadosFinanceiros, carregarRetiradas, filtroDespesasDoMes,
} from '@shared/kpis-financeiros-consultas';
import { formasDoPeriodo } from '@shared/demonstrativo-financeiro';
import { getFechamentoForMonth } from '@shared/fechamentos-mensais';
import { somaDevolucoesPorRetirada, saldoDevedorTotal } from '@shared/retiradas-socia';

// ── Tipos ────────────────────────────────────────────────────

export interface ResumoMes {
  /** Faturamento bruto (mesmo número do web). */
  receita: number;
  receitaAnterior: number;
  taxasCartao: number;
  liquidoAposTaxas: number;
  comissoes: number;
  comissoesAnterior: number;
  gastos: number;
  gastosAnterior: number;
  lucro: number;
  /** Lucro − retiradas da dona no mês (só faz sentido para a dona). */
  aposRetiradas: number;
  /** Serviços extras e taxas (já incluídos em `receita`), só dos meses ao vivo — mesma lista do web. */
  receitasAvulsas: CartaoReceitaAvulsa[];
  /** Nota quando o mês tem fechamento importado (avulsas incluídas nele); null sem fechamento. */
  notaFechamento: string | null;
  mesesComFechamento: string[];
}

export interface TopServico {
  servico_id: string;
  nome: string;
  quantidade: number;
  receita: number;
  percentual: number;
}

export interface DespesaItem {
  id: string;
  empresa_id?: string;
  descricao: string;
  categoria?: string;
  valor: number;
  recorrente: boolean;
  periodicidade?: string;
  data_vencimento?: string;
  recorrencia_ate?: string;
  parcela_atual?: number;
  total_parcelas?: number;
  valor_total_compra?: number;
  data_pagamento?: string;
  created_at?: string;
  status: 'pendente' | 'pago';
}

// ── Hook principal ───────────────────────────────────────────

export function useFinanceiro(mesRef: Date) {
  const { empresaAtiva, isOwner } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  const chave   = chaveDoMesExibido(mesRef);           // mês que a tela mostra
  const periodo = limitesMes(chave);                   // limites em Brasília
  const chaves6 = Array.from({ length: 6 }, (_, i) => somarMeses(chave, i - 5));

  // KPIs do mês, do anterior e os 6 meses do gráfico: uma busca só.
  // (a chave 'fin-resumo' é a que as telas já invalidam após salvar)
  const dadosQ = useQuery({
    queryKey: ['fin-resumo', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarDadosFinanceiros(supabase, empresaId!, uniaoLimites(limitesMes(chaves6[0]), periodo)),
  });

  // ── Despesas do mês (vencimento OU pagamento no mês — mesmo filtro do web)
  const despesas = useQuery<DespesaItem[]>({
    queryKey: ['fin-despesas', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('despesas')
        .select('*')
        .eq('empresa_id', empresaId!)
        .or(filtroDespesasDoMes(periodo))
        .order('data_vencimento', { ascending: true });
      if (error) throw error;
      return (data ?? []) as DespesaItem[];
    },
  });

  // ── Histórico das recorrentes mensais (auto-lançamento + contagem derivada) — consulta única de shared
  const historicoQ = useQuery<DespesaRecorrenteTemplate[]>({
    queryKey: ['fin-despesas-historico', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarHistoricoRecorrentesMensais(supabase, empresaId!, periodo.startDate),
  });

  // Séries marcadas "pular" neste mês (migration 096).
  const puladasQ = useQuery<string[]>({
    queryKey: ['fin-despesas-puladas', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarChavesPuladas(supabase, empresaId!, periodo.startDate),
  });

  // Só propõe lançar quando as DUAS listas vieram com sucesso e não estão
  // recarregando: com erro (ou dado velho) proporia duplicar as recorrentes.
  const qc = useQueryClient();
  const recorrentesParaLancar = despesas.isSuccess && historicoQ.isSuccess && puladasQ.isSuccess && !despesas.isFetching && !historicoQ.isFetching && !puladasQ.isFetching
    ? recorrentesParaLancarNoMes(historicoQ.data, despesas.data, periodo.startDate, puladasQ.data)
    : [];

  const lancar = useMutation({
    mutationFn: async () => {
      if (recorrentesParaLancar.length === 0) return { inseridas: 0, jaExistiam: 0 };
      const linhas = montarLancamentosRecorrentes(recorrentesParaLancar, empresaId!, chave);
      // Reconsulta o mês antes de inserir e descarta as já existentes (toque duplo / web em paralelo).
      return lancarRecorrentesMensais(supabase, empresaId!, chave, linhas);
    },
    onSettled: () => invalidarFinanceiro(qc),
  });

  /** Descarta um item do banner: pula o mês ou encerra a série (recorrencia_ate). */
  const descartar = useMutation({
    mutationFn: async (p: { template: DespesaRecorrenteTemplate & { id?: string }; acao: 'pular' | 'encerrar' }) => {
      if (p.acao === 'pular') return pularMesRecorrente(supabase, empresaId!, chaveDespesa(p.template), periodo.startDate);
      if (!p.template.id) throw new Error('Recorrência sem identificador.');
      return encerrarSerieRecorrente(supabase, empresaId!, p.template.id, fimDoMesAnterior(periodo.startDate));
    },
    onSettled: () => { invalidarFinanceiro(qc); qc.invalidateQueries({ queryKey: ['fin-despesas-puladas'] }); },
  });

  // ── Taxas de cancelamento do mês
  const taxasCancelamento = useQuery<(TaxaCancelamento & { cliente: { nome: string } | null })[]>({
    queryKey: ['fin-taxas-cancelamento', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('taxas_cancelamento')
        .select('*, cliente:clientes(nome)')
        .eq('empresa_id', empresaId!)
        .neq('status', 'cancelada')
        .gte('created_at', periodo.startIso).lte('created_at', periodo.endIso)
        .order('status').order('created_at');
      if (error) throw error;
      return (data ?? []) as (TaxaCancelamento & { cliente: { nome: string } | null })[];
    },
  });

  // ── Taxas de reserva do mês
  const taxasReserva = useQuery<(TaxaReserva & { cliente: { nome: string } | null })[]>({
    queryKey: ['fin-taxas-reserva', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('taxas_reserva')
        .select('*, cliente:clientes(nome)')
        .eq('empresa_id', empresaId!)
        .neq('status', 'cancelada')   // encerradas ao concluir o atendimento (migration 061)
        .gte('created_at', periodo.startIso).lte('created_at', periodo.endIso)
        .order('status').order('created_at');
      if (error) throw error;
      return (data ?? []) as (TaxaReserva & { cliente: { nome: string } | null })[];
    },
  });

  // ── Retiradas/empréstimos da dona (owner-only): TODAS, o saldo é histórico
  const retiradasQ = useQuery({
    queryKey: ['fin-retiradas', empresaId],
    enabled: !!empresaId && isOwner,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarRetiradas(supabase, empresaId!),
  });

  // ── Números (mesmas funções do web)
  const dados   = dadosQ.data ?? DADOS_VAZIOS;
  const kpis    = calcularKpisFinanceiros(dados, periodo);
  const kpisAnt = calcularKpisFinanceiros(dados, limitesMes(somarMeses(chave, -1)));
  const doMes   = recortarDados(dados, periodo);

  const todasRetiradas   = retiradasQ.data?.rows ?? [];
  const retiradasDevs    = retiradasQ.data?.devs ?? [];
  const retiradas        = listarRetiradasDoPeriodo(todasRetiradas, periodo);
  const aDonaDeve        = saldoDevedorTotal(todasRetiradas, somaDevolucoesPorRetirada(retiradasDevs));
  const retiradasPeriodo = retiradasDoPeriodo(todasRetiradas, retiradasDevs, periodo);

  // Falha na busca dos KPIs: a tela mostra erro, nunca zeros nem números velhos.
  const erroKpis = dadosQ.isError ? dadosQ.error : null;

  const resumo: ResumoMes | undefined = dadosQ.data && !erroKpis ? {
    receita: kpis.bruto,
    receitaAnterior: kpisAnt.bruto,
    taxasCartao: kpis.taxasCartao,
    liquidoAposTaxas: kpis.liquidoAposTaxas,
    comissoes: kpis.comissoes,
    comissoesAnterior: kpisAnt.comissoes,
    gastos: kpis.despesas,
    gastosAnterior: kpisAnt.despesas,
    lucro: kpis.lucro,
    aposRetiradas: resultadoAposRetiradas(kpis.lucro, retiradasPeriodo),
    receitasAvulsas: cartoesReceitasAvulsas(kpis),
    notaFechamento: notaAvulsasNoFechamento(kpis),
    mesesComFechamento: kpis.mesesComFechamento,
  } : undefined;

  const formas = formasDoPeriodo(doMes.pagamentos);

  const topServicos: TopServico[] = rankingAtendimentos(doMes.agendamentos, 'servico', doMes.servicosExtras).slice(0, 5)
    .map(s => ({ servico_id: s.chave, nome: s.nome, quantidade: s.quantidade, receita: s.receita, percentual: Math.round(s.percentual) }));

  /** Seis meses até o exibido, com faturamento e lucro de cada um. */
  const evolucao: PontoEvolucao[] = dadosQ.data && !erroKpis ? evolucaoMensal(dados, chaves6) : [];

  return {
    resumo,
    /** Números do mês exibido e os dados de onde saíram (cascata e calendário); null com erro ou sem carga. */
    kpis: dadosQ.data && !erroKpis ? kpis : null,
    dados,
    /** Parte do faturamento que veio de fechamento importado. */
    importado: getFechamentoForMonth(dados.fechamentos, chave)?.receitaBruta ?? 0,
    formas,
    topServicos,
    despesas:          despesas.data ?? [],
    despesasHistorico: historicoQ.data ?? [],
    recorrentesParaLancar,
    /** Lança as recorrentes pendentes do mês; resolve com { inseridas, jaExistiam } e lança erro. */
    lancarRecorrentes: () => lancar.mutateAsync(),
    descartarRecorrente: (template: DespesaRecorrenteTemplate & { id?: string }, acao: 'pular' | 'encerrar') => descartar.mutateAsync({ template, acao }),
    descartandoRecorrente: descartar.isPending,
    lancandoRecorrentes: lancar.isPending,
    taxasCancelamento: taxasCancelamento.data ?? [],
    taxasReserva:      taxasReserva.data ?? [],
    evolucao,
    isOwner,
    retiradas,
    todasRetiradas,
    retiradasDevs,
    aDonaDeve,
    retiradasPeriodo,
    isLoading: dadosQ.isLoading,
    /** Alguma consulta que alimenta a tela falhou (KPIs, despesas, taxas ou retiradas). */
    isError: !!erroKpis || despesas.isError || historicoQ.isError || taxasCancelamento.isError || taxasReserva.isError || retiradasQ.isError,
    /** Erro da consulta dos KPIs (números do topo e gráfico), ou null. */
    erroKpis: erroKpis as Error | null,
    refetch: () => {
      dadosQ.refetch();
      despesas.refetch();
      historicoQ.refetch();
      taxasCancelamento.refetch();
      taxasReserva.refetch();
      retiradasQ.refetch();
    },
  };
}
