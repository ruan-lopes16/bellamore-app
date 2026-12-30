/** Configurações na tela: um Salvar só, o que falta salvar, validações, descarte e saída com rascunho. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const banco = vi.hoisted(() => ({
  updates: [] as { tabela: string; dados: Record<string, unknown> }[],
  recusar: '',
  refresh: null as unknown as () => void,
  sujar: null as null | ((v: boolean) => void),
}));
vi.mock('@/lib/supabase/client', () => {
  const linhas: Record<string, unknown> = {
    empresas: { id: 'e1', nome: 'Bella', taxa_reserva_ativa: true, taxa_reserva_valor: 20 },
    users: { nome: 'Dona', telefone: null, foto_url: null },
  };
  const from = (tabela: string) => {
    const b: Record<string, unknown> = {};
    const eu = () => b;
    Object.assign(b, {
      select: eu, eq: eu, in: eu, order: eu, limit: eu, maybeSingle: eu,
      single: () => Promise.resolve({ data: linhas[tabela], error: null }),
      update: (dados: Record<string, unknown>) => ({ eq: () => ({ select: () => {
        if (banco.recusar === tabela) return Promise.resolve({ data: [], error: null });
        banco.updates.push({ tabela, dados });
        return Promise.resolve({ data: [{ id: 'x' }], error: null });
      } }) }),
      then: (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r),
    });
    return b;
  };
  return { createClient: () => ({
    from, auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1', email: 'dona@x.com' } } }) },
    storage: { from: () => ({}) }, rpc: () => Promise.resolve({ data: null, error: null }),
  }) };
});
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(), usePathname: () => '/configuracoes' }));
vi.mock('@/components/EmpresaAtivaProvider', () => ({ useEmpresaAtiva: () => ({ empresaId: 'e1' }) }));
vi.mock('@/components/PermissoesProvider', () => ({ usePermissoes: () => ({ pode: () => true, papel: 'owner' }) }));
vi.mock('@/components/permissoes/PermissoesPanel', () => ({
  PermissoesPanel: ({ aoSujar }: { aoSujar: (v: boolean) => void }) => { banco.sujar = aoSujar; return <p>painel</p>; },
}));
vi.mock('@/components/configuracoes/CartoesConfig', () => ({ CartoesConfig: () => null }));
vi.mock('@/components/SwRegister', () => ({ registrarEInscrever: vi.fn(), desinscreverPushDoNavegador: vi.fn() }));

import ConfiguracoesPage from '@/app/(app)/configuracoes/page';

const abrir = async () => { render(<ConfiguracoesPage/>); await screen.findByLabelText('Nome do estúdio'); };
const indice = () => within(screen.getByRole('navigation', { name: 'Assuntos' }));
const irPara = (nome: RegExp) => userEvent.click(indice().getByRole('button', { name: nome }));

beforeEach(() => { cleanup(); banco.updates = []; banco.recusar = ''; vi.clearAllMocks(); window.history.replaceState(null, '', '/configuracoes'); });

describe('Configurações: um Salvar para tudo', () => {
  it('a barra só aparece com algo por salvar, diz o assunto e grava empresa e perfil juntos', async () => {
    await abrir();
    expect(screen.queryByRole('button', { name: 'Salvar', hidden: false })).toBeNull();
    fireEvent.change(screen.getByLabelText('Nome do estúdio'), { target: { value: 'Bella Mais' } });
    await irPara(/Meu perfil/);
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Dona Bella' } });
    screen.getByText('Falta salvar: Dados do estúdio e Meu perfil.');
    await userEvent.click(screen.getAllByRole('button', { name: 'Salvar' }).at(-1)!);
    await waitFor(() => expect(banco.updates).toEqual([
      { tabela: 'empresas', dados: { nome: 'Bella Mais' } },
      { tabela: 'users', dados: { nome: 'Dona Bella', telefone: null } },
    ]));
    await screen.findByText('Configurações salvas!');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Falta salvar/)).toBeNull();
  });

  it('nome vazio não grava; Descartar volta ao que estava', async () => {
    await abrir();
    const nome = screen.getByLabelText('Nome do estúdio') as HTMLInputElement;
    fireEvent.change(nome, { target: { value: ' ' } });
    fireEvent.submit(nome.closest('form')!);
    await screen.findByText('Informe o nome do estúdio.');
    expect(banco.updates).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(nome.value).toBe('Bella');
    expect(screen.queryByText('Informe o nome do estúdio.')).toBeNull();
  });

  it('banco recusou (0 linhas): mostra o erro e continua por salvar', async () => {
    await abrir();
    banco.recusar = 'empresas';
    const nome = screen.getByLabelText('Nome do estúdio');
    fireEvent.change(nome, { target: { value: 'Outra' } });
    fireEvent.submit(nome.closest('form')!);
    await screen.findByText(/permissão/i);
    screen.getByRole('button', { name: 'Descartar' });
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('o endereço acompanha o assunto aberto', async () => {
    await abrir();
    await irPara(/Horários/);
    expect(window.location.search).toBe('?aba=horarios');
  });

  it('sair de Permissões com rascunho pergunta antes', async () => {
    await abrir();
    await irPara(/Permissões/);
    act(() => banco.sujar!(true));
    await irPara(/Horários/);
    screen.getByText('Descartar as alterações não salvas?');
    screen.getByText('painel');
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByText('painel')).toBeNull();
    screen.getByRole('heading', { name: 'Horários' });
  });
});
