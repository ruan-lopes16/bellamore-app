import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchSelect } from '@/components/SearchSelect';
import { SmoothTabs } from '@/components/SmoothTabs';
import { avancarComEnter } from '@/lib/formNav';

const clientes = [
  { value: '1', label: 'Ágata Lima', sub: 'São Paulo' },
  { value: '2', label: 'João', sub: '(61) 99999-1234' },
  { value: '3', label: 'Lúcia' },
];

function montar() {
  const user = userEvent.setup();
  const abrir = vi.fn();
  const enviar = vi.fn();
  const mudar = vi.fn();
  const atalho = vi.fn();
  function Formulario() {
    const [valor, escolher] = useState('');
    return (
      <div onKeyDown={e => atalho(e.key)}>
        <form onKeyDown={avancarComEnter} onSubmit={e => { e.preventDefault(); enviar(); }}>
          <input aria-label="Antes" />
          <SearchSelect options={clientes} value={valor} required placeholder="Cliente"
            onChange={id => { escolher(id); mudar(id); }} onOpenChange={abrir} />
          <input aria-label="Depois" />
          <button type="submit">Salvar</button>
        </form>
      </div>
    );
  }
  render(<Formulario />);
  const campo = screen.getByRole('combobox', { name: 'Cliente' });
  const antes = screen.getByLabelText('Antes');
  const depois = screen.getByLabelText('Depois');
  return { campo, antes, depois, user, abrir, enviar, mudar, atalho };
}

function opcaoAtiva(campo: HTMLElement) {
  return document.getElementById(campo.getAttribute('aria-activedescendant') ?? '');
}

describe('SearchSelect no formulário', () => {
  it('Tab chega com a lista fechada e sai em ambas as direções sem confirmar a busca', async () => {
    const { campo, antes, depois, user, abrir, mudar } = montar();
    await user.tab();
    await user.tab();
    expect(campo).toHaveFocus();
    expect(campo).toHaveAttribute('aria-expanded', 'false');
    expect(abrir).not.toHaveBeenCalled();
    await user.keyboard(' ');
    expect(campo).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(campo).toHaveFocus();
    await user.tab();
    expect(depois).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.tab({ shift: true });
    await user.keyboard('lucia');
    await user.tab({ shift: true });
    expect(antes).toHaveFocus();
    expect(abrir.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(mudar).not.toHaveBeenCalled();
  });

  it('Enter recebe o foco do campo anterior, abre e escolhe sem avançar nem enviar', async () => {
    const { campo, depois, user, abrir, enviar, mudar } = montar();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(campo).toHaveFocus();
    expect(campo).toBeInvalid();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(opcaoAtiva(campo)).toHaveTextContent('João');
    await user.keyboard('{Enter}');
    expect(campo).toHaveFocus();
    expect(campo).toHaveValue('João');
    expect(campo).toBeValid();
    expect(campo).toHaveAccessibleDescription('(61) 99999-1234');
    expect(screen.getByTestId('select-valor-empilhado')).toHaveTextContent('João');
    expect(abrir.mock.calls).toEqual([[true], [false]]);
    expect(mudar.mock.calls).toEqual([['2']]);
    expect(enviar).not.toHaveBeenCalled();
    await user.tab();
    expect(depois).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveFocus();
    expect(enviar).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(enviar).toHaveBeenCalledOnce();
  });

  it('busca direta por nome, acento, espaço e sub substitui a seleção sem perder a primeira letra', async () => {
    const { campo, user, mudar } = montar();
    campo.focus();
    await user.keyboard('agata lima');
    expect(campo).toHaveValue('agata lima');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(campo).toBeInvalid();
    await user.keyboard('{Enter}1234');
    expect(campo).toHaveValue('1234');
    expect(opcaoAtiva(campo)).toHaveTextContent('João');
    await user.keyboard('{Enter}sao paulo{Enter}');
    expect(mudar.mock.calls).toEqual([['1'], ['2'], ['1']]);
    expect(campo).toHaveValue('Ágata Lima');
  });

  it('Home, End e setas movem o destaque e rolam sem alterar a escolha', async () => {
    const { campo, user, mudar } = montar();
    campo.focus();
    await user.keyboard('{ArrowUp}');
    const opcoes = screen.getAllByRole('option');
    expect(opcaoAtiva(campo)).toBe(opcoes[2]);
    const rolar = vi.fn();
    opcoes[0].scrollIntoView = rolar;
    await user.keyboard('{ArrowDown}');
    expect(opcaoAtiva(campo)).toBe(opcoes[0]);
    expect(rolar).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' }));
    await user.keyboard('{End}');
    expect(opcaoAtiva(campo)).toBe(opcoes[2]);
    await user.keyboard('{Home}');
    expect(opcaoAtiva(campo)).toBe(opcoes[0]);
    expect(mudar).not.toHaveBeenCalled();
    await user.keyboard('{Enter}{Enter}');
    expect(screen.getByRole('option', { selected: true })).toBe(opcaoAtiva(campo));
  });

  it('preserva a escolha sem resultados e só consome Escape enquanto a lista está aberta', async () => {
    const { campo, user, atalho, mudar } = montar();
    await user.click(campo);
    await user.click(screen.getByRole('option', { name: /Lúcia/ }));
    expect(campo).toHaveFocus();
    await user.keyboard('zzz{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum resultado');
    expect(campo).not.toHaveAttribute('aria-activedescendant');
    atalho.mockClear();
    await user.keyboard('{Escape}');
    expect(atalho).not.toHaveBeenCalled();
    expect(campo).toHaveValue('Lúcia');
    expect(campo).toHaveFocus();
    expect(mudar.mock.calls).toEqual([['3']]);
    await user.keyboard('{Escape}');
    expect(atalho).toHaveBeenCalledWith('Escape');
  });

  it('deixa Ctrl+K chegar à barra e não confirma texto durante a composição de IME', () => {
    const { campo, atalho, mudar } = montar();
    campo.focus();
    expect(fireEvent.keyDown(campo, { key: 'k', ctrlKey: true })).toBe(true);
    expect(atalho).toHaveBeenCalledWith('k');
    expect(campo).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(fireEvent.keyDown(campo, { key: 'Enter', isComposing: true })).toBe(true);
    expect(mudar).not.toHaveBeenCalled();
    expect(campo).toHaveAttribute('aria-expanded', 'true');
  });

  it('permite inclusões consecutivas nos consumidores que restauram o valor vazio', async () => {
    const user = userEvent.setup();
    const incluir = vi.fn();
    render(<SearchSelect aria-label="Adicionar" options={clientes} value="" onChange={incluir} />);
    const campo = screen.getByRole('combobox', { name: 'Adicionar' });
    campo.focus();
    await user.keyboard('joao{Enter}lucia{Enter}');
    expect(incluir.mock.calls).toEqual([['2'], ['3']]);
    expect(campo).toHaveFocus();
    expect(campo).toHaveValue('');
  });

  it('colar substitui a escolha e o clique externo fecha só o seletor em uso', async () => {
    const user = userEvent.setup();
    const mudar = vi.fn();
    render(
      <>
        <SearchSelect options={clientes} value="1" onChange={mudar} aria-label="Cliente" />
        <SearchSelect options={clientes} value="3" onChange={mudar} aria-label="Profissional" />
      </>,
    );
    const [cliente, profissional] = screen.getAllByRole('combobox');
    await user.tab();
    await user.paste('joao');
    expect(cliente).toHaveValue('joao');
    const lista = screen.getByRole('listbox').id;
    await user.click(profissional);
    expect(cliente).toHaveValue('Ágata Lima');
    expect(cliente).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('listbox').id).not.toBe(lista);
    expect(opcaoAtiva(profissional)).toHaveTextContent('Lúcia');
    expect(mudar).not.toHaveBeenCalled();
  });
});

