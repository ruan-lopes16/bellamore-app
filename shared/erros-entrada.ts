/** @file erros-entrada.ts Mensagens de entrar, criar conta e trocar senha, iguais no web e no app. */

/** O que se aproveita de um erro do Supabase Auth. */
type ErroAuth = { code?: string | null; message?: string | null; status?: number | null; name?: string | null };

const POR_CODIGO: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Falta confirmar o seu e-mail pelo link que enviamos.',
  same_password: 'A nova senha deve ser diferente da atual.',
  weak_password: 'Escolha uma senha mais forte, com letras e números.',
  user_already_exists: 'Já existe uma conta com este e-mail.',
  email_exists: 'Já existe uma conta com este e-mail.',
  email_address_invalid: 'Confira o e-mail digitado.',
  signup_disabled: 'Cadastros estão desativados. Entre em contato com o administrador.',
};
/** Versões do Auth que não mandam o código: reconhece pelo texto em inglês. */
const POR_TEXTO: [RegExp, string][] = [
  [/invalid login/i, POR_CODIGO.invalid_credentials],
  [/not confirmed/i, POR_CODIGO.email_not_confirmed],
  [/different from the old/i, POR_CODIGO.same_password],
  [/already (been )?registered|already exists/i, POR_CODIGO.user_already_exists],
  [/not allowed|disabled/i, POR_CODIGO.signup_disabled],
];

/**
 * Mensagem em português para entrar, criar conta e trocar senha. O texto do Auth vem em inglês e
 * nunca vai para a tela.
 * @param acao o que a pessoa tentou, no infinitivo ("entrar", "criar a conta")
 */
export function mensagemErroEntrada(erro: ErroAuth, acao: string): string {
  const texto = erro.message ?? '';
  if (erro.status === 429 || /rate_limit/.test(erro.code ?? '') || /rate limit|security purposes/i.test(texto)) {
    return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  }
  if (erro.name === 'AuthRetryableFetchError' || /failed to fetch|network|load failed/i.test(texto)) {
    return 'Sem resposta do servidor. Confira a internet e tente de novo.';
  }
  return POR_CODIGO[erro.code ?? ''] ?? POR_TEXTO.find(([re]) => re.test(texto))?.[1] ?? `Não foi possível ${acao}. Tente de novo.`;
}

export const emailNaoConfirmado = (erro: ErroAuth) => erro.code === 'email_not_confirmed' || /not confirmed/i.test(erro.message ?? '');
