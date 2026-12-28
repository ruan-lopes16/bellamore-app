/**
 * @file relatorios.ts
 * Regras ÚNICAS das abas dos Relatórios (web e mobile). Os números vêm de
 * calcularKpisFinanceiros; aqui ficam as listas que as duas telas desenham
 * (cartões, resumo financeiro) e os rankings das abas.
 */
import {
  arredondar, num, valorAtendimentoReceita, valorServicoExtra, variacaoPercentual as variacaoPercentualBase, type DadosFinanceiros, type KpisFinanceiros, type Valor,
} from './kpis-financeiros';
import { ROTULO_COMPARACAO, chaveDiaBRT, chaveMesBRT, diaDaSemana, horaBRT, instanteMs, type PeriodoRelatorio } from './periodos';

export type AbaRelatorio = 'financeiro' | 'servicos' | 'equipe' | 'clientes' | 'estoque' | 'comissoes' | 'avaliacoes';

export const ABAS_RELATORIO: { key: AbaRelatorio; label: string }[] = [
  { key: 'financeiro', label: 'Financeiro' },
  { key: 'servicos', label: 'Serviços' },
  { key: 'equipe', label: 'Equipe' },
  { key: 'clientes', label: 'Clientes' },
  { key: 'estoque', label: 'Estoque' },
  { key: 'comissoes', label: 'Comissões' },
  { key: 'avaliacoes', label: 'Avaliações' },
];

/**
 * Índices (0-based) dos pontos do gráfico que mostram rótulo no eixo.
 * Até `max` pontos: todos. Acima disso: o 1º, o último e o de cada 5º dia
 * (índices 4, 9, 14...), exceto os que ficariam colados no último (evita
 * "30" e "31" sobrepostos). Sempre em ordem crescente e sem repetição.
 */
export function rotulosEixoVisiveis(n: number, max = 10): number[] {
  if (!Number.isFinite(n) || n <= 0) return [];
  const total = Math.floor(n);
  if (total <= max) return Array.from({ length: total }, (_, i) => i);
  const ultimo = total - 1;
  const idx: number[] = [0];
  for (let i = 4; i < ultimo - 1; i += 5) idx.push(i);
  idx.push(ultimo);
  return idx;
}

export type ItemRankingSimples ={ nome: string; valor: number; qtd: number; pct: number };

/** Despesas PAGAS do período por categoria (sem categoria = 'Outros'); pct relativo à maior. */
export function rankingDespesasPorCategoria(despesas: { valor: Valor; categoria: string | null }[]): ItemRankingSimples[] {
  const mapa = new Map<string, { valor: number; qtd: number }>();
  for (const d of despesas) {
    const chave = d.categoria || 'Outros';
    const item = mapa.get(chave) ?? { valor: 0, qtd: 0 };
    item.valor += num(d.valor);
    item.qtd += 1;
    mapa.set(chave, item);
  }
  const lista = [...mapa.entries()]
    .map(([nome, v]) => ({ nome, valor: arredondar(v.valor), qtd: v.qtd, pct: 0 }))
    .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  const max = lista[0]?.valor ?? 0;
  return lista.map(i => ({ ...i, pct: max > 0 ? (i.valor / max) * 100 : 0 }));
}

/** Comissão gerada por profissional (linhas já recortadas ao período). */
export function comissaoPorProfissional(comissoes: { profissional_id: string; valor_comissao: Valor }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of comissoes) out[c.profissional_id] = (out[c.profissional_id] ?? 0) + num(c.valor_comissao);
  for (const k of Object.keys(out)) out[k] = arredondar(out[k]);
  return out;
}

export type MovEstoqueRow = { produto_id: string; quantidade: Valor; produto: { nome: string | null; preco_custo: Valor } | null };
export type ItemInsumo = { produtoId: string; nome: string; qtd: number; custo: number; pct: number };
export type ResumoInsumos = { ranking: ItemInsumo[]; custoTotal: number; custoMedioPorAtendimento: number | null };

/**
 * Insumos consumidos: ranking (top `limite`) por quantidade ou por custo; custo total sobre TODAS as saídas.
 * Por custo dá para comparar gramas com unidades; sem nenhum custo cadastrado, volta à quantidade.
 */
