import { describe, expect, it } from 'vitest';
import { limitesDoPeriodo, rotuloDoPeriodo, PERIODOS_RELATORIO } from '@shared/periodos';
import { DADOS_VAZIOS, KPIS_ZERADOS, visaoGeralFinanceira } from '@shared/kpis-financeiros';
import { cartoesKpiRelatorio } from '@shared/relatorios';
import { carregarInicioDosRegistros } from '@shared/kpis-financeiros-consultas';

describe('período Geral (visão do primeiro registro até hoje)', () => {
  it('aparece na lista de períodos, antes de Personalizado', () => {
    const chaves = PERIODOS_RELATORIO.map(p => p.key);
    expect(chaves.indexOf('geral')).toBe(chaves.indexOf('custom') - 1);
  });

  it('usa o intervalo informado e nunca passa de hoje', () => {
    const { atual, anterior } = limitesDoPeriodo('geral', '2026-12-10', { geral: { ini: '2025-03-04', fim: '2027-01-01' } });
    expect(atual.startDate).toBe('2025-03-04');
    expect(atual.endDate).toBe('2026-12-10');
    // sem comparação: o "anterior" é só a véspera do início
    expect(anterior.startDate).toBe('2025-03-03');
    expect(anterior.endDate).toBe('2025-03-03');
    expect(rotuloDoPeriodo('geral', atual)).toBe('04/03/2025 – 10/12/2026');
  });

  it('sem início conhecido usa 1º de janeiro do ano; início depois do fim vira o fim', () => {
    expect(limitesDoPeriodo('geral', '2026-12-10', {}).atual.startDate).toBe('2026-01-01');
    expect(limitesDoPeriodo('geral', '2026-12-10', { geral: { ini: '2026-12-20', fim: '2026-12-05' } }).atual.startDate).toBe('2026-12-05');
  });

  it('cartões do relatório não mostram variação no Geral', () => {
    const k = { ...KPIS_ZERADOS, bruto: 100, atendimentos: 3 };
    const kAnt = { ...KPIS_ZERADOS, bruto: 50, atendimentos: 1 };
    const fmt = (v: number) => String(v);
    expect(cartoesKpiRelatorio(k, kAnt, { periodo: 'geral', isOwner: true, retiradasPeriodo: 0, fmt }).every(c => c.delta === null)).toBe(true);
    expect(cartoesKpiRelatorio(k, kAnt, { periodo: 'mes', isOwner: true, retiradasPeriodo: 0, fmt }).some(c => c.delta !== null)).toBe(true);
  });
});

describe('visaoGeralFinanceira', () => {
  it('devolve um ponto por mês do intervalo, mais recente primeiro, com o ano no rótulo', () => {
    const l = limitesDoPeriodo('geral', '2026-12-10', { geral: { ini: '2026-10-15', fim: '2026-12-10' } }).atual;
    const { kpis, meses } = visaoGeralFinanceira(DADOS_VAZIOS, l);
    expect(meses.map(m => m.chave)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(meses[0].rotuloAno.endsWith('/26')).toBe(true);
    expect(kpis.bruto).toBe(0);
  });
});

describe('carregarInicioDosRegistros', () => {
  function dbFake(primeiros: Record<string, string | null>) {
    return {
      from(tabela: string) {
        let coluna = '';
        const q = {
          select(c: string) { coluna = c; return q; },
          eq() { return q; },
          order() { return q; },
          limit() {
            const v = primeiros[tabela];
            return Promise.resolve({ data: v ? [{ [coluna]: v }] : [], error: null });
          },
        };
        return q;
      },
    };
  }

  it('pega a data mais antiga entre as fontes (instantes convertidos para Brasília)', async () => {
    const db = dbFake({
      agendamentos: '2025-05-01T02:00:00Z', // 30/04 em Brasília
      pagamentos: '2025-06-01T12:00:00Z',
      vendas: null,
      despesas: '2025-05-10',
      financeiro_ajustes_mensais: '2025-07-01',
    });
    expect(await carregarInicioDosRegistros(db, 'e', '2026-12-10')).toBe('2025-04-30');
  });

  it('sem nenhum registro devolve hoje', async () => {
    expect(await carregarInicioDosRegistros(dbFake({}), 'e', '2026-12-10')).toBe('2026-12-10');
  });
});

describe('atalhosVisaoGeral (filtros prontos)', () => {
  it('monta os intervalos a partir de hoje', async () => {
    const { atalhosVisaoGeral } = await import('@shared/periodos');
    const a = Object.fromEntries(atalhosVisaoGeral('2026-12-10', '2025-03-04').map(x => [x.key, [x.ini, x.fim]]));
    expect(a.inicio).toEqual(['2025-03-04', '2026-12-10']);
    expect(a.ano).toEqual(['2026-01-01', '2026-12-10']);
    expect(a.ano_anterior).toEqual(['2025-01-01', '2025-12-31']);
    expect(a['12m']).toEqual(['2026-01-01', '2026-12-10']);
    expect(a['6m']).toEqual(['2026-07-01', '2026-12-10']);
    expect(a.mes_anterior).toEqual(['2026-11-01', '2026-11-30']);
  });
  it('sem início conhecido não oferece "Desde o início"; janeiro volta para dezembro do ano anterior', async () => {
    const { atalhosVisaoGeral } = await import('@shared/periodos');
    const lista = atalhosVisaoGeral('2027-01-15', null);
    expect(lista.some(x => x.key === 'inicio')).toBe(false);
    expect(lista.find(x => x.key === 'mes_anterior')).toMatchObject({ ini: '2026-12-01', fim: '2026-12-31' });
  });
});
