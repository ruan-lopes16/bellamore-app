/**
 * @file clientes-agendadas.ts
 * Contagem ÚNICA de "clientes agendadas" usada na Agenda, no Dashboard e nos Relatórios
 * (web e app). Regra:
 * - "Clientes" = pessoas diferentes (cliente_id distinto) com atendimento no período;
 * - "Horários" = todos os agendamentos do período;
 * - cancelados não contam em nada (mesma decisão do "Agenda hoje", 01/10/2026);
 * - faltas contam (o horário foi ocupado);
 * - agendamento sem cliente conta como horário, não como cliente.
 * Períodos futuros mostram o que já está agendado até agora.
 * Semana começa no domingo (decisão 6 da Fase 2A).
 */
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';
import {
  contemInstante, diaDaSemana, limitesDias, limitesMes, somarDias, uniaoLimites, type Limites,
} from './periodos';

export type AgendamentoContagem = { cliente_id: string | null; status: string; data_hora_inicio: string };
export type ContagemAgendadas = { clientes: number; horarios: number };
export type ResumoAgendadas = { dia: ContagemAgendadas; semana: ContagemAgendadas; mes: ContagemAgendadas };

/** Conta clientes distintas e horários, ignorando cancelados. */
export function contarClientesAgendadas(ags: Pick<AgendamentoContagem, 'cliente_id' | 'status'>[]): ContagemAgendadas {
  const validos = ags.filter((a) => a.status !== 'cancelado');
  const clientes = new Set(validos.map((a) => a.cliente_id).filter((id): id is string => !!id));
  return { clientes: clientes.size, horarios: validos.length };
}

/** Semana (domingo a sábado) que contém `dia` ('yyyy-MM-dd'). */
export function limitesSemanaDe(dia: string): Limites {
  const ini = somarDias(dia, -diaDaSemana(dia));
  return limitesDias(ini, somarDias(ini, 6));
}

/** Separa as linhas já carregadas em dia / semana / mês de `dia`. */
export function resumoAgendadas(ags: AgendamentoContagem[], dia: string): ResumoAgendadas {
  const lDia = limitesDias(dia, dia);
  const lSemana = limitesSemanaDe(dia);
  const lMes = limitesMes(dia.slice(0, 7));
  const em = (l: Limites) => contarClientesAgendadas(ags.filter((a) => contemInstante(l, a.data_hora_inicio)));
  return { dia: em(lDia), semana: em(lSemana), mes: em(lMes) };
}

/** Linhas mínimas dos agendamentos não cancelados no intervalo. Lança erro (nunca zera em silêncio). */
export async function carregarAgendamentosContagem(
  db: ClienteDb, empresaId: string, l: Limites, profissionalId?: string | string[] | null,
): Promise<AgendamentoContagem[]> {
  return buscarTodasOuLancar<AgendamentoContagem>((de, ate) => {
    let q = db.from('agendamentos')
      .select('cliente_id, status, data_hora_inicio')
      .eq('empresa_id', empresaId)
      .neq('status', 'cancelado')
      .gte('data_hora_inicio', l.startIso)
      .lte('data_hora_inicio', l.endIso);
    if (Array.isArray(profissionalId)) q = q.in('profissional_id', profissionalId);
    else if (profissionalId) q = q.eq('profissional_id', profissionalId);
    return q.order('data_hora_inicio').order('id').range(de, ate);
  });
}

/** Contagem de um intervalo qualquer (Relatórios, card do mês no Dashboard). */
export async function carregarContagemAgendadas(
  db: ClienteDb, empresaId: string, l: Limites, profissionalId?: string | string[] | null,
): Promise<ContagemAgendadas> {
  return contarClientesAgendadas(await carregarAgendamentosContagem(db, empresaId, l, profissionalId));
}

/** Dia, semana e mês de `dia` numa consulta só (Agenda e Dashboard). */
export async function carregarResumoAgendadas(
  db: ClienteDb, empresaId: string, dia: string, profissionalId?: string | string[] | null,
): Promise<ResumoAgendadas> {
  const janela = uniaoLimites(limitesSemanaDe(dia), limitesMes(dia.slice(0, 7)));
  return resumoAgendadas(await carregarAgendamentosContagem(db, empresaId, janela, profissionalId), dia);
}