export function resumoInsumos(movs: MovEstoqueRow[], atendimentos: number, limite = 10, ordem: 'qtd' | 'custo' = 'qtd'): ResumoInsumos {
  const mapa = new Map<string, { nome: string; qtd: number; custo: number }>();
  for (const m of movs) {
    const item = mapa.get(m.produto_id) ?? { nome: m.produto?.nome || 'Produto', qtd: 0, custo: 0 };
    const qtd = num(m.quantidade);
    item.qtd += qtd;
    item.custo += qtd * num(m.produto?.preco_custo);
    mapa.set(m.produto_id, item);
  }
  const medida = ordem === 'custo' && [...mapa.values()].some(i => i.custo > 0) ? 'custo' : 'qtd';
  const todos = [...mapa.entries()].map(([produtoId, v]) => ({ produtoId, ...v }))
    .sort((a, b) => b[medida] - a[medida] || b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR'));
  const top = todos.slice(0, limite);
  const maior = top[0]?.[medida] ?? 0;
  const custoTotal = arredondar(todos.reduce((s, i) => s + i.custo, 0));
  return {
    ranking: top.map(i => ({ ...i, custo: arredondar(i.custo), pct: maior > 0 ? (i[medida] / maior) * 100 : 0 })),
    custoTotal,
    custoMedioPorAtendimento: atendimentos > 0 ? arredondar(custoTotal / atendimentos) : null,
  };
}

export type AvaliacaoRow = {
  nota: number;
  comentario: string | null;
  created_at: string;
  profissional_id: string | null;
  profissional: { user: { nome: string | null } | null } | null;
  cliente: { nome: string | null } | null;
};
export type ResumoAvaliacoes = {
  notaMedia: number | null; total: number; comNota5: number; pctNota5: number | null;
  ranking: { nome: string; media: number; qtd: number }[];
};

export function resumoAvaliacoes(avs: AvaliacaoRow[]): ResumoAvaliacoes {
  if (avs.length === 0) return { notaMedia: null, total: 0, comNota5: 0, pctNota5: null, ranking: [] };
  const mapa = new Map<string, { nome: string; soma: number; qtd: number }>();
  for (const a of avs) {
    const chave = a.profissional_id ?? '__sem__';
    const item = mapa.get(chave) ?? { nome: a.profissional?.user?.nome || 'Sem profissional', soma: 0, qtd: 0 };
    item.soma += a.nota;
    item.qtd += 1;
    mapa.set(chave, item);
  }
  const comNota5 = avs.filter(a => a.nota === 5).length;
  return {
    notaMedia: avs.reduce((s, a) => s + a.nota, 0) / avs.length,
    total: avs.length,
    comNota5,
    pctNota5: Math.round((comNota5 / avs.length) * 100),
    ranking: [...mapa.values()].map(v => ({ nome: v.nome, media: v.soma / v.qtd, qtd: v.qtd }))
      .sort((a, b) => b.media - a.media || b.qtd - a.qtd),
  };
}

export type CartaoKpiRelatorio = {
  id: 'bruto' | 'cartao' | 'liquido' | 'lucro' | 'aposRetiradas' | 'atendimentos' | 'ticket'
    | 'comparecimento' | 'cancelamento' | 'taxas' | 'comissoes';
  rotulo: string;
  valor: string;
  sub: string | null;
  delta: number | null;
  rotuloDelta: string | null;
  /** Valor "ruim" (vermelho): saídas e resultados negativos. */
  negativo: boolean;
};

/** Subtítulo do cartão "Faturamento bruto": o que além dos atendimentos entrou (vendas, serviços extras). */
function subBruto(k: KpisFinanceiros, fmt: (v: number) => string): string | null {
  // Só os meses ao vivo: num mês importado inteiro as avulsas já estão no bruto importado.
  const a = k.avulsasForaDoFechamento;
  const partes: string[] = [];
  if (a.vendas > 0) partes.push(`${fmt(a.vendas)} em vendas`);
  if (a.servicosExtras > 0) partes.push(`${fmt(a.servicosExtras)} em serviços extras`);
  return partes.length > 0 ? `inc. ${partes.join(' + ')}` : null;
}

/** 97.6 vira '97,6%'. */
export const pct1 = (n: number): string => `${n.toFixed(1).replace('.', ',')}%`;

/** Grade de KPIs dos Relatórios — a MESMA lista no web e no app. */
export function cartoesKpiRelatorio(
  k: KpisFinanceiros, kAnt: KpisFinanceiros,
  o: { periodo: PeriodoRelatorio; isOwner: boolean; retiradasPeriodo: number; fmt: (v: number) => string },
): CartaoKpiRelatorio[] {
  const { fmt } = o;
  const rd = ROTULO_COMPARACAO[o.periodo];
  // Visão Geral não tem período anterior: sem variação nos cartões.
  const semComparacao = o.periodo === 'geral';
  const variacaoPercentual = (a: number, b: number) => (semComparacao ? null : variacaoPercentualBase(a, b));
  const base = { sub: null, delta: null, rotuloDelta: null, negativo: false };
  const lista: CartaoKpiRelatorio[] = [{
    ...base, id: 'bruto', rotulo: 'Faturamento bruto', valor: fmt(k.bruto),
    sub: subBruto(k, fmt),
    delta: variacaoPercentual(k.bruto, kAnt.bruto), rotuloDelta: rd,
  }];
  if (k.taxasCartao > 0) lista.push({ ...base, id: 'cartao', rotulo: 'Taxas de cartão', valor: fmt(k.taxasCartao), negativo: true });
  lista.push({ ...base, id: 'liquido', rotulo: 'Líquido após taxas', valor: fmt(k.liquidoAposTaxas) });
  lista.push({ ...base, id: 'lucro', rotulo: 'Lucro real', valor: fmt(k.lucro), negativo: k.lucro < 0 });
  if (o.isOwner && o.retiradasPeriodo > 0) {
    const apos = arredondar(k.lucro - o.retiradasPeriodo);
    lista.push({ ...base, id: 'aposRetiradas', rotulo: 'Resultado após retiradas', valor: fmt(apos),
      sub: `(−) ${fmt(o.retiradasPeriodo)} da dona`, negativo: apos < 0 });
  }
  lista.push({ ...base, id: 'atendimentos', rotulo: 'Atendimentos', valor: String(k.atendimentos), sub: 'concluídos',
    delta: variacaoPercentual(k.atendimentos, kAnt.atendimentos), rotuloDelta: rd });
  lista.push({ ...base, id: 'ticket', rotulo: 'Ticket médio', valor: fmt(k.ticketMedio),
    delta: variacaoPercentual(k.ticketMedio, kAnt.ticketMedio), rotuloDelta: rd });
  lista.push({ ...base, id: 'comparecimento', rotulo: 'Taxa comparecimento', valor: pct1(k.pctComparecimento) });
  lista.push({ ...base, id: 'cancelamento', rotulo: 'Taxa de cancelamento',
    valor: k.totalAgendamentos > 0 ? pct1(k.pctCancelamento) : '—',
    sub: k.perdidos > 0 ? `${k.perdidos} perdido(s)` : null, negativo: true });
  const av = k.avulsasForaDoFechamento;
  const taxas = arredondar(av.taxasCancelamento + av.taxasReserva);
  if (taxas > 0) lista.push({ ...base, id: 'taxas', rotulo: 'Taxas (cancel. + reserva)', valor: fmt(taxas),
    sub: av.taxasReserva > 0 ? 'reserva fora das comandas' : null });
  lista.push({ ...base, id: 'comissoes', rotulo: 'Total comissões', valor: fmt(k.comissoes),
    sub: k.comissoesPendentes > 0 ? `${fmt(k.comissoesPendentes)} pendentes` : 'Em dia' });
  return lista;
}

export type LinhaResumoFinanceiro = {
  id: 'servicos' | 'servicosExtras' | 'vendas' | 'taxas' | 'saldoClientes' | 'ajustesComandas' | 'bruto' | 'cartao' | 'comissoes' | 'despesas' | 'lucro' | 'retiradas' | 'aposRetiradas';
  rotulo: string;
  valor: number;
  tipo: 'entrada' | 'total' | 'saida' | 'resultado';
};

/**
 * Linhas do bloco "Resumo financeiro" (aba Financeiro) — mesma ordem e textos. Extras, vendas e
 * taxas só dos meses ao vivo: num mês importado inteiro elas estão no fechamento (a tela mostra
 * notaAvulsasNoFechamento).
 */
export function linhasResumoFinanceiro(
  k: KpisFinanceiros, o: { isOwner: boolean; retiradasPeriodo: number },
): LinhaResumoFinanceiro[] {
  const a = k.avulsasForaDoFechamento;
  const l: LinhaResumoFinanceiro[] = [{ id: 'servicos', rotulo: 'Serviços concluídos', valor: k.receitaServicos, tipo: 'entrada' }];
  if (a.servicosExtras > 0) {
    l.push({ id: 'servicosExtras', rotulo: 'Serviços extras', valor: a.servicosExtras, tipo: 'entrada' });
  }
  if (a.vendas > 0) l.push({ id: 'vendas', rotulo: 'Vendas avulsas', valor: a.vendas, tipo: 'entrada' });
  const taxas = arredondar(a.taxasCancelamento + a.taxasReserva);
  if (taxas > 0) l.push({ id: 'taxas', rotulo: 'Taxas (cancel. + reserva fora das comandas)', valor: taxas, tipo: 'entrada' });
  if (a.saldoClientes !== 0) l.push({ id: 'saldoClientes', rotulo: 'Saldo de clientes', valor: a.saldoClientes, tipo: 'entrada' });
  if (a.ajustesComandas !== 0) l.push({ id: 'ajustesComandas', rotulo: 'Ajustes de comandas', valor: a.ajustesComandas, tipo: 'entrada' });
  l.push(
    { id: 'bruto', rotulo: '= Faturamento bruto', valor: k.bruto, tipo: 'total' },
    { id: 'cartao', rotulo: '(−) Taxas de cartão', valor: k.taxasCartao, tipo: 'saida' },
    { id: 'comissoes', rotulo: '(−) Comissões', valor: k.comissoes, tipo: 'saida' },
    { id: 'despesas', rotulo: '(−) Despesas', valor: k.despesas, tipo: 'saida' },
    { id: 'lucro', rotulo: 'Lucro real', valor: k.lucro, tipo: 'resultado' },
  );
  if (o.isOwner && o.retiradasPeriodo > 0) {
    l.push(
      { id: 'retiradas', rotulo: '(−) Retiradas da dona', valor: o.retiradasPeriodo, tipo: 'saida' },
      { id: 'aposRetiradas', rotulo: 'Resultado após retiradas', valor: arredondar(k.lucro - o.retiradasPeriodo), tipo: 'resultado' },
    );
  }
  return l;
}

/** Rótulo de status da linha de serviço extra na exportação da aba Financeiro. */
export const STATUS_SERVICO_EXTRA = 'Serviço extra';

/**
 * Linhas da exportação da aba Financeiro dos Relatórios (web e app): os
 * atendimentos concluídos + os serviços extras da comanda (receita desde
 * 2026-10-08, data = fechamento da comanda), em ordem cronológica. Valor = o que
 * entrou na receita (com a parte do desconto da comanda já tirada, migration 090).
 * `d` já recortado ao período (recortarDados). Extras de mês com fechamento importado
 * (`mesesComFechamento`, de calcularKpisFinanceiros) ficam de fora: estão no fechamento.
 */
export function linhasAtendimentosRelatorio(
  d: Pick<DadosFinanceiros, 'agendamentos' | 'servicosExtras'>,
  mesesComFechamento: string[] = [],
): { inicio: string; cliente: string | null; servico: string | null; valor: number; status: string }[] {
  const importados = new Set(mesesComFechamento);
  const ags = d.agendamentos.filter(a => a.status === 'concluido').map(a => ({
    inicio: a.data_hora_inicio, cliente: a.cliente?.nome ?? null, servico: a.servico?.nome ?? null,
    valor: arredondar(valorAtendimentoReceita(a)), status: a.status,
  }));
  const extras = d.servicosExtras.filter(x => !importados.has(chaveMesBRT(x.fechada_at))).map(x => ({
    inicio: x.fechada_at, cliente: x.cliente?.nome ?? null, servico: x.servico?.nome ?? x.descricao ?? null,
    valor: arredondar(valorServicoExtra(x)), status: STATUS_SERVICO_EXTRA,
  }));
  return [...ags, ...extras].sort((a, b) => instanteMs(a.inicio) - instanteMs(b.inicio));
}

// ── Horários do período ─────────────────────────────────────────────

/** Atendimento reduzido ao que o mapa de horários e as horas por profissional precisam. */
export type HorarioRow = { profissional_id: string | null; status: string; data_hora_inicio: string; data_hora_fim: string | null };

export type MapaHorarios = {
  /** 'diaDaSemana-hora' (domingo = 0) → atendimentos que ocuparam aquela hora, no período inteiro. */
  celulas: Record<string, number>;
  /** Maior valor das células (0 = nenhum atendimento). */
  maior: number;
  pico: { dia: number; hora: number; atendimentos: number } | null;
  /** Colunas: das 8h às 19h, ou mais quando há atendimento fora disso. */
  horas: number[];
  /** Linhas: segunda a sábado; domingo só entra se teve atendimento. */
  dias: number[];
};

const PRIMEIRA_HORA = 8;
const ULTIMA_HORA = 19;

/**
 * Quando o estúdio enche: em cada hora da semana, quantos atendimentos estavam acontecendo
 * (Brasília). Quem vai das 9h às 11h conta às 9h e às 10h. Cancelado e falta não contam.
 */
export function mapaDeHorarios(ags: HorarioRow[]): MapaHorarios {
  const celulas: Record<string, number> = {};
  for (const a of ags) {
    if (a.status === 'cancelado' || a.status === 'faltou') continue;
    const dia = diaDaSemana(chaveDiaBRT(a.data_hora_inicio));
    const [h, m] = horaBRT(a.data_hora_inicio).split(':').map(Number);
    const inicio = h * 60 + m;
    const duracao = a.data_hora_fim ? (instanteMs(a.data_hora_fim) - instanteMs(a.data_hora_inicio)) / 60000 : 0;
    // O que passa da meia-noite fica no dia em que começou.
    const fim = Math.min(Math.max(inicio + duracao, inicio + 1), 24 * 60);
    for (let hora = Math.floor(inicio / 60); hora * 60 < fim; hora++) {
      const chave = `${dia}-${hora}`;
      celulas[chave] = (celulas[chave] ?? 0) + 1;
    }
  }
  let pico: MapaHorarios['pico'] = null;
  let primeira = PRIMEIRA_HORA;
  let ultima = ULTIMA_HORA;
  let domingo = false;
  for (const [chave, n] of Object.entries(celulas)) {
    const [dia, hora] = chave.split('-').map(Number);
    primeira = Math.min(primeira, hora);
    ultima = Math.max(ultima, hora);
    if (dia === 0) domingo = true;
    if (!pico || n > pico.atendimentos || (n === pico.atendimentos && (dia < pico.dia || (dia === pico.dia && hora < pico.hora)))) {
      pico = { dia, hora, atendimentos: n };
    }
  }
  return {
    celulas, pico, maior: pico?.atendimentos ?? 0,
    horas: Array.from({ length: ultima - primeira + 1 }, (_, i) => primeira + i),
    dias: domingo ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6],
  };
}

