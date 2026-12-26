import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { PrivacyProvider, PrivacyToggle, Secret } from '@/components/privacy';
import { PRIVACY_KEY } from '@/lib/privacy';

function Painel() {
  return (
    <PrivacyProvider>
      <PrivacyToggle />
      <Secret>R$ 100,00</Secret>
      <LinhaDesempenho atual={[100]} anterior={[50]} totalDias={31} rotuloAtual="maio" rotuloAnterior="abril" />
    </PrivacyProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem(PRIVACY_KEY);
  delete document.documentElement.dataset.privacy;
});

describe('Privacidade da primeira pintura até a hidratação', () => {
  it.each([true, false])('preserva atributos e hidrata sem divergência com preferência %s', oculto => {
    const erros = vi.spyOn(console, 'error');
    const container = document.createElement('div');
    document.body.append(container);
    container.innerHTML = renderToString(<Painel />);
    const valor = container.querySelector('.bm-secret');
    const curva = container.querySelector('[role="slider"]');
    expect(valor).toHaveAttribute('aria-hidden', 'true');
    expect(valor).toHaveAttribute('data-oculto');
    expect(curva).toHaveAttribute('aria-valuetext', 'Oculto');

    if (oculto) document.documentElement.dataset.privacy = 'on';
    render(<Painel />, { container, hydrate: true });

    expect(erros).not.toHaveBeenCalled();
    expect(container.querySelector('.bm-secret')).toBe(valor);
    expect(valor?.hasAttribute('data-oculto')).toBe(oculto);
    expect(valor?.getAttribute('aria-hidden')).toBe(oculto ? 'true' : null);
    expect(curva).toHaveAttribute('tabindex', oculto ? '-1' : '0');
    expect(screen.getByRole('button', { name: oculto ? 'Mostrar valores' : 'Ocultar valores' }))
      .toHaveAttribute('aria-pressed', String(oculto));
  });

  it('recupera a preferência salva sem o script e mantém o olho funcional se o navegador bloquear gravações', () => {
    localStorage.setItem(PRIVACY_KEY, '1');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Bloqueado'); });
    render(<Painel />);
    fireEvent.click(screen.getByLabelText('Mostrar valores'));
    expect(screen.getByText('R$ 100,00')).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', expect.stringMatching(/100,00/));
    fireEvent.click(screen.getByLabelText('Ocultar valores'));
    expect(document.documentElement).toHaveAttribute('data-privacy', 'on');
    expect(screen.getByText('R$ 100,00')).toHaveAttribute('data-oculto');
    expect(screen.queryByRole('slider')).toBeNull();
  });
});
