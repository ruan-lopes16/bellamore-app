import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = readFileSync(join(process.cwd(), 'app', '(app)', 'agenda', 'page.tsx'), 'utf8');

describe('agenda: bloqueio com tipos + aprovacao', () => {
  it('importa os helpers compartilhados de bloqueio', () => {
    expect(src).toMatch(/from '@shared\/bloqueios'/);
    expect(src).toContain('montarInsertBloqueio');
    expect(src).toContain('podeSelecionarEscopoGeral');
  });
  it('carrega pendentes filtrando situacao pendente', () => {
    expect(src).toMatch(/\.eq\('situacao', 'pendente'\)/);
  });
  it('faz polling de 30s de pendentes', () => {
    expect(src).toContain('30_000');
  });
  it('fetchDia traz escopo/motivo/situacao/criado_por', () => {
    expect(src).toMatch(/agenda_bloqueios'\)\s*\.select\('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por'\)/);
  });
});

describe('agenda: NovoBloqueioModal reescrito (escopo + motivo + papel)', () => {
  it('gate do toggle de escopo pelo helper de papel', () => {
    expect(src).toMatch(/const ehGestao = podeSelecionarEscopoGeral\(pode\('agenda\.aprovar_bloqueios'\)\)/);
  });
  it('oferece o toggle "Um profissional" / "Toda a agenda"', () => {
    expect(src).toContain('Um profissional');
    expect(src).toContain('Toda a agenda');
  });
  it('select de motivo montado a partir de MOTIVOS_BLOQUEIO', () => {
    expect(src).toContain('MOTIVOS_BLOQUEIO.map(');
  });
  it('caminho do profissional: sem toggle, texto de aprovacao e botao "Pedir bloqueio"', () => {
    expect(src).toContain('Vai para aprovação da dona ou gestora.');
    expect(src).toContain("ehGestao ? 'Bloquear' : 'Pedir bloqueio'");
  });
  it('usa montarInsertBloqueio em vez de objeto de insert manual', () => {
    expect(src).toContain('montarInsertBloqueio({');
    expect(src).toMatch(/\.insert\(insert\)\s*\.select\('id, profissional_id, titulo, data_inicio, data_fim, escopo, motivo, situacao, criado_por'\)/);
  });
  it('bloqueia submit quando gestao escolhe "Um profissional" sem selecionar ninguem', () => {
    expect(src).toMatch(/if \(ehGestao && escopo === 'profissional' && !profId\)[\s\S]*?Escolha o profissional\./);
  });
  it('remove a IIFE antiga de profsUnicos e passa a lista completa de membros', () => {
    expect(src).not.toContain('profsUnicos');
    expect(src).toContain('membros={membrosAtivos}');
    expect(src).toMatch(/meuNome=\{membrosAtivos\.find\(m => m\.id === meuUserId\)\?\.nome \?\? 'Você'\}/);
  });
  it('pedido pendente dispara toast neutro no call site', () => {
    expect(src).toMatch(/if \(b\.situacao === 'pendente'\) avisar\('Pedido de bloqueio enviado para aprovação\.'\)/);
  });
});

describe('agenda: pílula + modal de bloqueios pendentes (aprovar/recusar)', () => {
  it('tem fluxo de aprovar/recusar pendente', () => {
    expect(src).toContain("update({ situacao: 'aprovado'");
    expect(src).toContain('PendentesBloqueioBtn');
  });
  it('handler de aprovar mantém .select(\'id\') + guarda de zero linhas', () => {
    expect(src).toMatch(/async function aprovarBloqueio\(id: string\)[\s\S]*?\.select\('id'\);[\s\S]*?if \(error \|\| !rows \|\| rows\.length === 0\)/);
  });
  it('handler de recusar apaga a linha e mantém guarda de zero linhas', () => {
    expect(src).toMatch(/async function recusarBloqueio\(id: string\)[\s\S]*?\.delete\(\)[\s\S]*?\.select\('id'\);[\s\S]*?if \(error \|\| !rows \|\| rows\.length === 0\)/);
  });
  it('pílula só renderiza para a gestão', () => {
    expect(src).toMatch(/podeAprovarBloqueios && \(\s*<PendentesBloqueioBtn/);
  });
  it('componente esconde-se quando não há pendentes e usa o rótulo de motivo compartilhado', () => {
    expect(src).toMatch(/if \(pendentes\.length === 0\) return null/);
    expect(src).toContain('motivoBloqueioLabel(b.motivo)');
  });
  it('recusar exige passo de confirmação inline', () => {
    expect(src).toContain('Confirmar recusa');
    expect(src).toContain('confirmarRecusa');
  });
});

describe('agenda: TimelineView desenha bloqueio pendente + trava do remover', () => {
  it('TimelineView recebe meuUserId e consulta a permissão pelo contexto (destructure + type + call site)', () => {
    expect(src).toMatch(/function TimelineView\(\{[\s\S]*?onAvisoBloqueio,[\s\S]*?meuUserId,[\s\S]*?\}: \{/);
    expect(src).toMatch(/onPedirRemoverBloqueio: \(b: Bloqueio\) => void;\s*onAvisoBloqueio: \(msg: string\) => void;\s*meuUserId: string;\s*(?:\/\*\*[\s\S]*?\*\/\s*podeAlterar: \(ag: Ag\) => boolean;)?[^{}]*\}\) \{\s*const \{ pode \} = usePermissoes\(\);\s*const podeAprovarBloqueios = pode\('agenda\.aprovar_bloqueios'\);/);
    expect(src).toMatch(/<TimelineView[\s\S]*?meuUserId=\{meuUserId\}[\s\S]*?\/>/);
  });

  it('clique em horário bloqueado avisa e não abre o modal (guarda bloqueioNoInstante)', () => {
    // Clique e teclado passam por `abrirHorario`, que checa o instante contra os bloqueios antes de
    // chamar onNovo; batendo, chama onAvisoBloqueio e retorna.
    expect(src).toMatch(/function abrirHorario\(horaStr: string, profissionalId: string\) \{[\s\S]{0,200}?const bl = bloqueioNoInstante\(bloqueios, profissionalId, instante\.toISOString\(\)\);\s*if \(bl\) \{\s*onAvisoBloqueio\([^;]*\);\s*return;\s*\}\s*onNovo\(/);
    // Nenhum caminho da Timeline abre o agendamento sem passar por ela.
    const timeline = src.slice(src.indexOf('function TimelineView('), src.indexOf('function DetalheEmGaveta('));
    expect(timeline.match(/\bonNovo\(/g)).toHaveLength(1);
    expect(timeline.match(/\babrirHorario\([^)]*prof\.id\)/g)).toHaveLength(2);
    // O corpo do bloco não borbulha o clique para a coluna.
    expect(src).toMatch(/<div key=\{bl\.id\}\s*onClick=\{e => e\.stopPropagation\(\)\}/);
  });

  it('filtro visual esconde pendente de quem não é gestão nem criador', () => {
    // Desde a paridade da Agenda (Task 7) a regra vive em `bloqueiosVisiveis` (visoes.ts),
    // usada pela Timeline, pela lista da Semana e pelo Mês.
    const visoes = readFileSync(join(process.cwd(), 'app', '(app)', 'agenda', 'visoes.ts'), 'utf8');
    expect(visoes).toMatch(/b\.situacao === 'aprovado' \|\| podeAprovar \|\| b\.criado_por === meuUserId/);
    expect(src).toContain('bloqueiosVisiveis(bloqueios, filtro, meuUserId, podeAprovarBloqueios)');
  });

  it('podeRemover libera o "X" para gestão ou para o criador do bloco ainda pendente', () => {
    expect(src).toMatch(/const podeRemover = podeAprovarBloqueios\s*\|\| \(pendente && bl\.criado_por === meuUserId\)/);
    expect(src).toMatch(/\{podeRemover && \([\s\S]*?onPedirRemoverBloqueio\(bl\)/);
  });

  it('bloqueio hachurado; pendente com contorno âmbar + "aguardando aprovação" (redesign Fichário, 2026-12)', () => {
    expect(src).toMatch(/const pendente\s+= bl\.situacao === 'pendente'/);
    expect(src).toMatch(/bloqueio-dia\$\{pendente \? ' pendente' : ''\}/);
    expect(src).toMatch(/\{pendente && ', aguardando aprovação'\}/);
    // Hachura e contorno são da folha da Agenda (valem para o Dia e para a Semana).
    const css = readFileSync(join(process.cwd(), 'app', 'agenda.css'), 'utf8');
    expect(css).toMatch(/\.bloqueio-dia,[^{]*\{[^}]*border: 1px solid var\(--color-border\);[^}]*repeating-linear-gradient\(135deg/);
    expect(css).toMatch(/\.bloqueio-dia\.pendente,[^{]*\{[^}]*border-color:[^;]*--color-amber[^}]*repeating-linear-gradient\(135deg/);
  });

  it('deletarBloqueio: guarda estado anterior, .select(\'id\'), restaura em zero linhas e limpa pendentes no sucesso', () => {
    expect(src).toMatch(/async function deletarBloqueio\(id: string\) \{\s*const anterior = bloqueios;/);
    expect(src).toMatch(/\.from\('agenda_bloqueios'\)\.delete\(\)\.eq\('id', id\)\.select\('id'\);/);
    expect(src).toMatch(/if \(error \|\| !rows \|\| rows\.length === 0\) \{\s*setBloqueios\(anterior\);[\s\S]*?return;\s*\}\s*setBloqueiosPendentes\(prev => prev\.filter\(b => b\.id !== id\)\);/);
  });
});
