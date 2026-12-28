/**
 * @file equipe-hoje.ts
 * O dia de cada pessoa da equipe: quantos horários tem hoje e quanto do expediente já está ocupado.
 */
import { buscarTodasPaginas } from './paginacao';
import { chaveDiaBRT, limitesDias } from './periodos';

/** Expediente de referência de uma profissional, usado só para o tamanho da barra de ocupação. */
const EXPEDIENTE_MIN = 7 * 60;

/** Quanto do dia já está ocupado (0 a 1), para as barras da faixa da semana e da Equipe. */
export function ocupacaoDoDia(minutos: number, profissionais: number): number {
  return Math.min(1, Math.max(0, minutos / (Math.max(1, profissionais) * EXPEDIENTE_MIN)));
}

/** Horários de hoje por profissional, sem contar os cancelados (decisão do dono 2026-10-01). */
export type HojePorPessoa = Record<string, { n: number; minutos: number }>;

type LinhaHoje = { id: string; profissional_id: string | null; data_hora_inicio: string; data_hora_fim: string | null };

/** `null` = não deu para carregar: a lista aparece sem a barra do dia, nunca com zeros falsos. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function carregarHoje(db: { from(tabela: string): any }, empresaId: string): Promise<HojePorPessoa | null> {
  const dia = chaveDiaBRT(new Date());
  const { startIso, endIso } = limitesDias(dia, dia);
  let falhou = false;
  const linhas = await buscarTodasPaginas<LinhaHoje>(async (de, ate) => {
    const r = await db.from('agendamentos').select('id, profissional_id, data_hora_inicio, data_hora_fim')
      .eq('empresa_id', empresaId).neq('status', 'cancelado')
      .gte('data_hora_inicio', startIso).lte('data_hora_inicio', endIso)
      .order('id').range(de, ate);
    if (r.error) falhou = true;
    return r;
  });
  if (falhou) return null;
  const porPessoa: HojePorPessoa = {};
  for (const a of linhas) {
    if (!a.profissional_id) continue;
    const p = (porPessoa[a.profissional_id] ??= { n: 0, minutos: 0 });
    const minutos = a.data_hora_fim ? (Date.parse(a.data_hora_fim) - Date.parse(a.data_hora_inicio)) / 60_000 : 0;
    p.n += 1;
    p.minutos += Number.isFinite(minutos) ? Math.max(0, minutos) : 0;
  }
  return porPessoa;
}
