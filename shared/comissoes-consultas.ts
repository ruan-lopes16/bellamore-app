/**
 * @file comissoes-consultas.ts
 * Consultas ÚNICAS de comissões (web e mobile). Lançam erro na leitura; o
 * pagamento devolve o que o banco confirmou (RLS pode aceitar 0 linhas).
 */
import { buscarTodasOuLancar, erroSemDescontoRateado, type ClienteDb } from './kpis-financeiros-consultas';
import type { Limites } from './periodos';
import type { ComissaoDetalheRow } from './comissoes';

/** Colunas de antes da migration 085 (sem comissão de serviço extra). */
export const COLUNAS_COMISSAO_DETALHE_LEGADO = `id, profissional_id, agendamento_id, valor_servico, percentual, valor_comissao, status, created_at,
  profissional:users!comissoes_profissional_id_fkey(nome),
  agendamento:agendamentos(data_hora_inicio, valor,
    servico:servicos(nome, categoria, categoria_id),
    cliente:clientes!agendamentos_cliente_id_fkey(nome))`;

/** Colunas da 085 sem `agendamento.desconto_rateado` (antes da 090). */
export const COLUNAS_COMISSAO_DETALHE_SEM_DESCONTO = `${COLUNAS_COMISSAO_DETALHE_LEGADO}, comanda_item_id,
  item:comanda_itens(descricao, comanda:comandas(fechada_at, cliente:clientes!comandas_clientes_id_fkey(nome)))`;

/**
 * Colunas atuais: + comissão de serviço extra (comanda_item_id → item → comanda → cliente) e o
 * `desconto_rateado` do atendimento (090), para mostrar o valor cobrado ao lado da comissão.
 */
export const COLUNAS_COMISSAO_DETALHE = COLUNAS_COMISSAO_DETALHE_SEM_DESCONTO
  .replace('agendamento:agendamentos(data_hora_inicio, valor,', 'agendamento:agendamentos(data_hora_inicio, valor, desconto_rateado,');

/** 110: + a descrição da comissão de ajuste de comanda reaberta. */
export const COLUNAS_COMISSAO_DETALHE_110 = `${COLUNAS_COMISSAO_DETALHE}, ajuste_descricao`;

/** Comissões geradas no período (created_at), mais recentes primeiro. `profissionalId` = tela da profissional. */
export async function carregarComissoesDoPeriodo(
  db: ClienteDb, empresaId: string, l: Limites, opcoes: { profissionalId?: string } = {},
): Promise<ComissaoDetalheRow[]> {
  const buscar = (colunas: string) => buscarTodasOuLancar<ComissaoDetalheRow>((de, ate) => {
    let q = db.from('comissoes').select(colunas)
      .eq('empresa_id', empresaId)
      .gte('created_at', l.startIso).lte('created_at', l.endIso);
    if (opcoes.profissionalId) q = q.eq('profissional_id', opcoes.profissionalId);
    return q.order('created_at', { ascending: false }).order('id').range(de, ate);
  });
  // Banco sem a migration 085: coluna/relação de comanda_item_id não existe.
  const sem085 = (e: unknown) => e instanceof Error && /comanda_item/.test(e.message);
  // Banco sem a 110 (sem ajuste_descricao) tenta as colunas da 090; sem a 090 ou a 085, as anteriores.
  const sem110 = (e: unknown) => e instanceof Error && /ajuste_descricao/.test(e.message);
  try {
    return await buscar(COLUNAS_COMISSAO_DETALHE_110);
  } catch (e) {
    if (sem085(e)) return buscar(COLUNAS_COMISSAO_DETALHE_LEGADO);
    if (!sem110(e) && !erroSemDescontoRateado(e)) throw e;
    if (sem110(e)) {
      try {
        return await buscar(COLUNAS_COMISSAO_DETALHE);
      } catch (e2) {
        if (sem085(e2)) return buscar(COLUNAS_COMISSAO_DETALHE_LEGADO);
        if (!erroSemDescontoRateado(e2)) throw e2;
      }
    }
  }
  // Sem a 090 (sem desconto_rateado): valor do atendimento sem desconto.
  try {
    return await buscar(COLUNAS_COMISSAO_DETALHE_SEM_DESCONTO);
  } catch (e) {
    if (sem085(e)) return buscar(COLUNAS_COMISSAO_DETALHE_LEGADO);
    throw e;
  }
}

export type ResultadoPagamento = { confirmados: string[]; naoConfirmados: string[]; erro: string | null };

const LOTE_PAGAMENTO = 150;

/**
 * Marca como pagas as comissões `ids` (as pendentes do período exibido).
 * Só toca pendentes da empresa e confere as linhas devolvidas. Para no
 * primeiro erro; o que não foi confirmado volta em `naoConfirmados`.
 */
export async function pagarComissoes(db: ClienteDb, empresaId: string, ids: string[]): Promise<ResultadoPagamento> {
  const unicos = [...new Set(ids)];
  const confirmados: string[] = [];
  let erro: string | null = null;
  for (let i = 0; i < unicos.length && !erro; i += LOTE_PAGAMENTO) {
    const lote = unicos.slice(i, i + LOTE_PAGAMENTO);
    try {
      const { data, error } = await db.from('comissoes')
        .update({ status: 'pago' })
        .in('id', lote)
        .eq('empresa_id', empresaId)
        .eq('status', 'pendente')
        .select('id');
      if (error) { erro = error.message; break; }
      for (const r of (data ?? []) as { id: string }[]) confirmados.push(r.id);
    } catch (e) {
      erro = (e as Error).message || 'erro desconhecido';
    }
  }
  const ok = new Set(confirmados);
  return { confirmados, naoConfirmados: unicos.filter(id => !ok.has(id)), erro };
}
