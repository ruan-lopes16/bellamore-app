import { describe, expect, it } from 'vitest';
import { pedidoEmCampos, validarPedido, type Pedido } from '@shared/assistente/pedido';

const HOJE = '2026-12-30';
const v = (x: unknown) => validarPedido(x, HOJE);

describe('validarPedido', () => {
  it('usa o mês atual quando a pergunta não fala de período', () => {
    expect(v({ tipo: 'comparar', agrupar: 'servico' })).toEqual({ tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' } });
    expect(v({ tipo: 'resumo' })).toEqual({ tipo: 'resumo', indicador: 'geral', periodo: { chave: 'mes' } });
  });

  it('aceita datas escolhidas e corta o futuro em hoje', () => {
    expect(v({ tipo: 'explicar_lucro', periodo: 'custom', inicio: '2026-12-01', fim: '2026-12-31' }))
      .toEqual({ tipo: 'explicar_lucro', periodo: { chave: 'custom', ini: '2026-12-01', fim: HOJE } });
  });

  it.each([
    ['ontem', {}, '2026-12-29', '2026-12-29'],
    ['semana_passada', {}, '2026-12-20', '2026-12-26'],
    ['outubro', {}, '2026-10-01', '2026-10-31'],
    ['fevereiro', { ano: 2024 }, '2024-02-01', '2024-02-29'],
  ])('o app calcula as datas de %s', (periodo, extra, ini, fim) => {
    expect(v({ tipo: 'resumo', periodo, ...extra })).toMatchObject({ periodo: { chave: 'custom', ini, fim } });
  });

  it('mês sem ano é o mais recente que já começou; o atual vira "mes"', () => {
    expect(validarPedido({ tipo: 'explicar_lucro', periodo: 'novembro' }, '2027-02-10')).toMatchObject({ periodo: { ini: '2026-11-01', fim: '2026-11-30' } });
    expect(v({ tipo: 'explicar_lucro', periodo: 'dezembro' })).toEqual({ tipo: 'explicar_lucro', periodo: { chave: 'mes' } });
  });

  it('semana passada atravessa o ano', () => {
    expect(validarPedido({ tipo: 'explicar_lucro', periodo: 'semana_passada' }, '2027-01-03')).toMatchObject({ periodo: { ini: '2026-12-27', fim: '2027-01-02' } });
  });

  it.each([
    ['nulo', null], ['lista', []], ['texto', 'resumo'], ['tipo desconhecido', { tipo: 'apagar' }],
    ['sem agrupamento', { tipo: 'comparar' }],
    ['agrupamento desconhecido', { tipo: 'comparar', agrupar: 'senha' }],
    ['indicador desconhecido', { tipo: 'resumo', indicador: 'cpf' }],
    ['período desconhecido', { tipo: 'resumo', periodo: 'sempre' }],
    ['data que não existe', { tipo: 'resumo', periodo: 'custom', inicio: '2026-02-30', fim: '2026-03-01' }],
    ['datas invertidas', { tipo: 'resumo', periodo: 'custom', inicio: '2026-03-02', fim: '2026-03-01' }],
    ['período futuro', { tipo: 'resumo', periodo: 'custom', inicio: '2027-01-01', fim: '2027-01-31' }],
    ['mês futuro', { tipo: 'resumo', periodo: 'marco', ano: 2027 }],
    ['ano inválido', { tipo: 'resumo', periodo: 'marco', ano: '2025' }],
    ['custom sem datas', { tipo: 'resumo', periodo: 'custom' }],
    ['simulação sem pessoa', { tipo: 'simular_comissao', percentual: 45 }],
    ['simulação sem porcentagem', { tipo: 'simular_comissao', pessoa: 'Bia' }],
    ['porcentagem acima de 100', { tipo: 'simular_comissao', pessoa: 'Bia', percentual: 145 }],
    ['porcentagem em texto', { tipo: 'simular_comissao', pessoa: 'Bia', percentual: '45' }],
    ['nome longo demais', { tipo: 'comparar', agrupar: 'servico', pessoa: 'a'.repeat(61) }],
  ])('recusa: %s', (_, x) => expect(v(x)).toBeNull());

  it('o nome da pessoa nunca é descartado', () => {
    const daBia = { tipo: 'resumo', indicador: 'faturamento', pessoa: 'Bia', periodo: { chave: 'mes' } };
    expect(v({ tipo: 'resumo', indicador: 'faturamento', pessoa: 'Bia' })).toEqual(daBia);
    // O ranking de uma pessoa só é o resumo dela.
    expect(v({ tipo: 'comparar', agrupar: 'profissional', pessoa: 'Bia' })).toEqual(daBia);
    // Lucro é do estúdio: com nome, mostra os números dela, com o aviso.
    expect(v({ tipo: 'explicar_lucro', pessoa: 'Bia' })).toEqual({ ...daBia, indicador: 'lucro' });
    expect(v({ tipo: 'resumo', pessoa: 'a'.repeat(61) })).toBeNull();
    expect(v({ tipo: 'resumo', pessoa: 12 })).toBeNull();
  });

  it('descarta campos que não são do tipo', () => {
    expect(v({ tipo: 'fora', pessoa: 'Bia', sql: 'select 1' })).toEqual({ tipo: 'fora' });
    expect(v({ tipo: 'ajuda', tema: 'inventado' })).toEqual({ tipo: 'ajuda', tema: 'outro' });
  });

  it('pedidoEmCampos volta ao mesmo pedido', () => {
    const pedidos: Pedido[] = [
      { tipo: 'simular_comissao', pessoa: 'Bia', percentual: 45, periodo: { chave: 'mes' } },
      { tipo: 'comparar', agrupar: 'cliente', periodo: { chave: 'custom', ini: '2026-11-01', fim: '2026-11-30' }, pessoa: 'Ana' },
      { tipo: 'resumo', indicador: 'comissoes', periodo: { chave: 'mes_anterior' }, pessoa: 'Ana' },
      { tipo: 'clientes_ausentes' },
    ];
    for (const p of pedidos) expect(v(pedidoEmCampos(p))).toEqual(p);
  });
});
