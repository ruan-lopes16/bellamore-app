import type {} from '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AgendaPage from '@/app/(app)/agenda/page';
import { SemanaView } from '@/app/(app)/agenda/SemanaView';
import { dataPelaTecla, posicaoPelaTecla } from '@/app/(app)/agenda/teclado';
import { chaveDiaExibido } from '@shared/periodos';

const { inserir, tabelas } = vi.hoisted(() => ({
  inserir: vi.fn(),
  tabelas: {
    empresa_membros: [{ user: { id: 'bea', nome: 'Beatriz' } }, { user: { id: 'bia', nome: 'Bianca' } }],
    clientes: [{ id: 'cli', nome: 'Júlia', telefone: '11999990000' }],
    servicos: [{ id: 'srv', nome: 'Pés', preco: 70, duracao_minutos: 45 }],
  } as Record<string, unknown[]>,
}));

// Fixtures locais. Os controles, a validação e o cálculo da data usam o código real da Agenda.
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'bea' } } }) },
    from: (tabela: string) => {
      const resposta = Promise.resolve({ data: tabelas[tabela] ?? [], error: null });
      const proxima = () => consulta;
      const consulta = Object.assign(resposta, {
        eq: proxima, in: proxima, order: proxima, select: proxima, gte: proxima, lte: proxima, lt: proxima,
        gt: proxima, neq: proxima, range: proxima, not: proxima, single: async () => ({ data: tabelas[tabela]?.[0] ?? null }),
        insert: (valor: unknown) => { inserir(tabela, valor); return resposta; },
      });
      return consulta;
    },
  }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => '/agenda',
}));
vi.mock('@/components/EmpresaAtivaProvider', () => ({ useEmpresaAtiva: () => ({ empresaId: 'empresa-teste' }), useEmpresaAtivaOuNada: () => null }));
vi.mock('@/components/PermissoesProvider', () => ({ usePermissoes: () => ({ pode: (p: string) => p !== 'agenda.aprovar_bloqueios' }) }));
vi.mock('@/components/ExportButton', () => ({ ExportButton: () => null }));
vi.mock('@/components/privacy', () => ({ PrivacyToggle: () => null }));
vi.mock('@shared/agenda-consultas', () => ({
  carregarPreferenciaAgenda: async () => 'todas',
  carregarContinuacoesDaVespera: async () => [],
}));
vi.mock('@shared/pacotes-consultas', () => ({ carregarCandidatosVinculo: async () => [] }));
vi.mock('@shared/saldo-cliente-consultas', () => ({ carregarSaldoDisponivel: async () => 0 }));
vi.mock('@shared/clientes-agendadas', async original => ({
  ...await original<typeof import('@shared/clientes-agendadas')>(),
  carregarResumoAgendadas: async () => null,
}));

beforeEach(() => { vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete tabelas.agendamentos;
  delete tabelas.empresas;
  window.history.replaceState(null, '', '/');
  inserir.mockClear();
});

