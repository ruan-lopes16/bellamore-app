/**
 * @file cores.ts
 * Cores cadastradas (categoria, forma de pagamento, etiqueta, produto) nos dois temas.
 *
 * Elas são um par fixo pensado para o tema claro: fundo pastel e traço escuro. No escuro o pastel
 * brilha e o traço some; aqui a própria cor é misturada ao painel (fundo) e ao branco (traço).
 * A troca é feita pelo CSS, por `--bm-escuro` (0% no claro, 100% no escuro, em globals.css), então
 * acompanha o tema na hora e o claro continua com o valor exato do cadastro.
 */

/** Fundo suave da cor: `claro` no tema claro; a cor misturada ao painel no escuro. */
export function fundoNoTema(cor: string, claro: string): string {
  return `color-mix(in srgb, color-mix(in srgb, ${cor} 30%, var(--color-surface)) var(--bm-escuro), ${claro})`;
}

/** Texto, ícone ou contorno na cor: a própria cor no claro; clareada no escuro (4,5:1 sobre `fundoNoTema`). */
export function tintaNoTema(cor: string): string {
  return `color-mix(in srgb, color-mix(in srgb, ${cor} 55%, #FFFFFF) var(--bm-escuro), ${cor})`;
}

/** Ponto ou amostra de cor cheia: clareia menos, para as categorias continuarem distintas (3:1 sobre o painel). */
export function pontoNoTema(cor: string): string {
  return `color-mix(in srgb, color-mix(in srgb, ${cor} 75%, #FFFFFF) var(--bm-escuro), ${cor})`;
}
