import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ComandaPage from '@/app/(app)/comanda/page';

const { rpc } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: 'comanda-1', error: null })),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/comanda',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/EmpresaAtivaProvider', () => ({ useEmpresaAtiva: () => ({ empresaId: 'salao' }), useEmpresaAtivaOuNada: () => null }));
vi.mock('@/components/PermissoesProvider', () => ({
  usePermissoes: () => ({ pode: (permissao: string) => permissao === 'comanda.fechar' }),
}));
vi.mock('@shared/comanda-consultas', () => ({
  carregarBacklogComandas: async () => [],
  carregarComandasSoExtrasDoDia: async () => [],
}));
vi.mock('@shared/pacotes-consultas', () => ({
  carregarCandidatosVinculo: async () => [],
  carregarPendentesCliente: async () => [],
}));
vi.mock('@shared/saldo-cliente-consultas', async () => {
  const { REGRAS_SALDO_SEM_109 } = await import('@shared/saldo-cliente');
  return { carregarRegrasSaldo: async () => REGRAS_SALDO_SEM_109, carregarSaldoDisponivel: async () => 0 };
});
vi.mock('@shared/taxas-cartao-consultas', async () => {
  const { configIndisponivel } = await import('@shared/taxas-cartao');
  return { carregarConfigCartoes: async () => configIndisponivel() };
});
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'eu' } } }) },
    rpc,
    from(tabela: string) {
      // A primeira cliente pertence a outra profissional e deve continuar bloqueada.
      const dados = ['Alice', 'Bia', 'Célia'].map((nome, i) => ({
        id: 'ag-' + i, cliente: { id: 'cli-' + i, nome },
        profissional: { id: i === 0 ? 'outra' : 'eu', nome: 'Lia' },
        servico: { id: 's1', nome: 'Corte', preco: 95 }, valor: 95,
        status: 'confirmado', comanda_id: null, pacote_cliente_id: null, agendamento_servicos: [],
        data_hora_inicio: new Date(2026, 3, 8, 9 + i).toISOString(),
        data_hora_fim: new Date(2026, 3, 8, 10 + i).toISOString(),
      }));
      const passo = () => consulta;
      const consulta = {
        data: tabela === 'agendamentos' ? dados : [], error: null,
        select: passo, eq: passo, is: passo, in: passo, not: passo, lt: passo,
        gte: passo, lte: passo, order: passo, limit: passo, range: passo,
      };
      return consulta;
    },
  }),
}));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  rpc.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function abrirTela() {
  const teclado = userEvent.setup();
  render(<ComandaPage />);
  await screen.findByRole('button', { name: /Bia/ });
  const busca = screen.getByLabelText('Buscar cliente na comanda');
  return { teclado, busca };
}

function atalho(tecla: string) {
  fireEvent.keyDown(document.activeElement ?? window, { key: tecla, shiftKey: true, altKey: true });
}

