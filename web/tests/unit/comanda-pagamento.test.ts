import { describe, expect, it } from 'vitest';
import { acompanharTotal, dividirEmDuas, podeDividir, tocarForma, type FormaNaTela } from '@shared/comanda-pagamento';

const nova = (metodo: string) => (valor: string): FormaNaTela => ({ metodo, valor });
const tocar = (l: FormaNaTela[], m: string, total: number) => tocarForma(l, m, total, nova(m));
const resumo = (l: FormaNaTela[]) => l.map(s => `${s.metodo} ${s.valor}`).join(' + ');

describe('pagamento com um toque', () => {
  it('põe tudo na forma escolhida, troca de forma e tira no segundo toque', () => {
    const pix = tocar([], 'pix', 95);
    expect(resumo(pix)).toBe('pix 95,00');
    const cartao = tocar(pix, 'credito', 95);
    expect(resumo(cartao)).toBe('credito 95,00');
    expect(tocar(cartao, 'credito', 95)).toEqual([]);
  });

  it('com valor digitado menor que o total, a próxima forma cobre o que falta', () => {
    const digitado = [{ metodo: 'dinheiro', valor: '40', auto: false }];
    expect(resumo(tocar(digitado, 'pix', 95))).toBe('dinheiro 40 + pix 55,00');
    // Dois cartões continuam possíveis: a mesma forma, com falta, entra de novo.
    expect(resumo(tocar([{ metodo: 'credito', valor: '1.000,50' }], 'credito', 1200))).toBe('credito 1.000,50 + credito 199,50');
  });

  it('linha que ficou sem valor sai quando outra forma entra', () => {
    expect(resumo(tocar([{ metodo: 'dinheiro', valor: '', auto: false }], 'pix', 95))).toBe('pix 95,00');
    expect(resumo(tocar([{ metodo: 'dinheiro', valor: '', pagamentoId: 'p1' }], 'pix', 95))).toBe('dinheiro  + pix 95,00');
  });

  it('com duas formas cobrindo tudo, troca só a última', () => {
    const duas = [{ metodo: 'dinheiro', valor: '40' }, { metodo: 'pix', valor: '55,00', auto: true }];
    expect(resumo(tocar(duas, 'debito', 95))).toBe('dinheiro 40 + debito 55,00');
  });

  it('dinheiro a mais (troco) trocado por PIX volta ao valor da comanda', () => {
    expect(resumo(tocar([{ metodo: 'dinheiro', valor: '300' }], 'pix', 65))).toBe('pix 65,00');
  });

  it('coberto pelo saldo, outra forma entra no lugar dele; saldo parcial continua', () => {
    expect(resumo(tocar([{ metodo: 'saldo', valor: '65,00' }], 'pix', 65))).toBe('pix 65,00');
    const parcial = tocar([{ metodo: 'saldo', valor: '50,00' }], 'pix', 65);
    expect(resumo(parcial)).toBe('saldo 50,00 + pix 15,00');
    expect(resumo(tocar(parcial, 'dinheiro', 65))).toBe('saldo 50,00 + dinheiro 15,00');
  });

  it('não apaga por toque um pagamento já gravado, nem cobra comanda zerada', () => {
    const gravado = [{ metodo: 'pix', valor: '95,00', pagamentoId: 'p1' }];
    expect(tocar(gravado, 'pix', 95)).toBe(gravado);
    // Trocar a forma na correção cria um pagamento novo, sem o id do antigo.
    expect(tocar(gravado, 'debito', 95)).toEqual([{ metodo: 'debito', valor: '95,00', auto: true }]);
    const vazio: FormaNaTela[] = [];
    expect(tocar(vazio, 'pix', 0)).toBe(vazio);
  });
});

describe('acompanhar o total', () => {
  it('só o valor posto pela tela muda; o digitado fica', () => {
    expect(resumo(acompanharTotal([{ metodo: 'pix', valor: '95,00', auto: true }], 150))).toBe('pix 150,00');
    const digitado = [{ metodo: 'pix', valor: '95,00', auto: false }];
    expect(acompanharTotal(digitado, 150)).toBe(digitado);
    const duas = [{ metodo: 'dinheiro', valor: '40' }, { metodo: 'pix', valor: '55,00', auto: true }];
    expect(resumo(acompanharTotal(duas, 100))).toBe('dinheiro 40 + pix 60,00');
  });

  it('sem nada a cobrir o pagamento sai, e sem mudança devolve a mesma lista', () => {
    const pix = [{ metodo: 'pix', valor: '95,00', auto: true }];
    expect(acompanharTotal(pix, 0)).toEqual([]);
    expect(acompanharTotal(pix, 95)).toBe(pix);
  });

  it('não perde centavos', () => {
    expect(resumo(acompanharTotal([{ metodo: 'dinheiro', valor: '0,10' }, { metodo: 'pix', valor: '1', auto: true }], 0.3))).toBe('dinheiro 0,10 + pix 0,20');
  });
});

describe('dividir em duas formas', () => {
  it('deixa metade na forma atual e a próxima cobre o resto', () => {
    const metade = dividirEmDuas([{ metodo: 'pix', valor: '95,00', auto: true }], 95);
    expect(resumo(metade)).toBe('pix 47,00');
    expect(acompanharTotal(metade, 95)).toBe(metade);
    expect(resumo(tocar(metade, 'dinheiro', 95))).toBe('pix 47,00 + dinheiro 48,00');
  });

  it('não aparece para cortesia, saldo, valor parcial, troco ou dois pagamentos', () => {
    for (const l of [
      [{ metodo: 'cortesia', valor: '95,00' }], [{ metodo: 'saldo', valor: '95,00' }], [{ metodo: 'pix', valor: '40' }],
      [{ metodo: 'dinheiro', valor: '100' }], [{ metodo: 'pix', valor: '50' }, { metodo: 'dinheiro', valor: '45' }],
    ]) expect(podeDividir(l, 95)).toBe(false);
  });
});
