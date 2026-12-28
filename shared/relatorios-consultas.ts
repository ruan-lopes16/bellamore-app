/**
 * @file relatorios-consultas.ts
 * Consultas ÚNICAS das abas sob demanda dos Relatórios (Estoque, Avaliações, Equipe, horários).
 * Paginadas e lançam erro.
 */
import { buscarTodasOuLancar, type ClienteDb } from './kpis-financeiros-consultas';
import type { Limites } from './periodos';
import type { AvaliacaoRow, HorarioRow, MovEstoqueRow, VendaComItensRow } from './relatorios';

/**
 * Insumos consumidos: só saídas de produtos do tipo `material`. Produto de venda (ex.: bebida
 * vendida na comanda ou no PDV) também baixa estoque, mas é venda, não consumo de insumo.
 */
export async function carregarSaidasEstoque(db: ClienteDb, empresaId: string, l: Limites): Promise<MovEstoqueRow[]> {
  return buscarTodasOuLancar<MovEstoqueRow>((de, ate) => db.from('estoque_movimentos')
    .select('produto_id, quantidade, produto:produtos!inner(nome, preco_custo, tipo)')
    .eq('empresa_id', empresaId).eq('tipo', 'saida').eq('produto.tipo', 'material')
    .gte('created_at', l.startIso).lte('created_at', l.endIso)
    .order('created_at').order('id')
    .range(de, ate));
}

/**
 * avaliacoes.profissional_id aponta para empresa_membros (que NÃO tem nome):
 * o nome vem de empresa_membros → users. O embed antigo `empresa_membros(nome)`
 * fazia a aba Avaliações do web falhar sempre.
 */
export const COLUNAS_AVALIACAO = `nota, comentario, created_at, profissional_id,
  profissional:empresa_membros!avaliacoes_profissional_id_fkey(user:users!empresa_membros_user_id_fkey(nome)),
  cliente:clientes!avaliacoes_cliente_id_fkey(nome)`;

export async function carregarAvaliacoes(db: ClienteDb, empresaId: string, l: Limites): Promise<AvaliacaoRow[]> {
  return buscarTodasOuLancar<AvaliacaoRow>((de, ate) => db.from('avaliacoes')
    .select(COLUNAS_AVALIACAO)
    .eq('empresa_id', empresaId)
    .gte('created_at', l.startIso).lte('created_at', l.endIso)
    .order('created_at', { ascending: false }).order('id')
    .range(de, ate));
}

/** Horários do período (sem cancelados): mapa "Quando o estúdio enche" e horas por profissional. */
export async function carregarHorariosPeriodo(db: ClienteDb, empresaId: string, l: Limites): Promise<HorarioRow[]> {
  return buscarTodasOuLancar<HorarioRow>((de, ate) => db.from('agendamentos')
    .select('profissional_id, status, data_hora_inicio, data_hora_fim')
    .eq('empresa_id', empresaId).neq('status', 'cancelado')
    .gte('data_hora_inicio', l.startIso).lte('data_hora_inicio', l.endIso)
    .order('data_hora_inicio').order('id')
    .range(de, ate));
}

/** Vendas de produtos do período, avulsas e da comanda. `!inner`: venda sem item (pacote) fica de fora. */
export async function carregarProdutosVendidos(db: ClienteDb, empresaId: string, l: Limites): Promise<VendaComItensRow[]> {
  return buscarTodasOuLancar<VendaComItensRow>((de, ate) => db.from('vendas')
    .select('desconto, itens:venda_itens!inner(produto_id, quantidade, preco_unitario, produto:produtos(nome))')
    .eq('empresa_id', empresaId)
    .gte('created_at', l.startIso).lte('created_at', l.endIso)
    .order('created_at').order('id')
    .range(de, ate));
}
