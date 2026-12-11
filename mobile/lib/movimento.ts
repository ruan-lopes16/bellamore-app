/**
 * Movimento do app (moti/reanimated) pelos mesmos números do web: `@shared/movimento`.
 * Direção "folhear o fichário" (2026-12-09): entradas de 260ms desacelerando, 8px de
 * deslocamento, atraso de lista com teto de 180ms, sem quique.
 *
 * Reduzir movimento: o `withTiming` do reanimated 3 segue a configuração do aparelho
 * (`ReduceMotion.System`), então as entradas vão direto ao estado final quando a pessoa
 * desliga animações no sistema.
 */
import { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { CURVA, DURACAO, DESLOCAMENTO, limitarAtraso, atrasoLista } from '@shared/movimento';

export { DURACAO, DESLOCAMENTO, atrasoLista };

/** Curva cubic-bezier de shared para o reanimated. */
export function curva(c: readonly number[]) {
  return Easing.bezier(c[0], c[1], c[2], c[3]);
}

/** Transição de entrada (tela, cartão, linha); `atraso` vem com teto de 180ms. */
export function entrada(atraso = 0) {
  return { type: 'timing' as const, duration: DURACAO.tela, delay: limitarAtraso(atraso), easing: curva(CURVA.chegada) };
}

/** Transição de mudança de estado (cor, opacidade, aviso pequeno). */
export function estado(atraso = 0) {
  return { type: 'timing' as const, duration: DURACAO.estado, delay: limitarAtraso(atraso), easing: curva(CURVA.chegada) };
}

/** Transição de saída: mais rápida que a entrada, acelerando para fora. */
export const saida = { type: 'timing' as const, duration: DURACAO.saida, easing: curva(CURVA.saida) };

/** Linha de lista que entra (item adicionado), sai e a lista que se reacomoda (layout animations). */
export const ENTRADA_LINHA = FadeIn.duration(DURACAO.tela);
export const SAIDA_LINHA = FadeOut.duration(DURACAO.saida);
export const LAYOUT_LINHA = LinearTransition.duration(DURACAO.tela).easing(curva(CURVA.chegada).factory());
