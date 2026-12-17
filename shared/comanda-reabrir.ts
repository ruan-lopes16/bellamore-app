/**
 * Reabrir comanda fechada (função `reabrir_comanda`, migration 110), compartilhado por web e app.
 * Desfaz o fechamento inteiro numa transação: atendimentos voltam a "Confirmado" sem comanda,
 * pagamentos/itens/vendas da comanda saem, estoque e saldo voltam. Recusas vêm do banco em português.
 */
import { mensagemErroBanco } from './erros';

/** Cliente com `rpc` (estrutural: shared/ não depende do pacote @supabase/*). */
export interface ClienteDbReabrir {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): any;
}

export const TITULO_REABRIR_COMANDA = 'Reabrir comanda?';
export const MSG_REABRIR_COMANDA =
  'O fechamento é desfeito: os atendimentos voltam para a agenda como confirmados, e os pagamentos, ' +
  'itens extras e vendas desta comanda são apagados (produtos voltam ao estoque e saldo usado volta à cliente). ' +
  'Depois é só fechar de novo.';
export const ROTULO_REABRIR_COMANDA = 'Reabrir comanda';
export const MSG_SEM_110 = 'Reabrir comanda ainda não está disponível no banco (migration 110).';

/** Chama `reabrir_comanda`. Devolve `null` se reabriu, ou a mensagem para a tela. */
export async function reabrirComanda(db: ClienteDbReabrir, empresaId: string, comandaId: string): Promise<string | null> {
  try {
    const { error } = await db.rpc('reabrir_comanda', { p_empresa: empresaId, p_comanda: comandaId });
    if (!error) return null;
    if (error.code === 'PGRST202') return MSG_SEM_110;
    return mensagemErroBanco(error, 'reabrir a comanda');
  } catch {
    return 'Sem resposta do servidor: a comanda pode ter sido reaberta. Recarregue a tela e confira.';
  }
}
