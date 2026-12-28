import type {} from '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { instanteBRT } from '@shared/agenda';
import { horaBRT } from '@shared/periodos';
import { useMover } from '@/app/(app)/agenda/useMover';
import type { Ag } from '@/app/(app)/agenda/atendimento';

const DIA = '2026-12-17';
const banco = vi.hoisted(() => ({ ocupado: [] as unknown[], gravados: [] as Record<string, unknown>[], linhas: [{ id: 'a' }] as unknown[], erro: null as unknown }));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => {
      let gravando = false;
      const consulta: Record<string, unknown> = {
        update: (v: Record<string, unknown>) => { gravando = true; banco.gravados.push(v); return consulta; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(gravando ? { data: banco.linhas, error: banco.erro } : { data: banco.ocupado, error: null }).then(ok),
      };
      for (const m of ['select', 'eq', 'not', 'lt', 'gt', 'neq', 'in']) consulta[m] = () => consulta;
      return consulta;
    },
  }),
}));

const inicial = [
  { id: 'a', status: 'agendado', data_hora_inicio: instanteBRT(DIA, '14:00'), data_hora_fim: instanteBRT(DIA, '15:00'), cliente: { id: 'c1', nome: 'Júlia Costa' }, profissional: { id: 'bea', nome: 'Beatriz' } },
  { id: 'b', status: 'agendado', data_hora_inicio: instanteBRT(DIA, '14:00'), data_hora_fim: instanteBRT(DIA, '15:00'), cliente: { id: 'c2', nome: 'Ana Luz' }, profissional: { id: 'lara', nome: 'Lara' } },
  { id: 'c', status: 'concluido', comanda_id: 'k', data_hora_inicio: instanteBRT(DIA, '08:00'), data_hora_fim: instanteBRT(DIA, '09:00'), cliente: { id: 'c3', nome: 'Rita' }, profissional: { id: 'bea', nome: 'Beatriz' } },
] as unknown as Ag[];
const avisar = vi.fn(), avisarErro = vi.fn(), recarregar = vi.fn();

function Tela({ so }: { so?: string }) {
  const [ags, mudar] = useState(inicial);
  const { mover, dialogo } = useMover({
    ags, trocar: ag => mudar(l => l.map(a => (a.id === ag.id ? ag : a))), bloqueios: [],
    profissionais: [{ id: 'bea', nome: 'Beatriz' }, { id: 'lara', nome: 'Lara' }],
    podeAlterar: () => true, podeAgendarCom: id => !so || id === so, empresaId: 'e', avisar, avisarErro, recarregar,
  });
  return (
    <>
      {ags.map(a => (
        <button key={a.id} data-mover={a.id} onKeyDown={e => mover.teclar(e, a.id, ['bea', 'lara'], { ini: 8, fim: 20 })}>
          {a.cliente?.nome} {horaBRT(a.data_hora_inicio)} {a.profissional?.nome}
        </button>
      ))}
      {dialogo}
    </>
  );
}
const tecla = (nome: RegExp, key: string) => fireEvent.keyDown(screen.getByRole('button', { name: nome }), { key, shiftKey: true });
const esperar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(instanteBRT(DIA, '11:20')) });
  Object.assign(banco, { ocupado: [], gravados: [], linhas: [{ id: 'a' }], erro: null });
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('mudar o horário pelo teclado', () => {
  it('a tela muda na hora e vários toques viram uma gravação só', async () => {
    render(<Tela />);
    tecla(/Júlia/, 'ArrowDown'); tecla(/Júlia/, 'ArrowDown');
    expect(screen.getByRole('button', { name: 'Júlia Costa 14:30 Beatriz' })).toBeTruthy();
    expect(banco.gravados).toHaveLength(0);
    await esperar(700);
    expect(banco.gravados).toHaveLength(1);
    expect(Date.parse(banco.gravados[0].data_hora_inicio as string)).toBe(Date.parse(instanteBRT(DIA, '14:30')));
    expect(Date.parse(banco.gravados[0].data_hora_fim as string)).toBe(Date.parse(instanteBRT(DIA, '15:30')));
    expect(avisar).toHaveBeenCalledWith('Júlia agora às 14:30', expect.any(Function));
  });

  it('desfazer devolve o horário na tela e no banco', async () => {
    render(<Tela />);
    tecla(/Júlia/, 'ArrowDown');
    await esperar(700);
    await act(async () => { avisar.mock.calls[0][1](); await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole('button', { name: 'Júlia Costa 14:00 Beatriz' })).toBeTruthy();
    expect(Date.parse(banco.gravados[1].data_hora_inicio as string)).toBe(Date.parse(instanteBRT(DIA, '14:00')));
  });

  it('coluna ocupada ou de quem não pode agendar não aceita', () => {
    const { unmount } = render(<Tela />);
    tecla(/Júlia/, 'ArrowRight');
    expect(avisar).toHaveBeenCalledWith('Já tem Ana às 14:00. O atendimento continua onde estava.');
    unmount();
    render(<Tela so="bea" />);
    tecla(/Júlia/, 'ArrowRight');
    expect(avisar).toHaveBeenLastCalledWith('Só na sua agenda. O atendimento continua onde estava.');
    expect(banco.gravados).toHaveLength(0);
  });

  it('atendimento fechado na comanda não muda', async () => {
    render(<Tela />);
    tecla(/Rita/, 'ArrowDown');
    await esperar(700);
    expect(screen.getByRole('button', { name: 'Rita 08:00 Beatriz' })).toBeTruthy();
    expect(banco.gravados).toHaveLength(0);
  });

  it('se outra pessoa marcou no lugar, nada é gravado e a agenda recarrega', async () => {
    banco.ocupado = [{ id: 'z', cliente: { nome: 'Vera' } }];
    render(<Tela />);
    tecla(/Júlia/, 'ArrowDown');
    await esperar(700);
    expect(banco.gravados).toHaveLength(0);
    expect(avisarErro).toHaveBeenCalledWith('Nesse horário já tem Vera. A agenda foi atualizada.');
    expect(recarregar).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Júlia Costa 14:00 Beatriz' })).toBeTruthy();
  });

  it('nenhuma linha gravada (mudou em outra tela) devolve o cartão e avisa', async () => {
    banco.linhas = [];
    render(<Tela />);
    tecla(/Júlia/, 'ArrowDown');
    await esperar(700);
    expect(avisarErro).toHaveBeenCalledWith(expect.stringContaining('mudou em outra tela'));
    expect(screen.getByRole('button', { name: 'Júlia Costa 14:00 Beatriz' })).toBeTruthy();
  });

  it('horário que já passou pergunta antes; voltar não grava', async () => {
    render(<Tela />);
    for (let i = 0; i < 12; i++) tecla(/Júlia/, 'ArrowUp');
    await esperar(700);
    expect(banco.gravados).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('button', { name: 'Júlia Costa 14:00 Beatriz' })).toBeTruthy();
    for (let i = 0; i < 12; i++) tecla(/Júlia/, 'ArrowUp');
    await esperar(700);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await esperar(0);
    expect(banco.gravados).toHaveLength(1);
  });
});
