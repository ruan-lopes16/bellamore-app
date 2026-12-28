/** Tipos, listas e formatos comuns às abas e gavetas do Financeiro. */
import type { ComponentType, CSSProperties } from 'react';
import { Banknote, CreditCard, Gift, Wallet } from 'lucide-react';
import { IconePix } from '@/components/IconePix';
import { resumoMetodosPagamento, type PagamentoFinRow } from '@shared/kpis-financeiros';
import type { MetodoPagamentoRetirada } from '@/types';

export type Periodicidade = 'semanal' | 'mensal' | 'trimestral' | 'semestral' | 'anual';

export type Despesa = {
  id: string; empresa_id?: string; descricao: string; categoria?: string;
  valor: number; recorrente: boolean; periodicidade?: string;
  data_vencimento?: string; data_pagamento?: string; recorrencia_ate?: string;
  parcela_atual?: number; total_parcelas?: number; valor_total_compra?: number;
  created_at?: string;
  status: 'pendente' | 'pago';
};

/** Uma forma de pagamento do mês. `liquido` = o que cai na conta depois da taxa do cartão. */
export type FormaDoMes = { metodo: string; valor: number; liquido: number; quantidade: number; percentual: number };

/** Formas de pagamento das linhas recebidas, com o que cai na conta em cada uma. */
export function formasDoPeriodo(pagamentos: PagamentoFinRow[]): FormaDoMes[] {
  const liquido: Record<string, number> = {};
  for (const p of pagamentos) liquido[p.metodo] = (liquido[p.metodo] ?? 0) + Number(p.valor_liquido ?? p.valor ?? 0);
  return resumoMetodosPagamento(pagamentos).map(f => ({ ...f, liquido: Math.round((liquido[f.metodo] ?? 0) * 100) / 100 }));
}

export const CATEGORIAS_DESP = [
  'Aluguel', 'Energia', 'Água', 'Internet',
  'Produtos / Insumos', 'Manutenção', 'Marketing', 'Contabilidade', 'Outros',
];

export const PERIODICIDADES: { key: Periodicidade; label: string }[] = [
  { key: 'semanal', label: 'Semanal' },
  { key: 'mensal', label: 'Mensal' },
  { key: 'trimestral', label: 'Trimestral' },
  { key: 'semestral', label: 'Semestral' },
  { key: 'anual', label: 'Anual' },
];

type Icone = ComponentType<{ size?: number; strokeWidth?: number; className?: string; style?: CSSProperties }>;

/** Formas que a pessoa escolhe ao registrar taxa, retirada ou devolução. */
export const METODOS_RETIRADA: MetodoPagamentoRetirada[] = ['dinheiro', 'pix', 'credito', 'debito', 'cortesia'];

const METODO_CFG: Record<string, { label: string; icon: Icone }> = {
  pix:      { label: 'PIX / Transferência', icon: IconePix },
  dinheiro: { label: 'Dinheiro',            icon: Banknote },
  credito:  { label: 'Crédito',             icon: CreditCard },
  debito:   { label: 'Débito',              icon: CreditCard },
  cortesia: { label: 'Cortesia',            icon: Gift },
  saldo:    { label: 'Saldo da cliente',    icon: Wallet },
};

export const infoMetodo = (m: string) => METODO_CFG[m] ?? { label: m, icon: Banknote };

/** 'yyyy-MM-dd' vira '05/12' ou '05/12/2026'. */
export const diaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const dataCurta = (d: string) => `${diaMes(d)}/${d.slice(0, 4)}`;

/** Prazo em palavras: 'atrasada há 2 dias', 'vence hoje', 'faltam 5 dias'. */
export function textoPrazo(dias: number): string {
  const n = Math.abs(dias);
  if (dias === 0) return 'vence hoje';
  return `${dias < 0 ? 'atrasada há' : n === 1 ? 'falta' : 'faltam'} ${n} dia${n === 1 ? '' : 's'}`;
}

export { Alternador, CampoReais, Opcoes } from '@/components/Campos';

export const FORMAS = METODOS_RETIRADA.map(m => ({ key: m, label: infoMetodo(m).label }));
