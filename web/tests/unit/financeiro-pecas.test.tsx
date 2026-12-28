import type {} from '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linhasDemonstrativo, posicoesCascata } from '@/components/financeiro/demonstrativo';
import { CampoData } from '@/components/CampoData';
import { SegurarBotao, TEMPO_SEGURAR } from '@/components/SegurarBotao';
import { valorCurto } from '@/lib/valorCurto';
import { formasDoPeriodo } from '@/app/(app)/financeiro/tipos';
import { situacaoRetirada } from '@/app/(app)/financeiro/RetiradaGaveta';
import { calcularKpisFinanceiros } from '@shared/kpis-financeiros';
import { limitesMes } from '@shared/periodos';
import { fixtureSetembro } from './fixtures/kpis-setembro-2026';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
afterEach(cleanup);

describe('de onde veio e para onde foi', () => {
  const k = calcularKpisFinanceiros(fixtureSetembro(), limitesMes('2026-09'));
  it('as origens somam o bruto e as saídas levam ao lucro', () => {
    const l = linhasDemonstrativo(k, { resultado: 'Lucro do mês' });
    const soma = (papel: string) => l.filter(x => x.papel === papel).reduce((s, x) => s + x.valor, 0);
    expect(soma('origem')).toBeCloseTo(k.bruto, 2);
    expect(k.bruto - soma('saida')).toBeCloseTo(k.lucro, 2);
    expect(l.at(-1)).toMatchObject({ rotulo: 'Lucro do mês', valor: k.lucro, papel: 'resultado' });
  });
  it('retiradas acrescentam duas linhas e não mudam o lucro', () => {
    const l = linhasDemonstrativo(k, { resultado: 'Lucro do mês', retiradas: 17 });
    expect(l.slice(-3).map(x => [x.chave, x.valor])).toEqual([['lucro', k.lucro], ['retiradas', 17], ['apos', k.lucro - 17]]);
  });
  it('cada barra começa onde a anterior parou e cabe no quadro, mesmo com prejuízo', () => {
    const p = posicoesCascata([
      { chave: 'a', rotulo: '', valor: 60, papel: 'origem' }, { chave: 'b', rotulo: '', valor: 40, papel: 'origem' },
      { chave: 't', rotulo: '', valor: 100, papel: 'total' }, { chave: 's', rotulo: '', valor: 125, papel: 'saida' },
      { chave: 'l', rotulo: '', valor: -25, papel: 'resultado' },
    ]);
    expect(p.map(x => [Math.round(x.inicio), Math.round(x.largura)])).toEqual([[20, 48], [68, 32], [20, 80], [0, 100], [0, 20]]);
    expect(posicoesCascata([{ chave: 'z', rotulo: '', valor: 0, papel: 'total' }])).toEqual([{ inicio: 0, largura: 0 }]);
  });
});

it('valor curto para gráficos', () => {
  expect([0, 890, 999.4, 999.6, 1000, 18432.5, 120000, -2500, -0.2].map(valorCurto))
    .toEqual(['0', '890', '999', '1 mil', '1 mil', '18,4 mil', '120 mil', '−2,5 mil', '0']);
});

it('formas de pagamento: o que cai na conta desconta a taxa do cartão', () => {
  const formas = formasDoPeriodo([
    { metodo: 'cartao_credito', valor: 100, valor_liquido: 96.5 }, { metodo: 'cartao_credito', valor: 50, valor_liquido: null },
    { metodo: 'pix', valor: 50, valor_liquido: null },
  ] as never);
  expect(formas.find(f => f.metodo === 'cartao_credito')).toMatchObject({ valor: 150, liquido: 146.5, quantidade: 2 });
  expect(formas.find(f => f.metodo === 'pix')).toMatchObject({ valor: 50, liquido: 50 });
});

