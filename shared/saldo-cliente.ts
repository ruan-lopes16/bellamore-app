/**
 * @file saldo-cliente.ts
 * Saldo da cliente (spec docs/specs/2026-12-11-saldo-cliente.md). Regras puras de web e app:
 * crédito (pagamento adiantado), ajuste (correção/devolução, só gestora/dona) e quanto a comanda
 * usa. O uso em si é um pagamento com método 'saldo'; o banco grava o movimento (migration 108).
 */

export type MetodoCredito = 'dinheiro' | 'pix' | 'credito' | 'debito';

export const MSG_CREDITO_INVALIDO = 'Informe o valor pago.';
export const MSG_VALIDADE_INVALIDA = 'Informe a validade em dias.';
export const MSG_SALDO_SEM_CLIENTE = 'Para usar saldo, escolha uma cliente cadastrada.';
export const MSG_AJUSTE_ACIMA = 'O valor não pode passar do que resta deste crédito.';
export const ROTULO_SALDO = 'Saldo da cliente';

const DIA_MS = 24 * 60 * 60 * 1000;
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Data de validade do crédito: `pagoEm` + dias. `null` = não expira. */
export function calcularExpiraEm(pagoEmIso: string, validadeDias: number | null): string | null {
  if (validadeDias == null || validadeDias <= 0) return null;
  return new Date(new Date(pagoEmIso).getTime() + validadeDias * DIA_MS).toISOString();
}

/** Validade que cada lançamento traz preenchida, a partir da configuração da empresa. */
export function validadePadrao(e: { saldo_expira_ativo: boolean; saldo_validade_dias: number | null }): number | null {
  return e.saldo_expira_ativo && e.saldo_validade_dias && e.saldo_validade_dias > 0 ? e.saldo_validade_dias : null;
}

export function validarCredito(valor: number): string | null {
  return Number.isFinite(valor) && valor > 0 ? null : MSG_CREDITO_INVALIDO;
}

export type CreditoSaldoInsert = {
  empresa_id: string; cliente_id: string; tipo: 'credito'; valor: number; metodo: MetodoCredito | null;
  parcelas: number; bandeira: string | null; maquininha_id: string | null;
  taxa_perc: number | null; valor_liquido: number | null;
  pago_em: string; expira_em: string | null;
  agendamento_origem_id: string | null; observacao: string | null; created_by: string;
};

/** Linha de crédito, já paga agora. Valor ≤ 0 → null (nenhuma linha). */
export function buildCreditoSaldoInsert(p: {
  empresaId: string; clienteId: string; valor: number; metodo: MetodoCredito | null;
  validadeDias: number | null; agendamentoOrigemId?: string | null; observacao?: string | null;
  taxaPerc?: number | null; parcelas?: number; bandeira?: string | null; maquininhaId?: string | null;
  userId: string;
}, agoraIso: string): CreditoSaldoInsert | null {
  if (validarCredito(p.valor)) return null;
  const cartao = p.metodo === 'credito' || p.metodo === 'debito';
  const taxa = cartao ? (p.taxaPerc ?? null) : null;
  return {
    empresa_id: p.empresaId, cliente_id: p.clienteId, tipo: 'credito', valor: centavos(p.valor),
    metodo: p.metodo,
    parcelas: cartao ? Math.max(1, p.parcelas ?? 1) : 1,
    bandeira: cartao ? (p.bandeira ?? null) : null,
    maquininha_id: cartao ? (p.maquininhaId ?? null) : null,
    taxa_perc: taxa,
    valor_liquido: taxa != null ? centavos(p.valor * (1 - taxa)) : null,
    pago_em: agoraIso,
    expira_em: calcularExpiraEm(agoraIso, p.validadeDias),
    agendamento_origem_id: p.agendamentoOrigemId ?? null,
    observacao: p.observacao?.trim() || null,
    created_by: p.userId,
  };
}

