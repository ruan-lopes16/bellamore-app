import { cache } from 'react';
import type { AppContext } from './server-context';

export type PerfilAtual = { nome: string; foto_url: string | null };

/** Uma leitura por renderização do servidor, compartilhada pela barra e pelo painel. */
export const obterPerfil = cache(async (supabase: AppContext['supabase'], userId: string): Promise<PerfilAtual> => {
  try {
    const { data } = await supabase.from('users').select('nome, foto_url').eq('id', userId).maybeSingle();
    return { nome: data?.nome?.trim() || '', foto_url: data?.foto_url ?? null };
  } catch {
    // A identificação visual é opcional. A sessão e as permissões vêm do contexto autenticado.
    return { nome: '', foto_url: null };
  }
});
