import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { carregarBuscaGlobal, buscarNoCatalogo, type CatalogoBusca } from '@shared/busca-global';
import type { PermissoesUsuario } from '@shared/permissoes';
import { BarraEstudio } from '@/components/BarraEstudio';
import { AssistenteProvider, useAssistente } from '@/components/assistente/AssistenteProvider';

const { push, createClient } = vi.hoisted(() => ({ push: vi.fn(), createClient: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
vi.mock('@/lib/supabase/client', () => ({ createClient }));

const catalogo: CatalogoBusca = {
  clientes: [
    { id: 'c1', nome: 'Júlia Costa', telefone: '(11) 99876-5432', email: 'amora@example.test' },
    { id: 'c2', nome: 'Helena', telefone: null, email: null },
  ],
  servicos: [{ id: 's1', nome: 'Hidratação + óleo' }],
};

type Consulta = {
  tabela: keyof CatalogoBusca;
  campos: string[];
  filtros: Record<string, unknown>;
  ordem: string[];
  de: number;
  ate: number;
};

/** Registra cada página pedida pelo código real. A filtragem por RLS fica a cargo do banco. */
function banco(dados = catalogo, falhar?: (consulta: Consulta) => boolean) {
  const consultas: Consulta[] = [];
  const from = vi.fn((tabela: keyof CatalogoBusca) => {
    const filtros: Consulta['filtros'] = {};
    const ordem: string[] = [];
    return {
      select(campos: string) {
        return {
          eq(chave: string, valor: unknown) { filtros[chave] = valor; return this; },
          order(chave: string) { ordem.push(chave); return this; },
          async range(de: number, ate: number) {
            const leitura = { tabela, campos: campos.split(',').map(c => c.trim()), filtros, ordem, de, ate };
            consultas.push(leitura);
            if (falhar?.(leitura)) return { data: null, error: { message: 'Falha de leitura' } };
            return { data: dados[tabela].slice(de, ate + 1), error: null };
          },
        };
      },
    };
  });
  return { from, consultas };
}

describe('Busca global compartilhada', () => {
  it('restringe ambas as consultas ao estúdio e aos ativos com desempate e colunas mínimas', async () => {
    const db = banco();
    expect(await carregarBuscaGlobal(db, 'empresa-2')).toEqual(catalogo);
    const recorte = { filtros: { empresa_id: 'empresa-2', ativo: true }, ordem: ['nome', 'id'], de: 0, ate: 999 };
    expect(db.consultas).toEqual(expect.arrayContaining([
      { ...recorte, tabela: 'clientes', campos: ['id', 'nome', 'telefone', 'email'] },
      { ...recorte, tabela: 'servicos', campos: ['id', 'nome'] },
    ]));
    expect(db.from).toHaveBeenCalledTimes(2);
  });

  it('sem estúdio recusa até a primeira consulta', async () => {
    const db = banco();
    await expect(carregarBuscaGlobal(db, '')).rejects.toThrow('Selecione um estúdio');
    expect(db.from).not.toHaveBeenCalled();
  });

  it('com incluirClientes desativado não consulta a tabela nem os contatos', async () => {
    const db = banco();
    expect(await carregarBuscaGlobal(db, 'e1', false)).toEqual({ clientes: [], servicos: catalogo.servicos });
    expect(db.from.mock.calls).toEqual([['servicos']]);
  });

  it('lê a segunda página e não devolve um catálogo parcial quando ela falha', async () => {
    const dados = { ...catalogo, clientes: Array.from({ length: 1001 }, (_, i) => ({ ...catalogo.clientes[0], id: String(i) })) };
    const db = banco(dados);
    const resultados = await carregarBuscaGlobal(db, 'e1');
    expect(resultados.clientes).toEqual(dados.clientes);
    expect(db.consultas.find(c => c.de === 1000)).toMatchObject({
      tabela: 'clientes', filtros: { empresa_id: 'e1', ativo: true }, ordem: ['nome', 'id'], ate: 1999,
    });
    await expect(carregarBuscaGlobal(banco(dados, c => c.de === 1000), 'e1')).rejects.toThrow('Falha de leitura');
    await expect(carregarBuscaGlobal(banco(dados, c => c.tabela === 'servicos'), 'e1')).rejects.toThrow('Falha de leitura');
  });

  it('compara nome, e-mail e serviço sem acentos e ignora espaços nas pontas', () => {
    expect(buscarNoCatalogo(catalogo, '  JULIA COSta ').clientes).toEqual([catalogo.clientes[0]]);
    expect(buscarNoCatalogo(catalogo, 'AMORA@').clientes).toEqual([catalogo.clientes[0]]);
    expect(buscarNoCatalogo(catalogo, 'HIDRATACAO').servicos).toEqual(catalogo.servicos);
    expect(buscarNoCatalogo(catalogo, '   ')).toEqual({ clientes: [], servicos: [] });
  });

  it('busca por telefone com e sem máscara sem misturar letras com dígitos', () => {
    for (const termo of ['11998765432', '(11) 99876-5432', '9876 5432']) {
      expect(buscarNoCatalogo(catalogo, termo).clientes).toEqual([catalogo.clientes[0]]);
    }
    expect(buscarNoCatalogo(catalogo, 'item 9876')).toEqual({ clientes: [], servicos: [] });
  });

  it('limita os grupos independentemente e conserva a ordem das correspondências', () => {
    const clientes = Array.from({ length: 10 }, (_, i) => ({ ...catalogo.clientes[0], id: String(i), nome: 'Ana ' + i }));
    const servicos = clientes.map(({ id, nome }) => ({ id, nome }));
    expect(buscarNoCatalogo({ clientes, servicos }, 'ana')).toEqual({
      clientes: clientes.slice(0, 7), servicos: servicos.slice(0, 6),
    });
  });
});

const dona: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };

/** Mostra o que a barra pediu ao Assistente. */
function Espia() {
  const { painel, rascunho, mensagens } = useAssistente();
  return <output data-testid="assistente">{JSON.stringify([painel, rascunho, mensagens.length])}</output>;
}
const doAssistente = () => JSON.parse(screen.getByTestId('assistente').textContent!);

function abrirBarra(permissoes = dona, db = banco(), escrita = true) {
  createClient.mockReturnValue(db);
  vi.stubGlobal('scrollTo', vi.fn());
  const dialogo = HTMLDialogElement.prototype;
  dialogo.showModal ??= function () { this.open = true; };
  dialogo.close ??= function () { this.open = false; };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AssistenteProvider empresaId="e1" usuarioId="p1" permissoes={permissoes} escrita={escrita}>
        <BarraEstudio perfil={{ id: 'p1', nome: 'Lia', foto_url: null }} permissoes={permissoes}
          empresaNome="Estúdio" empresaId="e1" vinculos={[]} sair={vi.fn()} alertas={0} />
        <Espia />
      </AssistenteProvider>
    </QueryClientProvider>,
  );
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  return screen.getByRole('combobox');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Barra do estúdio', () => {
  it.each(['agenda', 'pacotes'])('prioriza a tela %s sobre correspondências parciais', rota => {
    const campo = abrirBarra();
    fireEvent.change(campo, { target: { value: rota.toUpperCase() } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(push).toHaveBeenCalledWith('/' + rota);
  });

  it('abre o guia fora de edições e mantém atalhos de rota inativos durante um diálogo', () => {
    abrirBarra();
    const atalho = { key: 'A', shiftKey: true, altKey: true };
    fireEvent.keyDown(window, atalho);
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const { unmount } = render(<textarea aria-label="Notas" />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: '?' });
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Atalhos de teclado' })).toBeVisible();
    fireEvent.keyDown(window, atalho);
    expect(push).not.toHaveBeenCalled();
  });

  it('leva às rotas de atendimento sem disparar repetições ou ignorar modais de edição', () => {
    abrirBarra();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const atalho = { shiftKey: true, altKey: true };
    const { unmount } = render(<div role="dialog" aria-modal="true" />);
    fireEvent.keyDown(window, { key: 'c', ...atalho });
    unmount();
    fireEvent.keyDown(window, { key: 'a', repeat: true, ...atalho });
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'a', ...atalho });
    fireEvent.keyDown(window, { key: 'c', ...atalho });
    fireEvent.keyDown(window, { key: 'Å', code: 'KeyA', ...atalho });
    expect(push.mock.calls).toEqual([['/agenda?novo=1'], ['/comanda'], ['/agenda?novo=1']]);
  });

  it('Ctrl+K coloca o foco no campo e permite navegar sem carregar o catálogo', () => {
    const campo = abrirBarra();
    expect(campo).toHaveFocus();
    expect(screen.getByRole('option', { name: /Financeiro/ })).toBeVisible();
    fireEvent.keyDown(campo, { key: 'ArrowDown' });
    const selecionado = screen.getByRole('option', { selected: true });
    expect(selecionado).toHaveTextContent('Agenda');
    expect(campo).toHaveAttribute('aria-activedescendant', selecionado.id);
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(createClient).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/agenda');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('esconde destinos sem permissão nos atalhos e nos resultados digitados', async () => {
    const campo = abrirBarra({ isOwner: false, papel: 'profissional', chaves: [] });
    expect(screen.queryByRole('option', { name: /Financeiro|Vendas/ })).toBeNull();
    fireEvent.change(campo, { target: { value: 'relatorios' } });
    expect(await screen.findByText(/Nenhum resultado/)).toBeVisible();
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('mostra homônimas pelo contato e abre a ficha correspondente à escolha', async () => {
    const outra = { ...catalogo.clientes[0], id: 'c3', telefone: '(11) 90000-0003' };
    const campo = abrirBarra(dona, banco({ ...catalogo, clientes: [...catalogo.clientes, outra] }));
    fireEvent.change(campo, { target: { value: 'julia costa' } });
    expect(await screen.findByText(outra.telefone)).toBeVisible();
    fireEvent.keyDown(campo, { key: 'ArrowDown' });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(push).toHaveBeenCalledWith('/clientes/c3');
  });

  it('agrupa serviços homônimos no mesmo filtro', async () => {
    const campo = abrirBarra(dona, banco({ ...catalogo, servicos: [...catalogo.servicos, { ...catalogo.servicos[0], id: 's2' }] }));
    fireEvent.change(campo, { target: { value: 'hidratacao' } });
    expect(await screen.findAllByRole('option', { name: /Hidratação/ })).toHaveLength(1);
  });

  it('oferece nova tentativa sem perder o termo e codifica o serviço no destino', async () => {
    let falha = true;
    const campo = abrirBarra(dona, banco(catalogo, c => falha && c.tabela === 'servicos'));
    fireEvent.change(campo, { target: { value: 'hidratacao' } });
    const tentar = await screen.findByRole('button', { name: 'Tentar de novo' });
    falha = false;
    fireEvent.click(tentar);
    fireEvent.click(await screen.findByRole('option', { name: /Hidratação/ }));
    expect(push).toHaveBeenCalledWith('/servicos?busca=' + encodeURIComponent(catalogo.servicos[0].nome));
  });

  it('oferece a pergunta por último e só leva o texto ao campo, sem enviar', async () => {
    const campo = abrirBarra();
    expect(screen.queryByRole('option', { name: /Perguntar/ })).toBeNull();
    fireEvent.change(campo, { target: { value: 'julia' } });
    await screen.findByRole('option', { name: /Júlia Costa/ });
    const opcoes = screen.getAllByRole('option');
    expect(opcoes[0]).toHaveTextContent('Júlia Costa');
    expect(opcoes.at(-1)).toHaveTextContent('Perguntar “julia”');
    fireEvent.click(opcoes.at(-1)!);
    expect(doAssistente()).toEqual([true, 'julia', 0]);
    expect(push).not.toHaveBeenCalled();
  });

  it('sem a chave da IA ou sem a permissão, a busca não oferece a pergunta', () => {
    fireEvent.change(abrirBarra(dona, banco(), false), { target: { value: 'julia' } });
    expect(screen.queryByRole('option', { name: /Perguntar/ })).toBeNull();
    cleanup();
    fireEvent.change(abrirBarra({ isOwner: false, papel: 'profissional', chaves: [] }), { target: { value: 'julia' } });
    expect(screen.queryByRole('option', { name: /Perguntar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Perguntar ao Assistente' })).toBeNull();
  });

  it('Ctrl+I abre e fecha o Assistente, e cede a vez a outra janela aberta', () => {
    abrirBarra();
    const atalho = { key: 'i', ctrlKey: true };
    fireEvent.keyDown(window, atalho);
    expect(doAssistente()[0]).toBe(false);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(window, atalho);
    expect(doAssistente()[0]).toBe(true);
    fireEvent.keyDown(window, atalho);
    expect(doAssistente()[0]).toBe(false);
  });
});
