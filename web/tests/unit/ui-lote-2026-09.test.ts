import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { telaConfiguracoes } from './fixtures/telas';

const read = (f: string) => readFileSync(resolve(__dirname, '../..', f), 'utf8');

// ── A. Agenda ────────────────────────────────────────────────

describe('A1 — SearchSelect empilha label e sub', () => {
  const src = read('components/SearchSelect.tsx');
  it('novo layout empilhado quando há sub selecionado', () => {
    expect(src).toContain('data-testid="select-valor-empilhado"');
  });
  it('o campo cresce de altura (min-h em vez de h fixo)', () => {
    expect(src).toContain('w-full min-h-10 rounded-xl');
  });
});

describe('A2 — rótulo do pacote encurtado', () => {
  it('web: sem parênteses explicativos no rótulo de pacote', () => {
    const src = read('app/(app)/agenda/page.tsx');
    expect(src).not.toContain('preenche os serviços e vende na hora');
    expect(src).not.toContain('consome 1 sessão ao concluir');
  });
});

describe('A3 — modal de agendamento sem scroll horizontal', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('grid de duração/valor tem min-w-0 nas células', () => {
    expect(src).toContain('grid grid-cols-2 gap-2 min-w-0');
  });
  it('inputClass permite encolher (min-w-0)', () => {
    expect(src).toMatch(/const inputClass = "[^"]*min-w-0[^"]*"/);
  });
});

describe('A4 — modal Detalhes com status inline', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('o painel do atendimento troca o status sem abrir outra lista', () => {
    const painel = read('app/(app)/agenda/DetalheAtendimento.tsx');
    expect(painel).toContain('className="atd-seg"');
    expect(painel).toContain('statusPermitidos(');
  });
  it('a gaveta do celular e o painel do computador mostram o mesmo conteúdo', () => {
    expect(src).toMatch(/<ModalDetalhe apenasMobile .*>\{detalhe\(agSel\)\}<\/ModalDetalhe>/);
    expect(src.match(/\{detalhe\(agSel\)\}/g)).toHaveLength(2);
  });
});

describe('A6 — timeline sempre visível + bloqueios em dia sem agendamento', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('as colunas vêm dos profissionais da empresa, não só dos agendamentos', () => {
    expect(src).toContain('profissionaisEmpresa');
    // Desde a paridade da Agenda (Task 7): `colunasComExtras` (shared) recebe a lista inteira.
    expect(src).toContain('colunasComExtras(ags, profissionaisEmpresa, filtro,');
  });
  it('carrega os profissionais da empresa de empresa_membros', () => {
    expect(src).toContain("setProfissionaisEmpresa");
    expect(src).toMatch(/from\('empresa_membros'\)[\s\S]{0,200}in\('role', \['owner', 'gestor', 'profissional'\]\)/);
  });
  it('a mensagem de vazio da timeline fala de profissional (a de ListaDia continua)', () => {
    expect(src).toContain('Nenhum profissional cadastrado ainda.');
    // Só ListaDia ainda usa a frase antiga — 1 ocorrência, não 2.
    expect((src.match(/Nenhum agendamento para este dia\./g) ?? []).length).toBe(1);
  });
});

describe('A5 web — timeline mostra horário e todos os serviços', () => {
  const src = read('app/(app)/agenda/page.tsx');
  it('bloco da timeline concatena agendamento_servicos via helper', () => {
    expect(src).toContain('nomesServicosDoAg(ag)');
  });
  it('horário do bloco não depende mais de h >= 54', () => {
    expect(src).not.toContain('{h >= 54 && (');
  });
});

describe('A5 mobile — card da timeline concatena serviços', () => {
  const src = read('../mobile/app/(empresa)/agenda.tsx') + read('../mobile/components/agenda/CartoesDaGrade.tsx');
  it('usa helper nomesServicos(ag) em vez de ag.servico?.nome isolado', () => {
    expect(src).toContain('nomesServicos(ag)');
  });
});

// ── B. Financeiro ────────────────────────────────────────────

describe('B1 — skeleton de Financeiro espelha o layout real', () => {
  // O skeleton virou um componente compartilhado (FinanceiroSkeleton.tsx) usado
  // tanto pelo loading.tsx (navegação) quanto pelo page.tsx (gate de fetch), pra
  // não poderem divergir.
  const sk = read('app/(app)/financeiro/FinanceiroSkeleton.tsx');
  it('usa a mesma grade da aba Resumo (demonstrativo + coluna direita)', () => {
    expect(sk).toContain('className="fin-duas"');
    expect(read('app/(app)/financeiro/ResumoFinanceiro.tsx')).toContain('className="fin-duas fin-resumo"');
  });
  it('loading.tsx e page.tsx consomem a mesma definição', () => {
    expect(read('app/(app)/financeiro/loading.tsx')).toContain("from './FinanceiroSkeleton'");
    expect(read('app/(app)/financeiro/page.tsx')).toContain('KpisFinanceiroSkeleton');
  });
});

