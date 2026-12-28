/**
 * @file comanda-sugestoes.ts
 * Atalhos de "adicionar item" da comanda: os serviços extras e produtos que o salão mais lançou nas
 * últimas comandas. Só leitura; a RLS já limita o que cada pessoa enxerga.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';

export type ExtraLancado = { tipo: string; servico_id: string | null; produto_id: string | null };

/** Últimos extras lançados. Falha não atrapalha a comanda: fica sem atalhos. */
export async function carregarExtrasRecentes(db: ClienteDb, empresaId: string): Promise<ExtraLancado[]> {
  const { data, error } = await db.from('comanda_itens').select('tipo, servico_id, produto_id')
    .eq('empresa_id', empresaId).in('tipo', ['servico', 'produto'])
    .order('created_at', { ascending: false }).limit(300);
  return error ? [] : (data ?? []) as ExtraLancado[];
}

/** Chave da opção no campo "Adicionar": `servico:ID`, `produto:ID` ou `pacote:ID`. */
export const chaveItem = (tipo: 'servico' | 'produto' | 'pacote', id: string) => `${tipo}:${id}`;

/**
 * Os `max` itens mais lançados que ainda podem entrar nesta comanda (`disponiveis`), do mais usado
 * para o menos. Empate fica com o lançado mais recentemente.
 */
export function itensMaisLancados(lancados: ExtraLancado[], disponiveis: ReadonlySet<string>, max = 3): string[] {
  const vezes = new Map<string, number>();
  for (const l of lancados) {
    const id = l.tipo === 'servico' ? l.servico_id : l.tipo === 'produto' ? l.produto_id : null;
    if (!id) continue;
    const chave = chaveItem(l.tipo as 'servico' | 'produto', id);
    if (disponiveis.has(chave)) vezes.set(chave, (vezes.get(chave) ?? 0) + 1);
  }
  return [...vezes].sort((a, b) => b[1] - a[1]).slice(0, max).map(([chave]) => chave);
}
