import { describe, expect, it } from 'vitest';
import { calcularKpisFinanceiros, mediaDaSerie, serieFaturamentoPorDia } from '@shared/kpis-financeiros';
import { limitesDoPeriodo, limitesMes } from '@shared/periodos';
import { horasPorDiaTrabalhado, mapaDeHorarios, pct1, produtosMaisVendidos, type HorarioRow } from '@shared/relatorios';
import { carregarHorariosPeriodo, carregarProdutosVendidos } from '@shared/relatorios-consultas';
import { fixtureSetembro } from './fixtures/kpis-setembro-2026';
import { fakeDb, opsDe } from './fixtures/fake-db';

const SET = limitesMes('2026-09');
/** Horário de Brasília (UTC−3) em 'yyyy-MM-ddTHH:mm'. */
const brt = (s: string) => new Date(`${s}:00-03:00`).toISOString();
const ag = (ini: string, fim: string | null, extra: Partial<HorarioRow> = {}): HorarioRow =>
  ({ profissional_id: 'ana', status: 'concluido', data_hora_inicio: brt(ini), data_hora_fim: fim && brt(fim), ...extra });

describe('setas do mês nos Relatórios', () => {
  it('mesOffset anda o mês e a comparação junto', () => {
    const p = limitesDoPeriodo('mes', '2026-01-31', { mesOffset: -1 });
    expect([p.atual.startDate, p.atual.endDate, p.anterior.startDate]).toEqual(['2025-12-01', '2025-12-31', '2025-11-01']);
  });
  it('−1 e +1 dão o mesmo que os antigos "Mês anterior" e "Próximo mês"', () => {
    const h = '2026-12-17';
    expect(limitesDoPeriodo('mes', h, { mesOffset: -1 })).toEqual(limitesDoPeriodo('mes_anterior', h));
    expect(limitesDoPeriodo('mes', h, { mesOffset: 1 })).toEqual(limitesDoPeriodo('proximo_mes', h));
    expect(limitesDoPeriodo('mes', h)).toEqual(limitesDoPeriodo('mes', h, { mesOffset: 0 }));
  });
});

describe('faturamento por dia', () => {
  it('um ponto por dia, com a soma igual ao bruto do mês', () => {
    const dados = fixtureSetembro();
    const serie = serieFaturamentoPorDia(dados, SET);
    expect(serie).toHaveLength(30);
    expect([serie[0].chave, serie[0].rotulo, serie[29].rotulo]).toEqual(['2026-09-01', '1', '30']);
    expect(serie.reduce((s, p) => s + p.valor, 0)).toBeCloseTo(calcularKpisFinanceiros(dados, SET).bruto, 2);
  });
  it('a média ignora os dias sem movimento', () => {
    expect(mediaDaSerie([{ valor: 0 }, { valor: 100 }, { valor: 50 }, { valor: 0 }])).toBe(75);
    expect(mediaDaSerie([{ valor: 0 }])).toBe(0);
    expect(mediaDaSerie([])).toBe(0);
  });
});

