import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ComandaPage from '@/app/(app)/comanda/page';

/** Comanda da etapa 2 do protótipo: abas, períodos, comanda sem horário, fechada só para leitura. */
const HOJE = '2026-12-17';
type Linha = Record<string, unknown>;
const ag = (id: string, nome: string, dia: string, hora: string, extra: Linha = {}): Linha => ({
  id, empresa_id: 'salao', cliente_id: 'cli-' + nome, cliente: { id: 'cli-' + nome, nome, telefone: '11900000000' },
  profissional_id: 'eu', profissional: { id: 'eu', nome: 'Lia Souza' }, servico: { id: 's1', nome: 'Corte', preco: 95 }, valor: 95,
  status: 'confirmado', comanda_id: null, pacote_cliente_id: null, agendamento_servicos: [],
  data_hora_inicio: `${dia}T${hora}:00-03:00`, data_hora_fim: `${dia}T${hora.slice(0, 2)}:50:00-03:00`, ...extra,
});

type Fechamento = { p: { cliente_id: string; atendimentos: { agendamento_id: string }[]; itens: unknown[]; pagamentos: { metodo: string; valor: number }[] } };
const { rpc, permissoes, parametros } = vi.hoisted(() => ({
  rpc: vi.fn(),
  permissoes: new Set<string>(),
  parametros: { valor: '' },
}));
let tabelas: Record<string, Linha[]> = {};

