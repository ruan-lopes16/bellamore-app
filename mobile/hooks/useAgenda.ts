import { mensagemErroBanco } from '@shared/erros';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import type { Agendamento } from '@/types';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import { montarInsertBloqueio, type MontarInsertBloqueioInput, MSG_BLOQUEIO_NAO_EDITADO, type BloqueioUpdate } from '@shared/bloqueios';
import { chaveDiaBRT, limitesDias, limitesMes } from '@shared/periodos';
import { buscarTodasPaginas } from '@shared/paginacao';
import { TODAS, type FiltroProfissional } from '@shared/agenda-grade';
import { carregarContinuacoesDaVespera } from '@shared/agenda-consultas';

// ── Tipos ────────────────────────────────────────────────────

export type CategoriaServico =
  | 'cilios'
  | 'sobrancelhas'
  | 'depilacao'
  | 'unhas'
  | 'pele'
  | 'dermaplaning'
  | 'maquiagem'
  | 'outros';

/** A grade recebe somente os campos selecionados de cada relação. */
export interface AgendamentoCompleto extends Omit<Agendamento, 'cliente' | 'profissional' | 'servico'> {
  cliente:      { id: string; nome: string; telefone?: string; foto_url?: string };
  profissional: { id: string; nome: string; foto_url?: string };
  servico:      { id: string; nome: string; duracao_minutos: number; categoria?: string; categoria_id?: string | null };
  /** Serviços do agendamento multi-serviço (criado no web); vazio para agendamento de 1 serviço. */
  agendamento_servicos?: { ordem: number; servico: { id: string; nome: string } | null }[];
  categoria:    CategoriaServico;
  /** Aparência resolvida da categoria (built-in ou personalizada). */
  categoriaResolvida?: { label: string; cor: string; bg: string; iconeCustom?: string; iconeBuiltin?: CategoriaServico };
}

export interface ProfissionalAgenda {
  id: string;
  nome: string;
  foto_url?: string;
}

/**
 * Bloqueio de agenda como consumido pelas telas mobile de `(empresa)`.
 * Contrato compartilhado — as telas de bloqueio (lista do dia, pendentes
 * e modal de pedido) importam este tipo daqui.
 */
export interface BloqueioAgenda {
  id: string;
  profissional_id: string | null;
  titulo: string;
  motivo: string | null;
  escopo: 'profissional' | 'geral';
  situacao: 'aprovado' | 'pendente';
  criado_por: string | null;
  data_inicio: string;
  data_fim: string;
}

// ── Mapeamento de categoria ──────────────────────────────────

export function resolverCategoria(categoria?: string): CategoriaServico {
  if (!categoria) return 'outros';
  const c = categoria.toLowerCase();
  if (c.includes('cílio') || c.includes('cilio') || c.includes('lash')) return 'cilios';
  if (c.includes('sobrancelha') || c.includes('henna') || c.includes('brow')) return 'sobrancelhas';
  if (c.includes('depila') || c.includes('cava') || c.includes('axila') || c.includes('buço')) return 'depilacao';
  if (c.includes('unha') || c.includes('manicure') || c.includes('pedicure') || c.includes('gel')) return 'unhas';
  if (c.includes('dermaplaning') || c.includes('derma')) return 'dermaplaning';
  if (c.includes('pele') || c.includes('facial') || c.includes('estética') || c.includes('limpeza')) return 'pele';
  if (c.includes('maquiagem') || c.includes('make')) return 'maquiagem';
  return 'outros';
}

// ── Config visual por categoria ──────────────────────────────

