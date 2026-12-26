import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { statusEstoque, resumoProdutos, type StatusEstoque } from '@shared/estoque';
import {
  carregarProdutosEstoque, carregarMovimentosMes, carregarUnidadesVisiveis,
  movimentarEstoque, salvarUnidadesVisiveis, registrarSaida, registrarCompra,
  carregarComprasDisponiveis, carregarDinheiroEstoque, type ProdutoEstoque,
} from '@shared/estoque-consultas';
import type { MotivoSaida } from '@shared/estoque-motivos';
import type { PayloadCompra } from '@shared/estoque-compra';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';

// ── Tipos ────────────────────────────────────────────────────

export type MovimentoTipo = 'entrada' | 'saida' | 'ajuste';

export type Produto = ProdutoEstoque & { status: StatusEstoque };

// ── Hooks ────────────────────────────────────────────────────

/**
 * Estoque da empresa ativa: produtos com status, resumo, unidades visíveis e as ações de
 * movimentar e ajustar unidades. Toda consulta lança erro (nada de lista vazia silenciosa).
 */
export function useEstoque() {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const qc = useQueryClient();

  const query = useQuery<ProdutoEstoque[]>({
    queryKey: ['estoque', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 2,
    queryFn: () => carregarProdutosEstoque(supabase, empresaId!),
  });

  const unidadesQuery = useQuery({
    queryKey: ['estoque-unidades', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarUnidadesVisiveis(supabase, empresaId!),
  });

  // Compra com valor e despesa: só com a migration 112.
  const comprasQuery = useQuery({
    queryKey: ['estoque-compras-disponiveis', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 5,
    queryFn: () => carregarComprasDisponiveis(supabase, empresaId!),
  });

  const produtos: Produto[] = (query.data ?? []).map((p) => ({
    ...p, status: statusEstoque(p.estoque_atual, p.estoque_minimo),
  }));
  const criticos = produtos.filter((p) => p.status === 'critico');
  const baixos   = produtos.filter((p) => p.status === 'baixo');
  const normais  = produtos.filter((p) => p.status === 'ok');

  /** Entrada/saída manual; na saída o motivo é obrigatório e `texto` é o detalhe. Lança `Error` com mensagem em português. */
  async function movimentar(
    produto: ProdutoEstoque, tipo: 'entrada' | 'saida', quantidade: number, motivo: MotivoSaida | null, texto: string,
  ): Promise<{ novoSaldo: number }> {
    const dados = { empresaId: empresaId!, produto, quantidade };
    try {
      return tipo === 'saida'
        ? await registrarSaida(supabase, { ...dados, motivo, detalhe: texto })
        : await movimentarEstoque(supabase, { ...dados, tipo, motivo: texto });
    } finally {
      // No finally: até o erro "Sem resposta" (que pode ter gravado) recarrega as telas.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['estoque', empresaId] }),
        qc.invalidateQueries({ queryKey: ['estoque-movimentos'] }),
        qc.invalidateQueries({ queryKey: ['estoque-baixo'] }),
        qc.invalidateQueries({ queryKey: ['estoque-dinheiro'] }),
      ]);
    }
  }

  /** Compra: entrada, custo médio e despesa numa gravação só (112). Lança `Error` com a mensagem. */
  async function comprar(payload: PayloadCompra) {
    try {
      return await registrarCompra(supabase, payload);
    } finally {
      for (const chave of ['estoque', 'estoque-movimentos', 'estoque-baixo', 'estoque-dinheiro']) {
        qc.invalidateQueries({ queryKey: [chave] });
      }
      invalidarFinanceiro(qc);
    }
  }

  /** Grava as unidades visíveis da empresa. */
  async function salvarUnidades(lista: string[]): Promise<string[]> {
    const r = await salvarUnidadesVisiveis(supabase, empresaId!, lista);
    await qc.invalidateQueries({ queryKey: ['estoque-unidades', empresaId] });
    return r;
  }

  return {
    produtos,
    criticos,
    baixos,
    normais,
    totalProdutos: produtos.length,
    totalCriticos: criticos.length,
    totalAtencao:  baixos.length,
    resumo: resumoProdutos(produtos),
    isLoading: query.isLoading,
    isError: query.isError,
    erro: query.error ? (query.error instanceof Error ? query.error.message : 'Não foi possível carregar o estoque.') : null,
    refetch: query.refetch,
    unidadesVisiveis: unidadesQuery.data?.unidades ?? null,
    unidadesDisponivel: unidadesQuery.data?.disponivel ?? false,
    erroUnidades: unidadesQuery.error ? (unidadesQuery.error instanceof Error ? unidadesQuery.error.message : 'Não foi possível carregar as unidades.') : null,
    comprasDisponiveis: comprasQuery.data ?? false,
    movimentar,
    comprar,
    salvarUnidades,
  };
}

/** Números da aba Dinheiro no mês (`mesChave` = 'AAAA-MM'); a aba só monta com `financeiro.ver`. */
export function useDinheiroEstoque(mesChave: string) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  return useQuery({
    queryKey: ['estoque-dinheiro', empresaId, mesChave],
    enabled: !!empresaId,
    queryFn: () => carregarDinheiroEstoque(supabase, empresaId!, mesChave),
  });
}

/** Movimentações do mês (`mesChave` = 'AAAA-MM'); só consulta quando `ativo`. */
export function useMovimentosMes(mesChave: string, ativo: boolean) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  return useQuery({
    queryKey: ['estoque-movimentos', empresaId, mesChave],
    enabled: !!empresaId && ativo,
    queryFn: () => carregarMovimentosMes(supabase, empresaId!, mesChave),
    placeholderData: keepPreviousData,
  });
}
