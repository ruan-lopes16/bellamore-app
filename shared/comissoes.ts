/**
 * @file comissoes.ts
 * Regras ÚNICAS das telas de comissão de web e mobile: Comissões (gestão e
 * profissional), aba Comissões dos Relatórios e "Pagar" da Equipe.
 * - Fonte: tabela `comissoes` (valor gerado), período por created_at em
 *   Brasília. Nunca recalcular pelo percentual atual da profissional.
 * - "Pagar" = só as pendentes do período exibido (decisão do dono, 2026-10-01).
 */
import { arredondar, num, valorCobradoAtendimento, type Valor } from './kpis-financeiros';
import {
  chaveDiaBRT, chaveMesBRT, contemInstante, instanteMs, rotuloDiaCurto, rotuloMesAno,
  type Limites, type PeriodoComissao,
} from './periodos';

export type ComissaoDetalheRow = {
  id: string;
  profissional_id: string;
  agendamento_id: string | null;
  valor_servico: Valor;
  percentual: Valor;
  valor_comissao: Valor;
  status: string;
  created_at: string;
  comanda_item_id?: string | null;
  /** 110: comissão de ajuste de comanda reaberta ('Ajuste da comanda de DD/MM/AAAA'). */
  ajuste_descricao?: string | null;
  /** Serviço extra da comanda (migration 085): descrição e comanda de origem. */
  item?: { descricao: string | null; comanda?: { fechada_at: string | null; cliente?: { nome: string | null } | null } | null } | null;
  profissional?: { nome: string | null } | null;
  agendamento?: {
    data_hora_inicio: string | null;
    valor?: Valor;
    /** Parte do desconto da comanda (090); ausente antes da 090 = 0. */
    desconto_rateado?: Valor;
    servico?: { nome: string | null; categoria?: string | null; categoria_id?: string | null } | null;
    cliente?: { nome: string | null } | null;
  } | null;
};

export type ComissaoItem = {
  id: string;
  profissionalId: string;
  profissionalNome: string;
  agendamentoId: string | null;
  valorServico: number;
  percentual: number;
  valorComissao: number;
  status: 'pendente' | 'pago';
  criadaEm: string;
  /** Início do atendimento (exibição e agrupamento); null se o atendimento não veio. */
  dataAtendimento: string | null;
  valorAtendimento: number | null;
  servicoNome: string;
  servicoCategoria: string | null;
  servicoCategoriaId: string | null;
  clienteNome: string;
  /** Linha de ajuste de comanda reaberta (110): entra nos valores, não é um serviço feito. */
  ajuste: boolean;
};

/**
 * Converte uma linha crua (numeric vem como string) no formato usado pelas telas.
 * Serviço extra da comanda (085) cujo item/comanda o RLS esconde (extra de uma profissional
 * diferente da do atendimento): mesmo assim sai como "Serviço (extra)", com a data da
 * comissão (`created_at`) em vez de sem data.
 */
export function normalizarComissao(r: ComissaoDetalheRow): ComissaoItem {
  const ag = r.agendamento ?? null;
  const extra = !ag && r.item ? r.item : null;
  // Extra com o embed oculto pelo RLS: sem atendimento e sem item, mas com comanda_item_id
  const extraOculto = !ag && !extra && !!r.comanda_item_id;
  const ehExtra = !!extra || extraOculto;
  const ajuste = r.ajuste_descricao ?? null;
  return {
    id: r.id,
    profissionalId: r.profissional_id,
    profissionalNome: r.profissional?.nome || 'Profissional',
    agendamentoId: r.agendamento_id ?? null,
    valorServico: num(r.valor_servico),
    percentual: num(r.percentual),
    valorComissao: num(r.valor_comissao),
    status: r.status === 'pago' ? 'pago' : 'pendente',
    criadaEm: r.created_at,
    dataAtendimento: ajuste ? r.created_at : ag?.data_hora_inicio ?? extra?.comanda?.fechada_at ?? (ehExtra ? r.created_at : null),
    valorAtendimento: ajuste ? null : ag && ag.valor != null ? valorCobradoAtendimento(ag) : ehExtra ? num(r.valor_servico) : null,
    servicoNome: ajuste ?? (ehExtra ? `${extra?.descricao || 'Serviço'} (extra)` : ag?.servico?.nome || 'Serviço'),
    servicoCategoria: ag?.servico?.categoria ?? null,
    servicoCategoriaId: ag?.servico?.categoria_id ?? null,
    clienteNome: ag?.cliente?.nome || extra?.comanda?.cliente?.nome || '—',
    ajuste: ajuste !== null,
  };
}

