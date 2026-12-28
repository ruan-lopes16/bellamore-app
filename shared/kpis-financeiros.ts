/**
 * @file kpis-financeiros.ts
 * Números financeiros ÚNICOS de web e mobile: Financeiro, Dashboard,
 * Relatórios e área da profissional. As telas buscam as linhas com
 * kpis-financeiros-consultas.ts e chamam estas funções — nenhuma tela soma
 * receita, comissão ou lucro por conta própria.
 *
 * Regras (decisões do dono, 2026-09-30):
 * - Faturamento bruto = atendimentos 'concluido' SEM sessão de pacote
 *   (agendamentos.valor − desconto_rateado, data = data_hora_inicio) + vendas
 *   avulsas (valor_final, created_at) + taxas de cancelamento pagas (paga_em)
 *   + taxas de reserva com paga_em (só a parte NÃO descontada numa comanda)
 *   + serviços extras lançados na
 *   comanda (comanda_itens tipo 'servico' de comanda 'fechada', valor_unit ×
 *   quantidade − desconto_rateado, data = comandas.fechada_at — decisão do
 *   dono, 2026-10-08).
 * - Desde a migration 090 (decisões do dono, 2026-10-15): o desconto manual
 *   da comanda é rateado e gravado em `desconto_rateado` (atendimento, linha
 *   e extra), e sai da receita. Produto e pacote vendidos na comanda entram
 *   por `vendas` (valor_final já com a parte do desconto) — nunca somar os
 *   extras desses tipos aqui, senão o desconto sai duas vezes. Sem a 090 (ou
 *   em comanda antiga) a coluna vale 0.
 * - Saldo da cliente (decisão do dono, 2026-12-11): crédito conta inteiro pela pago_em; o que a
 *   comanda pagou com saldo (pagamentos.metodo 'saldo' → saldo_movimentos 'uso') e os ajustes
 *   saem pela created_at. O atendimento continua contando pela data dele. Taxa de cartão do
 *   crédito = valor − valor_liquido.
 * - Taxa de reserva sem contar duas vezes e sem perder dinheiro (decisão do
 *   dono, 2026-10-15): o atendimento concluído conta como sempre (valor −
 *   desconto_rateado, pela data do serviço) e toda taxa com paga_em conta pela
 *   paga_em, mas só a parte que a comanda NÃO descontou. A comanda grava
 *   `comandas.desconto_reserva` (total descontado da reserva dos atendimentos
 *   dela); esse total é distribuído entre as taxas pagas dos atendimentos da
 *   comanda (ordem paga_em, id) — ver parteReservaNaoDescontada. Taxa sem
 *   comanda (retida, atendimento ainda não fechado) conta inteira; sessão de
 *   pacote (desconto aplicado 0) e comanda de antes de 13/08
 *   (desconto_reserva 0) também; excesso sobre o total conta só o resto.
 *   `pagamentos` NÃO é receita: só taxa de cartão e formas de pagamento.
 * - Taxa de cartão = Σ (pagamentos.valor − valor_liquido) quando há valor_liquido.
 * - Comissões = tabela `comissoes` (valor gerado), datada por created_at.
 *   Nunca recalcular pelo percentual_comissao atual.
 * - Despesas = só status 'pago', datadas por data_pagamento.
 * - Lucro = bruto − taxa de cartão − comissões − despesas.
 * - Fechamento importado (financeiro_ajustes_mensais) substitui receita E
 *   comissão do mês e zera a taxa de cartão — só nos meses que o período
 *   cobre por inteiro. Despesas nunca vêm do fechamento.
 * - Ticket médio = (receita de serviços sem pacote + serviços extras) ÷
 *   atendimentos sem pacote. O extra é feito dentro de uma visita: soma no
 *   valor da visita, mas não conta como atendimento.
 * - Datas em Brasília (ver periodos.ts). Toda função recorta as linhas pelos
 *   limites recebidos: o resultado não depende da janela que a tela buscou.
 */
import {
  type Limites, contemInstante, contemData, chaveMesBRT, mesesDoIntervalo, mesesInteirosDoIntervalo,
  limitesDias, limitesMes, chaveDiaBRT, somarDias, diasEntre, diaDaSemana, ultimoDiaDoMes, rotuloMesCurto, rotuloMesAno,
} from './periodos';
import { type FinanceiroFechamentoRow, getFechamentoForMonth } from './fechamentos-mensais';
import { DIAS_SUMIDA } from './clientes-constantes';
import {
  type RetiradaSociaRow, type RetiradaSociaDevolucaoRow, retiradasNoPeriodo, somaDevolucoesPorRetirada,
} from './retiradas-socia';

// ── Linhas (formato mínimo que as consultas trazem) ────────────────

/** numeric do Postgres pode chegar como number ou string. */
export type Valor = number | string | null | undefined;

export type AgendamentoFinRow = {
  id: string;
  valor: Valor;
  status: string;
  data_hora_inicio: string;
  pacote_cliente_id: string | null;
  cliente_id: string | null;
  profissional_id: string | null;
  servico_id: string | null;
  /** Parte do desconto da comanda (090). Ausente/nula (antes da 090) = 0. */
  desconto_rateado?: Valor;
  servico?: { nome: string; categoria?: string | null } | null;
  profissional?: { nome: string; foto_url?: string | null } | null;
  cliente?: { nome: string } | null;
};
export type VendaFinRow = { id: string; valor_final: Valor; created_at: string };
export type TaxaPagaFinRow = { id: string; valor: Valor; paga_em: string | null };
/**
 * Taxa de reserva paga (paga_em preenchido). `valor_receita` = parte NÃO descontada numa comanda,
 * calculada pela consulta (parteReservaNaoDescontada); ausente = a taxa inteira.
 */
