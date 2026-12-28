/**
 * @file dashboard.ts
 * Regras ÚNICAS do Dashboard de web e mobile (decisões do dono, Fase 2B):
 * - Reconquista (= clientes inativos): última visita concluída há MAIS de 45
 *   dias de Brasília; mais antigas primeiro; até 5.
 * - Aniversariantes: próximos 7 dias (29/02 em ano comum = 28/02); até 8.
 * - Despesas vencendo: pendentes de hoje a hoje+7.
 * - Mês navegável, nunca no futuro.
 */
import { chaveDiaBRT, diasEntre, somarDias, somarMeses, ultimoDiaDoMes, rotuloMesAno } from './periodos';
import { arredondar, variacaoPercentual, type KpisFinanceiros } from './kpis-financeiros';
import { DIAS_EM_RISCO } from './clientes-constantes';

/** Reconquista = o mesmo limite de "em risco" dos segmentos de clientes. */
export const DIAS_RECONQUISTA = DIAS_EM_RISCO;
export const DIAS_ANIVERSARIANTES = 7;
export const DIAS_DESPESAS_VENCENDO = 7;

export type UltimaVisita = { nome: string; ultimaVisita: string; telefone?: string | null };
export type ClienteReconquistar = { clienteId: string; nome: string; ultimaVisita: string; diasSemVisita: number; telefone?: string | null };

export function clientesParaReconquistar(
  ultimas: Map<string, UltimaVisita>, hoje: string, opcoes: { dias?: number; limite?: number } = {},
): ClienteReconquistar[] {
  const dias = opcoes.dias ?? DIAS_RECONQUISTA;
  const lista: ClienteReconquistar[] = [];
  for (const [clienteId, v] of ultimas) {
    const diasSemVisita = diasEntre(chaveDiaBRT(v.ultimaVisita), hoje);
    if (diasSemVisita > dias) lista.push({ clienteId, nome: v.nome, ultimaVisita: v.ultimaVisita, diasSemVisita, telefone: v.telefone });
  }
  return lista
    .sort((a, b) => b.diasSemVisita - a.diasSemVisita || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, opcoes.limite ?? 5);
}

/** cliente_id → data da última visita (entrada de clientesSumidas). */
export function datasDasUltimasVisitas(ultimas: Map<string, UltimaVisita>): Map<string, string> {
  return new Map([...ultimas].map(([id, v]) => [id, v.ultimaVisita] as [string, string]));
}

export type ClienteAniversario = { id: string; nome: string; data_nascimento: string | null; telefone?: string | null };
export type Aniversariante = ClienteAniversario & { diasAte: number; dataAniversario: string; rotulo: string };

function aniversarioNoAno(ano: number, mm: string, dd: string): string {
  const dia = `${ano}-${mm}-${dd}`;
  const ultimo = ultimoDiaDoMes(`${ano}-${mm}`);
  return dia > ultimo ? ultimo : dia;
}

export function aniversariantesProximos(
  clientes: ClienteAniversario[], hoje: string, opcoes: { dias?: number; limite?: number } = {},
): Aniversariante[] {
  const dias = opcoes.dias ?? DIAS_ANIVERSARIANTES;
  const ano = Number(hoje.slice(0, 4));
  const out: Aniversariante[] = [];
  for (const c of clientes) {
    const [, mm = '', dd = ''] = (c.data_nascimento ?? '').split('-');
    if (!/^\d{2}$/.test(mm) || !/^\d{2}$/.test(dd.slice(0, 2))) continue;
    // Só mês 1–12 e dia 1–31; datas malformadas são ignoradas.
    if (Number(mm) < 1 || Number(mm) > 12 || Number(dd.slice(0, 2)) < 1 || Number(dd.slice(0, 2)) > 31) continue;
    let data = aniversarioNoAno(ano, mm, dd.slice(0, 2));
    if (data < hoje) data = aniversarioNoAno(ano + 1, mm, dd.slice(0, 2));
    const diasAte = diasEntre(hoje, data);
    if (diasAte > dias) continue;
    out.push({ ...c, diasAte, dataAniversario: data, rotulo: diasAte === 0 ? '🎂 Hoje!' : diasAte === 1 ? 'Amanhã' : `Em ${diasAte} dias` });
  }
  return out.sort((a, b) => a.diasAte - b.diasAte || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, opcoes.limite ?? 8);
}

