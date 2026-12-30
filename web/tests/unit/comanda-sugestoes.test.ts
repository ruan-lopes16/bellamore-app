import { describe, expect, it } from 'vitest';
import { itensMaisLancados, type ExtraLancado } from '@shared/comanda-sugestoes';

const s = (id: string): ExtraLancado => ({ tipo: 'servico', servico_id: id, produto_id: null });
const p = (id: string): ExtraLancado => ({ tipo: 'produto', servico_id: null, produto_id: id });

describe('atalhos de item da comanda', () => {
  it('mais lançados primeiro; empate fica com o mais recente', () => {
    const lancados = [p('oleo'), s('buco'), s('escova'), s('escova')];
    expect(itensMaisLancados(lancados, new Set(['produto:oleo', 'servico:buco', 'servico:escova'])))
      .toEqual(['servico:escova', 'produto:oleo', 'servico:buco']);
  });
  it('só o que ainda pode entrar, no máximo três', () => {
    const lancados = [s('a'), s('b'), s('c'), s('d'), { tipo: 'pacote', servico_id: null, produto_id: null }];
    expect(itensMaisLancados(lancados, new Set(['servico:b', 'servico:c', 'servico:d', 'servico:e']))).toEqual(['servico:b', 'servico:c', 'servico:d']);
    expect(itensMaisLancados(lancados, new Set())).toEqual([]);
  });
});