describe('Comanda pelo teclado', () => {
  it('percorre só a fila disponível e volta ao mesmo cartão depois de sair explicitamente', async () => {
    const { teclado, busca } = await abrirTela();
    expect(busca).toHaveFocus();
    expect(screen.getByRole('button', { name: /Alice/ })).toBeDisabled();
    const bia = screen.getByRole('button', { name: /Bia/ });
    await teclado.keyboard('{ArrowDown}');
    expect(bia).toHaveFocus();
    await teclado.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: /Célia/ })).toHaveFocus();
    await teclado.keyboard('{Home}{Enter}');
    const titulo = screen.getByRole('heading', { name: 'Bia' });
    expect(titulo).toHaveFocus();
    await teclado.keyboard('{Escape}');
    expect(screen.getByLabelText('Voltar à lista sem salvar a comanda')).toHaveFocus();
    expect(titulo).toBeInTheDocument();
    await teclado.keyboard('{Enter}');
    expect(bia).toHaveFocus();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('busca, recebe em PIX, exige confirmação no botão e devolve o foco ao sair do recibo', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('celia{Enter}');
    expect(screen.getByRole('heading', { name: 'Célia' })).toHaveFocus();
    atalho('R');
    expect(screen.getByLabelText('Conferir pagamento')).toHaveFocus();
    await teclado.keyboard('{Enter}');
    atalho('P');
    expect(screen.getByRole('button', { name: 'PIX' })).toHaveFocus();
    await teclado.keyboard('{Enter}');
    const valor = screen.getByLabelText('Valor do pagamento em PIX') as HTMLInputElement;
    expect(valor).toHaveFocus();
    expect(valor).toHaveValue('95,00');
    expect([valor.selectionStart, valor.selectionEnd]).toEqual([0, 5]);
    await teclado.keyboard('{Enter}');
    atalho('R');
    const fechar = screen.getByRole('button', { name: /Fechar comanda/ });
    await waitFor(() => expect(fechar).toHaveFocus());
    expect(fireEvent.keyDown(fechar, { key: 'Enter', repeat: true })).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    await teclado.keyboard('{Enter}');
    expect(await screen.findByLabelText('Voltar à lista de comandas')).toHaveFocus();
    expect(rpc).toHaveBeenCalledExactlyOnceWith('fechar_comanda', expect.objectContaining({
      p: expect.objectContaining({ cliente_id: 'cli-2' }),
    }));
    // Aqui o banco de teste devolve sempre a mesma fila. A troca de aba está em comanda-interativa.
    await teclado.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /Célia/ })).toHaveFocus();
  });

  it('refaz a busca pelo atalho, respeita a composição de texto e mantém o campo ao trocar a visão', async () => {
    const { teclado, busca } = await abrirTela();
    await teclado.keyboard('bia');
    fireEvent.keyDown(busca, { key: 'Enter', isComposing: true });
    expect(busca).toHaveFocus();
    await teclado.keyboard('{ArrowDown}');
    atalho('B');
    expect(busca).toHaveFocus();
    await teclado.keyboard('celia');
    expect(busca).toHaveValue('celia');
    await teclado.keyboard('{Escape}');
    expect(busca).toHaveValue('');
    const mes = screen.getByRole('button', { name: 'Mês' });
    mes.focus();
    await teclado.keyboard('{Enter}');
    expect(mes).toHaveAttribute('aria-pressed', 'true');
    expect(busca).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event('bm:buscar-comanda')); });
    expect(busca).toHaveFocus();
  });

  it('preserva o foco em diálogos e seletores abertos', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('bia{Enter}');
    for (const camada of [
      <div key="modal" className="bm-modal"><input /></div>,
      <div key="menu" role="menu"><input /></div>,
      <input key="combo" role="combobox" aria-expanded="true" aria-controls="opcoes" />,
      <input key="externo" aria-label="Edição fora da comanda" />,
    ]) {
      const sobreposta = render(camada);
      const campo = sobreposta.container.querySelector('input')!;
      campo.focus();
      for (const tecla of ['P', 'R', 'B']) {
        atalho(tecla);
        expect(campo).toHaveFocus();
      }
      sobreposta.unmount();
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('mantém o rascunho ao escolher a mesma cliente e o foco ao remover um pagamento', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('bia{Enter}');
    atalho('P');
    await teclado.keyboard('{Enter}40');
    atalho('B');
    await teclado.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Bia' })).toHaveFocus();
    expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('40');
    atalho('P');
    await teclado.keyboard('{ArrowRight}{Enter}');
    expect(screen.getByLabelText('Valor do pagamento em Dinheiro')).toHaveValue('55,00');
    await teclado.tab();
    expect(screen.getByLabelText('Remover pagamento em Dinheiro')).toHaveFocus();
    await teclado.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'PIX' })).toHaveFocus();
    expect(screen.queryByLabelText('Valor do pagamento em Dinheiro')).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('reavalia o total ao tirar o foco do preço para conferir a cobrança', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('bia{Enter}');
    // Valor digitado não muda sozinho: com o total maior, falta receber e o botão trava.
    atalho('P');
    await teclado.keyboard('{Enter}95');
    const preco = screen.getByLabelText('Valor de Corte');
    preco.focus();
    await teclado.keyboard('{Control>}a{/Control}150');
    atalho('R');
    expect(screen.getByRole('button', { name: /^Falta R/ })).toBeDisabled();
    expect(screen.getByLabelText('Conferir pagamento')).toHaveFocus();
    await teclado.keyboard('{Enter}');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('o pagamento posto com um toque acompanha a mudança de preço, sem gravar', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('bia{Enter}');
    atalho('P');
    await teclado.keyboard('{Enter}');
    screen.getByLabelText('Valor de Corte').focus();
    await teclado.keyboard('{Control>}a{/Control}150');
    atalho('R');
    await waitFor(() => expect(screen.getByRole('button', { name: /Fechar comanda/ })).toHaveFocus());
    expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('150,00');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('com uma tecla: 1 a 9 escolhe a forma e F só leva ao botão de fechar', async () => {
    const { teclado } = await abrirTela();
    await teclado.keyboard('bia{Enter}2');
    expect(screen.getByLabelText('Valor do pagamento em Dinheiro')).toHaveValue('95,00');
    // O foco continua no título: a próxima tecla ainda troca a forma.
    expect(screen.getByRole('heading', { name: 'Bia' })).toHaveFocus();
    await teclado.keyboard('1');
    expect(screen.queryByLabelText('Valor do pagamento em Dinheiro')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('95,00');
    await teclado.keyboard('f');
    await waitFor(() => expect(screen.getByRole('button', { name: /Fechar comanda/ })).toHaveFocus());
    expect(rpc).not.toHaveBeenCalled();
    // Dentro de um campo, os números são só texto.
    screen.getByLabelText('Valor de Corte').focus();
    await teclado.keyboard('3');
    expect(screen.queryByLabelText('Valor do pagamento em Crédito')).not.toBeInTheDocument();
  });

  it('evita abrir o teclado virtual e deslocar o foco para a fila oculta no celular', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { busca, teclado } = await abrirTela();
    expect(busca).not.toHaveFocus();
    atalho('B');
    expect(busca).toHaveFocus();
    await teclado.keyboard('bia{Enter}');
    atalho('B');
    expect(screen.getByRole('heading', { name: 'Bia' })).toHaveFocus();
  });
});