export type AjusteSaldoInsert = {
  empresa_id: string; cliente_id: string; tipo: 'ajuste'; credito_id: string; valor: number; observacao: string;
};

/** Correção/devolução de um crédito (só gestora/dona; a RLS confere). Sai do faturamento na data. */
export function buildAjusteSaldoInsert(p: {
  empresaId: string; clienteId: string; creditoId: string; valor: number; observacao: string;
}): AjusteSaldoInsert {
  return {
    empresa_id: p.empresaId, cliente_id: p.clienteId, tipo: 'ajuste',
    credito_id: p.creditoId, valor: centavos(p.valor), observacao: p.observacao.trim(),
  };
}

/** Quanto a comanda usa de saldo, automaticamente: o menor entre o disponível e o total a pagar. */
export function saldoParaUsar(disponivel: number, totalAPagar: number): number {
  return centavos(Math.max(0, Math.min(disponivel, totalAPagar)));
}

/** Crédito com o restante (RPC saldo_creditos_cliente). */
export type CreditoCliente = {
  credito_id: string; valor: number; restante: number; pago_em: string; expira_em: string | null; vencido: boolean;
};

/** Linha do extrato. */
export type MovimentoSaldo = {
  id: string; tipo: 'credito' | 'uso' | 'ajuste'; valor: number; metodo: string | null;
  pago_em: string | null; expira_em: string | null; created_at: string;
  observacao: string | null; agendamento_origem_id: string | null; credito_id: string | null;
  /** 109: crédito nascido do troco desta comanda (sem a 109, ausente). */
  comanda_origem_id?: string | null;
};

/** Data que o extrato mostra: crédito pela data do pagamento, o resto pela data do movimento. */
export function dataMovimento(m: Pick<MovimentoSaldo, 'tipo' | 'pago_em' | 'created_at'>): string {
  return m.tipo === 'credito' && m.pago_em ? m.pago_em : m.created_at;
}

/** Título de cada linha do extrato. */
export function tituloMovimento(m: Pick<MovimentoSaldo, 'tipo' | 'agendamento_origem_id' | 'comanda_origem_id'>): string {
  if (m.tipo === 'credito' && m.comanda_origem_id) return 'Troco da comanda';
  if (m.tipo === 'credito') return m.agendamento_origem_id ? 'Pago ao agendar' : 'Saldo adicionado';
  if (m.tipo === 'uso') return 'Usado na comanda';
  return 'Correção ou devolução';
}

// ── Regras da migration 109: o que o saldo paga, troco como saldo e repasse da taxa ──────────

/**
 * Regras da empresa (colunas `saldo_paga_*`, `saldo_aceita_troco`, `taxa_repasse_*`). `disponivel`
 * false = a 109 não está no banco (ou a leitura falhou): a comanda segue como na 108 (o saldo paga
 * qualquer item, sem troco como saldo nem repasse) e as telas escondem as opções novas.
 */
export type RegrasSaldo = {
  disponivel: boolean;
  pagaServicos: boolean;
  pagaExtras: boolean;
  pagaProdutos: boolean;
  pagaPacotes: boolean;
  aceitaTroco: boolean;
  repassePermitido: boolean;
  repassePadrao: boolean;
};

/** Sem a 109: o saldo paga tudo (regra da 108); troco e repasse desligados. */
export const REGRAS_SALDO_SEM_109: RegrasSaldo = {
  disponivel: false, pagaServicos: true, pagaExtras: true, pagaProdutos: true, pagaPacotes: true,
  aceitaTroco: false, repassePermitido: false, repassePadrao: false,
};

export const COLUNAS_REGRAS_SALDO =
  'saldo_paga_servicos,saldo_paga_extras,saldo_paga_produtos,saldo_paga_pacotes,saldo_aceita_troco,taxa_repasse_permitido,taxa_repasse_padrao';

export type LinhaRegrasSaldo = Partial<Record<
  'saldo_paga_servicos' | 'saldo_paga_extras' | 'saldo_paga_produtos' | 'saldo_paga_pacotes' |
  'saldo_aceita_troco' | 'taxa_repasse_permitido' | 'taxa_repasse_padrao', boolean | null>>;

