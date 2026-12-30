import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import type { Servico } from '@/types';

// ── Serviços ativos da empresa ───────────────────────────────

export interface ServicoCliente extends Servico {
  categoriaCor: string;
}

export function useServicosEmpresa() {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['servicos-empresa', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('servicos')
        .select('*, categoria_empresa:categorias_servico(*)')
        .eq('empresa_id', empresaId!)
        .eq('ativo', true)
        .order('categoria')
        .order('nome');

      if (error) throw error;

      return (data ?? []).map(({ categoria_empresa: c, ...s }) => ({
        ...s,
        categoriaCor: resolverCategoriaServico(s.categoria, s.categoria_id, c ? [c as CategoriaCustom] : []).cor,
      })) as ServicoCliente[];
    },
  });
}
