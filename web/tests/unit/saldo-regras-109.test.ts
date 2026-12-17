import { describe, expect, it } from 'vitest';
import {
  regrasSaldoDaLinha, REGRAS_SALDO_SEM_109, limiteSaldoComanda, saldoPagaTipo, textoTiposSaldo,
  tituloMovimento, type RegrasSaldo,
} from '@shared/saldo-cliente';

const tudo: RegrasSaldo = { ...REGRAS_SALDO_SEM_109, disponivel: true };

describe('regras do saldo (109)', () => {
  it('sem as colunas da 109 → regras da 108 (paga tudo, sem troco/repasse)', () => {
    expect(regrasSaldoDaLinha({})).toEqual(REGRAS_SALDO_SEM_109);
    expect(regrasSaldoDaLinha(null)).toEqual(REGRAS_SALDO_SEM_109);
  });

  it('lê a linha da empresa', () => {
    const r = regrasSaldoDaLinha({
      saldo_paga_servicos: true, saldo_paga_extras: false, saldo_paga_produtos: false, saldo_paga_pacotes: true,
      saldo_aceita_troco: true, taxa_repasse_permitido: true, taxa_repasse_padrao: false,
    });
    expect(r).toMatchObject({ disponivel: true, pagaExtras: false, pagaProdutos: false, aceitaTroco: true, repassePermitido: true });
    expect(saldoPagaTipo('agendamento', r)).toBe(true);
    expect(saldoPagaTipo('produto', r)).toBe(false);
  });

  it('limite: tudo liberado = total', () => {
    expect(limiteSaldoComanda([{ tipo: 'produto', valor: 50, quantidade: 2 }], 0, 100, tudo)).toBe(100);
  });

  it('limite: só os tipos liberados, com a parte proporcional do desconto, arredondando para baixo', () => {
    const r = { ...tudo, pagaProdutos: false };
    const itens = [
      { tipo: 'agendamento' as const, valor: 100, quantidade: 1 },
      { tipo: 'produto' as const, valor: 25, quantidade: 2 },
    ];
    expect(limiteSaldoComanda(itens, 0, 150, r)).toBe(100);
    // desconto 10 sobre 150 → parte do serviço 6,666… → 93,33
    expect(limiteSaldoComanda(itens, 10, 140, r)).toBe(93.33);
    expect(limiteSaldoComanda([{ tipo: 'produto', valor: 30, quantidade: 1 }], 0, 30, r)).toBe(0);
  });

  it('texto dos tipos', () => {
    expect(textoTiposSaldo({ ...tudo, pagaProdutos: false, pagaPacotes: false }))
      .toBe('Paga serviços e serviços extras. Produtos e pacotes não.');
    expect(textoTiposSaldo(tudo)).toBe('Paga serviços, serviços extras, produtos e pacotes.');
  });

  it('extrato: crédito do troco tem título próprio', () => {
    expect(tituloMovimento({ tipo: 'credito', agendamento_origem_id: null, comanda_origem_id: 'c1' })).toBe('Troco da comanda');
    expect(tituloMovimento({ tipo: 'credito', agendamento_origem_id: null })).toBe('Saldo adicionado');
  });
});
