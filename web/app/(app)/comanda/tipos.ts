/** Tipos e formas de pagamento da Comanda, usados pela tela e pelas partes dela. */
import { Banknote, CreditCard, Gift, Wallet } from 'lucide-react';
import { IconePix } from '@/components/IconePix';
import type { FormaNaTela } from '@shared/comanda-pagamento';
import { valorCobradoAtendimento } from '@shared/kpis-financeiros';
import { ROTULO_SALDO } from '@shared/saldo-cliente';

export type AgServicoDia = { id: string; servico: { id: string; nome: string } | null; valor: number; duracao_minutos: number; ordem: number };
export type AgDia = {
  id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: string;
  valor: number;
  /** Parte do desconto da comanda (090); ausente antes da 090 = 0. */
  desconto_rateado?: number | string | null;
  comanda_id: string | null;
  pacote_cliente_id: string | null;
  /** Recado só daquele horário. */
  observacao?: string | null;
  cliente:      { id: string; nome: string; telefone?: string } | null;
  profissional: { id: string; nome: string } | null;
  servico:      { id: string; nome: string; preco: number }    | null;
  agendamento_servicos: AgServicoDia[];
};

/** Item dentro da comanda (agendamento ou extra) */
export type ComandaItem = {
  uid:            string;       // id temporário único
  tipo:           'agendamento' | 'servico' | 'produto' | 'pacote';
  descricao:      string;
  profissional?:  string;
  valor:          number;       // valor unitário
  quantidade:     number;
  agendamento_id?: string;
  ag_servico_id?: string;   // id da linha em agendamento_servicos (agendamento multi-serviço)
  servico_id?:    string;
  produto_id?:    string;
  pacote_id?:     string;
  pacote_cliente_id?: string; // pacote "a cobrar" (096): o pendente que este item cobra
  profissional_id?: string;
  item_id?:       string;   // linha já gravada em comanda_itens (edição de comanda fechada)
  comissao_paga?: boolean;  // comissão deste extra já paga: profissional e remoção travadas
};

/**
 * Split de pagamento na tela (valor como texto). Reaberto na edição de comanda fechada, carrega
 * como foi gravado (`taxaGravada`, `metodoGravado`, `parcelasGravadas`, `maquininhaGravada`,
 * `bandeiraGravada`, `criadoEm`): a taxa da época vale enquanto método, parcelas, maquininha e
 * bandeira não mudarem (taxaDoSplit / montarPagamentos).
 */
export type Split = FormaNaTela & {
  bandeira?: string; parcelas?: number;
  /** Maquininha do cartão (null/ausente = a padrão). */
  maquininhaId?: string | null;
  taxaGravada?: number | null; metodoGravado?: string; parcelasGravadas?: number; criadoEm?: string | null;
  maquininhaGravada?: string | null; bandeiraGravada?: string | null;
  /** `pagamentos.id` do split reaberto: `editar_comanda` (090) mantém id, taxa e data se nada mudou. */
  pagamentoId?: string | null;
  /** 109: cartão com a taxa repassada à cliente (o cartão passa valor + acréscimo). */
  repassarTaxa?: boolean;
};

export type ClienteComanda = {
  id: string;
  chave: string;               // identidade do cartão (cliente + comanda, ou cliente + 'aberta')
  comandaId: string | null;    // comanda fechada deste cartão; null = ainda aberta
  nome: string;
  telefone?: string;
  agendamentos: AgDia[];       // todos os ags do dia para esse cliente
  /** Aberta na hora, sem horário marcado: começa vazia. */
  avulsa?: boolean;
};

/** Uma linha da lista: o cartão e o dia dele (a mesma cliente pode aparecer em vários dias). */
export type LinhaLista = { id: string; dia: string; cartao: ClienteComanda };

/** O que ficou gravado, para a tela final, o recibo e o WhatsApp. */
export type SucessoRecibo = {
  nome: string;
  valor: number;
  telefone?: string;
  itens: ComandaItem[];
  splits: Split[];
  desconto: number;         // desconto manual em R$ (digitado em % ou R$), sem a taxa de reserva
  descontoReserva: number;  // taxa de reserva já paga, descontada separadamente do total
  data: Date;
  /** Correção de uma comanda que já estava fechada. */
  correcao?: boolean;
  /** Cobriu atendimento com sessão de pacote. */
  usouPacote?: boolean;
  /** 109: o troco ficou como saldo da cliente. */
  trocoGuardado?: boolean;
  clienteId?: string;
  /** Primeiro atendimento da comanda: recebe a avaliação e serve de base para o retorno. */
  atendimentoId?: string;
};

export type VisaoComanda = 'dia' | 'semana' | 'mes';

export const METODOS_PAG = [
  { key: 'pix',      label: 'PIX',      icon: IconePix,   cor: '#4F46E5', bg: '#EEF2FF' },
  { key: 'dinheiro', label: 'Dinheiro', icon: Banknote,   cor: '#16A34A', bg: '#F0FDF4' },
  { key: 'credito',  label: 'Crédito',  icon: CreditCard, cor: '#D97706', bg: '#FEF3C7' },
  { key: 'debito',   label: 'Débito',   icon: CreditCard, cor: '#9D174D', bg: '#FDF2F8' },
  { key: 'cortesia', label: 'Cortesia', icon: Gift,       cor: '#6B7280', bg: '#F9FAFB' },
] as const;

/**
 * Saldo da cliente como forma de pagamento: fica fora de METODOS_PAG. O split de saldo é criado
 * sozinho (o primeiro da lista), sem maquininha, parcelas, taxa ou cortesia.
 */
export const METODO_SALDO = { key: 'saldo', label: ROTULO_SALDO, icon: Wallet, cor: '#0F766E', bg: '#F0FDFA' } as const;

/** Rótulo, ícone e cor de um método gravado (saldo incluído). Método desconhecido aparece como dinheiro. */
export function infoMetodo(metodo: string) {
  if (metodo === 'saldo') return METODO_SALDO;
  return METODOS_PAG.find(x => x.key === metodo) ?? METODOS_PAG[1];
}

export const ehCartao = (metodo: string) => metodo === 'credito' || metodo === 'debito';

/** Serviços do cartão, na ordem do atendimento: "Corte + Escova". */
export function servicosDoCartao(c: ClienteComanda): string {
  const nomes = c.agendamentos.flatMap(a => {
    const linhas = [...(a.agendamento_servicos ?? [])].sort((x, y) => x.ordem - y.ordem);
    return linhas.length > 0 ? linhas.map(s => s.servico?.nome) : [a.servico?.nome];
  }).filter((n): n is string => !!n);
  return nomes.join(' + ') || '—';
}

/**
 * Valor do cartão na lista: o cobrado, se já fechou (com o desconto rateado), ou o previsto, sem os
 * atendimentos cobertos por pacote. `null` = comanda só com extras, sem valor na lista do dia.
 */
export function valorDoCartao(c: ClienteComanda): number | null {
  if (c.agendamentos.length === 0) return null;
  return c.agendamentos.reduce((s, a) => s + (c.comandaId ? valorCobradoAtendimento(a) : a.pacote_cliente_id ? 0 : Number(a.valor)), 0);
}

/** Aberta e com o horário já encerrado: falta receber. */
export function faltaFechar(c: ClienteComanda, agora: number): boolean {
  return c.comandaId === null && c.agendamentos.some(a => new Date(a.data_hora_fim).getTime() < agora);
}
