import { describe, expect, it } from 'vitest';
import {
  calcularKpisFinanceiros, cartoesReceitasAvulsas, receitaAjustesPorProfissional, DADOS_VAZIOS, type DadosFinanceiros,
} from '@shared/kpis-financeiros';
import { linhasResumoFinanceiro } from '@shared/relatorios';
import { normalizarComissao } from '@shared/comissoes';
import { limitesMes } from '@shared/periodos';

/** Par de ajuste da 110: valor subiu R$ 20 numa comanda de novembro editada em dezembro. */
const dados: DadosFinanceiros = {
  ...DADOS_VAZIOS,
  receitaAjustes: [
    { id: '1', valor: '-20.00', data_ref: '2026-11-28T13:00:00Z', profissional_id: 'p' },
    { id: '2', valor: '20.00', data_ref: '2026-12-17T15:00:00Z', profissional_id: 'p' },
  ],
};

describe('receita de ajustes de comanda (110)', () => {
  it('cada mês soma o seu lado do par, pela data_ref', () => {
    expect(calcularKpisFinanceiros(dados, limitesMes('2026-11')).bruto).toBe(-20);
    const dez = calcularKpisFinanceiros(dados, limitesMes('2026-12'));
    expect(dez.bruto).toBe(20);
    expect(dez.avulsasForaDoFechamento.ajustesComandas).toBe(20);
  });

  it('aparece como cartão e linha do resumo quando diferente de zero', () => {
    const k = calcularKpisFinanceiros(dados, limitesMes('2026-11'));
    expect(cartoesReceitasAvulsas(k).find(c => c.id === 'ajustesComandas')?.valor).toBe(-20);
    expect(linhasResumoFinanceiro(k, { isOwner: true, retiradasPeriodo: 0 }).map(l => l.id)).toContain('ajustesComandas');
    const vazio = calcularKpisFinanceiros(DADOS_VAZIOS, limitesMes('2026-12'));
    expect(cartoesReceitasAvulsas(vazio).map(c => c.id)).not.toContain('ajustesComandas');
  });

  it('por profissional (Equipe): os dois lados se anulam no período inteiro', () => {
    expect(receitaAjustesPorProfissional(dados.receitaAjustes ?? [])).toEqual({ p: 0 });
    expect(receitaAjustesPorProfissional([{ valor: '20.00', profissional_id: 'p' }, { valor: 5, profissional_id: null }])).toEqual({ p: 20 });
  });

  it('comissão de ajuste mostra a descrição e a data do ajuste', () => {
    const c = normalizarComissao({ id: 'c', profissional_id: 'p', agendamento_id: null, valor_servico: '20',
      percentual: '40', valor_comissao: '8', status: 'pendente', created_at: '2026-12-17T15:00:00Z',
      ajuste_descricao: 'Ajuste da comanda de 28/11/2026' });
    expect(c.servicoNome).toBe('Ajuste da comanda de 28/11/2026');
    expect(c.dataAtendimento).toBe('2026-12-17T15:00:00Z');
    expect(c.valorAtendimento).toBeNull();
  });
});
