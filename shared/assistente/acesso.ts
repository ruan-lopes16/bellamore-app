/**
 * O que cada pessoa vê no Assistente. São três: o da dona, o da gestora e o da profissional.
 * As regras daqui são mais fechadas que as das telas: ligar "Ver Financeiro" não abre lucro no
 * Assistente da gestora nem os números das colegas no da profissional. A RLS continua conferindo tudo no banco.
 */
import { avisoExtrasSoProprias, pode, type PermissoesUsuario } from '../permissoes';
import type { Indicador, Pedido } from './pedido';

export type PerfilAssistente = 'dona' | 'gestora' | 'profissional';

/** Papel desconhecido cai no mais fechado. */
export const perfilDoAssistente = (u: PermissoesUsuario): PerfilAssistente =>
  (u.isOwner ? 'dona' : u.papel === 'gestor' ? 'gestora' : 'profissional');

/** Nome que vale por "a própria pessoa" num pedido pronto, sem saber quem está logada. */
export const EU = 'eu';

/** Pode citar as colegas pelo nome. A gestora sem a agenda da equipe também não pode. */
export const veEquipe = (u: PermissoesUsuario): boolean =>
  u.isOwner || (perfilDoAssistente(u) === 'gestora' && pode(u, 'agenda.ver_equipe'));

/** Permissão extra da dona para a gestora. Não vale sem o Financeiro: o Assistente nunca mostra mais que as telas. */
const veFaturamento = (u: PermissoesUsuario): boolean => pode(u, 'assistente.faturamento_equipe') && pode(u, 'financeiro.ver');

/**
 * - 'faturamento' = agenda e faturamento, sem comissão das outras, lucro, despesas nem taxas.
 * - 'agenda' = só quantidades (atendimentos, faltas, cancelamentos), nenhum valor.
 * - 'proprio' = só os números da própria pessoa.
 */
export type AlcancePedido = 'tudo' | 'faturamento' | 'agenda' | 'proprio' | 'negado';

const DO_ESTUDIO: readonly Indicador[] = ['lucro', 'despesas', 'taxas'];

export function alcanceDoPedido(u: PermissoesUsuario | null, p: Pedido): AlcancePedido {
  if (!u || !pode(u, 'assistente.usar')) return 'negado';
  const perfil = perfilDoAssistente(u);
  if (perfil === 'dona' || p.tipo === 'ajuda' || p.tipo === 'fora') return 'tudo';
  if (p.tipo === 'clientes_ausentes') return perfil === 'gestora' ? 'tudo' : 'proprio';
  if (p.tipo !== 'resumo' && p.tipo !== 'comparar') return 'negado';
  if (p.tipo === 'resumo' && DO_ESTUDIO.includes(p.indicador)) return 'negado';

  if (perfil === 'profissional') {
    if (p.tipo === 'resumo') return p.pessoa ? 'proprio' : 'negado';
    return p.agrupar === 'profissional' || p.agrupar === 'pagamento' ? 'negado' : 'proprio';
  }
  if (p.tipo === 'comparar' && p.agrupar === 'pagamento') return 'negado';
  if (p.pessoa && !veEquipe(u)) return 'proprio';
  if (p.tipo === 'comparar') return veFaturamento(u) ? 'faturamento' : 'agenda';
  if (p.indicador === 'comissoes') return p.pessoa ? 'proprio' : 'negado';
  if (veFaturamento(u)) return 'faturamento';
  if (p.indicador === 'faturamento' || p.indicador === 'ticket_medio') return p.pessoa ? 'proprio' : 'negado';
  return 'agenda';
}

/** Avisos de quem vê o Financeiro, mas não a equipe toda: os números são parciais. */
export function avisosDeAcesso(u: PermissoesUsuario, comComissoes: boolean): string[] {
  const avisos: string[] = [];
  if (!pode(u, 'agenda.ver_equipe')) avisos.push('Seu acesso mostra só os seus atendimentos, não os da equipe toda.');
  if (comComissoes && !pode(u, 'comissoes.ver_todas')) avisos.push('As comissões somadas aqui são só as suas.');
  const extras = avisoExtrasSoProprias(u);
  if (extras) avisos.push(extras);
  return avisos;
}
