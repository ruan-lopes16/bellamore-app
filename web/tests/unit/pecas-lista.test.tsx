import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MenuSuspenso } from '@/components/MenuSuspenso';
import { Gaveta } from '@/components/Gaveta';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { nomeDaVenda, veioDaComanda, type VendaHistorico } from '@/app/(app)/vendas/DetalheVenda';

// jsdom não calcula layout: offsetParent é sempre nulo, e só o item em foco passaria no filtro.
Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.parentElement; } });

describe('percorrerItens', () => {
  function Lista() {
    return (
      <div onKeyDown={e => percorrerItens(e)}>
        <input data-busca aria-label="Buscar" />
        <button data-item>Um</button><button data-item disabled>Fora</button><button data-item>Dois</button><button data-item>Três</button>
        <button>Outro</button>
      </div>
    );
  }
  it('da busca para a lista e de volta, pulando o desligado', async () => {
    const user = userEvent.setup();
    render(<Lista />);
    await user.click(screen.getByLabelText('Buscar'));
    await user.keyboard('{ArrowDown}');
    expect(screen.getByText('Um')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByText('Dois')).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByText('Três')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByText('Três')).toHaveFocus();
    await user.keyboard('{Home}{ArrowUp}');
    expect(screen.getByLabelText('Buscar')).toHaveFocus();
  });
  it('não mexe em botão fora da lista nem com modificador', () => {
    render(<Lista />);
    screen.getByText('Outro').focus();
    fireEvent.keyDown(screen.getByText('Outro'), { key: 'ArrowDown' });
    expect(screen.getByText('Outro')).toHaveFocus();
    screen.getByText('Um').focus();
    fireEvent.keyDown(screen.getByText('Um'), { key: 'ArrowDown', shiftKey: true });
    expect(screen.getByText('Um')).toHaveFocus();
  });
});

describe('MenuSuspenso', () => {
  function montar() {
    const nome = vi.fn();
    const fora = vi.fn();
    render(
      <div onKeyDown={e => fora(e.key)}>
        <MenuSuspenso rotulo="Ordenar" itens={[
          { chave: 'r', rotulo: 'Última visita', marcado: true, aoEscolher: vi.fn() },
          { chave: 'n', rotulo: 'Nome', marcado: false, aoEscolher: nome },
        ]}>Ordem</MenuSuspenso>
      </div>,
    );
    return { nome, fora, user: userEvent.setup(), botao: screen.getByRole('button', { name: 'Ordem' }) };
  }
  it('abre na opção marcada, anda pelas setas e devolve o foco ao botão', async () => {
    const { nome, user, botao } = montar();
    await user.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'Última visita' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(nome).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(botao).toHaveFocus();
  });
  it('Esc fecha só o menu, sem chegar à tela', async () => {
    const { user, botao, fora } = montar();
    await user.click(botao);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(botao).toHaveFocus();
    expect(fora).not.toHaveBeenCalledWith('Escape');
  });
  it('clique fora fecha', async () => {
    const { user, botao } = montar();
    await user.click(botao);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('useAtalhos', () => {
  function Tela({ agir, ligado = true }: { agir: () => void; ligado?: boolean }) {
    const [aberta, abrir] = useState(false);
    useAtalhos({ n: ligado && agir });
    return <>
      <input aria-label="Campo" />
      <button onClick={() => abrir(true)}>Abrir</button>
      {aberta && <Gaveta titulo="Janela" aoFechar={() => abrir(false)}><button>Dentro</button></Gaveta>}
    </>;
  }
  it('vale fora dos campos, também com maiúscula, e não com Ctrl', () => {
    const agir = vi.fn();
    render(<Tela agir={agir} />);
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: 'N' });
    expect(agir).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document.body, { key: 'n', ctrlKey: true });
    fireEvent.keyDown(screen.getByLabelText('Campo'), { key: 'n' });
    expect(agir).toHaveBeenCalledTimes(2);
  });
  it('desligado não faz nada, e cede à janela aberta', async () => {
    const agir = vi.fn();
    const { rerender } = render(<Tela agir={agir} ligado={false} />);
    fireEvent.keyDown(document.body, { key: 'n' });
    rerender(<Tela agir={agir} />);
    await userEvent.setup().click(screen.getByText('Abrir'));
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(agir).not.toHaveBeenCalled();
  });
});

describe('nome da venda no histórico', () => {
  const venda = (v: Partial<VendaHistorico>) => ({ itens: [], observacao: null, ...v }) as VendaHistorico;
  it('junta os produtos, com a quantidade só quando passa de uma', () => {
    expect(nomeDaVenda(venda({ itens: [
      { produto: { nome: 'Gel' }, quantidade: 2, preco_unitario: 10 },
      { produto: null, quantidade: 1, preco_unitario: 5 },
    ] }))).toBe('2× Gel, Produto excluído');
  });
  it('sem produtos: pacote ou venda sem itens; e a origem na comanda', () => {
    expect(nomeDaVenda(venda({ observacao: 'Pacote' }))).toBe('Pacote');
    expect(nomeDaVenda(venda({}))).toBe('Venda sem itens');
    expect([veioDaComanda(venda({ observacao: 'Via comanda' })), veioDaComanda(venda({}))]).toEqual([true, false]);
  });
});
