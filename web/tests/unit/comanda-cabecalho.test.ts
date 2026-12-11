import { describe, it, expect } from 'vitest';
import { resumoCabecalhoComanda, TEXTO_COMANDA_SO_EXTRAS } from '@shared/comanda-cabecalho';

describe('resumoCabecalhoComanda', () => {
  it('sem atendimentos = só extras', () => {
    expect(resumoCabecalhoComanda([])).toBe(TEXTO_COMANDA_SO_EXTRAS);
  });

  it('horário em Brasília · serviço · primeiro nome da profissional', () => {
    expect(resumoCabecalhoComanda([{
      data_hora_inicio: '2026-12-08T13:00:00+00:00',
      profissional: { nome: 'Lu Andrade' },
      servico: { nome: 'Alongamento em gel' },
      agendamento_servicos: [],
    }])).toBe('10:00 · Alongamento em gel · Lu');
  });

  it('vários serviços na ordem e mais atendimentos', () => {
    expect(resumoCabecalhoComanda([
      {
        data_hora_inicio: '2026-12-08T17:00:00+00:00',
        profissional: { nome: 'Ana' }, servico: { nome: 'Sobrancelha' },
      },
      {
        data_hora_inicio: '2026-12-08T12:30:00+00:00',
        profissional: { nome: 'Lu' }, servico: null,
        agendamento_servicos: [
          { ordem: 2, servico: { nome: 'Esmaltação' } },
          { ordem: 1, servico: { nome: 'Manicure' } },
        ],
      },
    ])).toBe('09:30 · Manicure + Esmaltação · Lu, Ana · +1 atendimento');
  });
});
