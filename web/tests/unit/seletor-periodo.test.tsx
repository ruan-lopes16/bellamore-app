import type {} from '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeletorPeriodo } from '@/components/SeletorPeriodo';

afterEach(cleanup);
const montar = (dia = '2026-12-17') => {
  const aoPassar = vi.fn(), aoEscolher = vi.fn();
  render(<SeletorPeriodo dia={dia} rotulo="Qui, 17 de dez" periodo="dia" aoPassar={aoPassar} aoEscolher={aoEscolher} />);
  return { aoPassar, aoEscolher, abrir: () => userEvent.click(screen.getByRole('button', { name: /Escolher outro dia/ })) };
};
const focado = () => (document.activeElement as HTMLElement).dataset.dia;

describe('período da Agenda e da Comanda', () => {
  it('as setas passam um período', async () => {
    const { aoPassar } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Dia anterior' }));
    await userEvent.click(screen.getByRole('button', { name: 'Próximo dia' }));
    expect(aoPassar.mock.calls).toEqual([[-1], [1]]);
  });

  it('o calendário abre no dia escolhido e anda pelo teclado', async () => {
    const { abrir, aoEscolher } = montar();
    await abrir();
    expect(focado()).toBe('2026-12-17');
    for (const [key, destino] of [['ArrowRight', '2026-12-18'], ['ArrowDown', '2026-12-25'], ['Home', '2026-12-20'], ['End', '2026-12-26'], ['ArrowDown', '2027-01-02'], ['PageUp', '2026-12-02']]) {
      fireEvent.keyDown(document.activeElement!, { key });
      expect(focado(), key).toBe(destino);
    }
    await userEvent.keyboard('{Enter}');
    expect(aoEscolher).toHaveBeenCalledWith('2026-12-02');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('mês mais curto usa o último dia', async () => {
    const { abrir } = montar('2026-01-31');
    await abrir();
    fireEvent.keyDown(document.activeElement!, { key: 'PageDown' });
    expect(focado()).toBe('2026-02-28');
  });

  it('Esc fecha e devolve o foco ao botão', async () => {
    const { abrir, aoEscolher } = montar();
    await abrir();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Escolher outro dia/ }));
    expect(aoEscolher).not.toHaveBeenCalled();
  });
});
