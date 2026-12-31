import { describe, expect, it } from 'vitest';
import { itensProntos, validarNota } from '@shared/assistente/nota';

const HOJE = '2026-12-30';
const item = { descricao: 'Luva', quantidade: 1, valor: 64.9 };

describe('validarNota', () => {
  it('aceita a nota e deixa vazio o que não deu para ler', () => {
    expect(validarNota({ itens: [{ descricao: ' Luva ' }] }, HOJE)).toEqual({
      fornecedor: null, data: null, total: null, itens: [{ descricao: 'Luva', quantidade: null, valor: null }],
    });
  });
  it('data futura ou inexistente fica vazia', () => {
    for (const data of ['2027-01-01', '2026-02-30', '16/12/2026']) expect(validarNota({ itens: [item], data }, HOJE)?.data).toBeNull();
  });
  it.each([
    ['sem itens', { itens: [] }], ['itens fora do formato', { itens: 'x' }], ['item sem nome', { itens: [{ valor: 1 }] }],
    ['quantidade zero', { itens: [{ ...item, quantidade: 0 }] }], ['valor negativo', { itens: [{ ...item, valor: -1 }] }],
    ['valor em texto', { itens: [{ ...item, valor: '64,90' }] }], ['itens demais', { itens: Array(51).fill(item) }], ['nulo', null],
  ])('recusa: %s', (_, x) => expect(validarNota(x, HOJE)).toBeNull());
});

it('itensProntos ignora o item que ainda está chegando', () => {
  expect(itensProntos('{"itens":[{"descricao":"A","quantidade":1,"valor":2},{"descricao":"B')).toEqual([{ descricao: 'A', quantidade: 1, valor: 2 }]);
  expect(itensProntos('{"forne')).toEqual([]);
});
