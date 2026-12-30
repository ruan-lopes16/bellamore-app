import { describe, expect, it } from 'vitest';
import {
  apoioKpisCliente, clienteComMesmoTelefone, ordenarClientes, proximoHorario, ritmoDeRetorno, servicosDaUltimaVisita, textoRitmo,
} from '@shared/clientes-ficha';
import type { ItemHistorico } from '@shared/clientes-consultas';
import type { Agregado, AtendimentoBase, ClienteBase } from '@shared/clientes-segmentos';

const HOJE = '2026-12-20';
const at = (id: string, dia: string, status = 'concluido', servicos = 'Limpeza', hora = '10:00') =>
  ({ tipo: 'atendimento', id, data: `${dia}T${hora}:00-03:00`, status, servicos } as unknown as ItemHistorico);

describe('ritmoDeRetorno', () => {
  it('sem visita concluída não há linha do tempo', () => {
    expect(ritmoDeRetorno([], HOJE)).toBeNull();
    expect(ritmoDeRetorno([at('1', '2026-12-01', 'cancelado'), at('2', '2026-12-28', 'agendado')], HOJE)).toBeNull();
  });
  it('uma visita só: mostra a visita, sem prever retorno', () => {
    const r = ritmoDeRetorno([at('1', '2026-12-01')], HOJE)!;
    expect(r.visitas).toHaveLength(1);
    expect([r.intervalo, r.retorno]).toEqual([null, null]);
    expect(textoRitmo(r)).toBe('Ainda sem ritmo definido');
  });
  it('média entre visitas e data do retorno', () => {
    const r = ritmoDeRetorno([at('3', '2026-12-10'), at('1', '2026-10-11'), at('2', '2026-11-10')], HOJE)!;
    expect(r.intervalo).toBe(30);
    expect(r.retorno).toMatchObject({ dia: '2027-01-09', atrasado: false });
    expect(r.retorno!.posicao!).toBeGreaterThan(r.hoje);
    expect(r.visitas.map(v => v.id)).toEqual(['1', '2', '3']);
    expect(textoRitmo(r)).toBe('Volta a cada 30 dias, em média');
  });
  it('passou da data: atrasado', () => {
    expect(ritmoDeRetorno([at('1', '2026-10-01'), at('2', '2026-10-31')], HOJE)!.retorno).toMatchObject({ dia: '2026-11-30', atrasado: true });
  });
  it('duas no mesmo dia contam como uma, e retoque de poucos dias não vira ritmo', () => {
    expect(ritmoDeRetorno([at('1', '2026-12-01'), at('2', '2026-12-01', 'concluido', 'Massagem', '15:00')], HOJE)!.visitas).toHaveLength(1);
    expect(ritmoDeRetorno([at('1', '2026-12-01'), at('2', '2026-12-04')], HOJE)!.intervalo).toBeNull();
  });
  it('visita antiga sai da linha, mas entra na média; posições ficam entre 0 e 100', () => {
    const r = ritmoDeRetorno([at('1', '2026-01-05'), at('2', '2026-04-05'), at('3', '2026-07-04'), at('4', '2026-10-02')], HOJE)!;
    expect(r.visitas.map(v => v.id)).toEqual(['3', '4']);
    expect(r.intervalo).toBe(90);
    for (const p of [...r.visitas.map(v => v.posicao), ...r.meses.map(m => m.posicao), r.hoje]) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(100);
    }
  });
  it('à noite em Brasília ainda é o mesmo dia', () => {
    const noite = { ...at('1', HOJE), data: '2026-12-21T01:30:00Z' } as ItemHistorico;
    expect(ritmoDeRetorno([noite], HOJE)!.visitas[0].dia).toBe(HOJE);
  });
});

describe('ficha e lista', () => {
  it('próximo horário: o mais perto entre agendado e confirmado', () => {
    const agora = new Date('2026-12-20T12:00:00-03:00').getTime();
    const itens = [at('longe', '2026-12-28', 'agendado'), at('cancelado', '2026-12-21', 'cancelado'), at('perto', '2026-12-23', 'confirmado'), at('passou', '2026-12-20', 'agendado')];
    expect(proximoHorario(itens, agora)?.id).toBe('perto');
    expect(proximoHorario([], agora)).toBeNull();
  });
  it('apoio dos números: só o valor por visita é secreto', () => {
    const ag = { atendimentos: 2, totalGasto: 300, ultimaVisita: '2026-12-10T10:00:00-03:00', servicoFavorito: { nome: 'Limpeza' } } as unknown as Agregado;
    const apoio = apoioKpisCliente(ag, [at('1', '2026-11-10'), at('2', '2026-12-10', 'concluido', 'Limpeza + Massagem')]);
    expect(apoio.map(a => a?.secreto)).toEqual([false, true, false, false]);
    expect(apoio[0]!.texto).toBe('desde 10/11/2026');
    expect(apoio[1]!.texto.replace(/\s/g, ' ')).toBe('R$ 150,00 por visita');
    expect(apoio[3]!.texto).toBe('2 vezes');
    expect(apoioKpisCliente(null, [])).toEqual([null, null, null, null]);
  });
  const cliente = (id: string, nome: string, telefone: string | null = null) => ({ id, nome, telefone } as unknown as ClienteBase);
  it('ordem: última visita com quem nunca veio no fim, ou nome; a lista recebida não muda', () => {
    const lista = [cliente('a', 'Ágata'), cliente('b', 'Bia'), cliente('c', 'Caio')];
    const ag = new Map([['b', { ultimaVisita: '2026-12-01' }], ['c', { ultimaVisita: '2026-12-09' }]]) as unknown as Map<string, Agregado>;
    expect(ordenarClientes(lista, ag, 'recente').map(c => c.id)).toEqual(['c', 'b', 'a']);
    expect(ordenarClientes([...lista].reverse(), ag, 'nome').map(c => c.id)).toEqual(['a', 'b', 'c']);
    expect(lista.map(c => c.id)).toEqual(['a', 'b', 'c']);
  });
  it('serviço da última visita', () => {
    const base = [
      { cliente_id: 'a', servico_nome: 'Antigo', data_hora_inicio: '2026-11-01T10:00:00Z' },
      { cliente_id: 'a', servico_nome: 'Novo', data_hora_inicio: '2026-12-01T10:00:00Z' },
      { cliente_id: null, servico_nome: 'Avulso', data_hora_inicio: '2026-12-02T10:00:00Z' },
    ] as unknown as AtendimentoBase[];
    expect([...servicosDaUltimaVisita(base)]).toEqual([['a', 'Novo']]);
  });
  it('telefone repetido: compara só os números e espera ele ficar completo', () => {
    const lista = [cliente('a', 'Ana', '(61) 99999-1234')];
    expect(clienteComMesmoTelefone(lista, '61999991234')?.id).toBe('a');
    expect(clienteComMesmoTelefone(lista, '6199999')).toBeNull();
    expect(clienteComMesmoTelefone([cliente('b', 'Bia')], '')).toBeNull();
  });
});
