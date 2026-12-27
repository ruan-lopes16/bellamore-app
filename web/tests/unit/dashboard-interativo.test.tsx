import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FilaHoje, ResumoHoje } from '@/app/(app)/dashboard/AgendaHoje';
import { atendimentosDoPainel, type LinhaAtendimento } from '@/app/(app)/dashboard/atendimentos';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { PrivacyProvider, PrivacyToggle } from '@/components/privacy';
import { PRIVACY_KEY } from '@/lib/privacy';
import type { PermissoesUsuario } from '@shared/permissoes';

const roteador = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => roteador }));

const profissional: PermissoesUsuario = { isOwner: false, papel: 'profissional', chaves: ['comanda.fechar'] };
const dona: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const ag: LinhaAtendimento = {
  id: 'ag1', valor: 110, data_hora_inicio: '2026-12-30T14:00:00Z', data_hora_fim: '2026-12-30T14:55:00Z',
  cliente: { id: 'c1', nome: 'Elisa' }, profissional: { id: 'p1', nome: 'Júlia' }, servico: { nome: 'Design' },
  status: 'confirmado', observacao: 'Usar esmalte claro', pacote_cliente_id: null, comanda_id: null,
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem(PRIVACY_KEY);
  delete document.documentElement.dataset.privacy;
});

describe('Atendimento no painel', () => {
  beforeEach(() => {
    // O jsdom não tem o comportamento completo do diálogo modal do navegador.
    vi.stubGlobal('scrollTo', vi.fn());
    const dialogo = HTMLDialogElement.prototype;
    dialogo.showModal ??= function () { this.open = true; };
    dialogo.close ??= function () { this.open = false; };
  });

  it('usa os horários de Brasília e mostra os serviços na ordem da ficha', () => {
    const [item] = atendimentosDoPainel([{ ...ag, agendamento_servicos: [
      { ordem: 2, servico: { nome: 'Mãos' } }, { ordem: 1, servico: { nome: 'Pés' } },
    ] }], 'p1', profissional);
    expect(item).toMatchObject({ servico: 'Pés + Mãos', inicio: '11:00', fim: '11:55', comanda: 'Abrir' });
  });

  it('confere o grupo da comanda, a permissão de edição e as relações restritas', () => {
    const outra = { ...ag, id: 'ag2', profissional: { id: 'p2', nome: 'Teresa' } };
    const fechada = { ...ag, status: 'concluido', comanda_id: 'co1' };
    expect(atendimentosDoPainel([ag, outra], 'p1', profissional).map(a => a.comanda)).toEqual([null, null]);
    expect(atendimentosDoPainel([fechada, outra], 'p1', dona).map(a => a.comanda)).toEqual(['Ver', 'Abrir']);
    expect(atendimentosDoPainel([fechada], 'p1', profissional)[0].comanda).toBeNull();
    expect(atendimentosDoPainel([{ ...ag, cliente: null }], 'p1', dona)[0].comanda).toBeNull();
    expect(atendimentosDoPainel([ag], 'p1', null)[0].comanda).toBeNull();
  });

  it('abre a ficha e a comanda certas e permite ver faltas sem oferecer cobrança', () => {
    const falta = { ...ag, id: 'ag2', status: 'faltou', cliente: { id: 'c2', nome: 'Rita' } };
    render(<FilaHoje itens={atendimentosDoPainel([ag, falta], 'p1', profissional)} />);
    expect(screen.queryByText('Rita')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Elisa/ }));
    const detalhe = within(screen.getByRole('dialog'));
    expect(detalhe.getByText('Usar esmalte claro')).toBeVisible();
    expect(detalhe.getByRole('link', { name: 'Ver ficha' })).toHaveAttribute('href', '/clientes/c1');
    expect(detalhe.getByRole('link', { name: 'Abrir comanda' })).toHaveAttribute('href', '/comanda?atendimento=ag1');
    fireEvent.click(detalhe.getByLabelText('Fechar detalhes'));
    fireEvent.click(screen.getByRole('button', { name: /Ver todos os horários/ }));
    fireEvent.click(screen.getByRole('button', { name: /Rita/ }));
    expect(within(screen.getByRole('dialog')).queryByText(/comanda/)).not.toBeInTheDocument();
  });

  it('mantém a cliente selecionada na mudança de horário e atualiza o dia à meia-noite', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T14:00:58Z'));
    const seguinte = { ...ag, id: 'ag3', data_hora_inicio: '2026-12-30T14:30:00Z', cliente: { id: 'c3', nome: 'Bia' } };
    render(<ResumoHoje itens={atendimentosDoPainel([ag, seguinte], 'p1', dona)} horaInicial="11:00" hoje="2026-12-30">
      <span>Resumo</span>
    </ResumoHoje>);
    fireEvent.click(screen.getByRole('button', { name: /Elisa/ }));
    act(() => vi.advanceTimersByTime(15_000));
    expect(screen.getByRole('button', { name: /Bia/ })).toBeVisible();
    expect(within(screen.getByRole('dialog')).getByText('Elisa')).toBeVisible();
    vi.setSystemTime(new Date('2026-12-31T03:01:00Z'));
    act(() => vi.advanceTimersByTime(45_000));
    expect(roteador.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('Receita por dia', () => {
  it('navega pelos dias de meses diferentes e oculta inclusive o valor acessível', () => {
    render(
      <PrivacyProvider>
        <PrivacyToggle />
        <LinhaDesempenho totalDias={28} atual={[45, 55]} anterior={Array(31).fill(30)}
          rotuloAtual="fevereiro" rotuloAnterior="janeiro" />
      </PrivacyProvider>,
    );
    const grafico = screen.getByRole('slider');
    expect(grafico).toHaveAttribute('aria-valuenow', '2');
    fireEvent.keyDown(grafico, { key: 'ArrowLeft' });
    expect(grafico).toHaveAttribute('aria-valuetext', expect.stringMatching(/Dia 1, fevereiro .*45,00, janeiro .*30,00/));
    fireEvent.keyDown(grafico, { key: 'End' });
    expect(grafico).toHaveAttribute('aria-valuetext', expect.stringMatching(/Dia 31, fevereiro —, janeiro .*30,00/));
    fireEvent.click(screen.getByLabelText('Ocultar valores'));
    expect(grafico).toHaveAttribute('aria-valuetext', 'Oculto');
    expect(grafico).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByText('Dia 31')).not.toBeInTheDocument();
  });
});
