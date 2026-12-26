import { describe, expect, it } from 'vitest';
import {
  custoMedioDepois, dataBRParaIso, montarCompra, novoItemCompra, parcelasCompra, sugestaoCompra, totalCompra, type FormCompra,
} from '@shared/estoque-compra';
import { custoDoMovimento, erroMotivoSaida, motivoDaSaida, resumoPorMotivo, textoMotivo } from '@shared/estoque-motivos';
import {
  carregarComprasDisponiveis, carregarDinheiroEstoque, carregarMovimentosMes, registrarCompra, registrarSaida,
} from '@shared/estoque-consultas';
import { fakeDb, opsDe } from './fixtures/fake-db';

const item = (d = {}) => ({ ...novoItemCompra('a', 'p1'), quantidade: '2', valor: '1.234,50', ...d });
const form = (d: Partial<FormCompra> = {}): FormCompra => ({
  id: 'c1', empresaId: 'e1', data: '2026-12-26', fornecedor: ' Loja ', pagamento: 'pago', vencimento: '', parcelas: '', itens: [item()], ...d,
});
const erro = (d: Partial<FormCompra>) => montarCompra(form(d), '2026-12-26').erro;

describe('compra', () => {
  it('monta o envio com números', () => {
    expect(montarCompra(form(), '2026-12-26').payload).toEqual({
      id: 'c1', empresa_id: 'e1', data: '2026-12-26', fornecedor: 'Loja', pagamento: 'pago', vencimento: null, parcelas: 1,
      itens: [{ produto_id: 'p1', quantidade: 2, valor: 1234.5 }],
    });
  });
  it('produto novo vai com nome, unidade, categoria e tipo', () => {
    const r = montarCompra(form({ itens: [item({ novo: true, produtoId: '', nome: ' Fita ', unidade: 'cx' })] }), '2026-12-26');
    expect(r.payload?.itens).toEqual([{ nome: 'Fita', unidade: 'cx', categoria: 'outros', tipo: 'material', quantidade: 2, valor: 1234.5 }]);
  });
  it('recusa antes de enviar', () => {
    expect(erro({ itens: [] })).toMatch(/pelo menos um/);
    expect(erro({ itens: [item({ produtoId: '' })] })).toMatch(/Escolha o produto/);
    expect(erro({ itens: [item({ novo: true })] })).toMatch(/nome do produto novo/);
    expect(erro({ itens: [item(), item({ chave: 'b' })] })).toMatch(/repetido/);
    expect(erro({ itens: [item({ quantidade: '' })] })).toMatch(/quantidade/);
    expect(erro({ itens: [item({ valor: '' })] })).toMatch(/quanto pagou/);
    expect(erro({ itens: [item({ valor: 'abc' })] })).toMatch(/quanto pagou/);
    expect(erro({ data: '2026-12-27' })).toMatch(/futuro/);
    expect(erro({ pagamento: 'depois' })).toMatch(/quando vai pagar/);
    expect(erro({ pagamento: 'depois', vencimento: '2026-12-01' })).toMatch(/antes da compra/);
    expect(erro({ pagamento: 'parcelado', vencimento: '2027-01-01', parcelas: '1' })).toMatch(/2 a 24/);
    expect(erro({ pagamento: 'parcelado', vencimento: '2027-01-01', parcelas: '3', itens: [item({ valor: '0,02' })] })).toMatch(/pequeno demais/);
  });
  it('zero digitado (brinde do fornecedor) vale', () => {
    for (const valor of ['0', '0,00', 'R$ 0,00']) expect(erro({ itens: [item({ valor })] })).toBeNull();
  });
  it('total, parcelas e custo médio iguais aos do banco', () => {
    expect(totalCompra([{ valor: '0,10' }, { valor: '0,20' }])).toBe(0.3);
    expect(parcelasCompra(100, 3, '2026-12-31')).toEqual([
      { numero: 1, valor: 33.33, vencimento: '2026-12-31' }, { numero: 2, valor: 33.33, vencimento: '2027-01-31' }, { numero: 3, valor: 33.34, vencimento: '2027-02-28' }]);
    expect(parcelasCompra(100, 1, '2026-12-31')).toEqual([]);
    expect(custoMedioDepois({ estoque_atual: 2, preco_custo: 30 }, 2, 100)).toBe(40);
    expect(custoMedioDepois({ estoque_atual: 0, preco_custo: 99 }, 4, 50)).toBe(12.5);
    expect(custoMedioDepois({ estoque_atual: 3, preco_custo: 0 }, 4, 50)).toBe(12.5);
    expect(custoMedioDepois({ estoque_atual: 3, preco_custo: 0 }, 0, 50)).toBeNull();
  });
  it('data do app e sugestão', () => {
    expect(dataBRParaIso('31/01/2027')).toBe('2027-01-31');
    expect(dataBRParaIso('31/02/2027')).toBe('');
    expect(dataBRParaIso('99/99/2027')).toBe('');
    expect(sugestaoCompra({ estoque_atual: 1, estoque_minimo: 3 })).toBe(5);
    expect(sugestaoCompra({ estoque_atual: 0, estoque_minimo: 0 })).toBe(1);
  });
});