export type TaxaReservaFinRow = TaxaPagaFinRow & {
  status: string;
  agendamento_id?: string | null;
  valor_receita?: Valor;
};
/** Taxa de reserva paga com a comanda do atendimento dela (null = atendimento não fechado por comanda). */
export type TaxaReservaComandaRow = { id: string; valor: Valor; paga_em: string | null; comanda_id: string | null };
/** O que a comanda descontou de reserva (comandas.desconto_reserva, migration 057). */
export type ComandaReservaRow = { id: string; desconto_reserva: Valor };
export type PagamentoFinRow = { id: string; metodo: string; valor: Valor; valor_liquido: Valor; created_at: string };
export type ComissaoFinRow = { id: string; profissional_id: string; valor_comissao: Valor; status: string; created_at: string };
export type DespesaFinRow = { id: string; valor: Valor; categoria: string | null; status: string; data_pagamento: string | null };
/**
 * Serviço extra cobrado na comanda (comanda_itens tipo 'servico' de comanda
 * 'fechada'), já achatado pela consulta: `fechada_at`/`cliente_id` vêm da comanda.
 * Receita = valor_unit × quantidade − desconto_rateado, datada por `fechada_at`.
 */
export type ServicoExtraFinRow = {
  id: string;
  valor_unit: Valor;
  quantidade: Valor;
  /** Parte do desconto da comanda (090). Ausente/nula (antes da 090) = 0. */
  desconto_rateado?: Valor;
  profissional_id: string | null;
  servico_id: string | null;
  descricao?: string | null;
  fechada_at: string;
  cliente_id?: string | null;
  servico?: { nome: string } | null;
  profissional?: { nome: string } | null;
  cliente?: { nome: string } | null;
};

/** Movimento do saldo da cliente (saldo_movimentos). */
export type SaldoMovFinRow = {
  id: string; tipo: 'credito' | 'uso' | 'ajuste'; valor: Valor;
  pago_em: string | null; created_at: string; valor_liquido: Valor | null;
};
/** Data que conta para o faturamento: crédito pela pago_em; uso e ajuste pela created_at. */
export function dataSaldoMov(m: SaldoMovFinRow): string {
  return m.tipo === 'credito' && m.pago_em ? m.pago_em : m.created_at;
}
/** Crédito soma; uso e ajuste abatem. */
export function valorSaldoReceita(m: SaldoMovFinRow): number {
  const v = num(m.valor);
  return m.tipo === 'credito' ? v : -v;
}

/** Ajuste de receita de comanda reaberta (migration 110): com sinal, conta pela data_ref. */
export type ReceitaAjusteFinRow = { id: string; valor: Valor; data_ref: string; profissional_id: string | null };

export type DadosFinanceiros = {
  agendamentos: AgendamentoFinRow[];
  vendas: VendaFinRow[];
  taxasCancelamento: TaxaPagaFinRow[];
  /** A receita conta toda taxa com `paga_em`, qualquer status (pago ou retida); só a 'cancelada' fica fora (`ehTaxaReservaReceita`). */
  taxasReserva: TaxaReservaFinRow[];
  pagamentos: PagamentoFinRow[];
  comissoes: ComissaoFinRow[];
  despesas: DespesaFinRow[];
  fechamentos: FinanceiroFechamentoRow[];
  /** Serviços extras das comandas fechadas (receita por fechada_at). */
  servicosExtras: ServicoExtraFinRow[];
  /** Créditos (por pago_em), usos e ajustes (por created_at) do saldo da cliente. */
  saldoMovimentos: SaldoMovFinRow[];
  /** Pares de ajuste das comandas reabertas (110): −diferença no mês original, +diferença no mês da edição. */
  receitaAjustes?: ReceitaAjusteFinRow[];
};

export const DADOS_VAZIOS: DadosFinanceiros = {
  agendamentos: [], vendas: [], taxasCancelamento: [], taxasReserva: [],
  pagamentos: [], comissoes: [], despesas: [], fechamentos: [], servicosExtras: [], saldoMovimentos: [], receitaAjustes: [],
};

export type KpisFinanceiros = {
  receitaServicos: number;
  /** Serviços extras lançados na comanda (valor_unit × quantidade − desconto rateado, por comandas.fechada_at). */
  receitaServicosExtras: number;
  receitaVendas: number;
  receitaTaxasCancelamento: number;
  receitaTaxasReserva: number;
  /** Faturamento bruto (com fechamento importado aplicado). */
  bruto: number;
  taxasCartao: number;
  liquidoAposTaxas: number;
  comissoes: number;
  /** Comissões geradas no período ainda não pagas (ao vivo). */
  comissoesPendentes: number;
  despesas: number;
  lucro: number;
  /** Concluídos, inclusive sessões de pacote. */
  atendimentos: number;
  /** Concluídos sem pacote (base do ticket médio). */
  atendimentosFaturaveis: number;
  /** (receitaServicos + receitaServicosExtras) ÷ atendimentosFaturaveis — o extra soma na visita, não conta como atendimento. */
  ticketMedio: number;
  totalAgendamentos: number;
  cancelados: number;
  faltas: number;
  perdidos: number;
  /** (cancelados + faltas) ÷ todos os agendamentos do período × 100. */
  pctCancelamento: number;
  /** concluídos ÷ (concluídos + faltas) × 100. */
  pctComparecimento: number;
  /** Meses ('yyyy-MM') em que o fechamento importado substituiu o cálculo ao vivo. */
  mesesComFechamento: string[];
  /**
   * Extras, vendas e taxas avulsas SÓ dos meses calculados ao vivo — o que as telas mostram
   * como linha/cartão próprio. Nos meses com fechamento importado esses valores já estão
   * dentro do bruto importado (ver notaAvulsasNoFechamento).
   */
  avulsasForaDoFechamento: ReceitasAvulsas;
};

