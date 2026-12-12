/**
 * @file saldo-cliente-consultas.ts
 * Leituras e gravações do saldo da cliente (web e app). Lança o erro do banco.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';
import type { ClienteDbRpc } from './comanda-gravacao';
import { validadePadrao } from './saldo-cliente';
import type { CreditoCliente, CreditoSaldoInsert, AjusteSaldoInsert, MovimentoSaldo } from './saldo-cliente';

type Db = ClienteDb & ClienteDbRpc;

const num = (v: unknown) => Number(v ?? 0);

export async function carregarSaldoDisponivel(db: Db, clienteId: string): Promise<number> {
  const { data, error } = await db.rpc('saldo_disponivel_cliente', { p_cliente: clienteId });
  if (error) throw error;
  return num(data);
}

export async function carregarCreditosCliente(db: Db, clienteId: string): Promise<CreditoCliente[]> {
  const { data, error } = await db.rpc('saldo_creditos_cliente', { p_cliente: clienteId });
  if (error) throw error;
  return (data ?? []).map((c: Record<string, unknown>) => ({
    credito_id: String(c.credito_id), valor: num(c.valor), restante: num(c.restante),
    pago_em: String(c.pago_em), expira_em: (c.expira_em as string | null) ?? null, vencido: c.vencido === true,
  }));
}

export async function carregarExtratoCliente(db: Db, empresaId: string, clienteId: string): Promise<MovimentoSaldo[]> {
  const { data, error } = await db.from('saldo_movimentos')
    .select('id, tipo, valor, metodo, pago_em, expira_em, created_at, observacao, agendamento_origem_id, credito_id')
    .eq('empresa_id', empresaId).eq('cliente_id', clienteId)
    .order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []).map((m: Record<string, unknown>) => ({ ...(m as MovimentoSaldo), valor: num(m.valor) }));
}

export async function lancarCredito(db: Db, payload: CreditoSaldoInsert): Promise<void> {
  const { error } = await db.from('saldo_movimentos').insert(payload);
  if (error) throw error;
}

export async function lancarAjuste(db: Db, payload: AjusteSaldoInsert): Promise<void> {
  const { error } = await db.from('saldo_movimentos').insert(payload);
  if (error) throw error;
}

export async function carregarSaldoEmAberto(db: Db, empresaId: string): Promise<number> {
  const { data, error } = await db.rpc('saldo_clientes_em_aberto', { p_empresa: empresaId });
  if (error) throw error;
  return num(data);
}

/** Validade padrão (dias) que a empresa configurou; null = não expira. Lança o erro do banco. */
export async function carregarValidadePadraoEmpresa(db: Db, empresaId: string): Promise<number | null> {
  const { data, error } = await db.from('empresas').select('saldo_expira_ativo, saldo_validade_dias').eq('id', empresaId).single();
  if (error) throw error;
  const e = (data ?? {}) as { saldo_expira_ativo?: boolean; saldo_validade_dias?: number | null };
  return validadePadrao({ saldo_expira_ativo: !!e.saldo_expira_ativo, saldo_validade_dias: e.saldo_validade_dias ?? null });
}
