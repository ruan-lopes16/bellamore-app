import { describe, expect, it } from 'vitest';
import { TODAS, alternarProfissional, daSelecao, filtroDaSelecao } from '@shared/agenda-grade';

describe('seleção de profissionais (checkboxes)', () => {
  const todas = ['a', 'b', 'c'];
  it('desmarcar a partir de "Todas" deixa as outras; completar volta a "Todas"', () => {
    expect(alternarProfissional(null, 'b', todas)).toEqual(['a', 'c']);
    expect(alternarProfissional(['a', 'c'], 'b', todas)).toBeNull();
    expect(alternarProfissional(['c'], 'a', todas)).toEqual(['a', 'c']);
  });
  it('a última marcada não desmarca', () => {
    expect(alternarProfissional(['a'], 'a', todas)).toEqual(['a']);
  });
  it('filtro: uma = o id dela; duas ou mais, ou todas = TODAS', () => {
    expect(filtroDaSelecao(['a'])).toBe('a');
    expect(filtroDaSelecao(['a', 'b'])).toBe(TODAS);
    expect(filtroDaSelecao(null)).toBe(TODAS);
  });
  it('daSelecao mantém o que vale para todas (bloqueio geral)', () => {
    const xs = [{ p: 'a' }, { p: 'b' }, { p: null }];
    expect(daSelecao(xs, ['a'], (x) => x.p)).toEqual([{ p: 'a' }, { p: null }]);
    expect(daSelecao(xs, null, (x) => x.p)).toHaveLength(3);
  });
});
