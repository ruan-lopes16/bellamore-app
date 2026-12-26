import { describe, expect, it } from 'vitest';
import {
  formDoBloqueio, montarUpdateBloqueio, periodoDoFormBloqueio, podeEditarBloqueio, type FormBloqueio,
} from '@shared/bloqueios';
import { carregarAtendimentosNoPeriodo } from '@shared/agenda-consultas';

const gravado = {
  escopo: 'profissional' as const, profissional_id: 'p1', motivo: 'almoco', titulo: 'Almoço',
  data_inicio: '2026-12-22T15:00:00Z', data_fim: '2026-12-22T16:00:00Z',
};
const form = (over: Partial<FormBloqueio> = {}): FormBloqueio => ({ ...formDoBloqueio(gravado), ...over });

describe('podeEditarBloqueio', () => {
  it('quem aprova edita qualquer um; a autora, só o próprio pendente', () => {
    expect(podeEditarBloqueio({ situacao: 'aprovado', criado_por: 'x' }, true, 'g')).toBe(true);
    expect(podeEditarBloqueio({ situacao: 'pendente', criado_por: 'p1' }, false, 'p1')).toBe(true);
    expect(podeEditarBloqueio({ situacao: 'aprovado', criado_por: 'p1' }, false, 'p1')).toBe(false);
    expect(podeEditarBloqueio({ situacao: 'pendente', criado_por: 'p2' }, false, 'p1')).toBe(false);
    expect(podeEditarBloqueio({ situacao: 'pendente', criado_por: null }, false, '')).toBe(false);
  });
});

describe('formulário', () => {
  it('preenche em Brasília e esconde o título padrão', () => {
    expect(form()).toEqual({
      escopo: 'profissional', profissionalId: 'p1', motivo: 'almoco', titulo: '',
      dataInicio: '2026-12-22', dataFim: '2026-12-22', horaInicio: '12:00', horaFim: '13:00',
    });
    expect(formDoBloqueio({ ...gravado, titulo: 'Dentista' }).titulo).toBe('Dentista');
  });
  it('linha antiga sem motivo e geral vira "outro" e "geral"', () => {
    const f = formDoBloqueio({ ...gravado, escopo: null, profissional_id: null, motivo: null, titulo: 'Bloqueio' });
    expect([f.escopo, f.motivo, f.titulo]).toEqual(['geral', 'outro', '']);
  });
  it('bloqueio de vários dias mantém o último dia', () => {
    const f = formDoBloqueio({ ...gravado, data_fim: '2026-12-24T21:00:00Z' });
    expect([f.dataInicio, f.dataFim, f.horaFim]).toEqual(['2026-12-22', '2026-12-24', '18:00']);
    expect(periodoDoFormBloqueio(f, true)).toEqual({ inicio: '2026-12-22T15:00:00.000Z', fim: '2026-12-24T21:00:00.000Z' });
  });
  it('recusa data vazia, fim antes do início e profissional não escolhida', () => {
    expect(periodoDoFormBloqueio(form({ dataInicio: '' }), true)).toHaveProperty('erro');
    expect(periodoDoFormBloqueio(form({ dataInicio: '2026-13-40', dataFim: '2026-13-40' }), true)).toHaveProperty('erro');
    expect(periodoDoFormBloqueio(form({ horaFim: '12:00' }), true)).toEqual({ erro: 'O horário de fim deve ser após o início.' });
    expect(periodoDoFormBloqueio(form({ profissionalId: '' }), true)).toEqual({ erro: 'Escolha o profissional.' });
    expect(periodoDoFormBloqueio(form({ profissionalId: '' }), false)).not.toHaveProperty('erro');
  });
});

describe('montarUpdateBloqueio', () => {
  const periodo = { inicio: 'i', fim: 'f' };
  it('nunca muda a situação; trocar o motivo troca o título padrão', () => {
    const u = montarUpdateBloqueio(form({ motivo: 'reuniao' }), periodo, true);
    expect(u).toEqual({ motivo: 'reuniao', titulo: 'Reunião', data_inicio: 'i', data_fim: 'f', escopo: 'profissional', profissional_id: 'p1' });
    expect(u).not.toHaveProperty('situacao');
  });
  it('geral grava profissional nula; a profissional não manda escopo nem dona do bloqueio', () => {
    expect(montarUpdateBloqueio(form({ escopo: 'geral' }), periodo, true).profissional_id).toBeNull();
    const dela = montarUpdateBloqueio(form({ escopo: 'geral', profissionalId: 'p2' }), periodo, false);
    expect(Object.keys(dela).sort()).toEqual(['data_fim', 'data_inicio', 'motivo', 'titulo']);
  });
});

describe('carregarAtendimentosNoPeriodo', () => {
  it('meia-aberto, sem cancelado/faltou, e só da profissional quando informada', async () => {
    const ch: unknown[][] = [];
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'lt', 'gt', 'not', 'order']) b[m] = (...a: unknown[]) => { ch.push([m, ...a]); return b; };
    b.limit = async () => ({ data: [{ id: '1' }], error: null });
    const db = { from: () => b } as never;
    expect(await carregarAtendimentosNoPeriodo(db, { empresaId: 'e', inicioIso: 'I', fimIso: 'F', profissionalId: 'p' })).toHaveLength(1);
    expect(ch).toContainEqual(['lt', 'data_hora_inicio', 'F']);
    expect(ch).toContainEqual(['gt', 'data_hora_fim', 'I']);
    expect(ch).toContainEqual(['not', 'status', 'in', '(cancelado,faltou)']);
    expect(ch).toContainEqual(['eq', 'profissional_id', 'p']);
  });
});
