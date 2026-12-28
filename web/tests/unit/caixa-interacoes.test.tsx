import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtalhoAtendimento, AvancoRecibo } from '@/app/(app)/comanda/FluxoAtendimento';
import { Embalagem, indicarCarrinho } from '@/app/(app)/vendas/Vitrine';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Comanda da agenda', () => {
  it('aguarda o dia e consome só o parâmetro do atalho, uma única vez', () => {
    window.history.replaceState(null, '', '/comanda?atendimento=a1&outro=sim#lista');
    const abrir = vi.fn();
    const montar = (pronto: boolean) => <StrictMode><AtalhoAtendimento pronto={pronto} abrir={abrir} /></StrictMode>;
    const tela = render(montar(false));
    expect(abrir).not.toHaveBeenCalled();
    tela.rerender(montar(true));
    tela.rerender(montar(true));
    expect(abrir).toHaveBeenCalledExactlyOnceWith('a1');
    expect(window.location.search + window.location.hash).toBe('?outro=sim#lista');
  });

  it('mantém o recibo aberto por padrão e permite interromper o avanço', () => {
    vi.useFakeTimers();
    const avancar = vi.fn();
    render(<AvancoRecibo empresa="e1" usuario="u1" avancar={avancar}/>);
    const opcao = screen.getByRole('checkbox');
    expect(opcao).not.toBeChecked();
    act(() => vi.advanceTimersByTime(10000));
    fireEvent.click(opcao);
    act(() => vi.advanceTimersByTime(4900));
    fireEvent.click(opcao);
    act(() => vi.advanceTimersByTime(1000));
    expect(avancar).not.toHaveBeenCalled();
    fireEvent.click(opcao);
    act(() => vi.advanceTimersByTime(5000));
    expect(avancar).toHaveBeenCalledTimes(1);
  });

  it('lembra a escolha só para a mesma empresa e pessoa, sem temporizador após sair', () => {
    vi.useFakeTimers();
    const avancar = vi.fn();
    const recibo = (empresa: string, usuario: string) => render(<AvancoRecibo {...{ empresa, usuario, avancar }} />);
    const anterior = recibo('e1', 'u1');
    fireEvent.click(screen.getByRole('checkbox'));
    anterior.unmount();
    const outra = recibo('e2', 'u1');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    outra.unmount();
    const colega = recibo('e1', 'u2');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    colega.unmount();
    act(() => vi.advanceTimersByTime(6000));
    expect(avancar).not.toHaveBeenCalled();
    recibo('e1', 'u1');
    expect(screen.getByRole('checkbox')).toBeChecked();
  });
});

describe('Catálogo do caixa', () => {
  it('reconhece o produto pelo nome sem acentos e oferece caixa neutra para os demais', () => {
    const tela = render(<Embalagem produto={{ nome: 'Sérum facial orgânico' }}/>);
    const original = tela.container.innerHTML;
    tela.rerender(<Embalagem produto={{ nome: 'SERUM Rose 30ml' }}/>);
    expect(tela.container.innerHTML).toBe(original);
    tela.rerender(<Embalagem produto={{ nome: 'Kit de presente 2026' }}/>);
    expect(tela.container.innerHTML).not.toBe(original);
    expect(tela.container.querySelector('.embalagem[aria-hidden=true] svg')).not.toBeNull();
  });

  it('respeita movimento reduzido e, em toques seguidos, só deixa uma embalagem em trânsito', () => {
    let reduzir = true;
    vi.stubGlobal('matchMedia', () => ({ matches: reduzir }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => callback(0));
    const efeito = { onfinish: () => {}, oncancel: () => {} };
    const animar = vi.fn(() => efeito);
    const antigo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animar });
    try {
      render(<><button><Embalagem produto={{ nome: 'Balm' }}/>Balm</button><h2 data-carrinho>Carrinho</h2></>);
      vi.spyOn(screen.getByRole('heading'), 'getBoundingClientRect').mockReturnValue(new DOMRect(300, 40, 90, 24));
      const botao = screen.getByRole('button');
      indicarCarrinho(botao);
      expect(animar).not.toHaveBeenCalled();
      reduzir = false;
      indicarCarrinho(botao);
      indicarCarrinho(botao);
      expect(animar).toHaveBeenCalledTimes(2);
      expect(document.querySelectorAll('.a-caminho')).toHaveLength(1);
      efeito.onfinish();
      expect(document.querySelector('.a-caminho')).toBeNull();
    } finally {
      if (antigo) Object.defineProperty(HTMLElement.prototype, 'animate', antigo);
      else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    }
  });
});