describe('motivos', () => {
  it('texto legível e recusas', () => {
    expect(textoMotivo('limpeza', ' sala ')).toBe('Limpeza e higiene — sala');
    expect(textoMotivo('vencido', '')).toBe('Venceu');
    expect(textoMotivo('outro', 'doei')).toBe('doei');
    expect(erroMotivoSaida(null, '')).toMatch(/Escolha/);
    expect(erroMotivoSaida('venda', '')).toMatch(/Vendas/);
    expect(erroMotivoSaida('outro', ' ')).toMatch(/Escreva/);
    expect(erroMotivoSaida('outro', 'x')).toBeNull();
  });
  it('reconhece venda e comanda; texto livre antigo fica sem motivo', () => {
    const m = { tipo: 'saida', quantidade: 2 };
    expect(motivoDaSaida({ ...m, motivo: 'Venda avulsa' })).toBe('venda');
    expect(motivoDaSaida({ ...m, comanda_id: 'c' })).toBe('venda');
    expect(motivoDaSaida({ ...m, motivo: 'Produto via comanda — Creme' })).toBe('venda');
    expect(motivoDaSaida({ ...m, motivo: 'usei' })).toBe('sem_motivo');
    expect(custoDoMovimento({ ...m, valor_custo: 7 })).toBe(7);
    expect(custoDoMovimento({ ...m, produto: { preco_custo: 1.5 } })).toBe(3);
  });
  it('soma por motivo, só saídas, do maior para o menor', () => {
    expect(resumoPorMotivo([
      { tipo: 'entrada', quantidade: 9, valor_custo: 900 },
      { tipo: 'saida', quantidade: 1, motivo_tipo: 'limpeza', valor_custo: 5 },
      { tipo: 'saida', quantidade: 1, motivo_tipo: 'vencido', valor_custo: 20 },
      { tipo: 'saida', quantidade: 1, motivo_tipo: 'limpeza', valor_custo: 5.1 },
    ]).map(x => [x.key, x.grupo, x.saidas, x.custo])).toEqual([['vencido', 'perda', 1, 20], ['limpeza', 'uso', 2, 10.1]]);
  });
});