/** Receitas que as telas mostram à parte dos atendimentos. */
export type ReceitasAvulsas = {
  servicosExtras: number;
  vendas: number;
  taxasCancelamento: number;
  taxasReserva: number;
  /** Créditos pagos menos usos e ajustes do saldo da cliente (pode ser negativo). */
  saldoClientes: number;
  /** Diferenças de valor das comandas reabertas (110), no mês de cada lado do par (pode ser negativo). */
  ajustesComandas: number;
};

const AVULSAS_ZERADAS: ReceitasAvulsas = { servicosExtras: 0, vendas: 0, taxasCancelamento: 0, taxasReserva: 0, saldoClientes: 0, ajustesComandas: 0 };

export const KPIS_ZERADOS: KpisFinanceiros = {
  receitaServicos: 0, receitaServicosExtras: 0, receitaVendas: 0, receitaTaxasCancelamento: 0, receitaTaxasReserva: 0,
  bruto: 0, taxasCartao: 0, liquidoAposTaxas: 0, comissoes: 0, comissoesPendentes: 0,
  despesas: 0, lucro: 0, atendimentos: 0, atendimentosFaturaveis: 0, ticketMedio: 0,
  totalAgendamentos: 0, cancelados: 0, faltas: 0, perdidos: 0,
  pctCancelamento: 0, pctComparecimento: 0, mesesComFechamento: [],
  avulsasForaDoFechamento: AVULSAS_ZERADAS,
};

// ── Utilitários ────────────────────────────────────────────────────

export function num(v: Valor): number {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
}