describe('Avanço de formulário', () => {
  it('ignora etapas invisíveis, inertes ou desabilitadas', async () => {
    const user = userEvent.setup();
    render(
      <form onKeyDown={avancarComEnter}>
        <input aria-label="Primeiro" />
        <SearchSelect disabled options={clientes} value="" onChange={vi.fn()} />
        <input aria-disabled="true" />
        <input tabIndex={-1} />
        <input type="hidden" />
        <fieldset disabled><input /></fieldset>
        <div aria-hidden="true"><input /></div>
        <div inert><input /></div>
        <div style={{ display: 'none' }}><input /></div>
        <input aria-label="Último" />
        <button type="submit" disabled>Bloqueado</button>
        <button type="submit">Pronto</button>
      </form>,
    );
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Último')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('Pronto')).toHaveFocus();
  });

  it('respeita Enter já tratado pelo campo', async () => {
    const user = userEvent.setup();
    render(
      <form onKeyDown={avancarComEnter}>
        <input aria-label="Interceptado" onKeyDown={e => e.preventDefault()} />
        <button type="submit">Salvar</button>
      </form>,
    );
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Interceptado')).toHaveFocus();
  });
});

describe('SmoothTabs', () => {
  it('usa um Tab por grupo, ativa pelas setas, Home e End e preserva o clique', async () => {
    const user = userEvent.setup();
    const tabs = ['Hoje', 'Semana', 'Mês'].map(key => ({ key, label: key }));
    function Exemplo() {
      const [ativa, selecionar] = useState('Semana');
      return <>
        <SmoothTabs tabs={tabs} active={ativa} onChange={selecionar} aria-label="Período" />
        <button>Depois</button>
      </>;
    }
    render(<Exemplo />);
    const [hoje, semana, mes] = screen.getAllByRole('tab');
    expect(screen.getByRole('tablist')).toHaveAccessibleName('Período');
    await user.tab();
    expect(semana).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(mes).toHaveFocus();
    expect(mes).toHaveAttribute('aria-selected', 'true');
    expect(semana.tabIndex).toBe(-1);
    await user.keyboard('{ArrowRight}');
    expect(hoje).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(mes).toHaveFocus();
    await user.keyboard('{Home}');
    expect(hoje).toHaveFocus();
    await user.keyboard('{End}');
    expect(mes).toHaveFocus();
    await user.click(hoje);
    expect(hoje).toHaveAttribute('aria-selected', 'true');
    await user.tab();
    expect(screen.getByText('Depois')).toHaveFocus();
    await user.tab({ shift: true });
    expect(hoje).toHaveFocus();
  });
});
