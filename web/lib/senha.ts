/**
 * @file senha.ts
 * Regra da senha nova do web: a mesma de shared (`@shared/senha`), usada também pelo app.
 */
import { SENHA_MINIMA } from '@shared/senha';

export { SENHA_MINIMA, validarNovaSenha, validarSenhaOpcional, validarSenhaMinima } from '@shared/senha';

/** Força da senha para as barras: 0 enquanto falta tamanho, até 4. Só orienta. */
export function forcaSenha(senha: string): { nivel: 0 | 1 | 2 | 3 | 4; texto: string } {
  if (senha.length < SENHA_MINIMA) return { nivel: 0, texto: `Use ${SENHA_MINIMA} caracteres ou mais` };
  const pontos = 1 + Number(/\d/.test(senha)) + Number(/\p{Ll}/u.test(senha) && /\p{Lu}/u.test(senha)) + Number(/[^\p{L}\d]/u.test(senha));
  const nivel = pontos as 1 | 2 | 3 | 4;
  return { nivel, texto: ['Fraca', 'Razoável', 'Boa', 'Ótima'][nivel - 1] };
}
