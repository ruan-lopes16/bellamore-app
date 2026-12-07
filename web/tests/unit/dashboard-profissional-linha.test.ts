import { describe, it, expect } from 'vitest';
import { brutoAcumuladoPorDia } from '@shared/dashboard-profissional';
import { limitesMes } from '@shared/periodos';

describe('brutoAcumuladoPorDia (linha do card roxo da profissional)', () => {
  const l = limitesMes('2026-12');

  it('acumula o valor_servico por dia de Brasília até o dia pedido', () => {
    const r = brutoAcumuladoPorDia([
      { created_at: '2026-12-01T15:00:00Z', valor_servico: 90 },
      { created_at: '2026-12-03T12:00:00Z', valor_servico: '120.50' },
      // 02:30 UTC do dia 4 = 23:30 do dia 3 em Brasília
      { created_at: '2026-12-04T02:30:00Z', valor_servico: 10 },
    ], l, '2026-12-04');
    expect(r).toEqual([90, 90, 220.5, 220.5]);
  });

  it('ignora o que está fora do mês e para no fim do mês', () => {
    const r = brutoAcumuladoPorDia([{ created_at: '2026-11-30T15:00:00Z', valor_servico: 50 }], l, '2027-01-10');
    expect(r).toHaveLength(31);
    expect(r[30]).toBe(0);
  });
});
