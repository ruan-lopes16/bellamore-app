/**
 * @file metas-mensais.ts
 * Meta de faturamento do estúdio por mês (migration 116), igual no web e no app: cada mês pode ter a
 * própria meta; sem ela vale a geral (`empresas.meta_mensal`). Sem a 116 no banco as telas seguem só
 * com a geral (`null` = recurso indisponível).
 */
import { formatMoeda, parseMoeda } from './mascaras';

/** Meta de cada mês, como texto de campo: `{ '2027-01': '45.000,00' }`. Vazio = usa a geral. */
export type MetasDoMes = Record<string, string>;

/** O mínimo do client supabase-js usado aqui. */
export interface ClienteMetas {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(tabela: string): any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(funcao: string, args: Record<string, unknown>): any;
}

const SEM_116 = ['42P01', 'PGRST205'];

/** Todas as metas por mês da empresa, prontas para o formulário. `null` = banco sem a 116. */
export async function carregarMetasMensais(db: ClienteMetas, empresaId: string): Promise<MetasDoMes | null> {
  const { data, error } = await db.from('metas_mensais').select('mes, valor').eq('empresa_id', empresaId).order('mes');
  if (error) {
    if (SEM_116.includes(error.code)) return null;
    throw error;
  }
  return Object.fromEntries((data as { mes: string; valor: number | string }[]).map(m => [m.mes.slice(0, 7), formatMoeda(Number(m.valor))]));
}

/** Meta que vale no mês ('yyyy-MM'): a dele ou, na falta, a geral. */
export async function carregarMetaDoMes(db: ClienteMetas, empresaId: string, mes: string, geral: number | string | null | undefined): Promise<number> {
  const { data, error } = await db.from('metas_mensais').select('valor').eq('empresa_id', empresaId).eq('mes', `${mes}-01`).maybeSingle();
  if (error && !SEM_116.includes(error.code)) throw error;
  return Number(data?.valor ?? geral ?? 0);
}

/** Só os meses que mudaram, no formato da função do banco (`null` tira a meta do mês). */
export function metasAlteradas(antes: MetasDoMes | null, atual: MetasDoMes | null): Record<string, number | null> {
  if (!atual) return {};
  const mudou: Record<string, number | null> = {};
  for (const mes of new Set([...Object.keys(antes ?? {}), ...Object.keys(atual)])) {
    const valor = parseMoeda(atual[mes] ?? '');
    if (valor !== parseMoeda(antes?.[mes] ?? '')) mudou[mes] = valor > 0 ? valor : null;
  }
  return mudou;
}

/** Grava os meses alterados de uma vez (tudo ou nada). Devolve o erro do banco, se houver. */
export async function salvarMetasMensais(db: ClienteMetas, empresaId: string, metas: Record<string, number | null>): Promise<{ code?: string; message?: string } | null> {
  if (Object.keys(metas).length === 0) return null;
  const { error } = await db.rpc('salvar_metas_mensais', { p_empresa: empresaId, p_metas: metas });
  return error;
}

/** Os 12 meses do ano, com nome e meta que vale em cada um. */
export function metasDoAno(ano: number, metas: MetasDoMes, geral: string): { mes: string; nome: string; propria: string; vale: number }[] {
  return MESES.map((nome, i) => {
    const mes = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const propria = metas[mes] ?? '';
    return { mes, nome, propria, vale: parseMoeda(propria) || parseMoeda(geral) };
  });
}

/** 'dezembro', a partir de 'yyyy-MM' ou 'yyyy-MM-dd'. */
export const nomeDoMes = (data: string) => MESES[Number(data.slice(5, 7)) - 1].toLowerCase();

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