vi.mock('next/navigation', () => ({ usePathname: () => '/comanda', useSearchParams: () => new URLSearchParams(parametros.valor) }));
vi.mock('@/components/EmpresaAtivaProvider', () => ({ useEmpresaAtiva: () => ({ empresaId: 'salao' }), useEmpresaAtivaOuNada: () => null }));
vi.mock('@/components/PermissoesProvider', () => ({ usePermissoes: () => ({ pode: (p: string) => permissoes.has(p) }) }));
vi.mock('@shared/comanda-consultas', () => ({
  carregarBacklogComandas: async () => [],
  carregarComandasSoExtrasDoDia: async () => [],
  carregarComissoesPagasDosItens: async () => new Set(),
}));
vi.mock('@shared/pacotes-consultas', () => ({ carregarCandidatosVinculo: async () => [], carregarPendentesCliente: async () => [] }));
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
      let linhas = tabelas[tabela] ?? [];
      const filtro = (teste: (l: Linha) => boolean) => { linhas = linhas.filter(teste); return consulta; };
      const passo = () => consulta;
      const consulta: Record<string, unknown> = {
        select: passo, in: passo, not: passo, is: passo, order: passo, limit: passo, range: passo, neq: passo, lt: passo,
        eq: (c: string, v: unknown) => filtro(l => !(c in l) || l[c] === v),
        gte: (c: string, v: string) => filtro(l => Date.parse(String(l[c])) >= Date.parse(v)),
        lte: (c: string, v: string) => filtro(l => Date.parse(String(l[c])) <= Date.parse(v)),
        maybeSingle: async () => ({ data: linhas[0] ?? null, error: null }),
        single: async () => ({ data: linhas[0] ?? null, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok),
      };
      return consulta;
    },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${HOJE}T11:20:00-03:00`) });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  // Como no banco: fechar marca os atendimentos como concluídos nesta comanda.
  rpc.mockReset().mockImplementation(async (nome: string, dados?: Fechamento) => {
    if (nome === 'fechar_comanda') {
      const ids = new Set(dados!.p.atendimentos.map(a => a.agendamento_id));
      tabelas.agendamentos = tabelas.agendamentos.map(a => (ids.has(a.id as string) ? { ...a, status: 'concluido', comanda_id: 'comanda-1' } : a));
    }
    return { data: 'comanda-1', error: null };
  });
  permissoes.clear();
  ['comanda.fechar', 'comanda.desconto', 'comanda.editar_fechada', 'agenda.ver_equipe'].forEach(p => permissoes.add(p));
  parametros.valor = '';
  tabelas = {
    agendamentos: [
      ag('a1', 'Bia', HOJE, '10:00'),
      ag('a2', 'Célia', HOJE, '11:00', { pacote_cliente_id: 'pc1' }),
      ag('a3', 'Dora', HOJE, '09:00', { status: 'concluido', comanda_id: 'cmd-1' }),
      ag('a4', 'Eva', '2026-12-15', '15:00'),
    ],
    clientes: [{ id: 'cli-Nina', nome: 'Nina Prado', telefone: '11911111111' }, { id: 'cli-Bia', nome: 'Bia', telefone: null }],
    servicos: [{ id: 's1', nome: 'Corte', preco: 95 }, { id: 's2', nome: 'Escova', preco: 60 }],
    produtos: [{ id: 'p1', nome: 'Óleo capilar', preco_venda: 40 }],
    comandas: [{ id: 'cmd-1', desconto: 0, desconto_reserva: 0, fechada_at: `${HOJE}T10:05:00-03:00` }],
    pagamentos: [{ id: 'pg1', comanda_id: 'cmd-1', metodo: 'pix', valor: 95, created_at: `${HOJE}T10:05:00-03:00` }],
    comanda_itens: [
      { tipo: 'servico', servico_id: 's2', produto_id: null, comanda_id: 'outra' },
      { tipo: 'produto', servico_id: null, produto_id: 'p1', comanda_id: 'outra' },
      { tipo: 'servico', servico_id: 's2', produto_id: null, comanda_id: 'outra' },
    ],
  };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function abrir() {
  const usuario = userEvent.setup();
  render(<ComandaPage />);
  return usuario;
}
const lista = () => screen.getByRole('region', { name: 'Lista de comandas' });
const recibo = () => screen.getByLabelText('Conferir pagamento');
const fechamento = () => (rpc.mock.calls.find(c => c[0] === 'fechar_comanda')![1] as Fechamento).p;

describe('lista de comandas', () => {
  it('separa a fechar de fechadas e diz o que falta, o que é pacote e quanto entrou', async () => {
    const usuario = await abrir();
    const bia = await screen.findByRole('button', { name: /Bia/ });
    expect(bia).toHaveTextContent('Falta fechar');
    expect(screen.getByRole('button', { name: /Célia/ })).toHaveTextContent('Pacote');
    expect(screen.queryByRole('button', { name: /Dora/ })).not.toBeInTheDocument();
    expect(screen.getByText('2 comandas a fechar, 1 fechada')).toBeInTheDocument();
    // Fechado 95 de 190 marcados: a sessão de pacote não cobra de novo.
    expect(lista()).toHaveTextContent(/50% dos R\$\s190,00 marcados/);
    await usuario.click(screen.getByRole('tab', { name: 'Fechadas 1' }));
    expect(screen.getByRole('button', { name: /Dora/ })).toBeInTheDocument();
  });

  it('na semana mostra os dias juntos e abre direto a comanda de outro dia', async () => {
    const usuario = await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    await usuario.click(screen.getByRole('button', { name: 'Semana' }));
    const eva = await screen.findByRole('button', { name: /Eva/ });
    expect(screen.getByRole('button', { name: 'Ter, 15 de dezembro' })).toBeInTheDocument();
    await usuario.click(eva);
    expect(await screen.findByRole('heading', { name: 'Eva' })).toBeInTheDocument();
    expect(recibo()).toHaveTextContent('95,00');
  });

  it('abre pelo link da Agenda um atendimento de outro dia', async () => {
    parametros.valor = 'atendimento=a4';
    await abrir();
    expect(await screen.findByRole('heading', { name: 'Eva' })).toBeInTheDocument();
  });
});

describe('comanda aberta', () => {
  it('soma item sugerido, divide em duas formas e fecha com os dois pagamentos', async () => {
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Bia/ }));
    // Os mais lançados viram atalho, do mais usado para o menos.
    const atalhos = await screen.findByRole('group', { name: 'Mais lançados' });
    expect(within(atalhos).getAllByRole('button').map(b => b.textContent)).toEqual(['Escova', 'Óleo capilar']);
    await usuario.click(within(atalhos).getByRole('button', { name: 'Escova' }));
    expect(recibo()).toHaveTextContent('155,00');

    await usuario.click(screen.getByRole('button', { name: 'PIX' }));
    expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('155,00');
    await usuario.click(screen.getByRole('button', { name: 'Dividir em duas formas' }));
    expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('77,00');
    expect(screen.getByRole('button', { name: /^Falta R/ })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Dinheiro' }));
    expect(screen.getByLabelText('Valor do pagamento em Dinheiro')).toHaveValue('78,00');

    await usuario.click(screen.getByRole('button', { name: /Fechar comanda/ }));
    expect(await screen.findByRole('heading', { name: /155,00 recebidos/ })).toBeInTheDocument();
    expect(fechamento().pagamentos.map(x => [x.metodo, x.valor])).toEqual([['pix', 77], ['dinheiro', 78]]);
    // O próximo passo já vem pronto.
    expect(screen.getByRole('link', { name: 'Agendar retorno' })).toHaveAttribute('href', '/agenda?repetir=a1');
    expect(screen.getByRole('button', { name: /Próxima, 11:00/ })).toHaveTextContent('Célia');
    // Ao sair, a fechada está na outra aba e o foco vai para a próxima que falta fechar.
    await usuario.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Fechadas 2' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Bia/ })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Célia/ })).toHaveFocus());
  });

  it('clicar em Dinheiro já deixa o valor recebido pronto para digitar, e o troco aparece', async () => {
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Bia/ }));
    await usuario.click(screen.getByRole('button', { name: 'PIX' }));
    await usuario.click(screen.getByRole('button', { name: 'Dinheiro' }));
    expect(screen.getByLabelText('Valor do pagamento em Dinheiro')).toHaveFocus();
    await usuario.keyboard('100');
    expect(screen.getByLabelText('Valor do pagamento em Dinheiro')).toHaveValue('100');
    expect(recibo()).toHaveTextContent(/TrocoR\$\s5,00/);
    expect(screen.getByRole('button', { name: /Fechar comanda/ })).toBeEnabled();
  });

  it('desconto muda o total e o pagamento posto com um toque acompanha', async () => {
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Bia/ }));
    await usuario.click(screen.getByRole('button', { name: 'PIX' }));
    await usuario.click(within(screen.getByRole('group', { name: 'Tipo de desconto' })).getByRole('button', { name: 'R$' }));
    await usuario.type(screen.getByLabelText('Desconto em reais'), '15');
    await waitFor(() => expect(screen.getByLabelText('Valor do pagamento em PIX')).toHaveValue('80,00'));
    expect(recibo()).toHaveTextContent(/Desconto− R\$\s15,00/);
  });

  it('sem permissão de desconto não mostra o campo nem a cortesia', async () => {
    permissoes.delete('comanda.desconto');
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Bia/ }));
    expect(screen.queryByLabelText(/^Desconto em/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cortesia' })).not.toBeInTheDocument();
  });

  it('coberta por pacote não pede pagamento e pode ser fechada', async () => {
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: /Célia/ }));
    expect(screen.getByRole('heading', { name: 'Nada a cobrar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PIX' })).not.toBeInTheDocument();
    expect(recibo()).toHaveTextContent('pacote');
  });
});

describe('comanda sem horário', () => {
  it('abre vazia para a cliente escolhida, recebe o item e fecha sem atendimento', async () => {
    const usuario = await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    await usuario.click(screen.getByRole('button', { name: 'Sem horário' }));
    const janela = screen.getByRole('dialog', { name: 'Abrir comanda sem horário' });
    await usuario.type(within(janela).getByLabelText('Buscar cliente para a comanda'), 'nina');
    await usuario.click(await within(janela).findByRole('button', { name: /Nina Prado/ }));
    expect(screen.getByRole('heading', { name: 'Nina Prado' })).toBeInTheDocument();
    expect(screen.getByText('Sem horário marcado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicione um item' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Escova' }));
    await usuario.click(screen.getByRole('button', { name: 'PIX' }));
    await usuario.click(screen.getByRole('button', { name: /Fechar comanda/ }));
    await screen.findByRole('heading', { name: /60,00 recebidos/ });
    const p = fechamento();
    expect(p.cliente_id).toBe('cli-Nina');
    expect(p.atendimentos).toEqual([]);
    expect(p.itens).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Agendar retorno' })).not.toBeInTheDocument();
  });

  it('quem já tem comanda a fechar hoje abre a dela, sem criar outra', async () => {
    const usuario = await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    await usuario.click(screen.getByRole('button', { name: 'Sem horário' }));
    const janela = screen.getByRole('dialog', { name: 'Abrir comanda sem horário' });
    await usuario.click(await within(janela).findByRole('button', { name: /Bia/ }));
    expect(screen.getByText(/Bia já tem uma comanda a fechar hoje/)).toBeInTheDocument();
    expect(screen.getByLabelText('Valor de Corte')).toHaveValue('95,00');
  });

  it('só aparece para quem pode fechar comanda', async () => {
    permissoes.delete('comanda.fechar');
    await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    expect(screen.queryByRole('button', { name: 'Sem horário' })).not.toBeInTheDocument();
  });
});

describe('comanda fechada', () => {
  it('abre só para leitura; a edição começa em "Corrigir comanda" e pode ser descartada', async () => {
    const usuario = await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    await usuario.click(screen.getByRole('tab', { name: 'Fechadas 1' }));
    await usuario.click(screen.getByRole('button', { name: /Dora/ }));
    const corrigir = await screen.findByRole('button', { name: 'Corrigir comanda' });
    expect(recibo()).toHaveTextContent(/PIXR\$\s95,00/);
    expect(screen.queryByLabelText('Valor de Corte')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Salvar correção/ })).not.toBeInTheDocument();
    await usuario.keyboard('2');
    expect(recibo()).toHaveTextContent(/PIXR\$\s95,00/);

    await usuario.click(corrigir);
    expect(screen.getByLabelText('Valor de Corte')).toHaveValue('95,00');
    expect(screen.getByLabelText('Dia do atendimento')).toHaveValue(HOJE);
    expect(screen.getByRole('button', { name: /Salvar correção/ })).toBeEnabled();
    await usuario.click(screen.getByRole('button', { name: 'Descartar correção' }));
    expect(await screen.findByRole('button', { name: 'Corrigir comanda' })).toBeInTheDocument();
    expect(rpc.mock.calls.filter(c => /editar|fechar/.test(c[0]))).toEqual([]);
  });

  it('sem a permissão de editar fechada, a linha fica travada', async () => {
    permissoes.delete('comanda.editar_fechada');
    const usuario = await abrir();
    await screen.findByRole('button', { name: /Bia/ });
    await usuario.click(screen.getByRole('tab', { name: 'Fechadas 1' }));
    expect(screen.getByRole('button', { name: /Dora/ })).toBeDisabled();
  });
});