describe('quando o estúdio enche', () => {
  it('conta cada hora ocupada em Brasília, sem cancelado nem falta', () => {
    const m = mapaDeHorarios([
      ag('2026-12-17T09:00', '2026-12-17T11:00'),
      ag('2026-12-17T09:30', '2026-12-17T10:00'),
      ag('2026-12-17T09:00', '2026-12-17T10:00', { status: 'cancelado' }),
      ag('2026-12-17T09:00', '2026-12-17T10:00', { status: 'faltou' }),
    ]);
    expect(m.celulas).toEqual({ '4-9': 2, '4-10': 1 });   // quinta; quem termina às 11h não ocupa as 11h
    expect(m.pico).toEqual({ dia: 4, hora: 9, atendimentos: 2 });
    expect(m.maior).toBe(2);
    expect([m.horas[0], m.horas.at(-1)]).toEqual([8, 19]);
    expect(m.dias).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('abre a grade para domingo e para horários fora das 8h às 19h', () => {
    const m = mapaDeHorarios([ag('2026-12-20T06:30', '2026-12-20T07:00'), ag('2026-12-18T21:00', null)]);
    expect(m.dias[0]).toBe(0);
    expect([m.horas[0], m.horas.at(-1)]).toEqual([6, 21]);
  });
  it('o que cruza a meia-noite fica no dia em que começou; sem nada, sem pico', () => {
    expect(mapaDeHorarios([ag('2026-12-18T23:00', '2026-12-19T01:00')]).celulas).toEqual({ '5-23': 1 });
    expect(mapaDeHorarios([])).toMatchObject({ celulas: {}, pico: null, maior: 0 });
  });
});

describe('horas por dia trabalhado', () => {
  it('soma as horas dos concluídos e divide pelos dias com atendimento', () => {
    expect(horasPorDiaTrabalhado([
      ag('2026-12-17T09:00', '2026-12-17T11:00'), ag('2026-12-17T14:00', '2026-12-17T15:30'), ag('2026-12-18T09:00', '2026-12-18T10:00'),
      ag('2026-12-19T09:00', '2026-12-19T12:00', { status: 'agendado' }),
      ag('2026-12-18T09:00', '2026-12-18T10:00', { profissional_id: 'bia' }),
      ag('2026-12-18T09:00', '2026-12-18T10:00', { profissional_id: null }),
    ])).toEqual({ ana: 2.3, bia: 1 });   // 4h30 em 2 dias = 2,25 h
  });
});

describe('produtos mais vendidos', () => {
  const item = (id: string | null, quantidade: number, preco_unitario: number) =>
    ({ produto_id: id, quantidade, preco_unitario, produto: id ? { nome: id.toUpperCase() } : null });
  it('junta as vendas e divide o desconto entre os itens', () => {
    const r = produtosMaisVendidos([
      { desconto: 10, itens: [item('gel', 1, 60), item('balm', 1, 40)] },
      { desconto: 0, itens: [item('balm', 2, 40)] },
    ]);
    expect(r.ranking).toEqual([
      { produtoId: 'balm', nome: 'BALM', qtd: 3, valor: 116 },
      { produtoId: 'gel', nome: 'GEL', qtd: 1, valor: 54 },
    ]);
    expect(r.total).toBe(170);
  });
  it('desconto maior que a venda não vira valor negativo; produto apagado continua na conta', () => {
    expect(produtosMaisVendidos([{ desconto: 99, itens: [item(null, 1, 20)] }])).toEqual({ ranking: [{ produtoId: '__sem__', nome: 'Produto', qtd: 1, valor: 0 }], total: 0 });
    expect(produtosMaisVendidos([])).toEqual({ ranking: [], total: 0 });
  });
});

describe('consultas sob demanda', () => {
  it('horários: só da empresa e do período, sem cancelados, paginado', async () => {
    const { db, chamadas } = fakeDb({ linhas: { agendamentos: Array.from({ length: 1001 }, (_, i) => ({ id: i })) } });
    expect(await carregarHorariosPeriodo(db as never, 'e1', SET)).toHaveLength(1001);
    const ops = opsDe(chamadas, 'agendamentos')[0];
    for (const op of [['eq', ['empresa_id', 'e1']], ['neq', ['status', 'cancelado']], ['gte', ['data_hora_inicio', SET.startIso]], ['lte', ['data_hora_inicio', SET.endIso]]]) {
      expect(ops).toContainEqual(op);
    }
  });
  it('produtos vendidos: só da empresa e do período; falha vira erro, nunca lista vazia', async () => {
    const { db, chamadas } = fakeDb();
    await carregarProdutosVendidos(db as never, 'e1', SET);
    expect(opsDe(chamadas, 'vendas')[0]).toContainEqual(['eq', ['empresa_id', 'e1']]);
    await expect(carregarProdutosVendidos(fakeDb({ erroEm: 'vendas' }).db as never, 'e1', SET)).rejects.toThrow('falha em vendas');
  });
});

it('percentual com vírgula', () => {
  expect([pct1(97.56), pct1(0), pct1(100)]).toEqual(['97,6%', '0,0%', '100,0%']);
});