describe('situação da retirada', () => {
  const base = { tipo: 'emprestimo', valor: 300, parcelado: true, valor_parcela: 100, total_parcelas: 3, primeira_parcela_em: '2026-10-10', convertido_em: null };
  it('empréstimo com devolução parcial continua aberto, com a parcela da vez', () => {
    expect(situacaoRetirada(base as never, 100, '2026-12-01')).toMatchObject({ saldo: 200, aberto: true, quitado: false, numeroParcela: 2 });
  });
  it('devolvido por inteiro é quitado; convertido em retirada não é', () => {
    expect(situacaoRetirada(base as never, 300, '2026-12-01')).toMatchObject({ saldo: 0, aberto: false, quitado: true });
    expect(situacaoRetirada({ ...base, convertido_em: '2026-11-01' } as never, 100, '2026-12-01')).toMatchObject({ aberto: false, quitado: false });
  });
  it('retirada simples não espera devolução', () => {
    expect(situacaoRetirada({ ...base, tipo: 'retirada', parcelado: false } as never, 0, '2026-12-01')).toMatchObject({ aberto: false, quitado: false, parcela: null });
  });
});

describe('campo de data', () => {
  it('ano digitado pela metade não troca o período; apagar e sair volta à data anterior', () => {
    const mudou = vi.fn();
    render(<CampoData rotulo="Data inicial" valor="2026-12-01" onChange={mudou}/>);
    const campo = screen.getByLabelText('Data inicial');
    fireEvent.change(campo, { target: { value: '0202-12-05' } });
    expect(mudou).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: '2025-12-05' } });
    expect(mudou).toHaveBeenCalledExactlyOnceWith('2025-12-05');
    fireEvent.change(campo, { target: { value: '' } });
    fireEvent.blur(campo);
    expect(campo).toHaveValue('2026-12-01');
    expect(mudou).toHaveBeenCalledTimes(1);
  });
});

describe('segurar para confirmar', () => {
  const confirmar = vi.fn();
  const toque = vi.fn();
  const esperar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  beforeEach(() => {
    vi.useFakeTimers(); confirmar.mockClear(); toque.mockClear();
    render(<SegurarBotao onConfirmar={confirmar} onToque={toque}>Pagar</SegurarBotao>);
  });
  afterEach(() => vi.useRealTimers());
  const botao = () => screen.getByRole('button', { name: 'Pagar' });
  const apertar = () => fireEvent.pointerDown(botao(), { isPrimary: true, button: 0 });

  it('segurar até o fim confirma uma vez e o clique que vem depois não abre a janela', () => {
    apertar(); esperar(TEMPO_SEGURAR);
    fireEvent.pointerUp(botao()); fireEvent.click(botao(), { detail: 1 });
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(toque).not.toHaveBeenCalled();
  });
  it('soltar antes não paga: abre a confirmação', () => {
    apertar(); esperar(TEMPO_SEGURAR - 50);
    fireEvent.pointerUp(botao()); fireEvent.click(botao(), { detail: 1 }); esperar(2000);
    expect(confirmar).not.toHaveBeenCalled();
    expect(toque).toHaveBeenCalledTimes(1);
  });
  it('sair com o dedo ou trocar de janela no meio não paga nem abre nada', () => {
    apertar(); esperar(500); fireEvent.pointerLeave(botao()); esperar(2000);
    apertar(); esperar(500); fireEvent.blur(window); esperar(2000);
    expect(confirmar).not.toHaveBeenCalled();
    expect(toque).not.toHaveBeenCalled();
  });
  it('no teclado: segurar Enter confirma, tocar abre a confirmação e Esc desiste', () => {
    fireEvent.keyDown(botao(), { key: 'Enter' }); esperar(100); fireEvent.keyUp(botao(), { key: 'Enter' });
    expect(toque).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(botao(), { key: 'Enter' }); esperar(400); fireEvent.keyDown(botao(), { key: 'Escape' }); esperar(2000);
    expect(confirmar).not.toHaveBeenCalled();
    fireEvent.keyDown(botao(), { key: ' ' });
    fireEvent.keyDown(botao(), { key: ' ', repeat: true }); esperar(TEMPO_SEGURAR);
    fireEvent.keyUp(botao(), { key: ' ' });
    expect(confirmar).toHaveBeenCalledTimes(1);
  });
  it('clique de leitor de tela (sem apontador) abre a confirmação', () => {
    fireEvent.click(botao(), { detail: 0 });
    expect(toque).toHaveBeenCalledTimes(1);
  });
});