export function janelaDespesasVencendo(hoje: string, dias = DIAS_DESPESAS_VENCENDO): { de: string; ate: string } {
  return { de: hoje, ate: somarDias(hoje, dias) };
}

export type ProgressoMeta = { temMeta: boolean; percentual: number; atingida: boolean; faltam: number; acima: number };

/** Meta mensal da EMPRESA (empresas.meta_mensal) contra o faturamento bruto do mês. */
export function progressoMetaEmpresa(bruto: number, meta: number | string | null | undefined): ProgressoMeta {
  const m = Number(meta ?? 0);
  if (!Number.isFinite(m) || m <= 0) return { temMeta: false, percentual: 0, atingida: false, faltam: 0, acima: 0 };
  return {
    temMeta: true,
    percentual: Math.min((bruto / m) * 100, 100),
    atingida: bruto >= m,
    faltam: arredondar(Math.max(m - bruto, 0)),
    acima: arredondar(Math.max(bruto - m, 0)),
  };
}

export function rotuloProgressoMeta(p: ProgressoMeta, fmt: (v: number) => string): string {
  return p.atingida ? `Meta atingida! +${fmt(p.acima)} acima` : `${p.percentual.toFixed(0)}% concluído · faltam ${fmt(p.faltam)}`;
}

export type ComandaNaoFechadaRow = { id: string; data_hora_inicio: string };

/** Linhas em ordem crescente de início (consulta de shared): a 1ª é a mais antiga. */
export function resumoComandasNaoFechadas(rows: ComandaNaoFechadaRow[]): { quantidade: number; maisAntiga: ComandaNaoFechadaRow | null } {
  return { quantidade: rows.length, maisAntiga: rows[0] ?? null };
}

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mês do Dashboard: o pedido se for válido e não futuro; senão o atual. */
export function navegacaoMesDashboard(
  solicitado: string | null | undefined, hoje: string,
): { chave: string; isMesAtual: boolean; isFuturo: boolean; anterior: string; seguinte: string | null } {
  const atual = hoje.slice(0, 7);
  // Meses futuros liberados (pedido do dono, 2026-11-30) até MESES_FUTUROS_DASHBOARD à frente:
  // mostram o que já está agendado (receita prevista e clientes agendadas).
  const limite = somarMeses(atual, MESES_FUTUROS_DASHBOARD);
  const chave = solicitado && RE_MES.test(solicitado) && solicitado <= limite ? solicitado : atual;
  return {
    chave, isMesAtual: chave === atual, isFuturo: chave > atual,
    anterior: somarMeses(chave, -1), seguinte: chave >= limite ? null : somarMeses(chave, 1),
  };
}

/** Quantos meses à frente o Dashboard deixa navegar. */
export const MESES_FUTUROS_DASHBOARD = 12;

export type EstadoTrocaMes = {
  /** Os números na tela não são do mês pedido (ou ainda estão chegando): esmaecer e marcar. */
  atualizando: boolean;
  /** Mês dos números que continuam na tela enquanto o novo carrega (`null` = já são do mês pedido). */
  mesDosNumeros: string | null;
  /** Aviso curto para o indicador ("Atualizando… · mostrando Outubro 2026"); `null` sem troca em curso. */
  aviso: string | null;
};

/**
 * Troca de mês do Dashboard (web e app): o rótulo do mês muda na hora e os números antigos
 * ficam na tela, esmaecidos e marcados, até os novos chegarem. O mês é a identidade da
 * requisição: só valem como "do mês pedido" os números cujo mês é IGUAL ao último pedido;
 * resposta de um clique antigo nunca é apresentada como a do mês novo.
 * `mesDosDados` = mês dos números em tela (`null` = nenhum ainda); `carregando` = há busca em curso.
 */
export function estadoTrocaMesDashboard(p: {
  mesPedido: string; mesDosDados: string | null; carregando: boolean;
}): EstadoTrocaMes {
  const outroMes = p.mesDosDados !== null && p.mesDosDados !== p.mesPedido ? p.mesDosDados : null;
  const atualizando = p.carregando || outroMes !== null;
  if (!atualizando) return { atualizando: false, mesDosNumeros: null, aviso: null };
  return {
    atualizando: true,
    mesDosNumeros: outroMes,
    aviso: outroMes ? `Atualizando… · mostrando ${rotuloMesAno(outroMes)}` : 'Atualizando…',
  };
}