export const CATEGORIA_CONFIG: Record<CategoriaServico, {
  label: string; bg: string; border: string; accent: string; icon: string;
}> = {
  cilios:       { label: 'Cílios',        bg: '#EEF2FF', border: '#4F46E5', accent: '#4F46E5', icon: 'eye-outline' },
  sobrancelhas: { label: 'Sobrancelhas',  bg: '#F3EFFE', border: '#7C3AED', accent: '#7C3AED', icon: 'eye-plus-outline' },
  depilacao:    { label: 'Depilação',     bg: '#FDF0F5', border: '#D4608A', accent: '#D4608A', icon: 'water-outline' },
  unhas:        { label: 'Unhas',         bg: '#FEF3E2', border: '#B45309', accent: '#B45309', icon: 'hand-back-right-outline' },
  pele:         { label: 'Pele / Facial', bg: '#EAFAF5', border: '#0D7E5F', accent: '#0D7E5F', icon: 'face-woman-shimmer-outline' },
  dermaplaning: { label: 'Dermaplaning',  bg: '#ECFEFF', border: '#0891B2', accent: '#0891B2', icon: 'flash-outline' },
  maquiagem:    { label: 'Maquiagem',     bg: '#FDF4FF', border: '#C026D3', accent: '#C026D3', icon: 'brush-outline' },
  outros:       { label: 'Sem categoria',        bg: '#F9FAFB', border: '#6B7280', accent: '#6B7280', icon: 'scissors-cutting' },
};

// ── Hook: agendamentos do dia ────────────────────────────────

/**
 * Agendamentos do dia `dia` ("AAAA-MM-DD", limites em Brasília). `profissional` é o id da
 * profissional escolhida ou `TODAS` (sem filtro). Sem profissional definida, não consulta.
 */
export function useAgendamentoDia(dia: string, profissional: FiltroProfissional) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['agenda-dia', empresaId, dia, profissional],
    enabled: !!empresaId && !!profissional,
    staleTime: 1000 * 30, // 30s — agenda muda com frequência
    queryFn: async () => {
      const lim = limitesDias(dia, dia);
      let query = supabase
        .from('agendamentos')
        .select(`
          *,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
          profissional:users!agendamentos_profissional_id_fkey(id, nome, foto_url),
          servico:servicos(id, nome, duracao_minutos, categoria, categoria_id),
          agendamento_servicos(ordem, servico:servicos(id, nome))
        `)
        .eq('empresa_id', empresaId!)
        .gte('data_hora_inicio', lim.startIso)
        .lte('data_hora_inicio', lim.endIso)
        .neq('status', 'cancelado');

      if (profissional !== TODAS) {
        query = query.eq('profissional_id', profissional);
      }

      const [{ data, error }, { data: cats }] = await Promise.all([
        query.order('data_hora_inicio', { ascending: true }),
        supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId!).order('nome'),
      ]);
      if (error) throw error;
      const customs = (cats ?? []) as CategoriaCustom[];

      return (data ?? []).map((ag: any) => {
        const r = resolverCategoriaServico(ag.servico?.categoria, ag.servico?.categoria_id, customs);
        return {
          ...ag,
          categoria: resolverCategoria(ag.servico?.categoria),
          categoriaResolvida: { label: r.label, cor: r.cor, bg: r.bg, iconeCustom: r.iconeCustom, iconeBuiltin: r.iconeBuiltin },
        };
      }) as AgendamentoCompleto[];
    },
  });
}

/**
 * Atendimentos que começaram na véspera e terminam depois das 00:00 de `dia` (ex.: 23:00–01:30).
 * Servem SÓ para `continuacoesPorHora` e para esticar a janela: nunca entram no resumo, nas
 * contagens nem nos KPIs. Erro aqui não derruba a agenda (a tela usa a lista vazia).
 */
export function useContinuacoesVespera(dia: string, profissional: FiltroProfissional) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['agenda-dia', 'vespera', empresaId, dia, profissional],
    enabled: !!empresaId && !!profissional,
    staleTime: 1000 * 30,
    queryFn: () => carregarContinuacoesDaVespera<AgendamentoCompleto>(supabase, {
      empresaId: empresaId!,
      dia,
      profissionalId: profissional === TODAS ? null : profissional,
      select: `
        *,
        cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
        profissional:users!agendamentos_profissional_id_fkey(id, nome, foto_url),
        servico:servicos(id, nome, duracao_minutos, categoria, categoria_id),
        agendamento_servicos(ordem, servico:servicos(id, nome))
      `,
    }),
  });
}

// Resumo do dia: `resumoDoDia` de @shared/agenda (os mesmos 4 números do web).

// ── Hook: profissionais da empresa ───────────────────────────

