/**
 * @file useRelatorios.ts
 * Relatórios do app — mesmas abas, períodos, consultas e funções dos Relatórios
 * web (@shared/relatorios, @shared/kpis-financeiros, @shared/comissoes).
 * Comissões, Estoque e Avaliações só buscam quando a aba é aberta (como no web).
 */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { usePermissoes } from '@/lib/permissions';
import { diasEntre, limitesDoPeriodo, uniaoLimites, hojeBRT, type PeriodoRelatorio, type OpcoesPeriodo } from '@shared/periodos';
import {
  calcularKpisFinanceiros, recortarDados, rankingAtendimentos, clientesAtendidosNoPeriodo, metricasRetorno,
  clientesSumidas, serieFaturamento, serieFaturamentoPorDia, retiradasDoPeriodo, type PontoSerie,
} from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros, carregarClientesComHistoricoAntes, carregarRetiradas, carregarInicioDosRegistros } from '@shared/kpis-financeiros-consultas';
import {
  rankingDespesasPorCategoria, comissaoPorProfissional, horasPorDiaTrabalhado, mapaDeHorarios, produtosMaisVendidos, resumoInsumos,
  resumoAvaliacoes, linhasAtendimentosRelatorio, type AbaRelatorio,
} from '@shared/relatorios';
import { carregarSaidasEstoque, carregarAvaliacoes, carregarHorariosPeriodo, carregarProdutosVendidos } from '@shared/relatorios-consultas';
import { formasDoPeriodo } from '@shared/demonstrativo-financeiro';
import { carregarProdutosEstoque } from '@shared/estoque-consultas';
import { carregarBaseClientes } from '@shared/clientes-consultas';
import { agregarClientes, contarSegmentos } from '@shared/clientes-segmentos';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import { normalizarComissoes, comissoesPorProfissional, resumoComissoes, MENSAGEM_PAGAMENTO_PARCIAL } from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { carregarUltimasVisitas } from '@shared/dashboard-consultas';
import { datasDasUltimasVisitas } from '@shared/dashboard';
import { carregarContagemAgendadas } from '@shared/clientes-agendadas';

export type { PeriodoRelatorio };

export interface ResumoRelatorio {
  faturamento: number; faturamentoAnterior: number;
  atendimentos: number; atendimentosAnterior: number;
  ticketMedio: number; ticketMedioAnterior: number;
  totalAgendamentos: number; perdidos: number; pctCancelamento: number;
}
export interface MetricasCliente {
  novos: number; retornaram: number;
  sumidos: number | undefined;   // undefined = carregando/erro (a tela mostra '—')
  totalAtendidas: number; pctRetorno: number;
}
export interface ServicoRelatorio { servico_id: string; nome: string; quantidade: number; receita: number; percentual: number }
export interface ProfissionalRelatorio {
  profissional_id: string; nome: string;
  atendimentos: number; faturamento: number; comissao: number;
  /** Faltas e cancelamentos no período. */
  perdidos: number;
}
export interface ClienteRelatorio { cliente_id: string; nome: string; visitas: number; total: number; percentual: number }

/** Faturamento no tempo, da série mais detalhada para a mais resumida. */
export type SerieDoPeriodo = { passo: 'dia' | 'semana' | 'mes'; pontos: PontoSerie[] };
/** Acima disso o gráfico fica por mês: barras por dia não caberiam (igual ao web). */
const MAX_DIAS_NO_GRAFICO = 45;

/**
 * Primeiro dia com registro financeiro do estúdio: início padrão da visão "Geral" (Financeiro e
 * Relatórios). Só busca quando `ativo` (a pessoa abriu a visão Geral).
 */
export function useInicioDosRegistros(ativo: boolean) {
  const empresaId = useAuthStore(s => s.empresaAtiva?.id);
  return useQuery({
    queryKey: ['inicio-registros', empresaId],
    enabled: ativo && !!empresaId,
    staleTime: 1000 * 60 * 30,
    queryFn: () => carregarInicioDosRegistros(supabase, empresaId!, hojeBRT()),
  });
}