/** Linha de `empresas` → regras. Sem a coluna `saldo_paga_servicos` na linha, a 109 não existe. */
export function regrasSaldoDaLinha(l: LinhaRegrasSaldo | null | undefined): RegrasSaldo {
  if (!l || !('saldo_paga_servicos' in l)) return REGRAS_SALDO_SEM_109;
  return {
    disponivel: true,
    pagaServicos: l.saldo_paga_servicos !== false,
    pagaExtras: l.saldo_paga_extras !== false,
    pagaProdutos: l.saldo_paga_produtos !== false,
    pagaPacotes: l.saldo_paga_pacotes !== false,
    aceitaTroco: !!l.saldo_aceita_troco,
    repassePermitido: !!l.taxa_repasse_permitido,
    repassePadrao: !!l.taxa_repasse_padrao,
  };
}

/** Item da comanda como as telas o têm (só o que importa para o limite). */
export type ItemLimiteSaldo = { tipo: 'agendamento' | 'servico' | 'produto' | 'pacote'; valor: number; quantidade: number };

/** O saldo paga este tipo de item? */
export function saldoPagaTipo(tipo: ItemLimiteSaldo['tipo'], r: RegrasSaldo): boolean {
  if (tipo === 'agendamento') return r.pagaServicos;
  if (tipo === 'servico') return r.pagaExtras;
  if (tipo === 'produto') return r.pagaProdutos;
  return r.pagaPacotes;
}

/**
 * Quanto do total o saldo pode pagar: os itens liberados menos a parte deles no desconto
 * (proporcional), limitado ao total. Arredonda para baixo no centavo: o banco rateia o desconto
 * por item e pode diferir em 1 centavo, nunca aceitando menos do que a tela sugere.
 */
export function limiteSaldoComanda(itens: ItemLimiteSaldo[], desconto: number, total: number, r: RegrasSaldo): number {
  const totalOk = Math.max(0, total);
  if (r.pagaServicos && r.pagaExtras && r.pagaProdutos && r.pagaPacotes) return totalOk;
  const linha = (i: ItemLimiteSaldo) => i.tipo === 'agendamento' ? i.valor : centavos(i.valor * i.quantidade);
  const subtotal = itens.reduce((s, i) => s + linha(i), 0);
  const liberado = itens.filter(i => saldoPagaTipo(i.tipo, r)).reduce((s, i) => s + linha(i), 0);
  if (liberado <= 0 || subtotal <= 0) return 0;
  const parteDesconto = desconto > 0 ? desconto * liberado / subtotal : 0;
  return Math.max(0, Math.min(Math.floor((liberado - parteDesconto) * 100 + 1e-6) / 100, totalOk));
}

/** Tipos de item que o saldo paga, em texto ("Paga serviços e serviços extras. Produtos e pacotes não."). */
export function textoTiposSaldo(r: RegrasSaldo): string {
  const sim = [r.pagaServicos && 'serviços', r.pagaExtras && 'serviços extras', r.pagaProdutos && 'produtos', r.pagaPacotes && 'pacotes']
    .filter(Boolean) as string[];
  const nao = [!r.pagaServicos && 'serviços', !r.pagaExtras && 'serviços extras', !r.pagaProdutos && 'produtos', !r.pagaPacotes && 'pacotes']
    .filter(Boolean) as string[];
  const junta = (l: string[]) => l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;
  if (sim.length === 0) return 'O saldo não paga nenhum item.';
  const base = `Paga ${junta(sim)}.`;
  return nao.length > 0 ? `${base} ${junta(nao).replace(/^./, m => m.toUpperCase())} não.` : base;
}

/** Aviso sob o repasse da taxa (web e app, mesmo texto). */
export const TEXTO_REPASSE = 'O acréscimo não entra no faturamento nem na comissão.';
