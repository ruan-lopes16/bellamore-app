import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CHAVES_FINANCEIRO } from '@shared/invalidacao-financeira';
const ler = (p: string) => readFileSync(join(__dirname, '..', '..', '..', p), 'utf8');
const hook = ler('mobile/hooks/useDashboard.ts');
const tela = ler('mobile/app/(empresa)/dashboard.tsx');

describe('app Dashboard = web Dashboard', () => {
  it('hook com as mesmas consultas e regras', () => {
    for (const t of ['navegacaoMesDashboard(', 'carregarUltimasVisitas(', 'clientesParaReconquistar(', 'carregarAniversariantes(',
      'aniversariantesProximos(', 'carregarDespesasVencendo(', 'carregarComandasNaoFechadas(', 'resumoComandasNaoFechadas(',
      'progressoMetaEmpresa(', 'receitaAcumuladaPorDia(', 'carregarRetiradas(', "'despesas-vencendo'", "from('empresas')",
      'if (error) throw error']) expect(hook).toContain(t);
    expect(hook).not.toContain('.limit(500)');
  });
  it('tela: navegação de mês, KPIs, meta, reconquista, aniversariantes, despesas e sparkline', () => {
    for (const t of ['setMesSolicitado', 'rotuloMesAno(', 'cartoesKpiDashboard(', 'rotuloProgressoMeta(', 'Reconquistar',
      'Aniversariantes', 'despesasVencendo', '<LinhaDesempenho', 'horaBRT(', "hojePronto ? formatarMoeda(receitaHoje) : '—'",
      'Mês com fechamento importado']) expect(tela).toContain(t);
  });
  it('refetch só das consultas ativas; enabled pela permissão; mês sem piscar', () => {
    expect(hook).toContain('Promise.all(ativas.map(q => q.refetch()))');
    expect(hook).toContain('ativas.some(q => q.isError)');
    expect(hook).toContain('enabled: !!empresaId && podeVerFinanceiro,');
    expect(hook).toContain('enabled: !!empresaId && podeFecharComanda,');
    expect(hook).toContain('placeholderData: keepPreviousData');
    expect(tela).toContain('useDashboard(mesSolicitado, { podeVerFinanceiro, podeFecharComanda })');
    // meta dentro do bloco da receita do mês, logo abaixo do valor (desenho aprovado em 2026-12-27)
    expect(tela.indexOf('Meta do mês ──')).toBeGreaterThan(tela.indexOf('Receita do mês ──'));
    expect(tela.indexOf('Meta do mês ──')).toBeLessThan(tela.indexOf('Para resolver ──'));
  });
  it('despesas vencendo invalidadas ao mexer em dinheiro', () => {
    expect(CHAVES_FINANCEIRO).toContain('despesas-vencendo');
  });
});
