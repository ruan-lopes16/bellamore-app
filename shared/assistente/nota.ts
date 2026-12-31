/**
 * Nota de compra lida por foto. É só um rascunho para o "Comprei": nada é gravado sem a pessoa conferir.
 * O que não deu para ler fica `null`; nunca é completado por conta própria.
 */
import { diaValido } from './pedido';

export type ItemNota = { descricao: string; quantidade: number | null; valor: number | null };
export type NotaLida = { fornecedor: string | null; data: string | null; itens: ItemNota[]; total: number | null };

const MAXIMO_ITENS = 50;
const vazio = (v: unknown) => v === undefined || v === null || v === '';
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const numero = (v: unknown, minimo: number) => typeof v === 'number' && Number.isFinite(v) && v >= minimo && v < 1_000_000;

function lerItem(v: unknown): ItemNota | null {
  if (!v || typeof v !== 'object') return null;
  const i = v as Record<string, unknown>;
  const descricao = texto(i.descricao, 120);
  if (!descricao) return null;
  if (!vazio(i.quantidade) && !numero(i.quantidade, 0.001)) return null;
  if (!vazio(i.valor) && !numero(i.valor, 0)) return null;
  return { descricao, quantidade: vazio(i.quantidade) ? null : (i.quantidade as number), valor: vazio(i.valor) ? null : (i.valor as number) };
}

/** Item inválido recusa a nota inteira: sumir com um produto em silêncio seria pior. */
export function validarNota(bruto: unknown, hoje: string): NotaLida | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const b = bruto as Record<string, unknown>;
  if (!Array.isArray(b.itens) || !b.itens.length || b.itens.length > MAXIMO_ITENS) return null;
  const itens = b.itens.map(lerItem);
  if (itens.some(i => !i)) return null;
  const data = diaValido(b.data);
  return {
    fornecedor: texto(b.fornecedor, 120),
    data: data && data <= hoje ? data : null,
    itens: itens as ItemNota[],
    total: numero(b.total, 0) ? (b.total as number) : null,
  };
}

/** Itens já completos em um JSON que ainda está chegando. */
export function itensProntos(parcial: string): ItemNota[] {
  const chave = /"itens"\s*:\s*\[/.exec(parcial);
  if (!chave) return [];
  const itens: ItemNota[] = [];
  let inicio = -1, nivel = 0, emTexto = false;
  for (let i = chave.index + chave[0].length; i < parcial.length; i++) {
    const c = parcial[i];
    if (emTexto) {
      if (c === '\\') i++;
      else if (c === '"') emTexto = false;
    } else if (c === '"') emTexto = true;
    else if (c === '{') { if (nivel++ === 0) inicio = i; }
    else if (c === '}' && --nivel === 0) {
      try {
        const item = lerItem(JSON.parse(parcial.slice(inicio, i + 1)));
        if (item) itens.push(item);
      } catch { /* a conferência final decide */ }
    } else if (c === ']' && nivel === 0) break;
  }
  return itens;
}
