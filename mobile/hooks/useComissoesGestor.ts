/**
 * @file useComissoesGestor.ts
 * Comissões da equipe no app — mesma fonte, períodos e regras do web
 * (ComissoesGestorView): @shared/comissoes + @shared/comissoes-consultas.
 * "Pagar" = só as pendentes do período exibido; o que ficou de antes dele é pago à parte.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { hojeBRT, limitesPeriodoComissao, type PeriodoComissao } from '@shared/periodos';
import {
  normalizarComissoes, comissoesPorProfissional, pendentesAnteriores, resumoComissoes, MENSAGEM_PAGAMENTO_PARCIAL,
  type ComissoesDaProfissional,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { carregarComissoesPendentes } from '@shared/kpis-financeiros-consultas';

/** Quem não tem comissão no período, mas ficou com pendência de antes dele. */
const semPeriodo = (profissionalId: string, nome: string): ComissoesDaProfissional => ({
  profissionalId, nome, itens: [], bruto: 0, servicos: 0, total: 0, pendente: 0, pago: 0, atendimentos: 0, percentual: null, idsPendentes: [],
});

export function useComissoesGestor(periodo: PeriodoComissao, deslocamento: number, habilitado = true) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const qc = useQueryClient();
  const limites = limitesPeriodoComissao(periodo, hojeBRT(), deslocamento);

  const query = useQuery({
    queryKey: ['comissoes-gestor', empresaId, limites.startIso, limites.endIso],
    enabled: !!empresaId && habilitado,
    staleTime: 1000 * 60 * 2,
    queryFn: async () => {
      const [rows, abertas] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId!, limites),
        carregarComissoesPendentes(supabase, empresaId!),
      ]);
      return { itens: normalizarComissoes(rows), anteriores: pendentesAnteriores(abertas, limites) };
    },
  });

  // Só o nome de quem não aparece no período: se falhar, a tela segue com "Profissional".
  const equipe = useQuery({
    queryKey: ['comissoes-equipe', empresaId],
    enabled: !!empresaId && habilitado,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase.from('empresa_membros').select('user_id, user:users(nome)').eq('empresa_id', empresaId!);
      if (error) throw error;
      const linhas = (data ?? []) as unknown as { user_id: string; user: { nome: string | null } | null }[];
      return Object.fromEntries(linhas.map(m => [m.user_id, m.user?.nome ?? '']));
    },
  });

  const pagar = useMutation({
    mutationFn: async (ids: string[]) => {
      const r = await pagarComissoes(supabase, empresaId!, ids);
      if (r.naoConfirmados.length > 0) throw new Error(r.erro ?? MENSAGEM_PAGAMENTO_PARCIAL);
      return r.confirmados.length;
    },
    onSettled: () => invalidarFinanceiro(qc),   // lucro, pendentes e badge mudam em todas as telas
  });

  const itens = query.data?.itens ?? [];
  const anteriores = query.data?.anteriores ?? {};
  const doPeriodo = comissoesPorProfissional(itens);
  const soAntes = Object.entries(anteriores)
    .filter(([id, p]) => p.valor !== 0 && !doPeriodo.some(x => x.profissionalId === id))
    .map(([id]) => semPeriodo(id, equipe.data?.[id] || 'Profissional'))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    limites,
    itens,
    profissionais: [...doPeriodo, ...soAntes],
    /** Pendente de antes do período mostrado, por profissional. */
    anteriores,
    resumo: resumoComissoes(itens),
    pronto: query.isSuccess,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    erro: query.error as Error | null,
    refetch: () => Promise.all([query.refetch(), equipe.refetch()]),
    pagar: (ids: string[]) => pagar.mutateAsync(ids),
  };
}