/** Horas atendendo por dia trabalhado, por profissional (só concluídos; uma casa decimal). */
export function horasPorDiaTrabalhado(ags: HorarioRow[]): Record<string, number> {
  const mapa: Record<string, { minutos: number; dias: Set<string> }> = {};
  for (const a of ags) {
    if (a.status !== 'concluido' || !a.profissional_id || !a.data_hora_fim) continue;
    const p = (mapa[a.profissional_id] ??= { minutos: 0, dias: new Set() });
    p.minutos += Math.max(0, (instanteMs(a.data_hora_fim) - instanteMs(a.data_hora_inicio)) / 60000);
    p.dias.add(chaveDiaBRT(a.data_hora_inicio));
  }
  return Object.fromEntries(Object.entries(mapa).map(([id, p]) => [id, Math.round((p.minutos / 60 / p.dias.size) * 10) / 10]));
}

// ── Produtos vendidos ───────────────────────────────────────────────

/** Venda com seus itens (avulsa ou da comanda). `desconto` é da venda inteira. */
export type VendaComItensRow = {
  desconto: Valor;
  itens: { produto_id: string | null; quantidade: Valor; preco_unitario: Valor; produto: { nome: string | null } | null }[];
};
export type ProdutoVendido = { produtoId: string; nome: string; qtd: number; valor: number };

/** Produtos mais vendidos, do maior valor para o menor. O desconto da venda é dividido entre os itens. */
export function produtosMaisVendidos(vendas: VendaComItensRow[]): { ranking: ProdutoVendido[]; total: number } {
  const mapa = new Map<string, { nome: string; qtd: number; valor: number }>();
  for (const v of vendas) {
    const cheio = v.itens.reduce((s, i) => s + num(i.quantidade) * num(i.preco_unitario), 0);
    const parte = cheio > 0 ? Math.max(0, cheio - num(v.desconto)) / cheio : 1;
    for (const i of v.itens) {
      const id = i.produto_id ?? '__sem__';
      const item = mapa.get(id) ?? { nome: i.produto?.nome || 'Produto', qtd: 0, valor: 0 };
      item.qtd += num(i.quantidade);
      item.valor += num(i.quantidade) * num(i.preco_unitario) * parte;
      mapa.set(id, item);
    }
  }
  const ranking = [...mapa.entries()].map(([produtoId, v]) => ({ produtoId, ...v, valor: arredondar(v.valor) }))
    .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { ranking, total: arredondar([...mapa.values()].reduce((s, v) => s + v.valor, 0)) };
}
