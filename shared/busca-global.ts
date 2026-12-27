import { casaBusca } from './busca';
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';

export type ClienteBusca = { id: string; nome: string; telefone: string | null; email: string | null };
export type ServicoBusca = { id: string; nome: string };
export type CatalogoBusca = { clientes: ClienteBusca[]; servicos: ServicoBusca[] };

/**
 * Consulta sob demanda. Usa o cliente autenticado da tela e o recorte da empresa ativa.
 * Mantém os filtros da RLS, a ordem estável de paginação e só as colunas pesquisáveis.
 */
export async function carregarBuscaGlobal(
  db: ClienteDb, empresaId: string, incluirClientes = true,
): Promise<CatalogoBusca> {
  if (!empresaId) throw new Error('Selecione um estúdio.');
  const consultar = <T>(tabela: 'clientes' | 'servicos', campos: string) =>
    buscarTodasOuLancar<T>((de, ate) => db.from(tabela).select(campos)
      .eq('empresa_id', empresaId).eq('ativo', true)
      .order('nome').order('id').range(de, ate));
  const [clientes, servicos] = await Promise.all([
    incluirClientes ? consultar<ClienteBusca>('clientes', 'id, nome, telefone, email') : [],
    consultar<ServicoBusca>('servicos', 'id, nome'),
  ]);
  return { clientes, servicos };
}

/** Compara telefone com ou sem máscara e usa a regra de acentos comum às telas. */
export function buscarNoCatalogo(catalogo: CatalogoBusca, termo: string): CatalogoBusca {
  const texto = termo.trim();
  if (!texto) return { clientes: [], servicos: [] };
  const numero = /^[+\d().\s-]+$/.test(texto) ? texto.replace(/\D/g, '') : '';
  return {
    clientes: catalogo.clientes.filter(c => casaBusca(texto, c.nome, c.email) ||
      (numero && c.telefone?.replace(/\D/g, '').includes(numero))).slice(0, 7),
    servicos: catalogo.servicos.filter(s => casaBusca(texto, s.nome)).slice(0, 6),
  };
}
