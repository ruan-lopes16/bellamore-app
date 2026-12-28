import { describe, expect, it } from 'vitest';
import { nivelEstoque } from '@shared/estoque';
import { movimentoNoFiltro, type FiltroMovimento } from '@shared/estoque-motivos';

describe('nivelEstoque', () => {
  it('o mínimo fica a um terço, e três mínimos enchem a barra', () => {
    expect(nivelEstoque(4, 4)).toBeCloseTo(33.33, 1);
    expect(nivelEstoque(12, 4)).toBe(100);
    expect(nivelEstoque(50, 4)).toBe(100);
  });
  it('zerado e negativo ficam vazios; sem mínimo não há barra', () => {
    expect(nivelEstoque(0, 4)).toBe(0);
    expect(nivelEstoque(-3, 4)).toBe(0);
    expect(nivelEstoque(10, 0)).toBeNull();
  });
});

describe('movimentoNoFiltro', () => {
  type M = Parameters<typeof movimentoNoFiltro>[0];
  const mov = (m: Partial<M>) => ({ tipo: 'saida', quantidade: 1, motivo: null, motivo_tipo: null, comanda_id: null, agendamento_id: null, ...m }) as M;
  const filtros: FiltroMovimento[] = ['todos', 'entrada', 'saida', 'venda', 'uso', 'perda'];
  const onde = (m: M) => filtros.filter(f => movimentoNoFiltro(m, f));

  it.each([
    ['entrada', mov({ tipo: 'entrada' }), ['todos', 'entrada']],
    ['entrada com motivo de venda no texto', mov({ tipo: 'entrada', motivo: 'Venda avulsa' }), ['todos', 'entrada']],
    ['venda avulsa', mov({ motivo: 'Venda avulsa' }), ['todos', 'saida', 'venda']],
    ['produto na comanda', mov({ comanda_id: 'c1' }), ['todos', 'saida', 'venda']],
    ['limpeza', mov({ motivo_tipo: 'limpeza' }), ['todos', 'saida', 'uso']],
    ['venceu', mov({ motivo_tipo: 'vencido' }), ['todos', 'saida', 'perda']],
    ['devolução', mov({ motivo_tipo: 'devolucao' }), ['todos', 'saida']],
    ['antiga, sem motivo', mov({ motivo: 'ajuste' }), ['todos', 'saida']],
  ])('%s', (_n, m, esperado) => { expect(onde(m)).toEqual(esperado); });
});