describe('B2 — grid único de KPIs no Financeiro', () => {
  it('Resumo e Geral montam o demonstrativo pela mesma lista (linhasDemonstrativo)', () => {
    expect(read('app/(app)/financeiro/page.tsx')).toContain('linhasDemonstrativo(kpis');
    expect(read('components/financeiro/VisaoGeralFinanceiro.tsx')).toContain('linhasDemonstrativo(kpis');
  });
});

describe('Financeiro do app — demonstrativo igual ao web (redesign 2026-12)', () => {
  // Resumo virou o demonstrativo "De onde veio e para onde foi", de cima para baixo, como no web.
  const src = read('../mobile/app/(empresa)/financeiro.tsx');
  it('demonstrativo na ordem bruto → cartão → líquido → comissões → despesas → lucro', () => {
    expect(src).toContain('De onde veio e para onde foi');
    // Uma lista só, em shared, para web e app.
    expect(src).toMatch(/linhasDemonstrativo\(kpis,[^\n]*resultado: 'Lucro do mês'/);
    expect(read('../shared/demonstrativo-financeiro.ts')).toMatch(/rotulo: 'Faturamento bruto'[\s\S]{0,200}rotulo: 'Taxas de cartão'[\s\S]{0,200}rotulo: 'Líquido após taxas'[\s\S]{0,200}rotulo: 'Comissões'[\s\S]{0,200}rotulo: 'Despesas pagas'[\s\S]{0,200}rotulo: resultado/);
  });
  it('abas iguais às do web', () => {
    expect(src).toContain("useState<'resumo' | 'calendario' | 'despesas' | 'retiradas' | 'taxas' | 'geral'>('resumo')");
  });
});

// ── C. Relatórios ────────────────────────────────────────────

describe('C1 — barras do gráfico com altura resolvível', () => {
  const css = read('app/relatorios.css').replace(/\r\n/g, '\n');
  it('o gráfico tem altura fixa e cada barra é uma coluna que ocupa essa altura', () => {
    expect(css).toMatch(/\.rel-barras \{[^}]*display: grid;[^}]*height: \d+px;/);
    expect(css).toMatch(/\.rel-barras button \{[^}]*grid-template-rows: minmax\(0, 1fr\) var\(--pe\);/);
  });
});

describe('C2/C3 — comissão neutra + sem Funil', () => {
  const src = ['page', 'AbaGeral', 'AbaEquipe', 'AbaComissoes'].map(f => read(`app/(app)/relatorios/${f}.tsx`)).join('\n');
  it('comissão do profissional não usa mais text-pink-500', () => {
    expect(src).not.toContain('text-pink-500');
  });
  it('o card "Funil de atendimentos" foi removido', () => {
    expect(src).not.toContain('Funil de atendimentos');
  });
});

describe('C1/C2/C3 mobile — Relatórios', () => {
  // O app agora mostra a comissão por profissional na aba Equipe (mesma regra do web),
  // sempre em cor neutra e sem o card "Funil de atendimentos".
  const src = read('../mobile/app/(empresa)/relatorios.tsx');
  it('não tem card Funil de atendimentos', () => {
    expect(src).not.toContain('Funil de atendimentos');
  });
  it('comissão por profissional vem da regra única e sem cor de alerta', () => {
    expect(src).toContain('<LinhaConta rotulo="Comissão" valor={formatarMoeda(p.comissao)} />');
    expect(src).not.toContain('text-pink-500');
  });
});

// ── D. Menu inferior ─────────────────────────────────────────

describe('D — menu inferior troca Financeiro por Comanda', () => {
  const src = read('components/Sidebar.tsx');
  it('MOBILE_NAV tem /comanda e não tem /financeiro', () => {
    const bloco = src.split('const MOBILE_NAV')[1].split('];')[0];
    expect(bloco).toContain("href: '/comanda'");
    expect(bloco).not.toContain("href: '/financeiro'");
  });
  it('MAIS_NAV tem /financeiro e não tem /comanda', () => {
    const bloco = src.split('const MAIS_NAV')[1].split('];')[0];
    expect(bloco).toContain("href: '/financeiro'");
    expect(bloco).not.toContain("href: '/comanda'");
  });
});