export function useProfissionais() {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['profissionais', empresaId],
    enabled: !!empresaId,
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('empresa_membros')
        .select('user:users(id, nome, foto_url)')
        .eq('empresa_id', empresaId!)
        .in('role', ['owner', 'gestor', 'profissional'])
        .eq('ativo', true);

      if (error) throw error;
      // Todos os membros ativos que atendem (dona, gestora e profissional), igual ao web.
      return (data ?? [])
        .map((m: any) => m.user as ProfissionalAgenda | null)
        .filter((u): u is ProfissionalAgenda => !!u?.id && !!u?.nome);
    },
  });
}

// ── Hook: atendimentos por dia do mês (visão Mês e pontinhos da semana) ──

/**
 * Contagem de atendimentos (sem cancelados) por dia do mês `mes` ("AAAA-MM"), em Brasília.
 * Uma consulta paginada (o PostgREST corta em 1000 linhas sem avisar), com erro conferido.
 */
export function useDiasComAgendamento(mes: string, profissional: FiltroProfissional) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;

  return useQuery({
    queryKey: ['dias-agendados', empresaId, mes, profissional],
    enabled: !!empresaId && !!profissional,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const l = limitesMes(mes);
      const linhas = await buscarTodasPaginas<{ data_hora_inicio: string }>(async (from, to) => {
        let q = supabase.from('agendamentos')
          .select('id, data_hora_inicio')
          .eq('empresa_id', empresaId!)
          .neq('status', 'cancelado')
          .gte('data_hora_inicio', l.startIso)
          .lte('data_hora_inicio', l.endIso);
        if (profissional !== TODAS) q = q.eq('profissional_id', profissional);
        const { data, error } = await q.order('id').range(from, to);
        if (error) throw error;
        return { data, error: null };
      });
      const contagem = new Map<string, number>();
      for (const a of linhas) {
        const d = chaveDiaBRT(a.data_hora_inicio);
        contagem.set(d, (contagem.get(d) ?? 0) + 1);
      }
      return contagem;
    },
  });
}

// ── Bloqueios de agenda ──────────────────────────────────────

/** Colunas de `agenda_bloqueios` que as telas mobile precisam. */
const BLOQUEIO_COLS =
  'id, profissional_id, titulo, motivo, escopo, situacao, criado_por, data_inicio, data_fim';

/**
 * Bloqueios que tocam o dia `dia` ("AAAA-MM-DD", em Brasília), em qualquer situação, para a
 * timeline desenhar as faixas bloqueadas. Com uma profissional escolhida, só os dela e os de
 * escopo geral (o bloqueio de outra profissional não esconde o horário vazio); em `TODAS`, todos
 * (cada coluna filtra os seus com `bloqueiosDaProfissional`).
 */
export function useBloqueiosDia(dia: string, profissional: FiltroProfissional) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  return useQuery({
    queryKey: ['bloqueios-dia', empresaId, dia, profissional],
    enabled: !!empresaId && !!profissional,
    staleTime: 1000 * 30,
    queryFn: async (): Promise<BloqueioAgenda[]> => {
      const lim = limitesDias(dia, dia);
      let q = supabase
        .from('agenda_bloqueios')
        .select(BLOQUEIO_COLS)
        .eq('empresa_id', empresaId)
        .lte('data_inicio', lim.endIso)
        .gte('data_fim', lim.startIso);
      if (profissional !== TODAS) q = q.or(`profissional_id.eq.${profissional},escopo.eq.geral`);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as BloqueioAgenda[];
    },
  });
}

/**
 * Bloqueios pendentes de aprovação da empresa ativa, com o nome de quem
 * pediu. Só roda para dona/gestora — quem aprova ou recusa. O nome do
 * autor vem do join de FK; se o PostgREST recusar o alias, cai em
 * "Profissional".
 */
export function useBloqueiosPendentes() {
  const { empresaAtiva } = useAuthStore();
  const { pode } = usePermissoes();
  const empresaId = empresaAtiva?.id;
  const ehGestao = pode('agenda.aprovar_bloqueios');
  return useQuery({
    queryKey: ['bloqueios-pendentes', empresaId],
    enabled: !!empresaId && ehGestao,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .select(`${BLOQUEIO_COLS}, autor:users!agenda_bloqueios_criado_por_fkey(nome)`)
        .eq('empresa_id', empresaId)
        .eq('situacao', 'pendente')
        .order('data_inicio');
      if (error) throw error;
      return ((data ?? []) as any[]).map((b) => ({
        ...(b as BloqueioAgenda),
        autorNome: b.autor?.nome ?? 'Profissional',
      }));
    },
  });
}