export function useRelatorios(periodo: PeriodoRelatorio, opcoes: OpcoesPeriodo, aba: AbaRelatorio = 'financeiro') {
  const { empresaAtiva, isOwner } = useAuthStore();
  const { pode } = usePermissoes();
  const empresaId = empresaAtiva?.id;
  const qc = useQueryClient();

  const { atual, anterior } = limitesDoPeriodo(periodo, hojeBRT(), opcoes);
  const chave = `${periodo}_${atual.startDate}_${atual.endDate}`;
  // Geral só carrega depois de saber a data do primeiro registro.
  const periodoPronto = !!empresaId && !(periodo === 'geral' && !opcoes.geral?.ini);

  const dadosQ = useQuery({
    queryKey: ['rel-dados', empresaId, chave],
    enabled: periodoPronto,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const dados = await carregarDadosFinanceiros(supabase, empresaId!, uniaoLimites(anterior, atual));
      const ids = clientesAtendidosNoPeriodo(recortarDados(dados, atual).agendamentos);
      const historico = await carregarClientesComHistoricoAntes(supabase, empresaId!, ids, atual.startIso);
      return { dados, historico: [...historico] };
    },
  });

  // Sumidas: última visita concluída até o FIM do período há +60 dias (regra única; web igual).
  const sumidosQ = useQuery({
    queryKey: ['rel-sumidos', empresaId, periodo, atual.startIso, atual.endIso],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => clientesSumidas(datasDasUltimasVisitas(await carregarUltimasVisitas(supabase, empresaId!, atual.endIso)), atual.endIso),
  });

  const retiradasQ = useQuery({
    queryKey: ['fin-retiradas', empresaId],
    enabled: !!empresaId && isOwner,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarRetiradas(supabase, empresaId!),
  });

  const comissoesQ = useQuery({
    queryKey: ['rel-comissoes', empresaId, chave],
    enabled: !!empresaId && aba === 'comissoes',
    staleTime: 1000 * 60 * 2,
    queryFn: async () => normalizarComissoes(await carregarComissoesDoPeriodo(supabase, empresaId!, atual)),
  });
  const estoqueQ = useQuery({
    queryKey: ['rel-estoque', empresaId, chave],
    enabled: !!empresaId && aba === 'estoque',
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarSaidasEstoque(supabase, empresaId!, atual),
  });
  const avaliacoesQ = useQuery({
    queryKey: ['rel-avaliacoes', empresaId, chave],
    enabled: periodoPronto && (aba === 'avaliacoes' || aba === 'equipe'),
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarAvaliacoes(supabase, empresaId!, atual),
  });

  // Sob demanda, como no web: cada parte só busca com a aba dela aberta, e a falha fica só nela.
  const horariosQ = useQuery({
    queryKey: ['rel-horarios', empresaId, chave],
    enabled: periodoPronto && (aba === 'financeiro' || aba === 'equipe'),
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarHorariosPeriodo(supabase, empresaId!, atual),
  });
  const vendidosQ = useQuery({
    queryKey: ['rel-vendidos', empresaId, chave],
    enabled: periodoPronto && aba === 'estoque',
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const [vendas, produtos] = await Promise.all([carregarProdutosVendidos(supabase, empresaId!, atual), carregarProdutosEstoque(supabase, empresaId!)]);
      return { vendidos: produtosMaisVendidos(vendas), produtos };
    },
  });
  const cadastroQ = useQuery({
    queryKey: ['rel-categorias', empresaId],
    enabled: !!empresaId && aba === 'servicos',
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const [rServ, rCat] = await Promise.all([
        supabase.from('servicos').select('id, categoria, categoria_id').eq('empresa_id', empresaId!),
        supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId!),
      ]);
      const erro = rServ.error ?? rCat.error;
      if (erro) throw erro;
      const customs = (rCat.data ?? []) as CategoriaCustom[];
      const porServico = Object.fromEntries((rServ.data ?? []).map(x => [x.id as string, resolverCategoriaServico(x.categoria, x.categoria_id, customs)]));
      return { porServico, outros: resolverCategoriaServico(null, null, customs) };
    },
  });
  // Notas usam o id do vínculo (empresa_membros); a tela, o da pessoa.
  const membrosQ = useQuery({
    queryKey: ['rel-membros', empresaId],
    enabled: !!empresaId && aba === 'equipe',
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase.from('empresa_membros').select('id, user_id').eq('empresa_id', empresaId!);
      if (error) throw error;
      return (data ?? []) as { id: string; user_id: string }[];
    },
  });
  const carteiraQ = useQuery({
    queryKey: ['rel-carteira', empresaId, hojeBRT()],
    enabled: !!empresaId && aba === 'clientes',
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const base = await carregarBaseClientes(supabase, empresaId!);
      const grupos = contarSegmentos(base.clientes, agregarClientes(base.atendimentos, base.extras, base.vendas), hojeBRT());
      return { ativas: grupos.total, grupos };
    },
  });

  // Clientes agendadas no período e no anterior (mesma regra do web; período futuro = já agendado).
  const agendadasQ = useQuery({
    queryKey: ['rel-agendadas', empresaId, chave],
    enabled: !!empresaId,
    staleTime: 1000 * 60,
    queryFn: async () => {
      const [a, b] = await Promise.all([
        carregarContagemAgendadas(supabase, empresaId!, atual),
        carregarContagemAgendadas(supabase, empresaId!, anterior),
      ]);
      return { atual: a, anterior: b };
    },
  });

  const pagar = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!pode('comissoes.pagar')) throw new Error('Sem permissão para pagar comissões.');
      if (ids.length === 0) return 0;
      const r = await pagarComissoes(supabase, empresaId!, ids);
      if (r.naoConfirmados.length > 0 || r.erro) throw new Error(r.erro ?? MENSAGEM_PAGAMENTO_PARCIAL);
      return r.confirmados.length;
    },
    onSettled: () => invalidarFinanceiro(qc),
  });

  const calculado = useMemo(() => {
    if (!dadosQ.data) return null;
    const { dados, historico } = dadosQ.data;
    const k = calcularKpisFinanceiros(dados, atual);
    const ka = calcularKpisFinanceiros(dados, anterior);
    const doPeriodo = recortarDados(dados, atual);
    const ags = doPeriodo.agendamentos;
    const retorno = metricasRetorno(ags, historico);
    const resumo: ResumoRelatorio = {
      faturamento: k.bruto, faturamentoAnterior: ka.bruto,
      atendimentos: k.atendimentos, atendimentosAnterior: ka.atendimentos,
      ticketMedio: k.ticketMedio, ticketMedioAnterior: ka.ticketMedio,
      totalAgendamentos: k.totalAgendamentos, perdidos: k.perdidos, pctCancelamento: k.pctCancelamento,
    };
    const servicos: ServicoRelatorio[] = rankingAtendimentos(ags, 'servico', doPeriodo.servicosExtras).map(s => ({
      servico_id: s.chave, nome: s.nome, quantidade: s.quantidade, receita: s.receita, percentual: Math.round(s.percentual),
    }));
    const comPorProf = comissaoPorProfissional(doPeriodo.comissoes);
    const perdidos: Record<string, number> = {};
    for (const a of ags) {
      if (a.profissional_id && (a.status === 'cancelado' || a.status === 'faltou')) perdidos[a.profissional_id] = (perdidos[a.profissional_id] ?? 0) + 1;
    }
    const profissionais: ProfissionalRelatorio[] = rankingAtendimentos(ags, 'profissional', doPeriodo.servicosExtras).map(p => ({
      profissional_id: p.chave, nome: p.nome, atendimentos: p.quantidade, faturamento: p.receita, comissao: comPorProf[p.chave] ?? 0, perdidos: perdidos[p.chave] ?? 0,
    }));
    const todasClientes = rankingAtendimentos(ags, 'cliente', doPeriodo.servicosExtras);
    const topClientes: ClienteRelatorio[] = todasClientes.slice(0, 10).map(c => ({
      cliente_id: c.chave, nome: c.nome, visitas: c.quantidade, total: c.receita, percentual: c.percentual,
    }));
    // Até 10 dias a série já vem por dia; até 45, por semana (com a opção por dia); acima, por mês.
    const dias = diasEntre(atual.startDate, atual.endDate) + 1;
    const resumida = serieFaturamento(dados, atual);
    const series: SerieDoPeriodo[] = dias <= 10 ? [{ passo: 'dia', pontos: resumida }]
      : dias > MAX_DIAS_NO_GRAFICO ? [{ passo: 'mes', pontos: resumida }]
      : [{ passo: 'dia', pontos: serieFaturamentoPorDia(dados, atual) }, { passo: 'semana', pontos: resumida }];
    // Concluídos + serviços extras da comanda (linha padrão da exportação da aba Financeiro, igual ao web).
    const concluidos = linhasAtendimentosRelatorio(doPeriodo, k.mesesComFechamento);
    return {
      kpis: k, kpisAnt: ka, resumo, retorno, servicos, profissionais, topClientes, concluidos,
      series,
      formas: formasDoPeriodo(doPeriodo.pagamentos),
      gastoEmServicos: todasClientes.reduce((soma, c) => soma + c.receita, 0),
      despesasPorCategoria: rankingDespesasPorCategoria(doPeriodo.despesas),
      mesesComFechamento: k.mesesComFechamento,
    };
    // `chave` resume `atual`/`anterior` (objetos novos a cada render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadosQ.data, chave]);

  const clientes: MetricasCliente | undefined = calculado ? {
    novos: calculado.retorno.novas,
    retornaram: calculado.retorno.retornaram,
    sumidos: sumidosQ.data,
    totalAtendidas: calculado.retorno.atendidas,
    pctRetorno: calculado.retorno.pctRetorno,
  } : undefined;

  const itensComissao = comissoesQ.data ?? [];

  /** Horas por dia trabalhado e nota de cada profissional, por id da pessoa. */
  const extraEquipe = useMemo(() => {
    if (!membrosQ.data || !horariosQ.data || !avaliacoesQ.data) return undefined;
    const notas: Record<string, { media: number; qtd: number }> = {};
    for (const m of membrosQ.data) {
      const dela = avaliacoesQ.data.filter(a => a.profissional_id === m.id);
      if (dela.length > 0) notas[m.user_id] = { media: dela.reduce((soma, a) => soma + a.nota, 0) / dela.length, qtd: dela.length };
    }
    return { horas: horasPorDiaTrabalhado(horariosQ.data), notas };
  }, [membrosQ.data, horariosQ.data, avaliacoesQ.data]);
  const mapa = useMemo(() => (horariosQ.data ? mapaDeHorarios(horariosQ.data) : undefined), [horariosQ.data]);
  const deEquipe = [membrosQ, horariosQ, avaliacoesQ];

  // Consultas ativas agora: carga principal, sumidas, retiradas (dona) e a da aba aberta.
  const ativas: { isError: boolean; error: unknown; refetch: () => unknown }[] = [dadosQ, sumidosQ];
  if (isOwner) ativas.push(retiradasQ);
  if (aba === 'comissoes') ativas.push(comissoesQ);
  if (aba === 'estoque') ativas.push(estoqueQ);
  if (aba === 'avaliacoes') ativas.push(avaliacoesQ);

  return {
    resumo: calculado?.resumo,
    kpis: calculado?.kpis,
    kpisAnt: calculado?.kpisAnt,
    clientes,
    servicos: calculado?.servicos ?? [],
    concluidos: calculado?.concluidos ?? [],
    profissionais: calculado?.profissionais ?? [],
    topClientes: calculado?.topClientes ?? [],
    series: calculado?.series ?? [],
    formas: calculado?.formas ?? [],
    gastoEmServicos: calculado?.gastoEmServicos ?? 0,
    despesasPorCategoria: calculado?.despesasPorCategoria ?? [],
    mesesComFechamento: calculado?.mesesComFechamento ?? [],
    isOwner,
    retiradasPeriodo: isOwner ? retiradasDoPeriodo(retiradasQ.data?.rows ?? [], retiradasQ.data?.devs ?? [], atual) : 0,
    comissoes: {
      porProfissional: comissoesPorProfissional(itensComissao),
      resumo: resumoComissoes(itensComissao),
      pronto: comissoesQ.isSuccess, isError: comissoesQ.isError, refetch: comissoesQ.refetch,
    },
    insumos: resumoInsumos(estoqueQ.data ?? [], calculado?.kpis.atendimentos ?? 0, 10, 'custo'),
    insumosPronto: estoqueQ.isSuccess, insumosErro: estoqueQ.isError,
    /** Produtos vendidos no período e o cadastro de hoje (aba Estoque). */
    vendidos: { dados: vendidosQ.data, isError: vendidosQ.isError, repetir: () => { void vendidosQ.refetch(); } },
    /** Quando o estúdio enche (Visão geral). */
    horarios: { dados: mapa, isError: horariosQ.isError, repetir: () => { void horariosQ.refetch(); } },
    /** Categoria de cada serviço (aba Serviços). */
    categorias: { dados: cadastroQ.data, isError: cadastroQ.isError, repetir: () => { void cadastroQ.refetch(); } },
    /** Horas e notas (aba Equipe). */
    equipe: { dados: extraEquipe, isError: deEquipe.some(q => q.isError), repetir: () => { for (const q of deEquipe) if (q.isError) void q.refetch(); } },
    /** Situação da carteira hoje (aba Clientes). */
    carteira: { dados: carteiraQ.data, isError: carteiraQ.isError, repetir: () => { void carteiraQ.refetch(); } },
    avaliacoes: resumoAvaliacoes(avaliacoesQ.data ?? []),
    avaliacoesLista: avaliacoesQ.data ?? [],
    avaliacoesPronto: avaliacoesQ.isSuccess, avaliacoesErro: avaliacoesQ.isError,
    /** Clientes agendadas no período e no anterior (null = carregando/erro → '—'). */
    agendadas: agendadasQ.data ?? null,
    pagarComissoes: (ids: string[]) => pagar.mutateAsync(ids),
    pagando: pagar.isPending,
    atual,
    isLoading: dadosQ.isLoading,
    // Falha de qualquer consulta ATIVA (carga principal + a da aba aberta): a tela mostra erro, nunca zeros.
    isError: ativas.some(q => q.isError),
    erro: ativas.find(q => q.isError)?.error ?? null,
    // Refaz só o que está ativo (nada de buscar abas que não foram abertas).
    refetch: () => {
      const daAba = aba === 'financeiro' ? [horariosQ] : aba === 'equipe' ? deEquipe : aba === 'estoque' ? [vendidosQ]
        : aba === 'servicos' ? [cadastroQ] : aba === 'clientes' ? [carteiraQ] : [];
      [...ativas, ...daAba].forEach(q => { q.refetch(); });
    },
  };
}
