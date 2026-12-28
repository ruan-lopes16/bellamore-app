import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildPagamentoAdiantadoInsert, validarPagamentoAdiantado,
  MSG_ADIANTADO_INVALIDO,
} from '@shared/taxa-reserva';

const AGORA = '2026-11-30T15:00:00.000Z';
const ler = (p: string) => readFileSync(join(__dirname, '..', '..', '..', p), 'utf8');

describe('pagamento adiantado', () => {
  it('grava como taxa de reserva já paga, com a forma de pagamento', () => {
    expect(buildPagamentoAdiantadoInsert(
      { empresaId: 'e', agendamentoId: 'a', clienteId: 'c', valor: 175, metodo: 'pix' }, AGORA,
    )).toEqual({
      empresa_id: 'e', agendamento_id: 'a', cliente_id: 'c', valor: 175,
      status: 'pago', paga_em: AGORA, metodo: 'pix',
    });
  });

  it('forma de pagamento é opcional; valor zero não cria linha', () => {
    expect(buildPagamentoAdiantadoInsert({ empresaId: 'e', agendamentoId: 'a', clienteId: null, valor: 50 }, AGORA)?.metodo).toBeNull();
    expect(buildPagamentoAdiantadoInsert({ empresaId: 'e', agendamentoId: 'a', clienteId: null, valor: 0 }, AGORA)).toBeNull();
  });

  it('valida: obrigatório, positivo, sem teto pelo total do atendimento', () => {
    expect(validarPagamentoAdiantado(175, 175)).toBeNull();
    expect(validarPagamentoAdiantado(50, 175)).toBeNull();
    expect(validarPagamentoAdiantado(0, 175)).toBe(MSG_ADIANTADO_INVALIDO);
    expect(validarPagamentoAdiantado(Number.NaN, 175)).toBe(MSG_ADIANTADO_INVALIDO);
    expect(validarPagamentoAdiantado(175.01, 175)).toBeNull();
  });

  it('as três telas de agendar usam a mesma regra e nascem com o total (tudo pago)', () => {
    for (const tela of [
      'web/app/(app)/agenda/page.tsx',
      'web/app/(app)/clientes/[id]/page.tsx',
      'mobile/app/(empresa)/novo-agendamento.tsx',
    ]) {
      const src = ler(tela);
      expect(src).toContain('buildCreditoSaldoInsert(');
      expect(src).toContain('validarPagamentoAdiantado(');
      if (tela === 'web/app/(app)/agenda/page.tsx') {
        expect(src).toContain('adiantadoEditado ?? valorCampo(valorTotal)');
      } else {
        expect(src).toMatch(/if \(!pagouAdiantado \|\| adiantadoEditado\) return;/);
      }
    }
  });
});