/**
 * Cria um bloqueio já coerente com o papel de quem pede (via
 * `montarInsertBloqueio` do shared): dona/gestora nasce aprovado,
 * profissional nasce pendente e sempre no próprio escopo. Lança em erro
 * ou quando o insert não devolve linha (RLS barrou) para a tela avisar.
 */
export function useCriarBloqueio() {
  const { empresaAtiva, user } = useAuthStore();
  const { pode } = usePermissoes();
  const qc = useQueryClient();
  const podeAprovarBloqueios = pode('agenda.aprovar_bloqueios');
  return useMutation({
    mutationFn: async (
      input: Omit<MontarInsertBloqueioInput, 'podeAprovarBloqueios' | 'meuUserId' | 'empresaId'>,
    ) => {
      const insert = montarInsertBloqueio({
        ...input,
        podeAprovarBloqueios,
        meuUserId: user!.id,
        empresaId: empresaAtiva!.id,
      });
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .insert(insert)
        .select('id, situacao')
        .single();
      if (error) throw error;
      if (!data) throw new Error('Não foi possível criar o bloqueio.');
      return data as { id: string; situacao: 'aprovado' | 'pendente' };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bloqueios-dia'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-pendentes'] });
    },
  });
}

/**
 * Edita um bloqueio: quem aprova, qualquer um; a profissional, só o próprio pedido pendente
 * (policies 083 e 111). A situação não muda. Zero linhas = a RLS barrou, ou o pedido foi aprovado
 * ou removido enquanto a tela estava aberta.
 */
export function useEditarBloqueio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dados }: { id: string; dados: BloqueioUpdate }) => {
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .update(dados)
        .eq('id', id)
        .select('id');
      if (error) throw new Error(mensagemErroBanco(error, 'salvar o bloqueio'));
      if (!data || data.length === 0) throw new Error(MSG_BLOQUEIO_NAO_EDITADO);
      return id;
    },
    // Também no erro: o pedido pode ter mudado no servidor.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['bloqueios-dia'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-pendentes'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-prof-dia'] });
    },
  });
}

/**
 * Aprova um bloqueio pendente (dona/gestora). O `.select('id')` depois do
 * `.update()` confirma que a linha existia e a RLS deixou passar — zero
 * linhas vira erro de permissão em vez de sucesso silencioso.
 */
export function useAprovarBloqueio() {
  const { user } = useAuthStore();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .update({
          situacao: 'aprovado',
          revisado_por: user!.id,
          revisado_em: new Date().toISOString(),
        })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('Sem permissão para aprovar.');
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bloqueios-dia'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-pendentes'] });
    },
  });
}

/**
 * Recusa um bloqueio pendente removendo a linha (dona/gestora). Mesmo
 * padrão do aprovar: `.select('id')` depois do `.delete()`, zero linhas
 * vira erro de permissão.
 */
export function useRecusarBloqueio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('Sem permissão para recusar.');
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bloqueios-dia'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-pendentes'] });
    },
  });
}

/**
 * Remove um bloqueio de agenda (dona/gestora: qualquer um;
 * profissional: só o próprio pendente — a policy "bloqueios: excluir"
 * da migration 068 já decide). O `.select('id')` depois do `.delete()`
 * confirma que a linha existia e a RLS deixou passar: zero linhas vira
 * erro de permissão em vez de sucesso silencioso. Invalida as três
 * query keys de bloqueio usadas nas telas (empresa, pendentes, e a da
 * agenda da profissional).
 */
export function useRemoverBloqueio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('agenda_bloqueios')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('Sem permissão para remover este bloqueio.');
      return id;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bloqueios-dia'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-pendentes'] });
      qc.invalidateQueries({ queryKey: ['bloqueios-prof-dia'] });
    },
  });
}
