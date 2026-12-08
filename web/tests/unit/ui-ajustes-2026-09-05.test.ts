import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (f: string) => readFileSync(resolve(__dirname, '../..', f), 'utf8');

// ═══════════════════════════════════════════════════════════════
// Lote de ajustes 2026-09-05:
//  1. Skeletons (Dashboard / Financeiro / Relatórios) casados com o real
//  2. Timeline da Agenda (web) exibe início–fim
//  4. Taxa de reserva vira opt-in por agendamento (toggle, default desmarcado)
// ═══════════════════════════════════════════════════════════════

// ── 1. Dashboard ─────────────────────────────────────────────

describe('Dashboard — KPI "Fat. Bruto" removido (redundante com o card Receita)', () => {
  const page = read('app/(app)/dashboard/page.tsx');
  it('o array de KPIs do mês não tem mais "Fat. Bruto"', () => {
    expect(page).not.toContain("label: 'Fat. Bruto'");
  });
  it('o ícone TrendingUp, que só era usado por esse card, saiu do import', () => {
    // [^}]* já cruza quebras de linha (não usa `.`), então dispensa a flag /s
    expect(page).not.toMatch(/import \{[^}]*\bTrendingUp\b[^}]*\} from 'lucide-react'/);
  });
  it('o card órfão numa contagem ímpar ocupa a linha no mobile', () => {
    expect(page).toContain('col-span-2 lg:col-span-1');
  });
});

describe('Dashboard — loading.tsx casado com o layout real', () => {
  const sk = read('app/(app)/dashboard/loading.tsx');
  it('faixa de números do mês no grid real (lg:grid-cols-4, não sm:grid-cols-4)', () => {
    // redesign Fichário (2026-12): os números do mês viram uma faixa única com divisórias
    expect(sk).toContain('grid grid-cols-2 lg:grid-cols-4 gap-px');
    // a grade antiga (KPIs em sm:grid-cols-4) não pode sobrar
    expect(sk).not.toContain('grid grid-cols-2 sm:grid-cols-4 gap-2');
  });
  it('desenha o bloco "Meta do mês" (a tela real mostra e o skeleton não desenhava)', () => {
    expect(sk).toContain('Meta do mês');
  });
});

// ── Financeiro ───────────────────────────────────────────────

describe('Financeiro — skeleton único compartilhado', () => {
  const comp = read('app/(app)/financeiro/FinanceiroSkeleton.tsx');
  it('exporta as peças reutilizadas pelo page.tsx', () => {
    expect(comp).toContain('export function KpisFinanceiroSkeleton');
    expect(comp).toContain('export function GraficosDespesasSkeleton');
  });
  it('o page.tsx não tem mais o skeleton inline de 2 linhas de 3 KPIs', () => {
    const page = read('app/(app)/financeiro/page.tsx');
    expect(page).not.toContain('{[0,1].map(row =>');
    expect(page).toContain('<KpisFinanceiroSkeleton />');
    expect(page).toContain('<GraficosDespesasSkeleton />');
  });
});

// ── Relatórios ───────────────────────────────────────────────

describe('Relatórios — skeleton único compartilhado', () => {
  const comp = read('app/(app)/relatorios/RelatoriosSkeleton.tsx');
  it('exporta KpiCardSkeleton, reutilizado pelo KpiCard do page.tsx', () => {
    expect(comp).toContain('export function KpiCardSkeleton');
    expect(read('app/(app)/relatorios/page.tsx')).toContain('if (loading) return <KpiCardSkeleton />;');
  });
  it('a grade de KPIs do skeleton é a real (md:grid-cols-4, não md:grid-cols-3)', () => {
    expect(comp).toContain('grid grid-cols-2 md:grid-cols-4');
    expect(comp).not.toContain('md:grid-cols-3');
  });
  it('loading.tsx delega para o mesmo componente', () => {
    expect(read('app/(app)/relatorios/loading.tsx')).toContain("from './RelatoriosSkeleton'");
  });
});

// ── 2. Timeline da Agenda (web) — horário de término ─────────

describe('Timeline (web) — bloco mostra início–fim', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('o rótulo de hora do bloco concatena data_hora_inicio e data_hora_fim', () => {
    expect(src).toMatch(
      /\{horaBRT\(ag\.data_hora_inicio\)\}–\{horaBRT\(ag\.data_hora_fim\)\}/,
    );
  });
});

