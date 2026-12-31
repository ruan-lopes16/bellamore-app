/** Estúdio sorteado e banco que filtra de verdade, para conferir o Assistente sem usar as contas do app. */
import type { ClienteDb } from '@shared/kpis-financeiros-consultas';
import type { PeriodoPedido } from '@shared/assistente/pedido';

/* ── Banco que aplica os filtros, como o PostgREST ── */
export type Linha = Record<string, unknown>;
const ler = (l: Linha, c: string) => c.split('.').reduce<unknown>((o, k) => (o as Linha | null)?.[k], l);
const valor = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : v) as number;
export function bancoReal(tabelas: Record<string, Linha[]>, estranhos: string[] = []) {
  const consultadas = new Set<string>();
  const db = {
    rpc: () => Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'função não existe' } }),
    from(tabela: string) {
      consultadas.add(tabela);
      let linhas = tabelas[tabela] ?? [];
      const ordens: [string, boolean][] = [];
      const f = (fn: (l: Linha) => boolean) => { linhas = linhas.filter(fn); return q; };
      const q: Record<string, (...a: never[]) => unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => f(l => ler(l, c) === v), neq: (c: string, v: unknown) => f(l => ler(l, c) !== v),
        gte: (c: string, v: unknown) => f(l => ler(l, c) != null && valor(ler(l, c)) >= valor(v)), lte: (c: string, v: unknown) => f(l => ler(l, c) != null && valor(ler(l, c)) <= valor(v)),
        lt: (c: string, v: unknown) => f(l => ler(l, c) != null && valor(ler(l, c)) < valor(v)), gt: (c: string, v: unknown) => f(l => ler(l, c) != null && valor(ler(l, c)) > valor(v)),
        in: (c: string, v: unknown[]) => f(l => v.includes(ler(l, c))), is: (c: string, v: unknown) => f(l => (ler(l, c) ?? null) === v),
        not: (c: string, op: string, v: unknown) => f(l => (op === 'is' ? (ler(l, c) ?? null) !== v : !String(v).replace(/[()"]/g, '').split(',').includes(String(ler(l, c))))),
        order: (c: string, o?: { ascending?: boolean }) => { ordens.push([c, o?.ascending !== false]); return q; },
        range: (de: number, ate: number) => {
          const l = [...linhas].sort((a, b) => { for (const [c, asc] of ordens) { const [x, y] = [valor(ler(a, c)), valor(ler(b, c))]; if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1); } return 0; });
          return Promise.resolve({ data: l.slice(de, ate + 1), error: null });
        },
        // Só o saldo da cliente usa `or`, e este estúdio não tem saldo.
        or: () => { if (linhas.length) estranhos.push(`${tabela}.or`); return q; },
      } as never;
      return new Proxy(q, { get: (o, k) => (k === 'then' ? undefined : k in o ? o[k as string] : () => { estranhos.push(`${tabela}.${String(k)}`); return q; }) });
    },
  };
  return { db: db as unknown as ClienteDb, consultadas };
}

