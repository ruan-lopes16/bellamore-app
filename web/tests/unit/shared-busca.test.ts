import { describe, it, expect } from 'vitest';
import { normalizarBusca, casaBusca, filtrarPorBusca, compararNome } from '@shared/busca';

describe('busca das telas', () => {
  it('ignora acentos, maiúsculas e espaços nas pontas', () => {
    expect(normalizarBusca('  João ÁVILA ')).toBe('joao avila');
    expect(casaBusca('joao', 'João Silva')).toBe(true);
    expect(casaBusca('MÁSCARA', null, 'Máscara Reconstrutora')).toBe(true);
    expect(casaBusca('xyz', 'João')).toBe(false);
  });

  it('busca vazia mostra tudo', () => {
    const itens = [{ n: 'a' }, { n: 'b' }];
    expect(filtrarPorBusca(itens, '   ', i => [i.n])).toBe(itens);
    expect(casaBusca('', 'qualquer')).toBe(true);
  });

  it('filtra pelos campos informados', () => {
    const itens = [{ n: 'Escova', c: 'Cabelo' }, { n: 'Manicure', c: 'Unhas' }];
    expect(filtrarPorBusca(itens, 'unha', i => [i.n, i.c]).map(i => i.n)).toEqual(['Manicure']);
  });

  it('ordem alfabética em português', () => {
    const nomes = ['Óleo', 'ampola', 'Esmalte', 'Álcool'];
    expect([...nomes].sort(compararNome)).toEqual(['Álcool', 'ampola', 'Esmalte', 'Óleo']);
  });
});
