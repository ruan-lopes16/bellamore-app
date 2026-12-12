export type MetodoPagamentoTaxa = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'cortesia';

export type TaxaReservaInsertPayload = {
  empresa_id: string;
  agendamento_id: string;
  cliente_id: string | null;
  valor: number;
  status: 'pendente' | 'pago';
  paga_em: string | null;
  metodo: MetodoPagamentoTaxa | null;
};

/**
 * Monta o payload de insert de taxas_reserva a partir de um valor e da
 * indicacao explicita, feita na hora do agendamento, de que a taxa ja foi
 * cobrada. Retorna null quando o valor e zero ou negativo (nenhuma linha
 * deve ser criada, mesma regra ja usada para a taxa de cancelamento).
 *
 * `metodo` so e gravado quando `jaCobrada` e verdadeiro — e mesmo assim e
 * opcional (o dado so existe "quando houver", conforme pedido), entao um
 * `metodo` informado com `jaCobrada: false` e descartado em vez de gerar
 * uma taxa 'pendente' com forma de pagamento, que nao faz sentido.
 *
 * `cobrar` (padrao true) e o switch "Cobrar taxa de reserva neste atendimento":
 * falso → null, nenhuma linha, mesmo com valor preenchido.
 */
export function buildTaxaReservaInsert(
  params: {
    empresaId: string;
    agendamentoId: string;
    clienteId: string | null;
    valor: number;
    jaCobrada: boolean;
    metodo?: MetodoPagamentoTaxa | null;
    cobrar?: boolean;
  },
  agoraIso: string,
): TaxaReservaInsertPayload | null {
  if (params.cobrar === false) return null;
  if (params.valor <= 0) return null;
  return {
    empresa_id: params.empresaId,
    agendamento_id: params.agendamentoId,
    cliente_id: params.clienteId,
    valor: params.valor,
    status: params.jaCobrada ? 'pago' : 'pendente',
    paga_em: params.jaCobrada ? agoraIso : null,
    metodo: params.jaCobrada ? (params.metodo ?? null) : null,
  };
}

/**
 * "Cliente pagou adiantado?" ao agendar. Desde 2026-12-11 o valor vira saldo da cliente
 * (shared/saldo-cliente.ts) e pode passar do total do atendimento (ex.: pagou dois atendimentos).
 */
export const MSG_ADIANTADO_INVALIDO = 'Informe o valor pago adiantado.';

export function validarPagamentoAdiantado(valor: number, _totalAtendimento: number): string | null {
  if (!Number.isFinite(valor) || valor <= 0) return MSG_ADIANTADO_INVALIDO;
  return null;
}

/** Linha de `taxas_reserva` do pagamento adiantado: sempre paga agora, com a forma (opcional). */
export function buildPagamentoAdiantadoInsert(
  params: {
    empresaId: string;
    agendamentoId: string;
    clienteId: string | null;
    valor: number;
    metodo?: MetodoPagamentoTaxa | null;
  },
  agoraIso: string,
): TaxaReservaInsertPayload | null {
  return buildTaxaReservaInsert({ ...params, jaCobrada: true }, agoraIso);
}

/**
 * Soma o valor das taxas de reserva pagas cujo agendamento_id esta entre os
 * agendamentos presentes numa comanda.
 */
export function somarTaxasReservaPagas(
  agendamentoIds: string[],
  taxasPagas: { agendamento_id: string; valor: number }[],
): number {
  const idsNaComanda = new Set(agendamentoIds);
  return taxasPagas
    .filter(t => idsNaComanda.has(t.agendamento_id))
    .reduce((soma, t) => soma + t.valor, 0);
}

/**
 * Aplica o desconto de taxa de reserva ja paga sobre o total da comanda,
 * depois do desconto manual. Limitado ao que sobra do subtotal (nunca deixa
 * o total negativo, mesma regra ja usada pelo desconto manual).
 */
export function aplicarDescontoReserva(
  subtotal: number,
  descontoManual: number,
  descontoReserva: number,
): { total: number; descontoReservaAplicado: number } {
  const descontoReservaAplicado = Math.min(
    descontoReserva,
    Math.max(subtotal - descontoManual, 0),
  );
  const total = Math.max(subtotal - descontoManual - descontoReservaAplicado, 0);
  return { total, descontoReservaAplicado };
}