describe('consultas', () => {
  const produto = { id: 'p1', estoque_atual: 5, nome: 'Creme', unidade: 'un' };
  const s = { empresaId: 'e1', produto, quantidade: 2, motivo: 'limpeza' as const, detalhe: '' };
  it('saída pela função da 112', async () => {
    const { db, rpcs } = fakeDb({ rpc: () => ({ data: '3', error: null }) });
    expect(await registrarSaida(db, s)).toEqual({ novoSaldo: 3 });
    expect(rpcs).toEqual([{ fn: 'registrar_saida_estoque', args: { p_produto: 'p1', p_quantidade: 2, p_motivo_tipo: 'limpeza', p_motivo: 'Limpeza e higiene' } }]);
  });
  it('sem a 112 cai na 088 com o texto do motivo', async () => {
    const { db, rpcs } = fakeDb({ rpc: fn => fn === 'movimentar_estoque' ? { data: 3, error: null } : { data: null, error: { code: 'PGRST202', message: 'x' } } });
    expect(await registrarSaida(db, s)).toEqual({ novoSaldo: 3 });
    expect(rpcs[1].args).toEqual({ p_produto: 'p1', p_tipo: 'saida', p_quantidade: 2, p_motivo: 'Limpeza e higiene' });
  });
  it('venda não chega ao banco', async () => {
    const { db, rpcs } = fakeDb();
    await expect(registrarSaida(db, { ...s, motivo: 'venda' })).rejects.toThrow('Vendas');
    expect(rpcs).toHaveLength(0);
  });
  it('compra: sem a 112, erro do banco e queda de rede têm mensagens próprias', async () => {
    const p = montarCompra(form(), '2026-12-26').payload!;
    await expect(registrarCompra(fakeDb().db, p)).rejects.toThrow('112');
    await expect(registrarCompra(fakeDb({ rpc: () => ({ data: null, error: { code: 'P0001', message: 'Produto inativo: Cola.' } }) }).db, p)).rejects.toThrow('Produto inativo: Cola.');
    await expect(registrarCompra(fakeDb({ rpc: () => ({ data: null, error: { message: 'fetch failed' } }) }).db, p)).rejects.toThrow('duas vezes');
    expect(await registrarCompra(fakeDb({ rpc: () => ({ data: { repetida: true, valor_total: 10 }, error: null }) }).db, p)).toEqual({ repetida: true, valorTotal: 10 });
  });
  it('compras disponíveis só com a tabela', async () => {
    expect(await carregarComprasDisponiveis(fakeDb({ awaitavel: true }).db, 'e1')).toBe(true);
    expect(await carregarComprasDisponiveis(fakeDb({ awaitavel: true, erroTabelasCodigo: { estoque_compras: { code: 'PGRST205', message: 'x' } } }).db, 'e1')).toBe(false);
    await expect(carregarComprasDisponiveis(fakeDb({ awaitavel: true, erroTabelasCodigo: { estoque_compras: { code: '57014', message: 'x' } } }).db, 'e1')).rejects.toThrow();
  });
  it('movimentos sem a 112 refazem com as colunas antigas; outro erro lança', async () => {
    const { db, chamadas } = fakeDb({ linhas: { estoque_movimentos: [{ id: 'm', quantidade: '2' }] }, erroQuandoSelectContem: { estoque_movimentos: 'motivo_tipo' } });
    expect(await carregarMovimentosMes(db, 'e1', '2026-12')).toMatchObject([{ quantidade: 2, valor_custo: null }]);
    expect(opsDe(chamadas, 'estoque_movimentos')).toHaveLength(2);
    await expect(carregarMovimentosMes(fakeDb({ erroTabelas: { estoque_movimentos: 'boom' } }).db, 'e1', '2026-12')).rejects.toThrow('boom');
  });
  it('dinheiro: soma, mês pelo pagamento e venda fora dos motivos', async () => {
    const { db, chamadas } = fakeDb({ linhas: {
      despesas: [{ id: 'd', descricao: 'x', valor: '10.10', data_vencimento: '2026-12-05', parcela_atual: 1, total_parcelas: 3 }],
      vendas: [{ id: 'v', valor_total: '50', desconto: '5' }],
      estoque_movimentos: [
        { id: 'a', tipo: 'saida', quantidade: 1, motivo: 'Venda avulsa', valor_custo: '20' },
        { id: 'b', tipo: 'saida', quantidade: 1, motivo_tipo: 'sumiu', valor_custo: '4' }],
    } });
    expect(await carregarDinheiroEstoque(db, 'e1', '2026-12')).toMatchObject({
      pagas: 10.1, aPagar: 10.1, vendas: 45, custoVendido: 20, motivos: [{ key: 'sumiu', custo: 4 }], proximas: [{ parcela: '1/3' }] });
    const [pagas, pend] = opsDe(chamadas, 'despesas');
    expect(pagas).toContainEqual(['gte', ['data_pagamento', '2026-12-01']]);
    expect(pagas).toContainEqual(['lte', ['data_pagamento', '2026-12-31']]);
    expect(pend).toContainEqual(['eq', ['status', 'pendente']]);
  });
});
