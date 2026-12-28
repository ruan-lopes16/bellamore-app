/** Tipos e regras de tela comuns à lista, à gaveta da pessoa e ao convite. */
import { chaveDiaBRT, limitesDias } from '@shared/periodos';
import { buscarTodasPaginas } from '@shared/paginacao';
import { normalizarComissao, type TipoContrato } from '@shared/equipe';
import type { MembroEquipe } from '@shared/equipe-consultas';

export type Profissional = MembroEquipe;

/** Números que a pessoa logada pode ver (`numerosVisiveis`): sem a chave, "—" em vez de zeros falsos. */
export type Visiveis = { producao: boolean; comissao: boolean };

export type DadosPessoa = { nome: string; telefone: string; email: string; comissao: number; tipoContrato: TipoContrato | null };

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

/** 45.5 → "45,5" */
export const textoPercentual = (n: number) => String(n).replace('.', ',');

/**
 * Corpo do PATCH: empresaId/userId/membroId/nome/telefone sempre; e-mail, comissão e tipo de contrato
 * só quando mudaram em relação ao que foi carregado (conta antiga com e-mail divergente responderia
 * 409 a qualquer edição se o e-mail fosse sempre enviado).
 */
export function camposAlterados(prof: Profissional, empresaId: string, v: {
  nome: string; telefone: string | null; emailNovo: string; emailAntigo: string; comissao: string; tipoContrato: TipoContrato | '';
}) {
  const corpo: Record<string, unknown> = {
    empresaId, userId: prof.user_id, membroId: prof.id, nome: v.nome, telefone: v.telefone,
  };
  if (v.emailNovo !== v.emailAntigo) corpo.email = v.emailNovo || null;
  // Texto cru: a API valida (0 a 100) e devolve a mensagem de erro; inválido nunca vira 0 em silêncio.
  if (normalizarComissao(v.comissao.trim()) !== prof.percentual_comissao) corpo.percentual_comissao = v.comissao.trim();
  if ((v.tipoContrato || null) !== prof.tipo_contrato) corpo.tipo_contrato = v.tipoContrato || null;
  return corpo;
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