/* ── Estúdio sorteado ── */
export const HOJE = '2026-10-17';
export const EQUIPE = [['p1', 'Ana Souza'], ['p2', 'Bia Reis'], ['p3', 'Clara Lima'], ['p4', 'Duda Melo']] as const;
const SERVICOS = ['Limpeza de Pele', 'Lash Lifting', 'Design com Henna', 'Buço', 'Drenagem'];
export function sorteio(semente: number) { let s = semente; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
type Ag = { id: string; empresa_id: string; status: string; valor: number; data_hora_inicio: string; pacote_cliente_id: string | null; profissional_id: string; servico_id: string; cliente_id: string };

export function estudio(semente: number) {
  const r = sorteio(semente);
  const de = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  // Centavos únicos por profissional: um valor das outras na resposta entrega de quem ele é.
  const preco = () => Math.round((30 + r() * 400) * 100) / 100;
  const instante = () => new Date(Date.UTC(2026, 6, 1) + Math.floor(r() * 120 * 86400)* 1000 + Math.floor(r() * 1000)).toISOString();
  /** Venda, pagamento e comanda só existem no passado. */
  const passado = () => { for (;;) { const i = instante(); if (i < '2026-10-17T21') return i; } };
  const agendamentos: Ag[] = Array.from({ length: 900 }, (_, i) => {
    const s = Math.floor(r() * SERVICOS.length), p = de(EQUIPE), c = Math.floor(r() * 60);
    const data = instante();
    return {
      id: `a${String(i).padStart(4, '0')}`, empresa_id: r() < 0.05 ? 'outra' : 'emp', status: data > '2026-10-17T21' ? de(['agendado', 'confirmado', 'cancelado']) : de(['concluido', 'concluido', 'concluido', 'concluido', 'cancelado', 'faltou', 'agendado']),
      valor: preco(), data_hora_inicio: data, pacote_cliente_id: r() < 0.08 ? 'pc' : null, profissional_id: p[0], servico_id: `s${s}`, cliente_id: `c${c}`,
      servico: { nome: SERVICOS[s], categoria: null }, profissional: { nome: p[1], foto_url: null }, cliente: { nome: `Cliente ${c}`, ativo: c !== 7, telefone: null },
    };
  });
  const comanda_itens = Array.from({ length: 80 }, (_, i) => {
    const s = Math.floor(r() * SERVICOS.length), p = de(EQUIPE), c = Math.floor(r() * 60);
    return {
      id: `x${i}`, empresa_id: 'emp', tipo: 'servico', valor_unit: preco(), quantidade: 1 + Math.floor(r() * 2), profissional_id: p[0], servico_id: `s${s}`, servico: { nome: SERVICOS[s], categoria: null }, profissional: { nome: p[1], foto_url: null },
      comanda: { status: r() < 0.9 ? 'fechada' : 'aberta', fechada_at: passado(), clientes_id: `c${c}`, cliente: { nome: `Cliente ${c}` } },
    };
  });
  const comissoes = agendamentos.filter(a => a.status === 'concluido' && a.empresa_id === 'emp').map(a => ({
    id: `k${a.id}`, empresa_id: 'emp', profissional_id: a.profissional_id, valor_servico: a.valor, valor_comissao: Math.round(a.valor * 40) / 100, percentual: 40, status: 'pendente', created_at: a.data_hora_inicio,
    ajuste_descricao: null, agendamento: { servico_id: a.servico_id }, item: null,
  }));
  const vendas = Array.from({ length: 60 }, (_, i) => ({ id: `v${i}`, empresa_id: 'emp', valor_final: preco(), created_at: passado() }));
  const pagamentos = Array.from({ length: 200 }, (_, i) => { const v = preco(); return { id: `g${i}`, empresa_id: 'emp', status: r() < 0.95 ? 'pago' : 'estornado', metodo: de(['pix', 'dinheiro', 'credito', 'debito']), valor: v, valor_liquido: v - 1, created_at: passado() }; });
  const despesas = Array.from({ length: 40 }, (_, i) => ({ id: `d${i}`, empresa_id: 'emp', valor: preco(), categoria: 'Aluguel', status: r() < 0.8 ? 'pago' : 'pendente', data_pagamento: passado().slice(0, 10) }));
  const empresa_membros = EQUIPE.map(([id, nome]) => ({ id: `m${id}`, empresa_id: 'emp', user_id: id, ativo: true, user: { nome } }));
  const servicos = SERVICOS.map((nome, i) => ({ id: `s${i}`, empresa_id: 'emp', nome, ativo: true, preco: 100 + i, custo: 5, duracao_minutos: 60, insumos: [] }));
  return { agendamentos, comanda_itens, comissoes, vendas, pagamentos, despesas, empresa_membros, servicos };
}

/* ── Soma de referência, sem usar nada do app ── */
export const diaBR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
/** Mês e trimestre vão até o fim do mês, como no Financeiro: horário futuro já cancelado conta. */
export const PERIODOS: [PeriodoPedido, string, string][] = [
  [{ chave: 'hoje' }, HOJE, HOJE], [{ chave: 'semana' }, '2026-10-11', HOJE], [{ chave: 'mes' }, '2026-10-01', '2026-10-31'], [{ chave: 'mes_anterior' }, '2026-09-01', '2026-09-30'],
  [{ chave: 'trimestre' }, '2026-08-01', '2026-10-31'], [{ chave: 'custom', ini: '2026-08-31', fim: '2026-09-02' }, '2026-08-31', '2026-09-02'],
];
export const centavos = (n: number) => Math.round(n * 100);
export type E = ReturnType<typeof estudio>;
export function somar(e: E, ini: string, fim: string, quem?: string) {
  const no = (iso: string) => diaBR(iso) >= ini && diaBR(iso) <= fim;
  const ags = e.agendamentos.filter(a => a.empresa_id === 'emp' && no(a.data_hora_inicio) && (!quem || a.profissional_id === quem));
  const feitos = ags.filter(a => a.status === 'concluido');
  const extras = e.comanda_itens.filter(x => x.comanda.status === 'fechada' && no(x.comanda.fechada_at) && (!quem || x.profissional_id === quem));
  const servicos = feitos.filter(a => !a.pacote_cliente_id).reduce((s, a) => s + centavos(a.valor), 0) + extras.reduce((s, x) => s + centavos(x.valor_unit) * x.quantidade, 0);
  const comissoes = e.comissoes.filter(c => no(c.created_at) && (!quem || c.profissional_id === quem)).reduce((s, c) => s + centavos(c.valor_comissao), 0);
  const vendas = e.vendas.filter(v => no(v.created_at)).reduce((s, v) => s + centavos(v.valor_final), 0);
  return { feitos: feitos.length, faltas: ags.filter(a => a.status === 'faltou').length, cancelados: ags.filter(a => a.status === 'cancelado').length, servicos, comissoes, vendas };
}
