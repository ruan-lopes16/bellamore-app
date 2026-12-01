import { describe, it, expect } from 'vitest';
import {
  contarClientesAgendadas, limitesSemanaDe, resumoAgendadas, carregarResumoAgendadas,
} from '@shared/clientes-agendadas';
import { limitesDoPeriodo, limitesMes, rotuloDoPeriodo } from '@shared/periodos';

describe('contarClientesAgendadas', () => {
  it('conta pessoas distintas e horários, sem cancelados', () => {
    const r = contarClientesAgendadas([
      { cliente_id: 'a', status: 'agendado' },
      { cliente_id: 'a', status: 'confirmado' },
      { cliente_id: 'b', status: 'faltou' },
      { cliente_id: 'c', status: 'cancelado' },
      { cliente_id: null, status: 'agendado' },
    ]);
    expect(r).toEqual({ clientes: 2, horarios: 4 });
  });

  it('lista vazia dá zero', () => {
    expect(contarClientesAgendadas([])).toEqual({ clientes: 0, horarios: 0 });
  });
});

describe('limitesSemanaDe', () => {
  it('semana começa no domingo', () => {
    // 30/11/2026 é segunda → domingo 29/11 a sábado 05/12
    const l = limitesSemanaDe('2026-11-30');
    expect(l.startDate).toBe('2026-11-29');
    expect(l.endDate).toBe('2026-12-05');
  });
});

describe('resumoAgendadas', () => {
  it('separa dia, semana e mês em Brasília', () => {
    const ags = [
      // 30/11 10:00 BRT
      { cliente_id: 'a', status: 'agendado', data_hora_inicio: '2026-11-30T13:00:00Z' },
      // 30/11 23:30 BRT (01/12 em UTC) — ainda é dia 30 em Brasília
      { cliente_id: 'b', status: 'agendado', data_hora_inicio: '2026-12-01T02:30:00Z' },
      // 02/12 — mesma semana, outro mês
      { cliente_id: 'c', status: 'agendado', data_hora_inicio: '2026-12-02T13:00:00Z' },
      // 10/11 — mesmo mês, outra semana
      { cliente_id: 'a', status: 'concluido', data_hora_inicio: '2026-11-10T13:00:00Z' },
    ];
    const r = resumoAgendadas(ags, '2026-11-30');
    expect(r.dia).toEqual({ clientes: 2, horarios: 2 });
    expect(r.semana).toEqual({ clientes: 3, horarios: 3 });
    expect(r.mes).toEqual({ clientes: 2, horarios: 3 });
  });
});

describe('carregarResumoAgendadas', () => {
  it('pede uma janela que cobre semana e mês, sem cancelados, e propaga erro', async () => {
    const chamadas: Record<string, unknown[]> = {};
    const builder = {
      select: () => builder,
      eq: (c: string, v: unknown) => { chamadas[`eq:${c}`] = [v]; return builder; },
      neq: (c: string, v: unknown) => { chamadas[`neq:${c}`] = [v]; return builder; },
      gte: (c: string, v: unknown) => { chamadas[`gte:${c}`] = [v]; return builder; },
      lte: (c: string, v: unknown) => { chamadas[`lte:${c}`] = [v]; return builder; },
      order: () => builder,
      range: async () => ({ data: [], error: null }),
    };
    const db = { from: () => builder };
    const r = await carregarResumoAgendadas(db, 'emp', '2026-11-30', 'prof');
    expect(r.mes).toEqual({ clientes: 0, horarios: 0 });
    expect(chamadas['neq:status']).toEqual(['cancelado']);
    expect(chamadas['eq:profissional_id']).toEqual(['prof']);
    expect(chamadas['gte:data_hora_inicio']).toEqual([limitesMes('2026-11').startIso]);
    expect(chamadas['lte:data_hora_inicio']).toEqual([limitesSemanaDe('2026-11-30').endIso]);

    const builderErro: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'neq', 'gte', 'lte', 'order']) builderErro[m] = () => builderErro;
    builderErro.range = async () => ({ data: null, error: { message: 'falhou' } });
    const comErro = { from: () => builderErro };
    await expect(carregarResumoAgendadas(comErro, 'emp', '2026-11-30')).rejects.toThrow('falhou');
  });
});

describe('período Próximo mês', () => {
  it('é o mês seguinte, comparado com o mês atual', () => {
    const { atual, anterior } = limitesDoPeriodo('proximo_mes', '2026-11-30');
    expect(atual).toEqual(limitesMes('2026-12'));
    expect(anterior).toEqual(limitesMes('2026-11'));
    expect(rotuloDoPeriodo('proximo_mes', atual)).toBe('dezembro 2026');
  });
});
