import { describe, expect, it } from 'vitest';
import { mesesImportados, mesesImportadosEmParte, periodoDoPedido } from '@shared/assistente/periodo';
import type { PeriodoPedido } from '@shared/assistente/pedido';

const HOJE = '2026-12-17'; // quinta-feira
const ver = (p: PeriodoPedido, hoje = HOJE) => {
  const r = periodoDoPedido(p, hoje);
  return [r.atual.startDate, r.atual.endDate, r.anterior.startDate, r.anterior.endDate, r.rotulo, r.comparadoCom];
};
const de = (ini: string, fim: string): PeriodoPedido => ({ chave: 'custom', ini, fim });

describe('período do Assistente', () => {
  it.each<[PeriodoPedido, string[]]>([
    [{ chave: 'hoje' }, ['2026-12-17', '2026-12-17', '2026-12-16', '2026-12-16', 'hoje', 'a ontem']],
    [{ chave: 'semana' }, ['2026-12-13', '2026-12-19', '2026-12-06', '2026-12-10', 'nesta semana', 'aos mesmos dias da semana passada']],
    [{ chave: 'mes' }, ['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-17', 'em dezembro', 'aos mesmos dias de novembro']],
    [{ chave: 'mes_anterior' }, ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', 'em novembro', 'a outubro']],
    [{ chave: 'trimestre' }, ['2026-10-01', '2026-12-31', '2026-07-01', '2026-09-17', 'nos últimos 3 meses', 'ao período anterior (01/07/2026 a 17/09/2026)']],
    [{ chave: 'semestre' }, ['2026-07-01', '2026-12-31', '2026-01-01', '2026-06-17', 'nos últimos 6 meses', 'ao período anterior (01/01/2026 a 17/06/2026)']],
    [{ chave: 'ano' }, ['2026-01-01', '2026-12-31', '2025-01-01', '2025-12-17', 'em 2026', 'ao período anterior (01/01/2025 a 17/12/2025)']],
    [de('2026-10-01', '2026-10-31'), ['2026-10-01', '2026-10-31', '2026-09-01', '2026-09-30', 'em outubro', 'a setembro']],
    [de('2025-01-01', '2025-01-31'), ['2025-01-01', '2025-01-31', '2024-12-01', '2024-12-31', 'em janeiro de 2025', 'a dezembro de 2024']],
    [de('2026-12-16', '2026-12-16'), ['2026-12-16', '2026-12-16', '2026-12-15', '2026-12-15', 'em 16/12/2026', 'ao período anterior (15/12/2026 a 15/12/2026)']],
    [de('2026-12-01', '2026-12-10'), ['2026-12-01', '2026-12-10', '2026-11-21', '2026-11-30', 'de 01/12/2026 a 10/12/2026', 'ao período anterior (21/11/2026 a 30/11/2026)']],
  ])('%j', (p, esperado) => expect(ver(p)).toEqual(esperado));

  it('mês mais curto antes: não passa do último dia', () => {
    expect(ver({ chave: 'mes' }, '2026-03-30').slice(2, 4)).toEqual(['2026-02-01', '2026-02-28']);
  });
  it('último dia do mês: compara com o mês anterior inteiro', () => {
    expect(ver({ chave: 'mes' }, '2026-11-30').slice(2)).toEqual(['2026-10-01', '2026-10-31', 'em novembro', 'a outubro']);
    expect(ver({ chave: 'ano' }, '2028-02-29').slice(2, 4)).toEqual(['2027-01-01', '2027-02-28']);
  });
  it('separa mês importado inteiro de mês importado só em parte', () => {
    const linhas = ['2026-10-01', '2026-11-01'].map(mes => ({ mes, receita_bruta: 1, comissao_paga: 1 }));
    const { atual } = periodoDoPedido(de('2026-10-01', '2026-11-10'), HOJE);
    expect(mesesImportados(linhas, atual)).toEqual(['2026-10']);
    expect(mesesImportadosEmParte(linhas, atual)).toEqual(['2026-11']);
  });
});
