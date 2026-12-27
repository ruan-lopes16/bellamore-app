import { describe, expect, it } from 'vitest';
import { TODAS, alternarProfissional, daSelecao, filtroDaSelecao } from '@shared/agenda-grade';
import { bloqueioQueAtravessa, horaDosMinutos, itensDoDiaNaSemana, rotuloDuracao } from '@/app/(app)/agenda/visoes';

const DIA = '2026-12-22';
const t = (h: string, dia = DIA) => new Date(`${dia}T${h}:00-03:00`).toISOString();
const ag = (i: string, f: string, status = 'agendado') => ({ data_hora_inicio: t(i), data_hora_fim: t(f), status });
const bl = (i: string, f: string, prof: string | null = 'a') => ({
  profissional_id: prof, escopo: prof ? 'profissional' as const : 'geral' as const, data_inicio: t(i), data_fim: t(f),
  situacao: 'aprovado' as const, criado_por: null,
});

describe('seleção de profissionais (checkboxes)', () => {
  const todas = ['a', 'b', 'c'];
  it('desmarcar a partir de "Todas" deixa as outras; completar volta a "Todas"', () => {
    expect(alternarProfissional(null, 'b', todas)).toEqual(['a', 'c']);
    expect(alternarProfissional(['a', 'c'], 'b', todas)).toBeNull();
    expect(alternarProfissional(['c'], 'a', todas)).toEqual(['a', 'c']);
  });
  it('a última marcada não desmarca', () => {
    expect(alternarProfissional(['a'], 'a', todas)).toEqual(['a']);
  });
  it('filtro: uma = o id dela; duas ou mais, ou todas = TODAS', () => {
    expect(filtroDaSelecao(['a'])).toBe('a');
    expect(filtroDaSelecao(['a', 'b'])).toBe(TODAS);
    expect(filtroDaSelecao(null)).toBe(TODAS);
  });
  it('daSelecao mantém o que vale para todas (bloqueio geral)', () => {
    const xs = [{ p: 'a' }, { p: 'b' }, { p: null }];
    expect(daSelecao(xs, ['a'], (x) => x.p)).toEqual([{ p: 'a' }, { p: null }]);
    expect(daSelecao(xs, null, (x) => x.p)).toHaveLength(3);
  });
});

describe('itensDoDiaNaSemana', () => {
  it('ordena, mostra livre de 1h ou mais e ignora outros dias', () => {
    const outro = { data_hora_inicio: t('09:00', '2026-12-23'), data_hora_fim: t('10:00', '2026-12-23'), status: 'agendado' };
    const r = itensDoDiaNaSemana([ag('15:00', '16:00'), ag('09:00', '11:00'), outro], [bl('11:30', '13:00')], DIA, true);
    expect(r.map((i) => [i.tipo, i.ini, i.fim])).toEqual([
      ['ag', 540, 660], ['bloqueio', 690, 780], ['livre', 780, 900], ['ag', 900, 960],
    ]);
  });
  it('sobreposto não cria livre falso; faltou não ocupa', () => {
    const r = itensDoDiaNaSemana([ag('09:00', '13:00'), ag('10:00', '10:30'), ag('13:00', '14:00', 'faltou'), ag('14:00', '15:00')], [], DIA, true);
    expect(r.filter((i) => i.tipo === 'livre').map((i) => [i.ini, i.fim])).toEqual([[780, 840]]);
  });
  it('sem comLivres (busca ativa) não afirma horário livre', () => {
    expect(itensDoDiaNaSemana([ag('09:00', '10:00'), ag('15:00', '16:00')], [], DIA, false).some((i) => i.tipo === 'livre')).toBe(false);
  });
});

describe('bloqueioQueAtravessa', () => {
  it('só geral, longo e sozinho no dia', () => {
    const natal = bl('08:00', '20:00', null);
    expect(bloqueioQueAtravessa([], [natal], DIA)).toBe(natal);
    expect(bloqueioQueAtravessa([ag('09:00', '10:00')], [natal], DIA)).toBeNull();
    expect(bloqueioQueAtravessa([], [natal, bl('12:00', '13:00')], DIA)).toBeNull();
    expect(bloqueioQueAtravessa([], [bl('17:00', '18:00', null)], DIA)).toBeNull();
    expect(bloqueioQueAtravessa([], [bl('08:00', '20:00')], DIA)).toBeNull();
  });
});

it('rótulos', () => {
  expect([rotuloDuracao(60), rotuloDuracao(90), rotuloDuracao(45), rotuloDuracao(125)]).toEqual(['1h', '1h30', '45min', '2h05']);
  expect(horaDosMinutos(545)).toBe('09:05');
});
