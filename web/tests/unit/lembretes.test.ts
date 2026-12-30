import { describe, expect, it } from 'vitest';
import { formatarMoeda } from '@shared/moeda';
import {
  selecionarLembrete, corpoLembrete, tituloLembrete, faltaPara, destinatarios,
  corpoResumoDiario, corpoResumoDiarioProfissional, type AgLembrete,
} from '@shared/lembretes';

const base: AgLembrete = {
  id: 'a1', profissional_id: 'p1', data_hora_inicio: '2026-09-04T17:30:00-03:00',
  cliente_nome: 'Lazara', descricao_servico: 'Design com tintura',
  lembrete_30min_em: null,
};

describe('selecionarLembrete — janela de 30 min', () => {
  it('inclui quem começa em 30 min e ainda não avisado', () => {
    const agora = new Date('2026-09-04T17:00:00-03:00');
    expect(selecionarLembrete([base], agora).map(a => a.id)).toEqual(['a1']);
  });
  it('inclui quem começa em 26 min (dentro da folga)', () => {
    const agora = new Date('2026-09-04T17:04:00-03:00');
    expect(selecionarLembrete([base], agora).map(a => a.id)).toEqual(['a1']);
  });
  it('exclui quem começa em 40 min (fora da folga)', () => {
    const agora = new Date('2026-09-04T16:50:00-03:00');
    expect(selecionarLembrete([base], agora)).toEqual([]);
  });
  it('exclui quem já tem lembrete_30min_em', () => {
    const agora = new Date('2026-09-04T17:00:00-03:00');
    expect(selecionarLembrete([{ ...base, lembrete_30min_em: '2026-09-04T16:59:00-03:00' }], agora)).toEqual([]);
  });
  it('exclui quem já começou (horário passou)', () => {
    const agora = new Date('2026-09-04T17:31:00-03:00');
    expect(selecionarLembrete([base], agora)).toEqual([]);
  });
  it('marcado em cima da hora ou atrasado pelo cron ainda recebe, até o início', () => {
    expect(selecionarLembrete([base], new Date('2026-09-04T17:18:00-03:00'))).toHaveLength(1);
    expect(selecionarLembrete([base], new Date('2026-09-04T17:28:00-03:00'))).toHaveLength(1);
    expect(selecionarLembrete([base], new Date('2026-09-04T17:30:00-03:00'))).toEqual([]);
  });
  it('segue a antecedência da empresa', () => {
    const agora = new Date('2026-09-04T15:32:00-03:00'); // 1h58 antes
    expect(selecionarLembrete([base], agora, 120)).toHaveLength(1);
    expect(selecionarLembrete([base], agora, 60)).toEqual([]);
    expect(selecionarLembrete([base], new Date('2026-09-04T17:00:00-03:00'), 15)).toEqual([]);
    expect(selecionarLembrete([base], new Date('2026-09-04T17:13:00-03:00'), 15)).toHaveLength(1);
  });
});

describe('corpoLembrete / tituloLembrete', () => {
  const agora = new Date('2026-09-04T17:00:20-03:00');
  it('título diz quem e a que horas; corpo diz o quê e quanto falta', () => {
    expect(tituloLembrete(base)).toBe('Lazara às 17:30');
    expect(corpoLembrete(base, agora)).toBe('Design com tintura, em 30 min');
  });
  it('hora em Brasília mesmo com o instante do banco em UTC', () => {
    expect(tituloLembrete({ ...base, data_hora_inicio: '2026-09-04T20:30:00+00:00' })).toBe('Lazara às 17:30');
  });
  it('a observação vem em linhas, na ordem recebida', () => {
    expect(corpoLembrete({ ...base, descricao_servico: 'Pacote Cílios' }, agora, ['Só hoje: casamento', 'Tempo de ação 12 min']))
      .toBe('Pacote Cílios, em 30 min\nSó hoje: casamento\nTempo de ação 12 min');
  });
  it('fallbacks quando falta dado', () => {
    const vazio = { ...base, cliente_nome: null, descricao_servico: null };
    expect(tituloLembrete(vazio)).toBe('Cliente às 17:30');
    expect(corpoLembrete(vazio, agora)).toBe('Atendimento, em 30 min');
  });
  it('quanto falta, em horas quando passa de 1 hora', () => {
    const em = (min: number) => faltaPara(base.data_hora_inicio, new Date(Date.parse(base.data_hora_inicio) - min * 60_000));
    expect([12, 60, 65, 120].map(em)).toEqual(['em 12 min', 'em 1 hora', 'em 1h05', 'em 2 horas']);
  });
});

describe('destinatarios', () => {
  it('profissional do ag + owners/gestores, sem duplicar', () => {
    const membros = [
      { user_id: 'p1', role: 'profissional' },
      { user_id: 'owner1', role: 'owner' },
      { user_id: 'g1', role: 'gestor' },
      { user_id: 'p2', role: 'profissional' },
    ];
    expect(destinatarios('p1', membros).sort()).toEqual(['g1', 'owner1', 'p1'].sort());
  });
});

describe('corpoResumoDiario', () => {
  it('junta só as linhas com contagem > 0', () => {
    expect(corpoResumoDiario({ agendamentos: 3, despesasVencendo: 0, estoqueBaixo: 2 }))
      .toBe('3 atendimentos hoje\n2 produtos com estoque baixo');
  });
  it('singular', () => {
    expect(corpoResumoDiario({ agendamentos: 1, despesasVencendo: 1, estoqueBaixo: 1 }))
      .toBe('1 atendimento hoje\n1 despesa vencendo hoje\n1 produto com estoque baixo');
  });
  it('tudo zero → string vazia', () => {
    expect(corpoResumoDiario({ agendamentos: 0, despesasVencendo: 0, estoqueBaixo: 0 })).toBe('');
  });
});

const brl = formatarMoeda;

describe('corpoResumoDiarioProfissional', () => {
  it('atendimentos + comissão formatada em BRL', () => {
    expect(corpoResumoDiarioProfissional({ atendimentos: 3, comissao: 150.5 }))
      .toBe(`3 atendimentos hoje\n${brl(150.5)} em comissão hoje`);
  });
  it('singular', () => {
    expect(corpoResumoDiarioProfissional({ atendimentos: 1, comissao: 0 }))
      .toBe(`1 atendimento hoje\n${brl(0)} em comissão hoje`);
  });
  it('sem atendimento hoje → string vazia (mesmo com comissão residual)', () => {
    expect(corpoResumoDiarioProfissional({ atendimentos: 0, comissao: 50 })).toBe('');
  });
});