// ── 4. Taxa de reserva — opt-in por agendamento ─────────────

// Desde a Entrega 2 (taxas por atendimento) o switch "Cobrar taxa de reserva neste atendimento"
// nasce LIGADO; o insert continua condicionado a ele.
const fluxosNovoAgendamentoWeb: Array<[string, string]> = [
  ['web — Agenda (modal Novo)', 'app/(app)/agenda/page.tsx'],
  ['web — perfil da cliente',   'app/(app)/clientes/[id]/page.tsx'],
];

describe.each(fluxosNovoAgendamentoWeb)('Taxa de reserva por atendimento — %s', (_nome, arquivo) => {
  const src = read(arquivo);
  it('tem o estado aplicarTaxaReserva, default ligado', () => {
    expect(src).toMatch(/const \[aplicarTaxaReserva, setAplicarTaxaReserva\] = useState\(true\)/);
  });
  it('o insert em taxas_reserva só roda quando o switch está ligado', () => {
    expect(src).toContain('if (aplicarTaxaReserva) {');
  });
  it('o switch "Cobrar taxa de reserva neste atendimento" está na UI', () => {
    expect(src).toContain('Cobrar taxa de reserva neste atendimento');
  });
});

describe('Taxa de reserva por atendimento — mobile — novo-agendamento', () => {
  const src = read('../mobile/app/(empresa)/novo-agendamento.tsx');
  it('tem o estado cobrarTaxaReserva, default ligado', () => {
    expect(src).toMatch(/const \[cobrarTaxaReserva, setCobrarTaxaReserva\] = useState\(true\)/);
  });
  it('o insert em taxas_reserva só roda quando o switch está ligado', () => {
    expect(src).toContain('if (novoAg && taxaReservaAtiva && cobrarTaxaReserva) {');
  });
  it('o switch "Cobrar taxa de reserva neste atendimento" está na UI', () => {
    expect(src).toContain('Cobrar taxa de reserva neste atendimento');
  });
});

// ── Modal de agendamento (web): portal + estrutura de rolagem ──

describe('Modal Novo/Editar agendamento (web) — não recortado pelo <main>', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('é portalizado para document.body (foge do overflow-x-hidden do <main>)', () => {
    expect(src).toContain("import { createPortal } from 'react-dom'");
    expect(src).toContain('return createPortal(');
    expect(src).toContain('document.body,');
  });
  it('é bottom-sheet no mobile, como os demais modais do app', () => {
    // o wrapper do NovoAgModal deixou de ser só `items-center`
    const trecho = src.slice(src.indexOf('function NovoAgModal'), src.indexOf('// ── Timeline do dia'));
    expect(trecho).not.toContain('flex items-center justify-center p-4');
    expect(trecho).toContain('flex items-end sm:items-center justify-center p-4');
  });
  it('painel usa flex-col + área rolável interna (sem overflow-y-auto direto no painel)', () => {
    const trecho = src.slice(src.indexOf('function NovoAgModal'), src.indexOf('// ── Timeline do dia'));
    expect(trecho).toContain('max-h-[90dvh] flex flex-col overflow-hidden');
    expect(trecho).toContain('flex-1 min-w-0 overflow-y-auto overflow-x-hidden');
  });
});

// ── Dashboard: card Receita com centavos, sem arredondar pra cima ──

describe('CountUp — casas decimais e truncamento', () => {
  const src = read('components/CountUp.tsx');
  it('aceita a prop decimals', () => {
    expect(src).toContain('decimals = 0');
    expect(src).toContain('minimumFractionDigits: decimals');
  });
  it('trunca (Math.floor), nunca arredonda pra cima', () => {
    expect(src).toContain('Math.floor(n * factor');
    expect(src).not.toContain('Math.round(from + (value - from)');
  });
  it('o painel Receita do Início mostra os centavos (moeda completa, sem animação)', () => {
    // Mês futuro mostra a receita prevista no mesmo painel (2026-11-30). Redesign Fichário (2026-12):
    // número estático em formatarMoeda, sem CountUp.
    const page = read('app/(app)/dashboard/page.tsx');
    expect(page).toContain('const valorReceita    = receitaPrevista ?? bruto;');
    expect(page).toContain('<Secret>{fmt(valorReceita)}</Secret>');
  });
});
