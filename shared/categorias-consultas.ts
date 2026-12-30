/**
 * Gravações das categorias de serviço, iguais no web e no app: criar, editar, excluir e adicionar as
 * sugestões. Lançam a mensagem pronta para a tela. Em banco sem a 118, gravam sem `origem`.
 */
import { CATEGORIA_COR, CATEGORIA_ICONES, CATEGORIA_LABEL, CATEGORIA_PALETA, type CategoriaCustom, type CategoriaServico } from './categorias';
import { mensagemErroBanco } from './erros';
import type { ClienteDbServicos } from './servicos-consultas';

type ErroDb = { code?: string | null; message?: string | null } | null;
type Linha = { empresa_id: string; nome: string; cor: string; icone: string; origem?: string };

const semOrigem = (e: ErroDb) => !!e && ['PGRST204', '42703'].includes(e.code ?? '');
function erroDe(e: ErroDb, acao: string): Error {
  return new Error(e?.code === '23505' ? 'Já existe uma categoria com esse nome.' : mensagemErroBanco(e, acao));
}

async function inserir(db: ClienteDbServicos, linhas: Linha[]): Promise<CategoriaCustom[]> {
  const tentar = (l: Linha[]) => db.from('categorias_servico').insert(l).select('*') as PromiseLike<{ data: CategoriaCustom[] | null; error: ErroDb }>;
  let r = await tentar(linhas);
  if (semOrigem(r.error)) r = await tentar(linhas.map(({ empresa_id, nome, cor, icone }) => ({ empresa_id, nome, cor, icone })));
  if (r.error || !r.data?.length) throw erroDe(r.error ?? { code: '42501' }, 'criar a categoria');
  return r.data;
}

/** Cria (sem `id`) ou edita uma categoria. */
export async function salvarCategoria(
  db: ClienteDbServicos, empresaId: string, c: { id?: string; nome: string; cor: string; icone: string },
): Promise<CategoriaCustom> {
  const campos = { nome: c.nome.trim(), cor: c.cor, icone: c.icone };
  if (!c.id) return (await inserir(db, [{ empresa_id: empresaId, ...campos }]))[0];
  const { data, error } = await db.from('categorias_servico').update(campos).eq('id', c.id).eq('empresa_id', empresaId).select('*');
  if (error || !data?.length) throw erroDe(error ?? { code: '42501' }, 'salvar a categoria');
  return data[0] as CategoriaCustom;
}

/** Adiciona sugestões e, na criação do estúdio, nomes digitados pela pessoa. Tudo de uma vez. */
export function adicionarCategorias(
  db: ClienteDbServicos, empresaId: string, sugestoes: CategoriaServico[], nomes: string[] = [],
): Promise<CategoriaCustom[]> {
  return inserir(db, [
    ...sugestoes.map(k => ({ empresa_id: empresaId, nome: CATEGORIA_LABEL[k], cor: CATEGORIA_COR[k], icone: k as string, origem: k as string })),
    ...nomes.map((nome, i) => ({
      empresa_id: empresaId, nome: nome.trim(), cor: CATEGORIA_PALETA[(sugestoes.length + i) % CATEGORIA_PALETA.length].cor, icone: CATEGORIA_ICONES[i % CATEGORIA_ICONES.length] as string,
    })),
  ]);
}

/** Por que a categoria não pode ser excluída, ou `null`. O banco confere de novo (118). */
export function motivoParaNaoExcluir(servicos: number): string | null {
  if (servicos === 0) return null;
  return servicos === 1
    ? 'Esta categoria tem 1 serviço. Passe o serviço para outra categoria para poder excluir.'
    : `Esta categoria tem ${servicos} serviços. Passe os serviços para outra categoria para poder excluir.`;
}

export async function excluirCategoria(db: ClienteDbServicos, empresaId: string, id: string): Promise<void> {
  // Conferido na hora, porque a contagem da tela pode ser antiga e, sem a 118, o banco não recusa.
  const uso = await db.from('servicos').select('id', { count: 'exact', head: true }).eq('categoria_id', id).eq('empresa_id', empresaId);
  if (uso.error) throw new Error(mensagemErroBanco(uso.error, 'conferir os serviços da categoria'));
  const motivo = motivoParaNaoExcluir(uso.count ?? 0);
  if (motivo) throw new Error(motivo);
  const { data, error } = await db.from('categorias_servico').delete().eq('id', id).eq('empresa_id', empresaId).select('id');
  if (error || !data?.length) throw new Error(mensagemErroBanco(error ?? { code: '42501' }, 'excluir a categoria'));
}
