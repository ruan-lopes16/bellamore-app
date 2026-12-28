import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
const ler = (p: string) => readFileSync(join(__dirname, '..', '..', '..', p), 'utf8');
const hook = ler('mobile/hooks/useComissoesGestor.ts');
// A lista com busca e filtros é a mesma da área da profissional.
const tela = ler('mobile/app/(empresa)/comissoes.tsx') + ler('mobile/components/comissoes/ListaComissoes.tsx');
const mais = ler('mobile/app/(empresa)/mais.tsx');
const dash = ler('mobile/hooks/useDashboard.ts');

describe('app Comissões = web Comissões', () => {
  it('hook', () => {
    for (const t of ['carregarComissoesDoPeriodo(', 'normalizarComissoes(', 'comissoesPorProfissional(', 'resumoComissoes(',
      'limitesPeriodoComissao(', 'pagarComissoes(', 'mutateAsync', 'invalidarFinanceiro(qc)', "'comissoes-gestor'",
      'MENSAGEM_PAGAMENTO_PARCIAL']) expect(hook).toContain(t);
    for (const t of ['startOfMonth', 'endOfMonth', 'toISOString()', '.update(']) expect(hook).not.toContain(t);
  });
  it('tela', () => {
    for (const t of ['PERIODOS_COMISSAO', 'rotuloPeriodoComissao(', 'FILTROS_COMISSAO', 'agruparComissoesPorData(',
      'filtrarComissoes(', 'Não foi possível carregar as comissões', 'Alert.alert', 'rotuloPercentualComissao(']) expect(tela).toContain(t);
    for (const t of ['subMonths', 'border: 1', 'percentual}% de comissão']) expect(tela).not.toContain(t);
  });
  it('permissão, refresh, modal por id e aviso de sucesso', () => {
    expect(tela).toContain("pode('comissoes.ver_todas')");
    expect(tela).toContain('Sem permissão para ver as comissões da equipe');
    expect(tela).toContain('useComissoesGestor(periodo, deslocamento, podeVer)');
    expect(hook).toContain('enabled: !!empresaId && habilitado');
    expect(hook).toContain('Promise.all([query.refetch()');
    // Seletor de período padrão: sem seta "próximo" no período atual.
    expect(tela).toContain('onSeguinte={podeAvancar ? () => setDeslocamento((d) => d + 1) : null}');
    expect(tela).toContain('refreshing={isFetching}');
    expect(tela).toContain('x.profissionalId === pagandoId');
    expect(tela).toContain("Alert.alert('Comissões pagas'");
  });
  it('menu Mais com Comissões e badge de pendentes', () => {
    expect(mais).toContain("ir('/(empresa)/comissoes')");
    // Badge pela regra única dos menus (badgesDoMenu): todas com comissoes.ver_todas.
    expect(mais).toContain('useBadgesMenu()');
    expect(mais).toContain('contador: { n: pendentes ?? 0');
    expect(dash).toContain('export function useResumoComissoesPendentes');
  });
});
