/**
 * @file ultimos-acessos.ts
 * Últimos 5 logins da empresa (migration 113), iguais no web e no app. O login é registrado pelo
 * próprio banco; aqui só se lê. Conta quem ENTROU na conta, não quem reabriu o app já logada.
 */
import { mensagemErroBanco } from './erros';
import { quandoHistoricoEquipe } from './equipe';

export const TITULO_ULTIMOS_ACESSOS = 'Últimos acessos';
export const APOIO_ULTIMOS_ACESSOS = 'Os 5 logins mais recentes, no web e no app.';
export const VAZIO_ULTIMOS_ACESSOS = 'Nenhum login registrado ainda. Os próximos aparecem aqui.';

export type AcessoRecente = {
  id: string; user_id: string; nome: string; papel: string | null; ativo: boolean; entrou_em: string;
};

/** "Dona · 26/12/2026 10:32", com aviso quando a pessoa já foi desativada. */
export function descreverAcesso(a: AcessoRecente): string {
  const papel = a.papel === 'owner' ? 'Dona' : a.papel === 'gestor' ? 'Gestora' : 'Profissional';
  return `${papel}${a.ativo ? '' : ' (desativada)'} · ${quandoHistoricoEquipe(a.entrou_em)}`;
}

/** `null` = banco sem a 113 (o cartão some). Lança com mensagem pronta para a tela em outro erro. */
export async function carregarUltimosAcessos(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: { rpc(fn: string, args?: Record<string, unknown>): any }, empresaId: string,
): Promise<AcessoRecente[] | null> {
  const { data, error } = await db.rpc('listar_ultimos_acessos', { p_empresa: empresaId });
  if (error) {
    if (error.code === 'PGRST202') return null;
    throw new Error(mensagemErroBanco(error, 'carregar os últimos acessos'));
  }
  return (data ?? []) as AcessoRecente[];
}