export function normalizarComissoes(rows: ComissaoDetalheRow[]): ComissaoItem[] {
  return rows.map(normalizarComissao);
}

export type FiltroComissao = 'todas' | 'pendentes' | 'pagas';
export const FILTROS_COMISSAO: { key: FiltroComissao; label: string }[] = [
  { key: 'todas', label: 'Todas' },
  { key: 'pendentes', label: 'Pendentes' },
  { key: 'pagas', label: 'Pagas' },
];

export function filtrarComissoes(itens: ComissaoItem[], filtro: FiltroComissao): ComissaoItem[] {
  if (filtro === 'pendentes') return itens.filter(c => c.status === 'pendente');
  if (filtro === 'pagas') return itens.filter(c => c.status === 'pago');
  return itens;
}

export type ResumoComissoes = { total: number; pendente: number; pago: number; quantidade: number };

export function resumoComissoes(itens: ComissaoItem[]): ResumoComissoes {
  let total = 0;
  let pendente = 0;
  for (const c of itens) {
    total += c.valorComissao;
    if (c.status === 'pendente') pendente += c.valorComissao;
  }
  const t = arredondar(total);
  const p = arredondar(pendente);
  return { total: t, pendente: p, pago: arredondar(t - p), quantidade: itens.length };
}

export type ComissoesDaProfissional = {
  profissionalId: string;
  nome: string;
  itens: ComissaoItem[];
  /** Valor dos serviços que geraram as comissões do período (com os ajustes). */
  bruto: number;
  /** Serviços feitos: cada serviço conta, inclusive o extra da comanda; ajuste não conta. */
  servicos: number;
  total: number;
  pendente: number;
  pago: number;
  /**
   * Atendimentos distintos com comissão (só as que têm `agendamentoId`). Comissão de serviço
   * extra da comanda (085) entra no total, mas não conta como atendimento.
   */
  atendimentos: number;
  /** Percentual das comissões do período, se for um só; null quando variou. */
  percentual: number | null;
  /** O que "Pagar" marca: as pendentes DESTE período. */
  idsPendentes: string[];
};

