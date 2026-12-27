/**
 * @file trava-sessao.ts
 * Trava de sessão (web e app): confere quem está logado, se o vínculo com a empresa continua ativo
 * e quais permissões valem agora. As telas chamam ao abrir, ao voltar para a tela e a cada
 * `INTERVALO_TRAVA_MS`. O banco recusa por conta própria (RLS); isto fecha o que já está na tela.
 */
import { carregarMinhasPermissoes, papelDeRole, type ClienteDbPermissoes } from './permissoes-consultas';
import type { PermissoesUsuario } from './permissoes';

export const INTERVALO_TRAVA_MS = 60_000;

export const TITULO_ACESSO_ENCERRADO = 'Sem acesso';
export const TEXTO_ACESSO_ENCERRADO = 'Seu acesso a esta empresa foi encerrado. Fale com a dona do salão.';
export const TEXTO_TRAVA_INDISPONIVEL = 'Não foi possível conferir seu acesso. Tentando de novo.';

export type ResultadoTrava =
  | { estado: 'ok'; role: string | null; permissoes: PermissoesUsuario }
  /** Sem login, sessão encerrada ou de outra pessoa. */
  | { estado: 'sem-login' }
  /** Logada, mas sem vínculo ativo com a empresa. */
  | { estado: 'sem-vinculo' }
  /** Rede ou servidor: não dá para afirmar nada, então ninguém é deslogado. */
  | { estado: 'indisponivel' };

/** O mínimo do client supabase-js usado aqui. */
export interface ClienteDbTrava extends ClienteDbPermissoes {
  auth: { getUser(): Promise<{ data: { user: { id: string } | null }; error: unknown }> };
}

/**
 * O erro de `getUser` prova que não há sessão válida? Só com a sessão ausente ou 401/403 do servidor
 * de login. Queda de rede, 429 e 5xx não provam nada.
 */
export function erroEhSemLogin(erro: unknown): boolean {
  const e = erro as { name?: string; status?: number } | null;
  if (!e) return false;
  return e.name === 'AuthSessionMissingError' || e.status === 401 || e.status === 403;
}

/** Confere login, vínculo e permissões, nesta ordem. Nunca lança. */
export async function conferirSessao(
  db: ClienteDbTrava, esperado: { userId: string; empresaId: string },
): Promise<ResultadoTrava> {
  try {
    const { data, error } = await db.auth.getUser();
    if (error) return { estado: erroEhSemLogin(error) ? 'sem-login' : 'indisponivel' };
    if (data.user?.id !== esperado.userId) return { estado: 'sem-login' };

    const [rMembro, rEmpresa] = await Promise.all([
      db.from('empresa_membros').select('role').eq('empresa_id', esperado.empresaId)
        .eq('user_id', esperado.userId).eq('ativo', true).limit(1),
      db.from('empresas').select('owner_id').eq('id', esperado.empresaId).limit(1),
    ]);
    if (rMembro.error || rEmpresa.error || !Array.isArray(rMembro.data) || !Array.isArray(rEmpresa.data)) {
      return { estado: 'indisponivel' };
    }
    const role = (rMembro.data[0] as { role?: string } | undefined)?.role ?? null;
    const dona = role === 'owner' || (rEmpresa.data[0] as { owner_id?: string } | undefined)?.owner_id === esperado.userId;
    if (!role && !dona) return { estado: 'sem-vinculo' };

    const permissoes = await carregarMinhasPermissoes(db, esperado.empresaId, dona, papelDeRole(role));
    return permissoes ? { estado: 'ok', role, permissoes } : { estado: 'indisponivel' };
  } catch {
    return { estado: 'indisponivel' };
  }
}

/**
 * Papel e permissões iguais? A ordem das chaves não importa. Dona é comparada só pelas chaves (tem
 * todas): web e app a reconhecem por caminhos diferentes (papel ou `owner_id`), e isso não é mudança.
 */
export function mesmoAcesso(a: PermissoesUsuario, b: PermissoesUsuario): boolean {
  const mesmoPapel = a.isOwner || b.isOwner || a.papel === b.papel;
  return mesmoPapel && a.chaves.length === b.chaves.length && a.chaves.every(c => b.chaves.includes(c));
}