export function arredondar(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/** Atendimento que é receita: concluído e NÃO é sessão de pacote (já paga na venda do pacote). */
export function ehAtendimentoFaturavel(a: Pick<AgendamentoFinRow, 'status' | 'pacote_cliente_id'>): boolean {
  return a.status === 'concluido' && !a.pacote_cliente_id;
}

/**
 * Valor cobrado de um atendimento: valor − desconto_rateado (a parte do desconto da comanda,
 * migration 090). Coluna ausente (antes da 090) ou nula vale 0; nunca negativo. Use em toda soma
 * de valor de atendimento fora dos KPIs (total gasto da cliente, total do dia, previsões).
 */
export function valorCobradoAtendimento(a: { valor?: Valor; desconto_rateado?: Valor }): number {
  return Math.max(num(a.valor) - num(a.desconto_rateado), 0);
}

/** Receita de um atendimento: valor − desconto_rateado (a parte do desconto da comanda; 0 antes da 090). */
export function valorAtendimentoReceita(a: Pick<AgendamentoFinRow, 'valor' | 'desconto_rateado'>): number {
  return valorCobradoAtendimento(a);
}

/** Receita de um serviço extra da comanda: valor_unit × quantidade − desconto_rateado (0 antes da 090). */
export function valorServicoExtra(x: Pick<ServicoExtraFinRow, 'valor_unit' | 'quantidade' | 'desconto_rateado'>): number {
  return Math.max(num(x.valor_unit) * num(x.quantidade) - num(x.desconto_rateado), 0);
}

/** Taxa de reserva que entra na receita: paga (paga_em preenchido) e não cancelada. */
export function ehTaxaReservaReceita(t: Pick<TaxaReservaFinRow, 'status' | 'paga_em'>): boolean {
  return !!t.paga_em && t.status !== 'cancelada';
}

/** Receita de uma taxa de reserva: a parte não descontada em comanda (`valor_receita`), ou a taxa inteira. */
export function valorTaxaReservaReceita(t: Pick<TaxaReservaFinRow, 'valor' | 'valor_receita'>): number {
  return t.valor_receita == null ? num(t.valor) : Math.max(num(t.valor_receita), 0);
}

const centavos = (v: Valor) => Math.round(num(v) * 100);

/**
 * Parte de cada taxa de reserva paga que NÃO foi descontada numa comanda (em reais, por id).
 * O `desconto_reserva` de cada comanda é distribuído entre as taxas dos atendimentos dela em
 * ordem estável (paga_em, depois id): cada taxa recebe min(valor, o que ainda resta do desconto).
 * Taxa sem comanda (ou com comanda desconhecida) → parte descontada 0 → conta inteira.
 * Passe TODAS as taxas de cada comanda envolvida (mesmo as pagas fora do período), senão a
 * distribuição sai errada. Conta em centavos inteiros.
 */
export function parteReservaNaoDescontada(
  taxas: TaxaReservaComandaRow[], comandas: ComandaReservaRow[],
): Map<string, number> {
  const restante = new Map<string, number>();
  for (const c of comandas) restante.set(c.id, Math.max(centavos(c.desconto_reserva), 0));
  const ordenadas = [...taxas].sort((a, b) => {
    const pa = a.paga_em ?? '', pb = b.paga_em ?? '';
    if (pa !== pb) return pa < pb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const out = new Map<string, number>();
  for (const t of ordenadas) {
    const valor = Math.max(centavos(t.valor), 0);
    let descontado = 0;
    if (t.comanda_id && restante.has(t.comanda_id)) {
      const resta = restante.get(t.comanda_id)!;
      descontado = Math.min(valor, resta);
      restante.set(t.comanda_id, resta - descontado);
    }
    out.set(t.id, (valor - descontado) / 100);
  }
  return out;
}

/** Mantém só as linhas dentro dos limites (e só despesas pagas). */
export function recortarDados(d: DadosFinanceiros, l: Limites): DadosFinanceiros {
  return {
    agendamentos: d.agendamentos.filter(a => contemInstante(l, a.data_hora_inicio)),
    vendas: d.vendas.filter(v => contemInstante(l, v.created_at)),
    taxasCancelamento: d.taxasCancelamento.filter(t => contemInstante(l, t.paga_em)),
    taxasReserva: d.taxasReserva.filter(t => ehTaxaReservaReceita(t) && contemInstante(l, t.paga_em)),
    pagamentos: d.pagamentos.filter(p => contemInstante(l, p.created_at)),
    comissoes: d.comissoes.filter(c => contemInstante(l, c.created_at)),
    despesas: d.despesas.filter(x => x.status === 'pago' && contemData(l, x.data_pagamento)),
    fechamentos: d.fechamentos,
    servicosExtras: (d.servicosExtras ?? []).filter(x => contemInstante(l, x.fechada_at)),
    saldoMovimentos: (d.saldoMovimentos ?? []).filter(m => contemInstante(l, dataSaldoMov(m))),
    receitaAjustes: (d.receitaAjustes ?? []).filter(x => contemInstante(l, x.data_ref)),
  };
}

function somarEm(mapa: Record<string, number>, chave: string, valor: number) {
  mapa[chave] = (mapa[chave] ?? 0) + valor;
}

function taxaDeCartao(p: PagamentoFinRow): number {
  return p.valor_liquido == null ? 0 : num(p.valor) - num(p.valor_liquido);
}

// ── KPIs do período ────────────────────────────────────────────────

export function calcularKpisFinanceiros(dados: DadosFinanceiros, l: Limites): KpisFinanceiros {
  const d = recortarDados(dados, l);
  const concluidos = d.agendamentos.filter(a => a.status === 'concluido');
  const faturaveis = concluidos.filter(a => !a.pacote_cliente_id);
  const faltas = d.agendamentos.filter(a => a.status === 'faltou').length;
  const cancelados = d.agendamentos.filter(a => a.status === 'cancelado').length;

  const receitaServicos = faturaveis.reduce((s, a) => s + valorAtendimentoReceita(a), 0);
  const receitaServicosExtras = d.servicosExtras.reduce((s, x) => s + valorServicoExtra(x), 0);
  const receitaVendas = d.vendas.reduce((s, v) => s + num(v.valor_final), 0);
  const receitaTaxasCancelamento = d.taxasCancelamento.reduce((s, t) => s + num(t.valor), 0);
  const receitaTaxasReserva = d.taxasReserva.reduce((s, t) => s + valorTaxaReservaReceita(t), 0);

  // Mês a mês (Brasília), para aplicar o fechamento importado onde houver.
  const receitaMes: Record<string, number> = {};
  const comissaoMes: Record<string, number> = {};
  const cartaoMes: Record<string, number> = {};
  const extrasMes: Record<string, number> = {};
  const vendasMes: Record<string, number> = {};
  const cancMes: Record<string, number> = {};
  const reservaMes: Record<string, number> = {};
  const saldoMes: Record<string, number> = {};
  faturaveis.forEach(a => somarEm(receitaMes, chaveMesBRT(a.data_hora_inicio), valorAtendimentoReceita(a)));
  d.vendas.forEach(v => somarEm(vendasMes, chaveMesBRT(v.created_at), num(v.valor_final)));
  d.servicosExtras.forEach(x => somarEm(extrasMes, chaveMesBRT(x.fechada_at), valorServicoExtra(x)));
  d.taxasCancelamento.forEach(t => somarEm(cancMes, chaveMesBRT(t.paga_em as string), num(t.valor)));
  d.taxasReserva.forEach(t => somarEm(reservaMes, chaveMesBRT(t.paga_em as string), valorTaxaReservaReceita(t)));
  d.saldoMovimentos.forEach(m => somarEm(saldoMes, chaveMesBRT(dataSaldoMov(m)), valorSaldoReceita(m)));
  const ajustesMes: Record<string, number> = {};
  (d.receitaAjustes ?? []).forEach(x => somarEm(ajustesMes, chaveMesBRT(x.data_ref), num(x.valor)));
  for (const m of [vendasMes, extrasMes, cancMes, reservaMes, saldoMes, ajustesMes]) {
    for (const [k, v] of Object.entries(m)) somarEm(receitaMes, k, v);
  }
  d.comissoes.forEach(c => somarEm(comissaoMes, chaveMesBRT(c.created_at), num(c.valor_comissao)));
  d.pagamentos.forEach(p => somarEm(cartaoMes, chaveMesBRT(p.created_at), taxaDeCartao(p)));
  // Taxa de cartão do crédito de saldo (valor − valor_liquido, pela pago_em).
  d.saldoMovimentos
    .filter(m => m.tipo === 'credito' && m.valor_liquido != null)
    .forEach(m => somarEm(cartaoMes, chaveMesBRT(dataSaldoMov(m)), num(m.valor) - num(m.valor_liquido)));

  const inteiros = new Set(mesesInteirosDoIntervalo(l));
  let bruto = 0;
  let comissoes = 0;
  let taxasCartao = 0;
  const mesesComFechamento: string[] = [];
  const avulsas = { ...AVULSAS_ZERADAS };
  for (const k of mesesDoIntervalo(l)) {
    const fechamento = inteiros.has(k) ? getFechamentoForMonth(d.fechamentos, k) : null;
    if (fechamento) {
      bruto += fechamento.receitaBruta;
      comissoes += fechamento.comissao;
      mesesComFechamento.push(k);
      continue;
    }
    bruto += receitaMes[k] ?? 0;
    comissoes += comissaoMes[k] ?? 0;
    taxasCartao += cartaoMes[k] ?? 0;
    avulsas.servicosExtras += extrasMes[k] ?? 0;
    avulsas.vendas += vendasMes[k] ?? 0;
    avulsas.taxasCancelamento += cancMes[k] ?? 0;
    avulsas.taxasReserva += reservaMes[k] ?? 0;
    avulsas.saldoClientes += saldoMes[k] ?? 0;
    avulsas.ajustesComandas += ajustesMes[k] ?? 0;
  }

  const despesas = d.despesas.reduce((s, x) => s + num(x.valor), 0);
  const comissoesPendentes = d.comissoes
    .filter(c => c.status === 'pendente')
    .reduce((s, c) => s + num(c.valor_comissao), 0);
  const totalAgendamentos = d.agendamentos.length;
  const perdidos = cancelados + faltas;
  const baseComparecimento = concluidos.length + faltas;

  // Lucro e líquido a partir das partes JÁ arredondadas: a conta que a tela
  // mostra (bruto − cartão − comissões − despesas) fecha no centavo.
  const brutoR = arredondar(bruto);
  const cartaoR = arredondar(taxasCartao);
  const comissoesR = arredondar(comissoes);
  const despesasR = arredondar(despesas);

  return {
    receitaServicos: arredondar(receitaServicos),
    receitaServicosExtras: arredondar(receitaServicosExtras),
    receitaVendas: arredondar(receitaVendas),
    receitaTaxasCancelamento: arredondar(receitaTaxasCancelamento),
    receitaTaxasReserva: arredondar(receitaTaxasReserva),
    bruto: brutoR,
    taxasCartao: cartaoR,
    liquidoAposTaxas: arredondar(brutoR - cartaoR),
    comissoes: comissoesR,
    comissoesPendentes: arredondar(comissoesPendentes),
    despesas: despesasR,
    lucro: arredondar(brutoR - cartaoR - comissoesR - despesasR),
    atendimentos: concluidos.length,
    atendimentosFaturaveis: faturaveis.length,
    ticketMedio: faturaveis.length > 0 ? arredondar((receitaServicos + receitaServicosExtras) / faturaveis.length) : 0,
    totalAgendamentos,
    cancelados,
    faltas,
    perdidos,
    pctCancelamento: totalAgendamentos > 0 ? (perdidos / totalAgendamentos) * 100 : 0,
    pctComparecimento: baseComparecimento > 0 ? (concluidos.length / baseComparecimento) * 100 : 0,
    mesesComFechamento,
    avulsasForaDoFechamento: {
      servicosExtras: arredondar(avulsas.servicosExtras),
      vendas: arredondar(avulsas.vendas),
      taxasCancelamento: arredondar(avulsas.taxasCancelamento),
      taxasReserva: arredondar(avulsas.taxasReserva),
      saldoClientes: arredondar(avulsas.saldoClientes),
      ajustesComandas: arredondar(avulsas.ajustesComandas),
    },
  };
}

// ── Mês com fechamento importado ───────────────────────────────────

/**
 * Nota única (web e app, Financeiro e Relatórios) quando o período cobre um mês importado
 * inteiro: os extras, vendas e taxas desse mês não aparecem como linha própria — já estão no
 * bruto importado. `null` sem mês importado.
 */
export function notaAvulsasNoFechamento(k: Pick<KpisFinanceiros, 'mesesComFechamento'>): string | null {
  if (k.mesesComFechamento.length === 0) return null;
  const meses = k.mesesComFechamento.map(rotuloMesAno).join(', ');
  return `Serviços extras, vendas, taxas, saldo de clientes e ajustes de comandas de ${meses} estão incluídos no fechamento importado.`;
}

export type CartaoReceitaAvulsa = {
  id: 'servicosExtras' | 'taxasCancelamento' | 'taxasReserva' | 'saldoClientes' | 'ajustesComandas';
  rotulo: string;
  valor: number;
  sub: string | null;
};

/**
 * Cartões de receita avulsa do Financeiro (web e app): serviços extras e taxas, só os de valor
 * positivo e só dos meses ao vivo (mês importado inteiro → incluídos no fechamento).
 */
export function cartoesReceitasAvulsas(k: Pick<KpisFinanceiros, 'avulsasForaDoFechamento'>): CartaoReceitaAvulsa[] {
  const a = k.avulsasForaDoFechamento;
  const lista: CartaoReceitaAvulsa[] = [
    { id: 'servicosExtras', rotulo: 'Serviços extras', valor: a.servicosExtras, sub: null },
    { id: 'taxasCancelamento', rotulo: 'Taxas de cancelamento', valor: a.taxasCancelamento, sub: null },
    { id: 'taxasReserva', rotulo: 'Taxas de reserva', valor: a.taxasReserva, sub: 'fora das comandas' },
    { id: 'saldoClientes', rotulo: 'Saldo de clientes', valor: a.saldoClientes, sub: 'pago adiantado, menos o usado' },
    { id: 'ajustesComandas', rotulo: 'Ajustes de comandas', valor: a.ajustesComandas, sub: 'comandas reabertas' },
  ];
  // Saldo e ajustes podem ser negativos: aparecem sempre que forem diferentes de zero.
  return lista.filter(c => (c.id === 'saldoClientes' || c.id === 'ajustesComandas' ? c.valor !== 0 : c.valor > 0));
}

/**
 * Variação % inteira de `atual` sobre `anterior`. `null` com base zero (a tela
 * esconde o delta). Base negativa (lucro) usa o módulo: melhorar é positivo.
 */
export function variacaoPercentual(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
}

// ── Retiradas da dona ──────────────────────────────────────────────

/** "Após retiradas" = lucro − retiradas da dona no período. */
export function resultadoAposRetiradas(lucro: number, retiradas: number): number {
  return arredondar(lucro - retiradas);
}

/** Total que conta como retirada da dona nos limites (ver retiradasNoPeriodo). */
export function retiradasDoPeriodo(
  rows: Pick<RetiradaSociaRow, 'id' | 'tipo' | 'valor' | 'data' | 'convertido_em'>[],
  devs: Pick<RetiradaSociaDevolucaoRow, 'retirada_id' | 'valor'>[],
  l: Limites,
): number {
  return retiradasNoPeriodo(rows, somaDevolucoesPorRetirada(devs), l.startDate, l.endDate);
}

/** Retiradas para a LISTA do período (data ou conversão dentro), mais recentes primeiro. */
export function listarRetiradasDoPeriodo<T extends Pick<RetiradaSociaRow, 'data' | 'convertido_em'>>(
  rows: T[],
  l: Limites,
): T[] {
  return rows
    .filter(r => contemData(l, r.data) || contemData(l, r.convertido_em))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}

// ── Séries ─────────────────────────────────────────────────────────

export type PontoEvolucao = {
  chave: string; rotulo: string;
  bruto: number; comissoes: number; despesas: number; taxasCartao: number; lucro: number;
};

/** Evolução mês a mês (gráfico do Financeiro). Cada ponto = calcularKpisFinanceiros do mês. */
export function evolucaoMensal(dados: DadosFinanceiros, chaves: string[]): PontoEvolucao[] {
  return chaves.map(chave => {
    const k = calcularKpisFinanceiros(dados, limitesMes(chave));
    return {
      chave, rotulo: rotuloMesCurto(chave),
      bruto: k.bruto, comissoes: k.comissoes, despesas: k.despesas, taxasCartao: k.taxasCartao, lucro: k.lucro,
    };
  });
}

/**
 * Visão Geral do Financeiro (pedido do dono, 2026-12): os números somados do intervalo e o mês a mês
 * (mais recente primeiro), com o rótulo "dez/26". Mesma conta no web e no app.
 */
export function visaoGeralFinanceira(dados: DadosFinanceiros, l: Limites): { kpis: KpisFinanceiros; meses: (PontoEvolucao & { rotuloAno: string })[] } {
  const chaves = mesesDoIntervalo(l);
  const meses = evolucaoMensal(dados, chaves)
    .map(p => ({ ...p, rotuloAno: `${p.rotulo}/${p.chave.slice(2, 4)}` }))
    .reverse();
  return { kpis: calcularKpisFinanceiros(dados, l), meses };
}

export type PontoSerie = { chave: string; rotulo: string; valor: number };

const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/**
 * Faturamento bruto do período em buckets: até 10 dias → por dia; até 45 dias
 * → por semana (domingo a sábado, recortada ao período); acima → por mês.
 * Cada bucket usa calcularKpisFinanceiros (inclui vendas e taxas; fechamento
 * importado só em mês inteiro).
 */
export function serieFaturamento(dados: DadosFinanceiros, l: Limites): PontoSerie[] {
  const dias = diasEntre(l.startDate, l.endDate) + 1;
  const bruto = (ini: string, fim: string) => calcularKpisFinanceiros(dados, limitesDias(ini, fim)).bruto;
  const pontos: PontoSerie[] = [];

  if (dias <= 10) {
    for (let i = 0; i < dias; i++) {
      const dia = somarDias(l.startDate, i);
      pontos.push({ chave: dia, rotulo: ddmm(dia), valor: bruto(dia, dia) });
    }
    return pontos;
  }

  if (dias <= 45) {
    let ini = l.startDate;
    while (ini <= l.endDate) {
      const sabado = somarDias(ini, 6 - diaDaSemana(ini));
      const fim = sabado < l.endDate ? sabado : l.endDate;
      pontos.push({ chave: ini, rotulo: ddmm(ini), valor: bruto(ini, fim) });
      ini = somarDias(fim, 1);
    }
    return pontos;
  }

  for (const k of mesesDoIntervalo(l)) {
    const primeiro = `${k}-01`;
    const ultimo = ultimoDiaDoMes(k);
    const ini = primeiro > l.startDate ? primeiro : l.startDate;
    const fim = ultimo < l.endDate ? ultimo : l.endDate;
    pontos.push({ chave: k, rotulo: rotuloMesCurto(k), valor: bruto(ini, fim) });
  }
  return pontos;
}

/** Faturamento bruto de cada dia do período. O rótulo é o dia do mês ('1', '2'...). */
export function serieFaturamentoPorDia(dados: DadosFinanceiros, l: Limites): PontoSerie[] {
  const pontos: PontoSerie[] = [];
  for (let dia = l.startDate; dia <= l.endDate; dia = somarDias(dia, 1)) {
    pontos.push({ chave: dia, rotulo: String(Number(dia.slice(8, 10))), valor: calcularKpisFinanceiros(dados, limitesDias(dia, dia)).bruto });
  }
  return pontos;
}

/** Média dos pontos em que entrou dinheiro (dia fechado não puxa a média para baixo); 0 sem nenhum. */
export function mediaDaSerie(pontos: Pick<PontoSerie, 'valor'>[]): number {
  const com = pontos.filter(p => p.valor > 0);
  return com.length > 0 ? arredondar(com.reduce((s, p) => s + p.valor, 0) / com.length) : 0;
}

/** Bruto acumulado dia a dia, do início dos limites até `ateDia` (sparkline do Dashboard). */
export function receitaAcumuladaPorDia(dados: DadosFinanceiros, l: Limites, ateDia: string): number[] {
  const fim = ateDia < l.endDate ? ateDia : l.endDate;
  const out: number[] = [];
  let acumulado = 0;
  for (let dia = l.startDate; dia <= fim; dia = somarDias(dia, 1)) {
    acumulado += calcularKpisFinanceiros(dados, limitesDias(dia, dia)).bruto;
    out.push(arredondar(acumulado));
  }
  return out;
}

// ── Rankings ───────────────────────────────────────────────────────

export type ItemRanking = { chave: string; nome: string; quantidade: number; receita: number; percentual: number };

const NOME_PADRAO = { servico: 'Serviço', profissional: 'Profissional', cliente: 'Cliente' } as const;

/**
 * Ranking dos atendimentos CONCLUÍDOS já recortados ao período. Quantidade
 * conta todos (inclusive sessão de pacote); receita soma só os faturáveis.
 * Serviços extras da comanda (`extras`, já recortados) somam na RECEITA do
 * serviço / profissional (comanda_itens.profissional_id) / cliente da comanda,
 * mas nunca na quantidade — extra não é atendimento (mesma regra das comissões).
 * Extra sem a chave preenchida (ex.: sem profissional) não é atribuído a ninguém.
 * Ordena por receita e depois quantidade; `percentual` é relativo ao 1º.
 */
export function rankingAtendimentos(
  ags: AgendamentoFinRow[],
  por: 'servico' | 'profissional' | 'cliente',
  extras: ServicoExtraFinRow[] = [],
): ItemRanking[] {
  const mapa = new Map<string, { nome: string; quantidade: number; receita: number }>();
  for (const a of ags) {
    if (a.status !== 'concluido') continue;
    const chave = (por === 'servico' ? a.servico_id : por === 'profissional' ? a.profissional_id : a.cliente_id) ?? '__sem__';
    const nome = (por === 'servico' ? a.servico?.nome : por === 'profissional' ? a.profissional?.nome : a.cliente?.nome)
      ?? NOME_PADRAO[por];
    const item = mapa.get(chave) ?? { nome, quantidade: 0, receita: 0 };
    item.quantidade += 1;
    if (!a.pacote_cliente_id) item.receita += valorAtendimentoReceita(a);
    mapa.set(chave, item);
  }
  for (const x of extras) {
    const chave = por === 'servico' ? x.servico_id : por === 'profissional' ? x.profissional_id : x.cliente_id;
    if (!chave) continue;
    const nome = (por === 'servico' ? x.servico?.nome : por === 'profissional' ? x.profissional?.nome : x.cliente?.nome)
      ?? NOME_PADRAO[por];
    const item = mapa.get(chave) ?? { nome, quantidade: 0, receita: 0 };
    item.receita += valorServicoExtra(x);
    mapa.set(chave, item);
  }
  const lista = [...mapa.entries()]
    .map(([chave, v]) => ({ chave, nome: v.nome, quantidade: v.quantidade, receita: arredondar(v.receita), percentual: 0 }))
    .sort((a, b) => b.receita - a.receita || b.quantidade - a.quantidade);
  const max = lista[0]?.receita ?? 0;
  return lista.map(i => ({ ...i, percentual: max > 0 ? (i.receita / max) * 100 : 0 }));
}

/**
 * Receita de serviços extras da comanda por profissional (comanda_itens.profissional_id),
 * para somar ao faturado de cada uma (Equipe). Extra sem profissional não é atribuído.
 */
export function receitaExtrasPorProfissional(extras: Pick<ServicoExtraFinRow, 'profissional_id' | 'valor_unit' | 'quantidade' | 'desconto_rateado'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of extras) {
    if (!x.profissional_id) continue;
    out[x.profissional_id] = (out[x.profissional_id] ?? 0) + valorServicoExtra(x);
  }
  for (const k of Object.keys(out)) out[k] = arredondar(out[k]);
  return out;
}

/** Ajustes de receita de comanda reaberta por profissional (Equipe). Sem profissional não é atribuído. */
export function receitaAjustesPorProfissional(rows: Pick<ReceitaAjusteFinRow, 'profissional_id' | 'valor'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of rows) {
    if (!x.profissional_id) continue;
    out[x.profissional_id] = (out[x.profissional_id] ?? 0) + num(x.valor);
  }
  for (const k of Object.keys(out)) out[k] = arredondar(out[k]);
  return out;
}

export type ResumoMetodo = { metodo: string; valor: number; quantidade: number; percentual: number };

/** Formas de pagamento (pagamentos pagos já recortados ao período). */
export function resumoMetodosPagamento(pags: PagamentoFinRow[]): ResumoMetodo[] {
  const mapa: Record<string, { valor: number; quantidade: number }> = {};
  for (const p of pags) {
    const m = (mapa[p.metodo] ??= { valor: 0, quantidade: 0 });
    m.valor += num(p.valor);
    m.quantidade += 1;
  }
  const total = Object.values(mapa).reduce((s, m) => s + m.valor, 0);
  return Object.entries(mapa)
    .map(([metodo, m]) => ({
      metodo, valor: arredondar(m.valor), quantidade: m.quantidade,
      percentual: total > 0 ? Math.round((m.valor / total) * 100) : 0,
    }))
    .sort((a, b) => b.valor - a.valor);
}

// ── Clientes ───────────────────────────────────────────────────────

/** Clientes com atendimento concluído (com ou sem pacote) nas linhas recebidas. */
export function clientesAtendidosNoPeriodo(ags: Pick<AgendamentoFinRow, 'status' | 'cliente_id'>[]): string[] {
  const ids = new Set<string>();
  for (const a of ags) if (a.status === 'concluido' && a.cliente_id) ids.add(a.cliente_id);
  return [...ids];
}

export type MetricasRetorno = { atendidas: number; retornaram: number; novas: number; pctRetorno: number };

/**
 * "Retornou" = cliente atendida no período que também tinha atendimento
 * concluído ANTES do período (`comHistoricoAntes`, de
 * carregarClientesComHistoricoAntes). Regra única web + mobile.
 */
export function metricasRetorno(
  ags: Pick<AgendamentoFinRow, 'status' | 'cliente_id'>[],
  comHistoricoAntes: Iterable<string>,
): MetricasRetorno {
  const antes = new Set(comHistoricoAntes);
  const ids = clientesAtendidosNoPeriodo(ags);
  const retornaram = ids.filter(id => antes.has(id)).length;
  return {
    atendidas: ids.length,
    retornaram,
    novas: ids.length - retornaram,
    pctRetorno: ids.length > 0 ? Math.round((retornaram / ids.length) * 100) : 0,
  };
}

/**
 * Clientes "sumidas": a última visita concluída ATÉ o fim do período (`fimIso`)
 * foi há mais de `dias` dias (contados em dias de Brasília, até o dia do fim).
 * Quem teve atendimento concluído dentro do período nunca é sumida, pois a
 * última visita cai dentro dele; também não depende da data de hoje, então
 * vale para períodos passados. Regra única — será reaproveitada pelo web na
 * fase Clientes.
 * @param ultimaVisitaPorCliente cliente_id → data_hora_inicio (ISO) da última visita concluída até fimIso.
 */
export function clientesSumidas(
  ultimaVisitaPorCliente: Map<string, string> | Record<string, string>,
  fimIso: string,
  dias = DIAS_SUMIDA,
): number {
  const ultimas = ultimaVisitaPorCliente instanceof Map
    ? [...ultimaVisitaPorCliente.values()]
    : Object.values(ultimaVisitaPorCliente);
  const fimDia = chaveDiaBRT(fimIso);
  let n = 0;
  for (const v of ultimas) if (diasEntre(chaveDiaBRT(v), fimDia) > dias) n++;
  return n;
}

// ── Comissões ──────────────────────────────────────────────────────

/** Alerta do Dashboard: TODAS as comissões pendentes, de qualquer mês. */
export function resumoComissoesPendentes(rows: { valor_comissao: Valor }[]): { quantidade: number; total: number } {
  return {
    quantidade: rows.length,
    total: arredondar(rows.reduce((s, c) => s + num(c.valor_comissao), 0)),
  };
}

export type ResumoComissoesProfissional = {
  /** Σ valor_servico (preço cobrado, não a comissão) — inclui serviços extras da comanda (085). */
  faturamentoBruto: number;
  comissaoTotal: number;
  comissaoPaga: number;
  comissaoPendente: number;
  /** Atendimentos distintos com comissão (só linhas com agendamento_id; extra da comanda não conta). */
  atendimentos: number;
  /** Comissão média por atendimento (arredondada ao real); extras somam no total. */
  comissaoMedia: number;
};

/**
 * Resumo das comissões da própria profissional (linhas já recortadas ao período).
 * Mesma regra de shared/comissoes.ts: comissão de serviço extra da comanda
 * (migration 085, `agendamento_id` nulo) entra no total e no faturamento,
 * mas não conta como atendimento.
 */
export function resumoComissoesProfissional(
  rows: { valor_servico: Valor; valor_comissao: Valor; status: string; agendamento_id: string | null }[],
): ResumoComissoesProfissional {
  const total = rows.reduce((s, c) => s + num(c.valor_comissao), 0);
  const pago = rows.filter(c => c.status === 'pago').reduce((s, c) => s + num(c.valor_comissao), 0);
  const atendimentos = new Set(rows.filter(c => c.agendamento_id).map(c => c.agendamento_id)).size;
  return {
    faturamentoBruto: arredondar(rows.reduce((s, c) => s + num(c.valor_servico), 0)),
    comissaoTotal: arredondar(total),
    comissaoPaga: arredondar(pago),
    comissaoPendente: arredondar(total - pago),
    atendimentos,
    comissaoMedia: atendimentos > 0 ? Math.round(total / atendimentos) : 0,
  };
}

/**
 * "Fat. hoje" da profissional: valor previsto do dia, sem cancelados, faltas nem sessões de pacote.
 * É previsão da agenda: serviço extra só existe depois que a comanda fecha, então não entra aqui.
 * Cada atendimento vale o valor cobrado (`valorCobradoAtendimento`: valor − desconto_rateado da
 * comanda, 090); sem a coluna (`desconto_rateado` ausente) é o próprio `valor`.
 */
export function faturamentoPrevistoDia(
  ags: { valor: Valor; status: string; pacote_cliente_id: string | null; desconto_rateado?: Valor }[],
): number {
  return arredondar(ags
    .filter(a => a.status !== 'cancelado' && a.status !== 'faltou' && !a.pacote_cliente_id)
    .reduce((s, a) => s + valorCobradoAtendimento(a), 0));
}
