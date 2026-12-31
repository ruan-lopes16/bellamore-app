/**
 * O que a rota do Assistente envia para a tela: uma linha JSON por evento, na ordem em que acontecem.
 * O último evento é sempre `fim` ou `erro`; se o texto acabar sem um deles, a conexão caiu.
 */
import type { Pedido, TipoPedido } from './pedido';

export type MotivoAssistente = 'cota' | 'indisponivel' | 'desligado' | 'sem_permissao';

export type EventoAssistente =
  | { fase: 'lendo'; nivel: 'simples' | 'avancado' }
  | { fase: 'tipo'; tipo: TipoPedido }
  /** O modelo principal falhou: esquecer o tipo já mostrado. */
  | { fase: 'reserva' }
  /** `pedido: null` = não entendeu. */
  | { fase: 'fim'; pedido: Pedido | null }
  | { fase: 'erro'; motivo: MotivoAssistente };

export const MENSAGEM_ASSISTENTE: Record<MotivoAssistente, string> = {
  cota: 'As perguntas de hoje acabaram. Elas voltam às 21h. Os relatórios prontos continuam funcionando.',
  indisponivel: 'Não consegui responder agora.',
  desligado: 'As perguntas digitadas ainda não estão ligadas. Os relatórios prontos continuam funcionando.',
  sem_permissao: 'Seu acesso não inclui o Assistente.',
};
