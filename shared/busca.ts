/**
 * @file busca.ts
 * Regra ÚNICA das barras de busca das telas (web e app): ignora acentos, maiúsculas e espaços
 * nas pontas. "joao" acha "João"; busca vazia mostra tudo.
 */

/** Acentos separados pelo NFD (U+0300–U+036F), escrito por código para não depender de \p{M} (Hermes). */
const MARCAS_ACENTO = /[̀-ͯ]/g;

/** Texto pronto para comparar: sem acento, minúsculo, sem espaços nas pontas. */
export function normalizarBusca(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(MARCAS_ACENTO, '').toLowerCase().trim();
}

/** `true` se algum dos campos contém a busca (busca vazia = sempre `true`). */
export function casaBusca(busca: string, ...campos: (string | null | undefined)[]): boolean {
  const q = normalizarBusca(busca);
  if (!q) return true;
  return campos.some((c) => normalizarBusca(c).includes(q));
}

/** Filtra uma lista pelos campos que `textos` devolve para cada item. */
export function filtrarPorBusca<T>(itens: T[], busca: string, textos: (item: T) => (string | null | undefined)[]): T[] {
  if (!normalizarBusca(busca)) return itens;
  return itens.filter((i) => casaBusca(busca, ...textos(i)));
}

/** Ordem alfabética em português (acentos e maiúsculas não mudam a posição). */
export function compararNome(a: string | null | undefined, b: string | null | undefined): number {
  return (a ?? '').localeCompare(b ?? '', 'pt-BR', { sensitivity: 'base' });
}
