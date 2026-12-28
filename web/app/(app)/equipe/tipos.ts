/** Tipos e regras de tela comuns à lista, à gaveta da pessoa e ao convite. */
import { normalizarComissao, type TipoContrato } from '@shared/equipe';
import type { MembroEquipe } from '@shared/equipe-consultas';

export type Profissional = MembroEquipe;

/** Números que a pessoa logada pode ver (`numerosVisiveis`): sem a chave, "—" em vez de zeros falsos. */
export type Visiveis = { producao: boolean; comissao: boolean };

export type DadosPessoa = { nome: string; telefone: string; email: string; comissao: number; tipoContrato: TipoContrato | null };

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

export { textoPercentual } from '@shared/equipe';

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

export { carregarHoje, type HojePorPessoa } from '@shared/equipe-hoje';
