/** O que cada pessoa pode ver no Assistente. A RLS continua conferindo tudo no banco. */
import { avisoExtrasSoProprias, pode, type Acesso, type PermissoesUsuario } from '../permissoes';
import type { Pedido, TipoPedido } from './pedido';

const EXIGE: Partial<Record<TipoPedido, readonly Acesso[]>> = {
  resumo: ['financeiro.ver'],
  explicar_lucro: ['financeiro.ver'],
  simular_comissao: ['financeiro.ver', 'comissoes.ver_todas'],
  margem_servicos: ['financeiro.ver', 'servicos.gerenciar', 'comissoes.ver_todas'],
};

/** 'proprio' = só os atendimentos da própria pessoa. */
export type AlcancePedido = 'tudo' | 'proprio' | 'negado';

export function alcanceDoPedido(u: PermissoesUsuario | null, p: Pedido): AlcancePedido {
  if (!pode(u, 'assistente.usar')) return 'negado';
  if (p.tipo === 'comparar' && !pode(u, 'financeiro.ver')) {
    return p.agrupar === 'profissional' || p.agrupar === 'pagamento' ? 'negado' : 'proprio';
  }
  if (p.tipo === 'resumo' && p.pessoa && !pode(u, 'financeiro.ver')) return 'proprio';
  return (EXIGE[p.tipo] ?? []).every(a => pode(u, a)) ? 'tudo' : 'negado';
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