describe('Agenda por teclado', () => {
  it('atravessa viradas do calendário, inclusive fevereiro bissexto', () => {
    const d = new Date(2024, 0, 31);
    const dia = (key: string) => chaveDiaExibido(dataPelaTecla(d, key)!);
    expect(dia('PageDown')).toBe('2024-02-29');
    expect(dia('Home')).toBe('2024-01-28');
    expect(dia('End')).toBe('2024-02-03');
    expect(dia('ArrowUp')).toBe('2024-01-24');
    expect(dia('ArrowDown')).toBe('2024-02-07');
    expect(dataPelaTecla(d, 'Tab')).toBeNull();
  });

  it('não ultrapassa a janela, o dia ou a última coluna', () => {
    const pos = { linha: 95, coluna: 2 };
    expect(posicaoPelaTecla(pos, 'ArrowRight', 3, 96)).toEqual(pos);
    expect(posicaoPelaTecla(pos, 'ArrowDown', 3, 96)).toEqual(pos);
    expect(posicaoPelaTecla(pos, 'PageUp', 3, 96)?.linha).toBe(91);
    expect(posicaoPelaTecla(pos, 'Enter', 3, 96)).toBeNull();
  });

  it('as setas mudam o dia e a hora e Enter abre o formulário com a profissional certa', async () => {
    const user = userEvent.setup();
    render(<AgendaPage />);
    const datas = within(screen.getByRole('group', { name: /Dias da semana/ }));
    const atual = datas.getByRole('button', { pressed: true });
    atual.focus();
    await user.keyboard('{ArrowRight}');
    expect(datas.getByRole('button', { pressed: true })).toHaveFocus();
    expect(atual).not.toHaveFocus();
    const primeiro = await screen.findByRole('button', { name: /Agendar às .* com Beatriz/ });
    primeiro.focus();
    await user.keyboard('{Home}{PageDown}{ArrowDown}{ArrowRight}');
    const horario = screen.getByRole('button', { name: 'Agendar às 08:15 com Bianca' });
    expect(horario).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Enter}');
    const modal = within(await screen.findByRole('dialog', { name: 'Novo agendamento' }));
    expect(modal.getByRole('combobox', { name: 'Cliente' })).toHaveFocus();
    expect(modal.getByLabelText('Horário de início')).toHaveValue('08:15');
    expect(modal.getByRole('combobox', { name: 'Profissional' })).toHaveValue('Bianca');
    await user.keyboard('ju{Escape}');
    expect(modal.getByRole('combobox', { name: 'Cliente' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(horario).toHaveFocus());
    expect(inserir).not.toHaveBeenCalled();
  });

  it('a semana percorre os dias e abre um intervalo livre com a profissional correspondente', async () => {
    const user = userEvent.setup();
    const agendar = vi.fn();
    const profissional = { id: 'bea', nome: 'Beatriz' };
    const ags = ['09', '11'].map(h => ({
      id: h, data_hora_inicio: '2026-03-02T' + h + ':00:00-03:00', data_hora_fim: '2026-03-02T' + h + ':45:00-03:00',
      status: 'agendado', profissional, cliente: { nome: 'Júlia' },
    }));
    render(<SemanaView ags={ags} bloqueios={[]} dias={Array.from({ length: 7 }, (_, i) => new Date(2026, 2, 1 + i))}
      diaSel="2026-03-01" profissionais={[profissional]} filtro="todas" loading={false} buscando={false}
      corDe={() => '#333'} servicosDe={() => 'Pés'} podeEditar={() => false} onAbrir={vi.fn()}
      onEditarBloqueio={vi.fn()} onAbrirDia={vi.fn()} onAgendar={agendar} />);
    screen.getByRole('button', { name: /Abrir Dom 1/ }).focus();
    await user.keyboard('{ArrowRight}{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('button', { name: /livre, agendar às 09:45 com Beatriz/ })).toHaveFocus();
    expect(agendar).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(agendar).toHaveBeenCalledWith({ dia: '2026-03-02', hora: '09:45', profId: 'bea' });
  });

  it('acompanha o total até a edição manual da taxa ou do adiantamento e respeita valor vazio e zero', async () => {
    tabelas.empresas = [{ taxa_reserva_ativa: true, taxa_reserva_modo: 'percentual', taxa_reserva_valor: 20 }];
    window.history.replaceState(null, '', '/agenda?novo=1');
    const user = userEvent.setup();
    render(<AgendaPage />);
    const modal = within(await screen.findByRole('dialog', { name: 'Novo agendamento' }));
    await user.keyboard('julia{Enter}{Tab}pes{Enter}');
    const preco = modal.getByLabelText('Valor do serviço');
    const taxa = await modal.findByLabelText('Valor da taxa de reserva');
    expect(taxa).toHaveValue('14');
    fireEvent.change(preco, { target: { value: '100' } });
    expect(taxa).toHaveValue('20');
    await user.clear(taxa);
    fireEvent.change(preco, { target: { value: '120' } });
    expect(taxa).toHaveValue('');
    await user.type(taxa, '0');
    const pagou = modal.getByRole('checkbox', { name: 'Cliente pagou adiantado?' });
    pagou.focus();
    await user.keyboard(' ');
    const adiantado = modal.getByLabelText('Valor pago adiantado');
    expect(adiantado).toHaveValue('120,00');
    fireEvent.change(preco, { target: { value: '125' } });
    expect(adiantado).toHaveValue('125,00');
    fireEvent.change(adiantado, { target: { value: '30' } });
    fireEvent.change(preco, { target: { value: '150' } });
    expect(adiantado).toHaveValue('30');
    fireEvent.click(pagou);
    expect(modal.getByLabelText('Valor da taxa de reserva')).toHaveValue('0');
    fireEvent.click(pagou);
    expect(modal.getByLabelText('Valor pago adiantado')).toHaveValue('150,00');
    expect(inserir).not.toHaveBeenCalled();
  });

  it('em caso de conflito, Escape volta à edição do horário sem apagar as escolhas', async () => {
    window.history.replaceState(null, '', '/agenda?novo=1');
    const user = userEvent.setup();
    render(<AgendaPage />);
    const modal = within(await screen.findByRole('dialog', { name: 'Novo agendamento' }));
    await user.keyboard('julia{Enter}{Tab}pes{Enter}');
    modal.getByRole('combobox', { name: 'Profissional' }).focus();
    await user.keyboard('bianca{Enter}');
    tabelas.agendamentos = [{
      id: 'outro', data_hora_inicio: '2098-01-14T17:15:00Z', data_hora_fim: '2098-01-14T18:15:00Z',
      cliente: { nome: 'Lara' }, servico: { nome: 'Unhas' },
    }];
    modal.getByRole('button', { name: 'Agendar' }).focus();
    await user.keyboard('{Enter}');
    const alerta = within(await modal.findByRole('alert'));
    expect(alerta.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(modal.getByLabelText('Horário de início')).toHaveFocus());
    expect(modal.getByRole('combobox', { name: 'Profissional' })).toHaveValue('Bianca');
    expect(inserir).not.toHaveBeenCalled();
  });

  it('o atalho novo abre Cliente e somente a confirmação explícita grava uma vez em Brasília', async () => {
    window.history.replaceState(null, '', '/agenda?novo=1');
    const user = userEvent.setup();
    render(<AgendaPage />);
    const modal = within(await screen.findByRole('dialog', { name: 'Novo agendamento' }));
    expect(modal.getByRole('combobox', { name: 'Cliente' })).toHaveFocus();
    await user.keyboard('julia{Enter}{Tab}pes{Enter}');
    expect(modal.getByRole('combobox', { name: 'Serviço' })).toHaveValue('Pés');
    await user.tab();
    expect(modal.getByLabelText('Duração em minutos')).toHaveFocus();
    await user.keyboard('{Enter}{Enter}bianca{Enter}');
    expect(modal.getByRole('combobox', { name: 'Profissional' })).toHaveValue('Bianca');
    const data = modal.getByLabelText('Data');
    fireEvent.change(data, { target: { value: '2098-01-14' } });
    const horario = modal.getByLabelText('Horário de início');
    fireEvent.change(horario, { target: { value: '14:15' } });
    horario.focus();
    await user.keyboard('{Shift>}{Enter}{/Shift}{Enter}');
    expect(inserir).not.toHaveBeenCalled();
    const confirmar = modal.getByRole('button', { name: 'Agendar' });
    confirmar.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Agendamento criado' });
    expect(inserir.mock.calls.filter(([tabela]) => tabela === 'agendamentos')).toHaveLength(1);
    expect(inserir).toHaveBeenCalledWith('agendamentos', expect.objectContaining({
      cliente_id: 'cli', servico_id: 'srv', profissional_id: 'bia', data_hora_inicio: '2098-01-14T17:15:00.000Z',
    }));
  });
});
