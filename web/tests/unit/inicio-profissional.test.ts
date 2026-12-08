import { describe, it, expect } from 'vitest';
import { calcularInicioProfissional, janelasInicioProfissional } from '@shared/inicio-profissional';

const com = (created_at: string, valor_servico: number, valor_comissao: number, status = 'pendente', agendamento_id: string | null = created_at) =>
  ({ created_at, valor_servico, valor_comissao, status, agendamento_id });
const ag = (data_hora_inicio: string, cliente_id: string | null, valor = 100, status = 'agendado', pacote_cliente_id: string | null = null) =>
  ({ data_hora_inicio, cliente_id, valor, status, pacote_cliente_id });

describe('Início da profissional (web e app)', () => {
  const hoje = '2026-12-09'; // quarta; semana = 06 a 12/12

  it('mês atual: bruto, comissão, ticket, delta, agendadas do mês e da semana', () => {
    const r = calcularInicioProfissional(
      [
        com('2026-12-02T15:00:00Z', 100, 35, 'pago'),
        com('2026-12-08T15:00:00Z', 200, 70),
        com('2026-11-10T15:00:00Z', 150, 52.5, 'pago'),
      ],
      [
        ag('2026-12-01T13:00:00Z', 'a'), ag('2026-12-08T13:00:00Z', 'b'), ag('2026-12-10T13:00:00Z', 'b'),
        ag('2026-12-20T13:00:00Z', null),
      ],
      null, hoje,
    );
    expect(r.mes).toBe('2026-12');
    expect(r.isMesAtual).toBe(true);
    expect(r.bruto).toBe(300);
    expect(r.comissao).toBe(105);
    expect(r.comissaoPendente).toBe(70);
    expect(r.atendimentos).toBe(2);
    expect(r.ticket).toBe(150);
    expect(r.ticketAnterior).toBe(150);
    expect(r.deltaBruto).toBe(100);
    expect(r.previsto).toBeNull();
    expect(r.agendadasMes).toEqual({ clientes: 2, horarios: 4 });
    expect(r.agendadasSemana).toEqual({ clientes: 1, horarios: 2 });
    expect(r.linhaAtual).toHaveLength(9);
    expect(r.linhaAtual[8]).toBe(300);
    expect(r.linhaAnterior).toHaveLength(30);
    expect(r.diasDoMes).toBe(31);
  });

  it('mês futuro: previsto = agendado (sem falta nem pacote) e sem semana', () => {
    const r = calcularInicioProfissional([], [
      ag('2027-01-05T13:00:00Z', 'a', 120),
      ag('2027-01-06T13:00:00Z', 'b', 80, 'faltou'),
      ag('2027-01-07T13:00:00Z', 'c', 90, 'agendado', 'pc1'),
    ], '2027-01', hoje);
    expect(r.isFuturo).toBe(true);
    expect(r.previsto).toBe(120);
    expect(r.agendadasSemana).toBeNull();
    expect(r.ticket).toBeNull();
  });

  it('mês atual carrega a semana de hoje mesmo quando ela começa no mês anterior', () => {
    const j = janelasInicioProfissional(null, '2026-12-02'); // semana 29/11 a 05/12
    expect(j.agendamentos.startDate).toBe('2026-11-29');
    expect(j.comissoes.startDate).toBe('2026-11-01');
  });
});
