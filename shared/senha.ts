/**
 * @file senha.ts
 * Regra única de senha nova (web e app): troca logada, aceitar convite e redefinir senha.
 * O Supabase não exige a senha atual: pede-se a nova e, onde há o campo, a confirmação.
 */

/** Tamanho mínimo da senha nova. */
export const SENHA_MINIMA = 8;

const MSG_CURTA = `A senha deve ter pelo menos ${SENHA_MINIMA} caracteres.`;

/** Mensagem de erro em português, ou `null` quando a senha pode ser gravada. */
export function validarNovaSenha(nova: string, confirmacao: string): string | null {
  if (nova.length < SENHA_MINIMA) return MSG_CURTA;
  if (nova !== confirmacao) return 'As senhas não coincidem.';
  return null;
}

/**
 * Senha de acesso sem confirmação no mesmo passo: cadastro (a confirmação é conferida à parte),
 * senha definida pela dona na Equipe e `POST /api/profissionais` (servidor). Mesmo mínimo.
 */
export function validarSenhaMinima(senha: string): string | null {
  return senha.length < SENHA_MINIMA ? MSG_CURTA : null;
}

/**
 * Campo opcional ("deixe em branco para manter", Configurações do app): vazio = não trocar (`null`);
 * preenchido e curto = erro (nunca ignorado em silêncio).
 */
export function validarSenhaOpcional(nova: string): string | null {
  if (nova.length === 0) return null;
  return nova.length < SENHA_MINIMA ? MSG_CURTA : null;
}

/** Força da senha para as barras: 0 enquanto falta tamanho, até 4. Só orienta. */
export function forcaSenha(senha: string): { nivel: 0 | 1 | 2 | 3 | 4; texto: string } {
  if (senha.length < SENHA_MINIMA) return { nivel: 0, texto: `Use ${SENHA_MINIMA} caracteres ou mais` };
  // Sem \p{…}: o motor do app (Hermes) não entende classes Unicode em expressão regular.
  const misturaCaixa = senha !== senha.toUpperCase() && senha !== senha.toLowerCase();
  const pontos = 1 + Number(/\d/.test(senha)) + Number(misturaCaixa) + Number(/[^A-Za-zÀ-ÿ\d]/.test(senha));
  const nivel = pontos as 1 | 2 | 3 | 4;
  return { nivel, texto: ['Fraca', 'Razoável', 'Boa', 'Ótima'][nivel - 1] };
}