// ── E. Lembretes / Notificações ──────────────────────────────

describe('E2 — rota de lembretes por atendimento (30 min, ou o que a dona escolher)', () => {
  const src = read('lib/push/cron-lembretes.ts');
  it('importa de @shared/lembretes e chama selecionarLembrete com a antecedência da empresa', () => {
    expect(src).toContain("from '@shared/lembretes'");
    expect(src).toContain('selecionarLembrete(((agsRaw ?? []) as any[]).map(mapAg), agora, empresa.antecedencia)');
  });
  it('marca a coluna nova após enviar', () => {
    expect(src).toContain('lembrete_30min_em');
    expect(src).not.toContain('lembrete_1h_em');
    expect(src).not.toContain('lembrete_15min_em');
    expect(src).not.toContain('lembrete_vespera_em');
  });
  it('só considera atendimento não concluído/cancelado com horário à frente', () => {
    expect(src).toContain("in('status', ['agendado', 'confirmado'])");
    expect(src).toContain("gte('data_hora_inicio', agora.toISOString())");
  });
});

describe('E2b — rota de resumo diário (motor em lib/push/cron-resumo.ts)', () => {
  const src = read('lib/push/cron-resumo.ts');
  it('usa corpoResumoDiario e as 3 contagens', () => {
    expect(src).toContain('corpoResumoDoMembro');
    expect(src).toContain('v_produtos_estoque_baixo');
    expect(src).toContain("eq('data_vencimento', hoje)");
  });
});

describe('E5 — alertas de agendamento colapsados', () => {
  const src = read('app/(app)/notificacoes/page.tsx');
  it('separa os alertas de agendamento num grupo próprio', () => {
    // Regra única em shared (separarAlertas), a mesma do app.
    expect(src).toContain("const { agendamentos: alertasAg, outros: outrosAlertas } = separarAlertas(alertas ?? []);");
  });
  it('tem estado de expandir e uma linha-resumo com contagem + próximo', () => {
    expect(src).toContain('agsExpandido');
    // Texto "N atendimentos hoje" / "próximo ..." de shared (resumoAgendamentosHoje).
    expect(src).toContain('resumoAgendamentosHoje(alertasAg)');
    expect(src).toContain('{resumoAg.descricao}');
  });
});

describe('E-push — ativação do push vive em Configurações, não flutuante nem em Notificações', () => {
  it('Configurações tem a ativação dentro do assunto único de Notificações', () => {
    const c = telaConfiguracoes();
    expect(c).toContain('function StatusPushDispositivo');
    // Um assunto só com status + preferências (antes eram 2 cards com o mesmo assunto).
    expect(c.match(/label: 'Notificações'/g)).toHaveLength(1);
    expect(c).toMatch(/export function SecaoAvisos\([\s\S]*<StatusPushDispositivo frase=\{frase\} ?\/>[\s\S]*Resumo do dia/);
    expect(c).not.toContain('Preferências de notificação"');
  });
  it('notificacoes/page.tsx não tem mais o card (mudou para Configurações)', () => {
    expect(read('app/(app)/notificacoes/page.tsx')).not.toContain('CardPushDispositivo');
  });
  it('SwRegister não exporta mais um botão flutuante', () => {
    expect(read('components/SwRegister.tsx')).not.toContain('BotaoAtivarNotificacoes');
  });
  it('o layout autenticado não monta mais um botão flutuante', () => {
    expect(read('app/(app)/layout.tsx')).not.toContain('BotaoAtivarNotificacoes');
  });
});

describe('E-push — SwRegister re-sincroniza a inscrição sempre', () => {
  const src = read('components/SwRegister.tsx');
  it('não aborta mais quando já existe inscrição local', () => {
    expect(src).not.toContain('if (existing) return');
  });
  it('faz POST em /api/push/subscribe com a inscrição (nova ou existente)', () => {
    expect(src).toContain("getSubscription()) ??");
    expect(src).toContain("fetch('/api/push/subscribe'");
  });
});

describe('E6 mobile — lembrete local', () => {
  const src = read('../mobile/lib/notifications.ts');
  it('exporta agendarLembretesLocais e usa scheduleNotificationAsync', () => {
    expect(src).toContain('export async function agendarLembretesLocais');
    expect(src).toContain('scheduleNotificationAsync');
    expect(src).toContain('cancelAllScheduledNotificationsAsync');
  });
});
