import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { projecaoDoMes, variacaoMesmoTrecho } from '@shared/dashboard';

const banco = vi.hoisted(() => ({
  chamadas: [] as { tabela: string; op: string; dados?: unknown; filtros: [string, unknown][] }[],
  resposta: { data: [{ id: 'x' }] as { id: string }[] | null, error: null as { message: string } | null },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: (tabela: string) => {
      const iniciar = (op: string) => (dados?: unknown) => {
        const chamada = { tabela, op, dados, filtros: [] as [string, unknown][] };
        banco.chamadas.push(chamada);
        const q = {
          eq: (c: string, v: unknown) => { chamada.filtros.push([c, v]); return q; },
          select: () => Promise.resolve(banco.resposta),
        };
        return q;
      };
      return { update: iniciar('update'), delete: iniciar('delete') };
    },
  }),
}));

import { ParaResolver, type Pendencias } from '@/app/(app)/dashboard/ParaResolver';

const vazio: Pendencias = {
  comandas: [], outrasComandas: 0, bloqueios: [], outrosBloqueios: 0, despesas: [], comissoes: 0, estoque: { quantidade: 0, nomes: '' },
};
const luz = { id: 'd1', descricao: 'Energia', valor: 371.6, vencimento: '2026-12-18' };
const montar = (itens: Partial<Pendencias>, podePagar = true) =>
  render(<ParaResolver itens={{ ...vazio, ...itens }} hoje="2026-12-17" meuId="u1" podePagar={podePagar} />);

beforeEach(() => { banco.chamadas = []; banco.resposta = { data: [{ id: 'x' }], error: null }; });
afterEach(cleanup);

describe('Para resolver', () => {
  it('paga a despesa pelo valor cheio e desfaz', async () => {
    montar({ despesas: [luz] });
    expect(screen.getByText('Vence amanhã')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como paga: Energia' }));
    await screen.findByText('Feito');
    expect(banco.chamadas[0]).toMatchObject({ tabela: 'despesas', op: 'update', dados: { status: 'pago', valor: 371.6 } });
    expect(banco.chamadas[0].filtros).toEqual([['id', 'd1'], ['status', 'pendente']]);
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(screen.queryByText('Feito')).not.toBeInTheDocument());
    expect(banco.chamadas[1].dados).toEqual({ status: 'pendente', data_pagamento: null, valor: 371.6 });
    expect(screen.getByRole('button', { name: 'Marcar como paga: Energia' })).toBeEnabled();
  });

  it('zero linhas (recusa do banco) vira erro, nunca "Feito"', async () => {
    banco.resposta = { data: [], error: null };
    montar({ despesas: [luz] });
    fireEvent.click(screen.getByRole('button', { name: /Marcar como paga/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível pagar');
    expect(screen.queryByText('Feito')).not.toBeInTheDocument();
  });

  it('sem permissão de despesas, só leva ao Financeiro', () => {
    montar({ despesas: [luz] }, false);
    expect(screen.queryByRole('button', { name: /paga/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver' })).toHaveAttribute('href', '/financeiro');
  });

  it('aprova o bloqueio direto e só recusa depois de confirmar', async () => {
    const pedido = (id: string, titulo: string) => ({ id, titulo, detalhe: 'Folga' });
    montar({ bloqueios: [pedido('b1', 'Lara pediu um bloqueio'), pedido('b2', 'Bia pediu um bloqueio')] });
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar: Lara pediu um bloqueio' }));
    await screen.findByText('Bloqueio aprovado');
    expect(banco.chamadas[0]).toMatchObject({ tabela: 'agenda_bloqueios', op: 'update', dados: { situacao: 'aprovado', revisado_por: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recusar: Bia pediu um bloqueio' }));
    expect(banco.chamadas).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    await screen.findByText('Pedido recusado');
    expect(banco.chamadas[1]).toMatchObject({ op: 'delete', filtros: [['id', 'b2'], ['situacao', 'pendente']] });
  });

  it('leva cada comanda ao atendimento certo e conta o que falta', () => {
    montar({ comandas: [{ id: 'ag 1', titulo: 'Comanda de Rita', detalhe: '' }], outrasComandas: 3, comissoes: 90, estoque: { quantidade: 2, nomes: 'Pads, Cola' } });
    expect(screen.getByRole('link', { name: 'Fechar: Comanda de Rita' })).toHaveAttribute('href', '/comanda?atendimento=ag%201');
    expect(screen.getByText('Mais 3 comandas não fechadas')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Para resolver' }).nextSibling).toHaveTextContent('4');
  });

  it('mostra que está tudo em dia', () => {
    montar({});
    expect(screen.getByText('Tudo em dia')).toBeVisible();
  });
});

describe('Ritmo do mês', () => {
  it('projeta pelos dias passados, só com base suficiente', () => {
    expect(projecaoDoMes(15000, '2026-12-15')).toBe(31000);
    expect(projecaoDoMes(900, '2026-12-04')).toBeNull();
    expect(projecaoDoMes(30000, '2026-12-31')).toBeNull();
    expect(projecaoDoMes(0, '2026-12-15')).toBeNull();
  });
  it('compara o mesmo trecho dos dois meses, mesmo com meses de tamanhos diferentes', () => {
    expect(variacaoMesmoTrecho([10, 30], [10, 20, 90])).toBe(50);
    expect(variacaoMesmoTrecho([1, 2, 30], [10, 20])).toBe(50);
    expect(variacaoMesmoTrecho([], [10])).toBeNull();
    expect(variacaoMesmoTrecho([10], [0])).toBeNull();
  });
});
