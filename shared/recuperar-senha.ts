/**
 * @file recuperar-senha.ts
 * "Esqueci minha senha" no web e no app: confere se o e-mail tem conta (migration 117) e só então
 * pede o link. Sem a 117 no banco, envia como antes e a tela usa a mensagem que não promete nada.
 */
import { mensagemErroEntrada } from './erros-entrada';

type Erro = { code?: string; message?: string; status?: number; name?: string } | null;

/** O mínimo do client supabase-js usado aqui. */
export interface ClienteRecuperacao {
  rpc(funcao: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: Erro }>;
  auth: { resetPasswordForEmail(email: string, opcoes: { redirectTo: string }): Promise<{ error: Erro }> };
}

export const MSG_EMAIL_SEM_CONTA = 'Não encontramos uma conta com este e-mail. Confira se está escrito certo.';

/** `conferido`: o banco confirmou a conta. Com `erro`, nenhum e-mail foi enviado. */
export async function pedirLinkDeSenha(db: ClienteRecuperacao, email: string, redirectTo: string): Promise<{ erro: string } | { erro: null; conferido: boolean }> {
  const endereco = email.trim();
  const { data: existe, error: falha } = await db.rpc('email_cadastrado', { p_email: endereco });
  const sem117 = falha?.code === 'PGRST202';
  if (falha && !sem117) {
    return { erro: falha.code === 'PT429' ? falha.message! : mensagemErroEntrada(falha, 'conferir o e-mail') };
  }
  if (!sem117 && !existe) return { erro: MSG_EMAIL_SEM_CONTA };
  const { error } = await db.auth.resetPasswordForEmail(endereco, { redirectTo });
  if (error) return { erro: mensagemErroEntrada(error, 'enviar o link') };
  return { erro: null, conferido: !sem117 };
}
