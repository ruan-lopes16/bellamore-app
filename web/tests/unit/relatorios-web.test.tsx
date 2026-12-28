import type {} from '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GraficoFaturamento } from '@/app/(app)/relatorios/GraficoFaturamento';
import { PeriodoRelatorio } from '@/app/(app)/relatorios/PeriodoRelatorio';
import { useSobDemanda } from '@/app/(app)/relatorios/useSobDemanda';
import { hojeBRT, limitesDoPeriodo, somarDias } from '@shared/periodos';

const { privado } = vi.hoisted(() => ({ privado: { hidden: false } }));
vi.mock('@/components/privacy', () => ({ usePrivacy: () => privado, Secret: ({ children }: { children: React.ReactNode }) => <>{privado.hidden ? '•••' : children}</> }));
afterEach(() => { cleanup(); privado.hidden = false; });

describe('carga por aba', () => {
  const adiada = () => { let ok!: (v: string) => void; const p = new Promise<string>(r => { ok = r; }); return { p, ok }; };
  it('só busca com a aba aberta, e uma vez por período', async () => {
    const buscar = vi.fn(async () => 'dados');
    const { result, rerender } = renderHook(({ ativa, chave }) => useSobDemanda(ativa, chave, buscar), { initialProps: { ativa: false, chave: 'dez' } });
    expect(buscar).not.toHaveBeenCalled();
    rerender({ ativa: true, chave: 'dez' });
    await waitFor(() => expect(result.current.dados).toBe('dados'));
    rerender({ ativa: false, chave: 'dez' });
    rerender({ ativa: true, chave: 'dez' });
    expect(buscar).toHaveBeenCalledTimes(1);
    rerender({ ativa: true, chave: 'nov' });
    expect(result.current.dados).toBeUndefined();   // nunca os números de dezembro com o rótulo de novembro
    await waitFor(() => expect(result.current.dados).toBe('dados'));
    expect(buscar).toHaveBeenCalledTimes(2);
  });
  it('resposta do período antigo é descartada', async () => {
    const dez = adiada(); const nov = adiada();
    const { result, rerender } = renderHook(({ chave }) => useSobDemanda(true, chave, () => (chave === 'dez' ? dez.p : nov.p)), { initialProps: { chave: 'dez' } });
    rerender({ chave: 'nov' });
    await act(async () => { nov.ok('novembro'); });
    await act(async () => { dez.ok('dezembro'); });
    expect(result.current.dados).toBe('novembro');
  });
  it('falha fica à vista (não vira zero) e tentar de novo busca outra vez', async () => {
    const buscar = vi.fn().mockRejectedValueOnce(new Error('sem rede')).mockResolvedValueOnce('dados');
    const { result } = renderHook(() => useSobDemanda(true, 'dez', buscar));
    await waitFor(() => expect(result.current.erro).toBe('sem rede'));
    expect(result.current.dados).toBeUndefined();
    act(() => result.current.repetir());
    await waitFor(() => expect(result.current.dados).toBe('dados'));
    expect(result.current.erro).toBeUndefined();
  });
});

describe('gráfico do faturamento', () => {
  const barras = [100, 0, 300, 50].map((valor, i) => ({ chave: `2026-12-0${i + 1}`, rotulo: String(i + 1), valor, nome: `dia ${i + 1}` }));
  const montar = (onAbrir?: (c: string) => void) => render(<GraficoFaturamento barras={barras} media={150} emCurso={3} onAbrir={onAbrir}/>);
  it('é um ponto só no Tab e as setas andam pelas barras, lendo o valor', () => {
    montar();
    const botoes = screen.getAllByRole('button');
    expect(botoes.filter(b => b.tabIndex === 0)).toEqual([botoes[3]]);   // a que está em andamento
    act(() => botoes[3].focus());
    fireEvent.keyDown(botoes[3], { key: 'ArrowLeft' });
    expect(botoes[2]).toHaveFocus();
    expect(botoes[2]).toHaveAccessibleName(/dia 3: R\$\s300,00/);
    fireEvent.keyDown(botoes[2], { key: 'Home' });
    expect(botoes[0]).toHaveFocus();
    fireEvent.keyDown(botoes[0], { key: 'ArrowLeft' });
    expect(botoes[0]).toHaveFocus();
    fireEvent.keyDown(botoes[0], { key: 'End' });
    expect(botoes[3]).toHaveFocus();
    expect(screen.getByText('ainda em andamento')).toBeInTheDocument();
  });
  it('por dia, a barra abre a Agenda naquele dia', () => {
    const abrir = vi.fn();
    montar(abrir);
    fireEvent.click(screen.getAllByRole('button')[2]);
    expect(abrir).toHaveBeenCalledWith('2026-12-03');
  });
  it('com os valores ocultos, o nome acessível também não diz o valor', () => {
    privado.hidden = true;
    montar();
    expect(screen.getAllByRole('button')[2]).toHaveAccessibleName('dia 3');
    expect(document.body.textContent).not.toContain('300');
  });
});

describe('período dos relatórios', () => {
  const hoje = hojeBRT();
  const montar = (p: Partial<React.ComponentProps<typeof PeriodoRelatorio>>) => {
    const props = {
      periodo: 'mes', limites: limitesDoPeriodo('mes', hoje).atual, onPeriodo: vi.fn(), onAnterior: vi.fn(), onSeguinte: vi.fn(),
      custom: { ini: somarDias(hoje, -10), fim: somarDias(hoje, -5) }, onCustom: vi.fn(), geral: { ini: '2026-01-01', fim: hoje }, onGeral: vi.fn(), inicioRegistros: '2025-06-01', ...p,
    } as React.ComponentProps<typeof PeriodoRelatorio>;
    render(<PeriodoRelatorio {...props}/>);
    return props;
  };
  it('mês anterior e próximo mês são as setas', () => {
    const p = montar({});
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(p.onAnterior).toHaveBeenCalledTimes(1);
    expect(p.onSeguinte).toHaveBeenCalledTimes(1);
    for (const nome of ['Hoje', 'Semana', 'Mês', '3 meses', '6 meses', 'Ano', 'Geral', 'Personalizado']) expect(screen.getByRole('button', { name: nome })).toBeInTheDocument();
  });
  it('personalizado: a ponta que passa da outra leva a outra junto e nunca passa de hoje', () => {
    const p = montar({ periodo: 'custom' });
    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: somarDias(hoje, -2) } });
    expect(p.onCustom).toHaveBeenLastCalledWith({ ini: somarDias(hoje, -2), fim: somarDias(hoje, -2) });
    fireEvent.change(screen.getByLabelText('Data final'), { target: { value: somarDias(hoje, 9) } });
    expect(p.onCustom).toHaveBeenLastCalledWith({ ini: somarDias(hoje, -10), fim: hoje });
  });
  it('geral: "Desde o início" volta ao primeiro registro', () => {
    const p = montar({ periodo: 'geral' });
    fireEvent.click(screen.getByRole('button', { name: 'Desde o início' }));
    expect(p.onGeral).toHaveBeenCalledWith({ ini: '2025-06-01', fim: hoje });
  });
});
