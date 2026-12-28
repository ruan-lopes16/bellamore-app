'use client';

/**
 * @file observacoes/useObservacoes.ts
 * Dados das observações de atendimento no web (migration 115): campos configurados, observações das
 * clientes, histórico e fotos. O cache é próprio destas telas, então qualquer tela pode usar sem
 * depender do provider, e salvar em uma atualiza as outras na hora.
 */
import { useMemo } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { useEmpresaAtivaOuNada } from '@/components/EmpresaAtivaProvider';
import { observacoesDosServicos, type ObservacaoDoServico } from '@shared/observacoes';
import {
  BUCKET_FOTOS_OBS, LADO_MAXIMO_FOTO, carregarHistoricoObs, carregarModelosObs, carregarObservacoes,
} from '@shared/observacoes-consultas';

const novoCache = () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });
const cache = novoCache();
/** No servidor cada desenho usa um cache vazio: nada fica guardado entre pessoas. */
const cacheDaTela = () => (typeof window === 'undefined' ? novoCache() : cache);

let ouvindoSaida = false;
/** Cliente criado só na hora da busca. Quem entrar depois neste navegador não reaproveita o que a pessoa anterior carregou. */
function banco() {
  const db = createClient();
  if (!ouvindoSaida) {
    ouvindoSaida = true;
    db.auth.onAuthStateChange((evento: string) => { if (evento === 'SIGNED_OUT') cache.clear(); });
  }
  return db;
}

const mensagem = (e: unknown) => (e ? (e instanceof Error ? e.message : 'Não foi possível carregar as observações.') : null);

/** Campos configurados e serviços da empresa. `disponivel` é falso sem a 115: as telas escondem tudo. */
export function useModelosObs() {
  const empresaId = useEmpresaAtivaOuNada()?.empresaId ?? null;
  const q = useQuery({
    queryKey: ['obs', 'modelos', empresaId], enabled: !!empresaId,
    queryFn: () => carregarModelosObs(banco(), empresaId!),
  }, cacheDaTela());
  return {
    empresaId, disponivel: q.data?.disponivel === true, carregando: !!empresaId && q.isPending, erro: mensagem(q.error),
    modelos: q.data?.modelos ?? [], servicos: q.data?.servicos ?? [],
    recarregar: () => { void q.refetch(); },
  };
}

/** Observações das clientes da tela. `de` monta as de um atendimento, uma por procedimento. */
export function useObservacoes(clienteIds: (string | null | undefined)[]) {
  const m = useModelosObs();
  const ids = [...new Set(clienteIds.filter((i): i is string => !!i))].sort();
  const ligada = m.disponivel && ids.length > 0;
  const q = useQuery({
    queryKey: ['obs', 'fichas', m.empresaId, ids], enabled: ligada,
    queryFn: () => carregarObservacoes(banco(), m.empresaId!, ids),
    // Ao trocar de dia ou de cliente, o que já veio continua na tela até a resposta nova.
    placeholderData: antes => antes,
  }, cacheDaTela());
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
  const q = useQuery({
    queryKey: ['obs', 'historico', observacaoId, versao],
    queryFn: () => carregarHistoricoObs(banco(), observacaoId),
  }, cacheDaTela());
  return { itens: q.data ?? null, erro: mensagem(q.error), recarregar: () => { void q.refetch(); } };
}

/** Depois de salvar: espera as telas abertas receberem o valor novo. */
export const atualizarObservacoes = () => cache.invalidateQueries({ queryKey: ['obs', 'fichas'] });
export const atualizarModelos = () => cache.invalidateQueries({ queryKey: ['obs', 'modelos'] });

// ── Fotos ─────────────────────────────────────────────────────

/** Endereço temporário (1 hora) de uma foto do bucket privado. */
export function useFotoObs(caminho: string | null) {
  const q = useQuery({
    queryKey: ['obs', 'foto', caminho], enabled: !!caminho, staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await banco().storage.from(BUCKET_FOTOS_OBS).createSignedUrl(caminho!, 3600);
      if (error || !data) throw new Error('Não foi possível abrir a foto.');
      return data.signedUrl;
    },
  }, cacheDaTela());
  return { url: q.data ?? null, erro: q.isError };
}

/** Reduz a foto no próprio navegador antes de enviar. Lança mensagem para a tela. */
export async function reduzirFoto(arquivo: File): Promise<Blob> {
  const falha = new Error('Não foi possível abrir esta foto. Tente outra em JPG ou PNG.');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { throw falha; }
  const escala = Math.min(1, LADO_MAXIMO_FOTO / Math.max(bitmap.width, bitmap.height));
  const tela = document.createElement('canvas');
  tela.width = Math.max(1, Math.round(bitmap.width * escala));
  tela.height = Math.max(1, Math.round(bitmap.height * escala));
  tela.getContext('2d')?.drawImage(bitmap, 0, 0, tela.width, tela.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(ok => tela.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw falha;
  return blob;
}

export async function enviarFotoObs(caminho: string, foto: Blob): Promise<void> {
  const { error } = await banco().storage.from(BUCKET_FOTOS_OBS).upload(caminho, foto, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error('Não foi possível enviar a foto. Confira a internet e tente de novo.');
}

/** Melhor esforço: uma foto que sobra no armazenamento não atrapalha a observação. */
export async function apagarFotosObs(caminhos: string[]): Promise<void> {
  if (caminhos.length) await banco().storage.from(BUCKET_FOTOS_OBS).remove(caminhos).catch(() => {});
}
