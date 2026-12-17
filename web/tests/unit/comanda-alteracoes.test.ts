import { describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  instanteBRT, linhasMudanca, mascararDataBR, mascararHora, diaDeDataBR, horaValida, linhasResumoAlteracao, simularEdicaoComanda, carregarAlteracoesComanda,
  type ResumoAlteracao,
} from '@shared/comanda-alteracoes';
import type { PayloadEdicao } from '@shared/comanda-gravacao';

const payload: PayloadEdicao = { comanda_id: 'c', empresa_id: 'e', desconto: 0, atendimentos: [], itens: [], pagamentos: [] };

describe('comanda-alteracoes (110)', () => {
  it('instanteBRT monta o instante de Brasília', () => {
    expect(instanteBRT('2026-12-02', '10:00')).toBe('2026-12-02T10:00:00-03:00');
  });

  it('máscaras e validação do dia e da hora do app', () => {
    expect(mascararDataBR('0212')).toBe('02/12');
    expect(mascararDataBR('02122026x9')).toBe('02/12/2026');
    expect(mascararHora('930')).toBe('93:0');
    expect(mascararHora('0930')).toBe('09:30');
    expect(diaDeDataBR('02/12/2026')).toBe('2026-12-02');
    expect(diaDeDataBR('31/02/2026')).toBeNull();
    expect(diaDeDataBR('2/12/2026')).toBeNull();
    expect(horaValida('09:30')).toBe(true);
    expect(horaValida('24:00')).toBe(false);
  });

  it('linhasMudanca descreve data e valor', () => {
    expect(linhasMudanca({ tipo: 'data', alvo: 'atendimento', id: 'a', descricao: 'Drenagem',
      antes: '2026-11-28T13:00:00Z', depois: '2026-12-02T13:00:00Z' }))
      .toBe('Drenagem: 28/11 às 10:00 → 02/12 às 10:00');
    expect(linhasMudanca({ tipo: 'valor', alvo: 'atendimento', id: 'a', descricao: 'Drenagem', antes: 100, depois: 120 }))
      .toBe('Drenagem: R$ 100,00 → R$ 120,00 (+R$ 20,00)');
    expect(linhasMudanca({ tipo: 'valor', alvo: 'extra', id: 'x', descricao: 'Esfoliação', antes: 30, depois: 0 }))
      .toBe('Esfoliação (extra): R$ 30,00 → R$ 0,00 (-R$ 30,00)');
  });

  it('linhasResumoAlteracao inclui a comissão de cada profissional no mês atual e o total', () => {
    const r: ResumoAlteracao = {
      mudancas: [{ tipo: 'valor', alvo: 'atendimento', id: 'a', descricao: 'Drenagem', antes: 100, depois: 120 }],
      totalAntes: 100, totalDepois: 120,
      comissoes: [{ profissionalId: 'p', nome: 'Ana', valor: 8 }, { profissionalId: 'q', nome: 'Bia', valor: -15 }],
    };
    expect(linhasResumoAlteracao(r, '2026-12-17T15:00:00Z')).toEqual([
      'Drenagem: R$ 100,00 → R$ 120,00 (+R$ 20,00)',
      'Comissão de Ana: +R$ 8,00 em Dezembro 2026',
      'Comissão de Bia: -R$ 15,00 em Dezembro 2026',
      'Total da comanda: R$ 100,00 → R$ 120,00',
    ]);
  });

  it('simularEdicaoComanda lê o resumo do BM001, devolve null sem a 110 e repassa a recusa da função', async () => {
    const resumo = { mudancas: [], total_antes: '100.00', total_depois: 100, comissoes: [{ profissional_id: 'p', nome: 'Ana', valor: '8.00' }] };
    const db = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'BM001', message: JSON.stringify(resumo) } }) };
    expect(await simularEdicaoComanda(db, payload))
      .toEqual({ mudancas: [], totalAntes: 100, totalDepois: 100, comissoes: [{ profissionalId: 'p', nome: 'Ana', valor: 8 }] });
    expect(db.rpc).toHaveBeenCalledWith('editar_comanda_v3', { p: { ...payload, simular: true } });

    const sem = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } }) };
    expect(await simularEdicaoComanda(sem, payload)).toBeNull();

    const recusa = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Horário bloqueado.' } }) };
    await expect(simularEdicaoComanda(recusa, payload)).rejects.toThrow('Horário bloqueado.');
  });

  it('carregarAlteracoesComanda normaliza o histórico; sem a tabela devolve vazio', async () => {
    const consulta = (resposta: unknown) => {
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'order']) q[k] = vi.fn(() => q);
      q.then = (res: (v: unknown) => void) => res(resposta);
      return { from: vi.fn(() => q) };
    };
    const linhas = [{ id: 'h', feita_em: '2026-12-17T15:00:00Z', total_antes: '100.00', total_depois: '120.00',
      mudancas: null, autor: { nome: 'Dona' } }];
    expect(await carregarAlteracoesComanda(consulta({ data: linhas, error: null }), 'c')).toEqual([
      { id: 'h', feitaEm: '2026-12-17T15:00:00Z', autor: 'Dona', totalAntes: 100, totalDepois: 120, mudancas: [] },
    ]);
    expect(await carregarAlteracoesComanda(consulta({ data: null, error: { code: 'PGRST205', message: 'x' } }), 'c')).toEqual([]);
  });

  it('o botão de reabrir da #178 saiu', () => {
    expect(existsSync(join(process.cwd(), '..', 'shared', 'comanda-reabrir.ts'))).toBe(false);
  });
});
