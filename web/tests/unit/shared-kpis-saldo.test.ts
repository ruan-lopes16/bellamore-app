import { describe, expect, it } from 'vitest';
import { calcularKpisFinanceiros, DADOS_VAZIOS, type SaldoMovFinRow } from '@shared/kpis-financeiros';
import { limitesMes } from '@shared/periodos';

const dez = limitesMes('2026-12');
const jan = limitesMes('2027-01');
const movs: SaldoMovFinRow[] = [
  { id: 'c1', tipo: 'credito', valor: 300, pago_em: '2026-12-11T15:00:00Z', created_at: '2026-12-11T15:00:00Z', valor_liquido: 285 },
  { id: 'u1', tipo: 'uso', valor: 150, pago_em: null, created_at: '2026-12-12T15:00:00Z', valor_liquido: null },
  { id: 'u2', tipo: 'uso', valor: 150, pago_em: null, created_at: '2027-01-12T15:00:00Z', valor_liquido: null },
];

describe('KPIs — saldo da cliente', () => {
  it('dezembro: +300 pago, −150 usado', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: movs }, dez);
    expect(k.avulsasForaDoFechamento.saldoClientes).toBe(150);
    expect(k.bruto).toBe(150);
    expect(k.taxasCartao).toBe(15);
  });

  it('janeiro: −150 usado (o atendimento conta pela data dele; o saldo abate)', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: movs }, jan);
    expect(k.avulsasForaDoFechamento.saldoClientes).toBe(-150);
  });

  it('ajuste sai do faturamento na data', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: [
      movs[0], { id: 'a1', tipo: 'ajuste', valor: 100, pago_em: null, created_at: '2026-12-20T15:00:00Z', valor_liquido: null },
    ] }, dez);
    expect(k.avulsasForaDoFechamento.saldoClientes).toBe(200);
  });
});
