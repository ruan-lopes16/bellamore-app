/** Financeiro na tela: trocar de mês descarta a resposta atrasada, e uma gravação relê o mês que está à vista. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const banco = vi.hoisted(() => ({
  /** Mês ('yyyy-MM') de cada leitura da lista de despesas, na ordem. */
  lidos: [] as string[],
  /** Leituras seguradas até o teste soltar. */
  segurar: {} as Record<string, Promise<void>>,
  falhar: '',
  updates: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/supabase/client', () => {
  const from = (tabela: string) => {
    let mes = '';
    const b: Record<string, unknown> = {};
    const eu = () => b;
    const responder = async () => {
      if (tabela !== 'despesas') return { data: [], error: null };
      banco.lidos.push(mes);
      await banco.segurar[mes];
      if (banco.falhar === mes) return { data: null, error: { message: 'sem rede' } };
      return { data: [{ id: `d-${mes}`, descricao: `Aluguel ${mes}`, categoria: 'Aluguel', valor: 100, status: 'pendente', data_vencimento: `${mes}-10`, created_at: `${mes}-01T12:00:00Z` }], error: null };
    };
    Object.assign(b, {
      select: eu, eq: eu, neq: eu, gte: eu, lte: eu, order: eu,
      or: (inicio: string) => { mes = inicio.slice(0, 7); return b; },
      update: (dados: Record<string, unknown>) => {
        banco.updates.push(dados);
        const u: Record<string, unknown> = {};
        Object.assign(u, { eq: () => u, select: () => Promise.resolve({ data: [{ id: 'x' }], error: null }) });
        return u;
      },
      then: (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) => responder().then(ok, erro),
    });
    return b;
  };
  return { createClient: () => ({ from }) };
});
vi.mock('@shared/kpis-financeiros-consultas', async original => {
  const { DADOS_VAZIOS } = await import('@shared/kpis-financeiros');
  return {
    ...(await original<object>()),
    carregarDadosFinanceiros: async () => DADOS_VAZIOS,
    carregarRetiradas: async () => ({ rows: [], devs: [] }),
    filtroDespesasDoMes: (l: { startDate: string }) => l.startDate,
  };
});
vi.mock('@shared/despesas-consultas', async original => ({
  ...(await original<object>()), carregarHistoricoRecorrentesMensais: async () => [], carregarChavesPuladas: async () => [],
}));
vi.mock('@shared/saldo-cliente-consultas', async original => ({ ...(await original<object>()), carregarSaldoEmAberto: async () => 0 }));
vi.mock('@shared/taxas-atendimento', async original => ({ ...(await original<object>()), colunaCobrarTaxaExiste: async () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/financeiro' }));
vi.mock('@/components/EmpresaAtivaProvider', () => ({ useEmpresaAtiva: () => ({ empresaId: 'e1' }), useEmpresaAtivaOuNada: () => null }));
vi.mock('@/components/PermissoesProvider', () => ({ usePermissoes: () => ({ pode: () => true, papel: 'owner', isOwner: true }) }));

import FinanceiroPage from '@/app/(app)/financeiro/page';
import { chaveMesBRT, rotuloMesAno, somarMeses } from '@shared/periodos';

const mes = chaveMesBRT(new Date());
const seguinte = somarMeses(mes, 1);
const passar = (nome: RegExp) => userEvent.click(screen.getByRole('button', { name: nome }));
const abrirDespesas = async () => {
  render(<FinanceiroPage/>);
  await userEvent.click(await screen.findByRole('tab', { name: /Despesas/ }));
  await screen.findByText(`Aluguel ${mes}`);
};

beforeEach(() => { cleanup(); banco.lidos = []; banco.segurar = {}; banco.falhar = ''; banco.updates = []; });

describe('Financeiro: troca de mês', () => {
  it('"Desfazer" depois de trocar de mês relê o mês que está na tela', async () => {
    await abrirDespesas();
    await userEvent.click(screen.getByRole('button', { name: `Pagar Aluguel ${mes}` }));
    const desfazer = await screen.findByRole('button', { name: /Desfazer/ });
    await passar(/Próximo mês|Mês seguinte/i);
    await screen.findByText(`Aluguel ${seguinte}`);
    banco.lidos = [];
    await userEvent.click(desfazer);
    await waitFor(() => expect(banco.lidos.length).toBeGreaterThan(0));
    expect(banco.updates.at(-1)).toMatchObject({ status: 'pendente', data_pagamento: null });
    expect(new Set(banco.lidos)).toEqual(new Set([seguinte]));
    await screen.findByText(rotuloMesAno(seguinte));
    expect(screen.getByText(`Aluguel ${seguinte}`)).toBeTruthy();
    expect(screen.queryByText(`Aluguel ${mes}`)).toBeNull();
  });

  it('a resposta atrasada de um mês não aparece no outro', async () => {
    await abrirDespesas();
    let soltar = () => {};
    banco.segurar[seguinte] = new Promise<void>(ok => { soltar = ok; });
    await passar(/Próximo mês|Mês seguinte/i);
    expect(screen.queryByText(`Aluguel ${mes}`)).toBeNull();
    await passar(/Mês anterior/i);
    await screen.findByText(`Aluguel ${mes}`);
    await act(async () => { soltar(); await Promise.resolve(); });
    expect(screen.queryByText(`Aluguel ${seguinte}`)).toBeNull();
    expect(screen.getByText(`Aluguel ${mes}`)).toBeTruthy();
  });

  it('o erro de um mês não aparece no outro, e "Tentar de novo" busca outra vez', async () => {
    await abrirDespesas();
    banco.falhar = seguinte;
    await passar(/Próximo mês|Mês seguinte/i);
    expect(await screen.findByRole('alert')).toHaveTextContent('sem rede');
    banco.falhar = '';
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText(`Aluguel ${seguinte}`);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
