/**
 * @file observacoes/useObservacoes.ts
 * Dados das observações de atendimento no app (migration 115), com as mesmas consultas do web
 * (`shared/observacoes-consultas.ts`). Usa o cache do app, que já é limpo ao sair da conta.
 */
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { observacoesDosServicos, type ObservacaoDoServico } from '@shared/observacoes';
import { BUCKET_FOTOS_OBS, carregarHistoricoObs, carregarModelosObs, carregarObservacoes } from '@shared/observacoes-consultas';

const TEMPO = { staleTime: 60_000, retry: 1 } as const;
const mensagem = (e: unknown) => (e ? (e instanceof Error ? e.message : 'Não foi possível carregar as observações.') : null);

/** As telas ficam montadas atrás das outras: ao voltar, o que envelheceu é buscado de novo. */
function useAtualizarAoVoltar() {
  const qc = useQueryClient();
  useFocusEffect(useCallback(() => {
    void qc.refetchQueries({ queryKey: ['obs'], type: 'active', stale: true }, { cancelRefetch: false });
  }, [qc]));
}

/** Campos configurados e serviços da empresa. `disponivel` é falso sem a 115: as telas escondem tudo. */
export function useModelosObs() {
  const empresaId = useAuthStore(s => s.empresaAtiva?.id) ?? null;
  const q = useQuery({
    queryKey: ['obs', 'modelos', empresaId], enabled: !!empresaId, ...TEMPO,
    queryFn: () => carregarModelosObs(supabase, empresaId!),
  });
  return {
    empresaId, disponivel: q.data?.disponivel === true, carregando: !!empresaId && q.isPending, erro: mensagem(q.error),
    modelos: q.data?.modelos ?? [], servicos: q.data?.servicos ?? [],
    recarregar: () => { void q.refetch(); },
  };
}

/** Observações das clientes da tela. `de` monta as de um atendimento, uma por procedimento. */
export function useObservacoes(clienteIds: (string | null | undefined)[]) {
  useAtualizarAoVoltar();
  const m = useModelosObs();
  const ids = [...new Set(clienteIds.filter((i): i is string => !!i))].sort();
  const ligada = m.disponivel && ids.length > 0;
  const q = useQuery({
    queryKey: ['obs', 'fichas', m.empresaId, ids], enabled: ligada, ...TEMPO,
    queryFn: () => carregarObservacoes(supabase, m.empresaId!, ids),
    // Ao trocar de dia ou de cliente, o que já veio continua na tela até a resposta nova.
    placeholderData: antes => antes,
  });
  const { modelos, servicos } = m;
  const fichas = q.data;
  const de = useMemo(() => (clienteId: string | null | undefined, servicoIds: string[]): ObservacaoDoServico[] =>
    observacoesDosServicos({ clienteId, servicoIds, todos: servicos, modelos, observacoes: fichas ?? [] }), [servicos, modelos, fichas]);
  return {
    ...m, fichas: fichas ?? [], de,
    carregando: m.carregando || (ligada && (q.isPending || q.isPlaceholderData)),
    erro: m.erro ?? mensagem(q.error),
    recarregar: () => { if (m.erro) m.recarregar(); else void q.refetch(); },
  };
}

/** O que mudou em uma observação. `versao` refaz a busca quando ela é salva de novo. */
export function useHistoricoObs(observacaoId: string, versao: string) {
  const q = useQuery({ queryKey: ['obs', 'historico', observacaoId, versao], ...TEMPO, queryFn: () => carregarHistoricoObs(supabase, observacaoId) });
  return { itens: q.data ?? null, erro: mensagem(q.error), recarregar: () => { void q.refetch(); } };
}

/** Depois de salvar: espera as telas abertas receberem o valor novo. */
export function useAtualizarObs() {
  const qc = useQueryClient();
  return useMemo(() => ({
    observacoes: () => qc.invalidateQueries({ queryKey: ['obs', 'fichas'] }),
    modelos: () => qc.invalidateQueries({ queryKey: ['obs', 'modelos'] }),
  }), [qc]);
}

// ── Fotos ─────────────────────────────────────────────────────

/** Endereço temporário (1 hora) de uma foto do bucket privado. */
export function useFotoObs(caminho: string | null) {
  const q = useQuery({
    queryKey: ['obs', 'foto', caminho], enabled: !!caminho, retry: 1, staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET_FOTOS_OBS).createSignedUrl(caminho!, 3600);
      if (error || !data) throw new Error('Não foi possível abrir a foto.');
      return data.signedUrl;
    },
  });
  return { url: q.data ?? null, erro: q.isError };
}

export type FotoEscolhida = { uri: string; tipo: string };

/** Abre as fotos do aparelho. A foto volta comprimida; `null` se a pessoa desistiu ou não deu acesso. */
export async function escolherFotoObs(): Promise<FotoEscolhida | null> {
  const permissao = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permissao.granted) {
    Alert.alert('Sem acesso às fotos', 'Permita o acesso às fotos nos ajustes do aparelho para anexar uma foto.');
    return null;
  }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.5 });
  const foto = r.canceled ? null : r.assets?.[0];
  return foto ? { uri: foto.uri, tipo: foto.mimeType ?? 'image/jpeg' } : null;
}

export async function enviarFotoObs(caminho: string, foto: FotoEscolhida): Promise<void> {
  const falha = new Error('Não foi possível enviar a foto. Confira a internet e tente de novo.');
  let corpo: ArrayBuffer;
  try { corpo = await (await fetch(foto.uri)).arrayBuffer(); } catch { throw falha; }
  const { error } = await supabase.storage.from(BUCKET_FOTOS_OBS).upload(caminho, corpo, { contentType: foto.tipo, upsert: false });
  if (error) throw falha;
}

/** Melhor esforço: uma foto que sobra no armazenamento não atrapalha a observação. */
export async function apagarFotosObs(caminhos: string[]): Promise<void> {
  if (caminhos.length) await supabase.storage.from(BUCKET_FOTOS_OBS).remove(caminhos).catch(() => {});
}