export type CartaoKpiDashboard = {
  id: 'liquido' | 'lucro' | 'comissoes' | 'cancelamento' | 'donaDeve';
  rotulo: string;
  valor: string;
  sub: string | null;
  subDestaque: boolean;
  delta: number | null;
  tom: 'primario' | 'negativo' | 'alerta';
};

/** KPIs do mês do Dashboard — a MESMA lista no web e no app. */
export function cartoesKpiDashboard(
  k: KpisFinanceiros, kAnt: KpisFinanceiros,
  o: { isOwner: boolean; retiradasMes: number; emprestimosAbertos: number; fmt: (v: number) => string },
): CartaoKpiDashboard[] {
  const { fmt } = o;
  const lista: CartaoKpiDashboard[] = [
    { id: 'liquido', rotulo: 'Líquido após taxas', valor: fmt(k.liquidoAposTaxas), sub: null, subDestaque: false, delta: null, tom: 'primario' },
    { id: 'lucro', rotulo: 'Lucro do mês', valor: fmt(k.lucro),
      sub: o.isOwner && o.retiradasMes > 0 ? `Após retiradas ${fmt(arredondar(k.lucro - o.retiradasMes))}` : null,
      subDestaque: false, delta: variacaoPercentual(k.lucro, kAnt.lucro), tom: k.lucro >= 0 ? 'primario' : 'negativo' },
    { id: 'comissoes', rotulo: 'Comissões', valor: fmt(k.comissoes),
      sub: k.comissoesPendentes > 0 ? `${fmt(k.comissoesPendentes)} de ${fmt(k.comissoes)} pendente` : 'Em dia',
      subDestaque: k.comissoesPendentes > 0, delta: null, tom: 'alerta' },
    { id: 'cancelamento', rotulo: '% Cancelamento', valor: `${k.pctCancelamento.toFixed(1).replace('.', ',')}%`,
      sub: k.perdidos > 0 ? `${k.perdidos} perdido(s)` : null, subDestaque: false, delta: null, tom: 'negativo' },
  ];
  if (o.isOwner && o.emprestimosAbertos > 0) {
    lista.push({ id: 'donaDeve', rotulo: 'A dona deve', valor: fmt(o.emprestimosAbertos), sub: 'empréstimos em aberto', subDestaque: false, delta: null, tom: 'alerta' });
  }
  return lista;
}

// ── Badges ─────────────────────────────────────────────────────────

/**
 * Número de um badge a partir de uma contagem (`{ count: 'exact', head: true }`): com erro devolve
 * `null` — a tela nunca mostra número falso (0 ou parcial) por causa de uma consulta que falhou.
 */
export function contagemBadge(r: { count: number | null; error?: unknown }): number | null {
  if (r.error) return null;
  return r.count ?? 0;
}

/** Soma de badges; qualquer parte `null` (erro) → `null` (a tela mantém o número anterior). */
export function somarBadges(partes: (number | null)[]): number | null {
  if (partes.some(p => p === null)) return null;
  return (partes as number[]).reduce((s, p) => s + p, 0);
}

// ── Ritmo do mês ───────────────────────────────────────────────────

/** Antes deste dia o ritmo do mês ainda não diz nada: um dia bom projetaria um mês irreal. */
export const DIA_MINIMO_PROJECAO = 5;

/**
 * Quanto o mês em curso deve fechar, mantido o ritmo dos dias já passados (hoje incluso),
 * arredondado para a centena. `null` sem base (começo do mês, último dia ou nada faturado).
 */
export function projecaoDoMes(bruto: number, hoje: string): number | null {
  const dia = Number(hoje.slice(8, 10));
  const total = Number(ultimoDiaDoMes(hoje.slice(0, 7)).slice(8, 10));
  if (dia < DIA_MINIMO_PROJECAO || dia >= total || !(bruto > 0)) return null;
  return Math.round(bruto / dia * total / 100) * 100;
}

/**
 * Variação contra o MESMO trecho do mês anterior (dia 17 contra dia 17), a partir das duas curvas
 * acumuladas do gráfico. `null` sem base de comparação.
 */
export function variacaoMesmoTrecho(atual: number[], anterior: number[]): number | null {
  if (atual.length === 0 || anterior.length === 0) return null;
  return variacaoPercentual(atual[atual.length - 1], anterior[Math.min(atual.length, anterior.length) - 1]);
}
