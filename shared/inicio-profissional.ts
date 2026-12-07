/**
 * @file inicio-profissional.ts
 * Números do mês do Início da profissional (padrão do dono, 2026-12), iguais no web e no app:
 * card roxo (faturamento bruto + comissão + linha de desempenho), clientes agendadas, atendimentos
 * e ticket médio, com navegação de mês igual à do Dashboard da dona (`navegacaoMesDashboard`).
 *
 * Regras:
 * - Bruto, comissão e atendimentos vêm das comissões DELA (`valor_servico`/`valor_comissao`), por
 *   `created_at` em Brasília — a mesma fonte da tela Comissões;
 * - mês futuro não tem nada faturado: o card mostra o previsto (o que já está agendado, mesma regra
 *   do "Fat. hoje": sem cancelados, faltas nem sessões de pacote);
 * - clientes agendadas = `contarClientesAgendadas` (cancelados não contam); "nesta semana" só no
 *   mês atual (semana de hoje, domingo a sábado).
 */
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';
import { contemInstante, limitesMes, uniaoLimites, type Limites } from './periodos';
import { resumoComissoesProfissional, faturamentoPrevistoDia, variacaoPercentual } from './kpis-financeiros';
import { contarClientesAgendadas, limitesSemanaDe, type ContagemAgendadas } from './clientes-agendadas';
import { navegacaoMesDashboard } from './dashboard';
import { brutoAcumuladoPorDia } from './dashboard-profissional';

export type ComissaoMesProfissional = {
  agendamento_id: string | null; valor_servico: number | string; valor_comissao: number | string;
  status: string; created_at: string;
};
export type AgendamentoMesProfissional = {
  cliente_id: string | null; status: string; data_hora_inicio: string;
  valor: number | string | null; pacote_cliente_id: string | null; desconto_rateado?: number | string | null;
};

export type InicioMesProfissional = {
  mes: string; anterior: string; seguinte: string | null; isMesAtual: boolean; isFuturo: boolean;
  bruto: number; comissao: number; comissaoPendente: number; atendimentos: number;
  /** Ticket médio = bruto ÷ atendimentos (null sem atendimentos). */
  ticket: number | null; ticketAnterior: number | null;
  /** Variação do bruto contra o mês anterior (null sem base). */
  deltaBruto: number | null;
  /** Só em mês futuro: soma do que já está agendado. */
  previsto: number | null;
  agendadasMes: ContagemAgendadas;
  /** Só no mês atual. */
  agendadasSemana: ContagemAgendadas | null;
  linhaAtual: number[]; linhaAnterior: number[]; diasDoMes: number;
};

/** Janelas das duas consultas do mês exibido. */
export function janelasInicioProfissional(mesSolicitado: string | null | undefined, hoje: string) {
  const nav = navegacaoMesDashboard(mesSolicitado, hoje);
  const limMes = limitesMes(nav.chave);
  const limAnt = limitesMes(nav.anterior);
  return {
    nav, limMes, limAnt,
    comissoes: uniaoLimites(limAnt, limMes),
    agendamentos: nav.isMesAtual ? uniaoLimites(limMes, limitesSemanaDe(hoje)) : limMes,
  };
}

/** Calcula o Início do mês a partir das linhas já carregadas (função pura). */
export function calcularInicioProfissional(
  comissoes: ComissaoMesProfissional[], agendamentos: AgendamentoMesProfissional[],
  mesSolicitado: string | null | undefined, hoje: string,
): InicioMesProfissional {
  const { nav, limMes, limAnt } = janelasInicioProfissional(mesSolicitado, hoje);
  const em = (l: Limites) => comissoes.filter((c) => contemInstante(l, c.created_at));
  const atual = resumoComissoesProfissional(em(limMes));
  const ant = resumoComissoesProfissional(em(limAnt));
  const agsMes = agendamentos.filter((a) => contemInstante(limMes, a.data_hora_inicio));
  const ticket = atual.atendimentos > 0 ? atual.faturamentoBruto / atual.atendimentos : null;
  const ticketAnterior = ant.atendimentos > 0 ? ant.faturamentoBruto / ant.atendimentos : null;
  const comoNumero = comissoes.map((c) => ({ created_at: c.created_at, valor_servico: c.valor_servico }));
  return {
    mes: nav.chave, anterior: nav.anterior, seguinte: nav.seguinte, isMesAtual: nav.isMesAtual, isFuturo: nav.isFuturo,
    bruto: atual.faturamentoBruto, comissao: atual.comissaoTotal, comissaoPendente: atual.comissaoPendente,
    atendimentos: atual.atendimentos, ticket, ticketAnterior,
    deltaBruto: variacaoPercentual(atual.faturamentoBruto, ant.faturamentoBruto),
    previsto: nav.isFuturo ? faturamentoPrevistoDia(agsMes) : null,
    agendadasMes: contarClientesAgendadas(agsMes),
    agendadasSemana: nav.isMesAtual
      ? contarClientesAgendadas(agendamentos.filter((a) => contemInstante(limitesSemanaDe(hoje), a.data_hora_inicio)))
      : null,
    linhaAtual: brutoAcumuladoPorDia(comoNumero, limMes, nav.isMesAtual ? hoje : limMes.endDate),
    linhaAnterior: brutoAcumuladoPorDia(comoNumero, limAnt, limAnt.endDate),
    diasDoMes: Number(limMes.endDate.slice(8, 10)),
  };
}

/** Carrega as duas consultas (paginadas, erro lançado — nunca zeros em silêncio) e calcula. */
export async function carregarInicioProfissional(
  db: ClienteDb, empresaId: string, profissionalId: string, mesSolicitado: string | null | undefined, hoje: string,
): Promise<InicioMesProfissional> {
  const j = janelasInicioProfissional(mesSolicitado, hoje);
  const [comissoes, agendamentos] = await Promise.all([
    buscarTodasOuLancar<ComissaoMesProfissional>((de, ate) => db.from('comissoes')
      .select('agendamento_id, valor_servico, valor_comissao, status, created_at')
      .eq('empresa_id', empresaId).eq('profissional_id', profissionalId)
      .gte('created_at', j.comissoes.startIso).lte('created_at', j.comissoes.endIso)
      .order('created_at').order('id').range(de, ate)),
    buscarTodasOuLancar<AgendamentoMesProfissional>((de, ate) => db.from('agendamentos')
      .select('cliente_id, status, data_hora_inicio, valor, pacote_cliente_id, desconto_rateado')
      .eq('empresa_id', empresaId).eq('profissional_id', profissionalId)
      .neq('status', 'cancelado')
      .gte('data_hora_inicio', j.agendamentos.startIso).lte('data_hora_inicio', j.agendamentos.endIso)
      .order('data_hora_inicio').order('id').range(de, ate)),
  ]);
  return calcularInicioProfissional(comissoes, agendamentos, mesSolicitado, hoje);
}