/** Um card por profissional (inclusive inativas), maior total primeiro. */
export function comissoesPorProfissional(itens: ComissaoItem[]): ComissoesDaProfissional[] {
  const mapa = new Map<string, ComissaoItem[]>();
  for (const c of itens) {
    const lista = mapa.get(c.profissionalId);
    if (lista) lista.push(c); else mapa.set(c.profissionalId, [c]);
  }
  const out: ComissoesDaProfissional[] = [];
  for (const [profissionalId, doProf] of mapa) {
    const r = resumoComissoes(doProf);
    const percentuais = new Set(doProf.map(c => c.percentual));
    out.push({
      profissionalId,
      nome: doProf[0].profissionalNome,
      itens: doProf,
      bruto: arredondar(doProf.reduce((t, c) => t + c.valorServico, 0)),
      servicos: doProf.filter(c => !c.ajuste).length,
      total: r.total, pendente: r.pendente, pago: r.pago,
      atendimentos: new Set(doProf.filter(c => c.agendamentoId).map(c => c.agendamentoId)).size,
      percentual: percentuais.size === 1 ? doProf[0].percentual : null,
      idsPendentes: doProf.filter(c => c.status === 'pendente').map(c => c.id),
    });
  }
  return out.sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Parte já paga, de 0 a 1, para a barra. Ajuste negativo não passa dos limites. */
export function proporcaoPaga(p: { total: number; pago: number; pendente: number }): number {
  if (p.total <= 0) return p.pendente === 0 ? 1 : 0;
  return Math.min(1, Math.max(0, p.pago / p.total));
}

export type GrupoComissoes = { chave: string; rotulo: string; itens: ComissaoItem[] };

/** Por dia (Dia/Semana/Mês) ou por mês (Trimestre/Semestre/Ano), mais recente primeiro, em Brasília. */
export function agruparComissoesPorData(itens: ComissaoItem[], periodo: PeriodoComissao): GrupoComissoes[] {
  const porMes = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';
  const mapa = new Map<string, ComissaoItem[]>();
  for (const c of itens) {
    const ref = c.dataAtendimento ?? c.criadaEm;
    const chave = porMes ? chaveMesBRT(ref) : chaveDiaBRT(ref);
    const lista = mapa.get(chave);
    if (lista) lista.push(c); else mapa.set(chave, [c]);
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([chave, lista]) => ({ chave, rotulo: porMes ? rotuloMesAno(chave) : rotuloDiaCurto(chave), itens: lista }));
}

export type PendentesDaProfissional = { idsDoPeriodo: string[]; valorDoPeriodo: number; valorAnterior: number };

/** Pendentes separadas em "do período" (o que Pagar marca) e "anteriores ao período" (só aviso). */
export function pendentesPorProfissional(
  rows: { id: string; profissional_id: string; valor_comissao: Valor; created_at: string }[],
  l: Limites,
): Record<string, PendentesDaProfissional> {
  const out: Record<string, PendentesDaProfissional> = {};
  const inicio = instanteMs(l.startIso);
  for (const c of rows) {
    const p = (out[c.profissional_id] ??= { idsDoPeriodo: [], valorDoPeriodo: 0, valorAnterior: 0 });
    if (contemInstante(l, c.created_at)) {
      p.idsDoPeriodo.push(c.id);
      p.valorDoPeriodo += num(c.valor_comissao);
    } else if (instanteMs(c.created_at) < inicio) {
      p.valorAnterior += num(c.valor_comissao);
    }
  }
  for (const p of Object.values(out)) {
    p.valorDoPeriodo = arredondar(p.valorDoPeriodo);
    p.valorAnterior = arredondar(p.valorAnterior);
  }
  return out;
}

/** Pendentes de antes do período, por profissional: o que "Pagar também" marca, à parte do período. */
export function pendentesAnteriores(
  rows: { id: string; profissional_id: string; valor_comissao: Valor; created_at: string }[],
  l: Limites,
): Record<string, { ids: string[]; valor: number }> {
  const out: Record<string, { ids: string[]; valor: number }> = {};
  const inicio = instanteMs(l.startIso);
  for (const c of rows) {
    if (instanteMs(c.created_at) >= inicio) continue;
    const p = (out[c.profissional_id] ??= { ids: [], valor: 0 });
    p.ids.push(c.id);
    p.valor += num(c.valor_comissao);
  }
  for (const p of Object.values(out)) p.valor = arredondar(p.valor);
  return out;
}

export function rotuloPercentualComissao(percentual: number | null): string {
  return percentual == null ? 'vários %' : `${String(percentual).replace('.', ',')}%`;
}

export function textoConfirmarPagamento(nome: string, valorFormatado: string, rotuloPeriodo: string): string {
  return `Marcar como pagas as comissões pendentes de ${nome} em ${rotuloPeriodo} (${valorFormatado})?`;
}

export const MENSAGEM_PAGAMENTO_PARCIAL =
  'Algumas comissões não foram marcadas como pagas (sem permissão ou já estavam pagas). A lista foi atualizada.';
