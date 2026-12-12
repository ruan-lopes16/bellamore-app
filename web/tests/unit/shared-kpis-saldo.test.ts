import { describe, expect, it } from 'vitest';
import { cartoesReceitasAvulsas, calcularKpisFinanceiros, DADOS_VAZIOS, type SaldoMovFinRow } from '@shared/kpis-financeiros';
import { linhasResumoFinanceiro } from '@shared/relatorios';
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

  it('crédito às 02:00Z de 01/01 ainda é dezembro em Brasília', () => {
    const m: SaldoMovFinRow = { id: 'c2', tipo: 'credito', valor: 100, pago_em: '2027-01-01T02:00:00Z', created_at: '2027-01-01T02:00:00Z', valor_liquido: null };
    expect(calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: [m] }, dez).avulsasForaDoFechamento.saldoClientes).toBe(100);
    expect(calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: [m] }, jan).avulsasForaDoFechamento.saldoClientes).toBe(0);
  });

  it('pagamento com saldo (valor_liquido nulo) não muda a taxa de cartão', () => {
    const pag = { id: 'p1', metodo: 'saldo', valor: 150, valor_liquido: null as unknown as number, created_at: '2026-12-12T15:00:00Z' };
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, pagamentos: [pag] }, dez);
    expect(k.taxasCartao).toBe(0);
  });

  it('mês negativo mostra o cartão e a linha do Relatórios com o valor negativo', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: movs }, jan);
    expect(cartoesReceitasAvulsas(k)).toContainEqual(expect.objectContaining({ id: 'saldoClientes', valor: -150, sub: 'pago adiantado, menos o usado' }));
    const linha = linhasResumoFinanceiro(k, { isOwner: false, retiradasPeriodo: 0 }).find(x => x.id === 'saldoClientes');
    expect(linha?.valor).toBe(-150);
  });

  it('Relatórios tem a linha de saldo em dezembro e nenhuma sem saldo', () => {
    const k = calcularKpisFinanceiros({ ...DADOS_VAZIOS, saldoMovimentos: movs }, dez);
    expect(linhasResumoFinanceiro(k, { isOwner: false, retiradasPeriodo: 0 }).find(x => x.id === 'saldoClientes')?.valor).toBe(150);
    const v = calcularKpisFinanceiros(DADOS_VAZIOS, dez);
    expect(linhasResumoFinanceiro(v, { isOwner: false, retiradasPeriodo: 0 }).some(x => x.id === 'saldoClientes')).toBe(false);
  });
});
