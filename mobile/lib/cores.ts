import { misturarHex } from '@shared/tema';

/**
 * Ponto ou amostra na cor cadastrada (categoria, etiqueta). No escuro clareia um pouco, para aparecer
 * sobre o painel sem as categorias ficarem parecidas (igual ao web, `web/lib/cores.ts`).
 */
export const pontoNoTema = (cor: string, escuro: boolean): string =>
  escuro && /^#[0-9A-Fa-f]{6}$/.test(cor) ? misturarHex(cor, '#FFFFFF', 0.25) : cor;
