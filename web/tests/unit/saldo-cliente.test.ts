import { describe, expect, it } from 'vitest';
import {
  calcularExpiraEm, validadePadrao, buildCreditoSaldoInsert, buildAjusteSaldoInsert,
  validarCredito, saldoParaUsar, MSG_CREDITO_INVALIDO,
} from '@shared/saldo-cliente';
import { validarPagamentoAdiantado } from '@shared/taxa-reserva';
import { PAGAMENTO_METODO_LABEL } from '@shared/dominio';

const AGORA = '2026-12-11T15:00:00.000Z';

describe('saldo-cliente', () => {
  it('validade: soma dias; null = não expira', () => {
    expect(calcularExpiraEm(AGORA, 30)).toBe('2027-01-10T15:00:00.000Z');
    expect(calcularExpiraEm(AGORA, null)).toBeNull();
  });

  it('validade padrão só com a expiração ligada', () => {
    expect(validadePadrao({ saldo_expira_ativo: false, saldo_validade_dias: 90 })).toBeNull();
    expect(validadePadrao({ saldo_expira_ativo: true, saldo_validade_dias: 90 })).toBe(90);
    expect(validadePadrao({ saldo_expira_ativo: true, saldo_validade_dias: null })).toBeNull();
  });

  it('crédito: pago agora, com validade e origem', () => {
    expect(buildCreditoSaldoInsert({
      empresaId: 'e', clienteId: 'c', valor: 300, metodo: 'pix', validadeDias: 30,
      agendamentoOrigemId: 'ag', userId: 'u',
    }, AGORA)).toEqual({
      empresa_id: 'e', cliente_id: 'c', tipo: 'credito', valor: 300, metodo: 'pix',
      parcelas: 1, bandeira: null, maquininha_id: null, taxa_perc: null, valor_liquido: null,
      pago_em: AGORA, expira_em: '2027-01-10T15:00:00.000Z',
      agendamento_origem_id: 'ag', observacao: null, created_by: 'u',
    });
  });

  it('crédito no cartão grava taxa e líquido', () => {
    const p = buildCreditoSaldoInsert({
      empresaId: 'e', clienteId: 'c', valor: 200, metodo: 'credito', validadeDias: null, taxaPerc: 0.05, userId: 'u',
    }, AGORA)!;
    expect([p.taxa_perc, p.valor_liquido]).toEqual([0.05, 190]);
  });

  it('crédito zero não gera linha', () => {
    expect(buildCreditoSaldoInsert({ empresaId: 'e', clienteId: 'c', valor: 0, metodo: null, validadeDias: null, userId: 'u' }, AGORA)).toBeNull();
    expect(validarCredito(0)).toBe(MSG_CREDITO_INVALIDO);
    expect(validarCredito(10)).toBeNull();
  });

  it('ajuste', () => {
    expect(buildAjusteSaldoInsert({ empresaId: 'e', clienteId: 'c', creditoId: 'k', valor: 50, observacao: 'Devolvido' }))
      .toEqual({ empresa_id: 'e', cliente_id: 'c', tipo: 'ajuste', credito_id: 'k', valor: 50, observacao: 'Devolvido' });
  });

  it('comanda usa o menor entre saldo e total', () => {
    expect(saldoParaUsar(300, 150)).toBe(150);
    expect(saldoParaUsar(100, 150)).toBe(100);
    expect(saldoParaUsar(0, 150)).toBe(0);
    expect(saldoParaUsar(50, 0)).toBe(0);
  });

  it('adiantado pode passar do total do atendimento', () => {
    expect(validarPagamentoAdiantado(300, 150)).toBeNull();
    expect(validarPagamentoAdiantado(0, 150)).not.toBeNull();
  });

  it('rótulo do método saldo', () => {
    expect(PAGAMENTO_METODO_LABEL.saldo).toBe('Saldo da cliente');
  });
});
