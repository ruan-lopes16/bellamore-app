import { describe, expect, it } from 'vitest';
import { instanteBRT } from '@shared/agenda';
import { ocupacaoPorDia } from '@shared/clientes-agendadas';
import {
  horariosLivres, impedimentoParaMover, ocupacaoDoDia, padraoSemAcento, periodoNoAlvo, proximoAlvo,
} from '@/app/(app)/agenda/visoes';
import { camposDaBusca, type Ag } from '@/app/(app)/agenda/atendimento';

const DIA = '2026-12-17';
const ag = (id: string, ini: string, fim: string, extra: object = {}) => ({
  id, data_hora_inicio: instanteBRT(DIA, ini), data_hora_fim: instanteBRT(DIA, fim), status: 'agendado',
  cliente: { nome: 'Cliente ' + id }, profissional: { id: 'bea' }, ...extra,
});
const bloqueio = {
  id: 'b1', profissional_id: 'bea', escopo: 'profissional', situacao: 'aprovado', titulo: 'Almoço', motivo: 'Almoço',
  data_inicio: instanteBRT(DIA, '12:00'), data_fim: instanteBRT(DIA, '13:00'),
} as unknown as Parameters<typeof impedimentoParaMover>[4][number];
const alvo = (hora: string, profId = 'bea') => ({ dia: DIA, profId, ini: Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3)) });

describe('mover um atendimento na grade', () => {
  it('leva a duração junto para o novo horário', () => {
    expect(periodoNoAlvo(alvo('14:15'), 75)).toEqual({
      inicioIso: instanteBRT(DIA, '14:15'), fimIso: new Date(instanteBRT(DIA, '15:30')).toISOString(),
    });
  });

  it('recusa horário ocupado ou bloqueado e ignora o próprio atendimento, cancelado e falta', () => {
    const ags = [ag('1', '09:00', '10:00'), ag('2', '10:00', '11:00'), ag('3', '15:00', '16:00', { status: 'faltou' })];
    expect(impedimentoParaMover('1', 60, alvo('09:30'), ags, [])).toEqual({ tipo: 'atendimento', cliente: 'Cliente 2', hora: '10:00' });
    expect(impedimentoParaMover('1', 60, alvo('08:45'), ags, [])).toBeNull();
    expect(impedimentoParaMover('1', 60, alvo('15:00'), ags, [])).toBeNull();
    expect(impedimentoParaMover('1', 60, alvo('11:30'), ags, [bloqueio])).toMatchObject({ tipo: 'bloqueio' });
    expect(impedimentoParaMover('1', 60, alvo('11:30', 'lara'), ags, [bloqueio])).toBeNull();
    // Encostar não é conflito.
    expect(impedimentoParaMover('1', 60, alvo('11:00'), ags, [bloqueio])).toBeNull();
  });

  it('as setas pulam o que está ocupado e param no fim da janela', () => {
    const ags = [ag('1', '09:00', '10:00'), ag('2', '10:00', '11:00')];
    const livre = (a: ReturnType<typeof alvo>) => !impedimentoParaMover('1', 60, a, ags, [bloqueio]);
    expect(proximoAlvo(alvo('09:00'), 15, 60, { ini: 8, fim: 20 }, livre)).toEqual(alvo('11:00'));
    expect(proximoAlvo(alvo('11:00'), 15, 60, { ini: 8, fim: 20 }, livre)).toEqual(alvo('13:00'));
    expect(proximoAlvo(alvo('08:00'), -15, 60, { ini: 8, fim: 20 }, livre)).toBeNull();
    expect(proximoAlvo(alvo('19:00'), 15, 60, { ini: 8, fim: 20 }, livre)).toBeNull();
  });
});

describe('horários livres do formulário', () => {
  it('só sugere onde o atendimento inteiro cabe', () => {
    const livres = horariosLivres(DIA, 'bea', 60, [ag('1', '09:00', '10:00')], [bloqueio], 0);
    expect(livres.slice(0, 5)).toEqual(['08:00', '10:00', '10:30', '11:00', '13:00']);
    expect(livres.at(-1)).toBe('19:00');
  });
  it('não sugere horário que já passou e, ao editar, libera o do próprio atendimento', () => {
    const agora = Date.parse(instanteBRT(DIA, '11:20'));
    expect(horariosLivres(DIA, 'bea', 30, [], [], agora)[0]).toBe('11:30');
    expect(horariosLivres(DIA, 'bea', 60, [ag('1', '14:00', '15:00')], [], agora, '1')).toContain('14:00');
    expect(horariosLivres(DIA, 'bea', 60, [ag('1', '14:00', '15:00')], [], agora)).not.toContain('14:00');
  });
});

describe('ocupação dos dias da semana', () => {
  it('cancelado não conta; falta conta como horário, sem ocupar tempo', () => {
    const linha = (ini: string, fim: string, status = 'agendado') => ({ cliente_id: 'c', ...ag('x', ini, fim, { status }) });
    expect(ocupacaoPorDia([linha('09:00', '10:00'), linha('10:00', '10:45', 'concluido'), linha('11:00', '12:00', 'faltou'), linha('13:00', '14:00', 'cancelado')]))
      .toEqual({ [DIA]: { horarios: 3, minutos: 105 } });
  });
  it('atendimento tarde da noite fica no dia de Brasília', () => {
    const noite = { cliente_id: 'c', status: 'agendado', data_hora_inicio: '2026-12-18T01:30:00Z', data_hora_fim: '2026-12-18T02:30:00Z' };
    expect(Object.keys(ocupacaoPorDia([noite]))).toEqual([DIA]);
  });
  it('a barra vai de 0 a 1, sem passar do fim nem dividir por zero', () => {
    expect(ocupacaoDoDia(210, 1)).toBe(0.5);
    expect(ocupacaoDoDia(9999, 2)).toBe(1);
    expect(ocupacaoDoDia(0, 0)).toBe(0);
  });
});

describe('busca na agenda', () => {
  it('o padrão enviado ao banco aceita acento e não deixa passar curinga digitado', () => {
    expect(padraoSemAcento('julia')).toBe('%j_l__%');
    expect(padraoSemAcento('100%')).toBe('%100_%');
  });
  it('procura em cliente, telefone, todos os serviços e profissional', () => {
    const campos = camposDaBusca({
      cliente: { nome: 'Júlia Costa', telefone: '11999990000' }, profissional: { id: 'bea', nome: 'Beatriz' },
      servico: { nome: 'Lash lifting' },
      agendamento_servicos: [{ ordem: 1, servico: { nome: 'Lash lifting' } }, { ordem: 2, servico: { nome: 'Buço com linha' } }],
    } as unknown as Ag).join(' ');
    for (const parte of ['Júlia Costa', '11999990000', 'Lash lifting', 'Buço com linha', 'Beatriz']) expect(campos).toContain(parte);
  });
});
