/**
 * Observações do atendimento (115) no app: as telas usam as mesmas regras do web e carregam o id dos
 * serviços, sem o qual a observação de um atendimento com vários procedimentos não aparece.
 * Varredura de código, como nas outras telas do app.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = resolve(__dirname, '../../..');
const ler = (p: string) => readFileSync(resolve(raiz, p), 'utf8').replace(/\r\n/g, '\n');
const EMP = 'mobile/app/(empresa)/';
const PROF = 'mobile/app/(profissional)/';

describe('observações no app: dados', () => {
  it.each([
    ['mobile/hooks/useAgenda.ts', 2],
    ['mobile/hooks/useDashboard.ts', 1],
    ['mobile/hooks/useProfissional.ts', 1],
    [EMP + 'agendamento/[id].tsx', 1],
    [PROF + 'agendamento/[id].tsx', 1],
  ])('%s busca o id de cada serviço do atendimento', (arquivo, minimo) => {
    const t = ler(arquivo);
    expect(t).not.toContain('agendamento_servicos(ordem, servico:servicos(nome))');
    expect(t.split('agendamento_servicos(ordem, servico:servicos(id, nome))').length - 1).toBeGreaterThanOrEqual(minimo as number);
  });

  it('as consultas e as regras vêm de shared, sem cópia no app', () => {
    const hook = ler('mobile/components/observacoes/useObservacoes.ts');
    expect(hook).toContain("from '@shared/observacoes-consultas'");
    for (const f of readdirSync(resolve(raiz, 'mobile/components/observacoes'))) {
      expect(ler(`mobile/components/observacoes/${f}`), f).not.toMatch(/\.from\('observac/);
    }
  });
});

describe('observações no app: telas', () => {
  it('atendimento: cancelado e falta mostram só o recado do horário, nas duas áreas', () => {
    expect(ler(EMP + 'agendamento/[id].tsx')).toContain("servicoIds={estaCancelado || ag.status === 'faltou' ? [] : servicosDoHorario(ag)}");
    expect(ler(PROF + 'agendamento/[id].tsx')).toContain('servicoIds={estaCancelado || estaFaltou ? [] : servicosDoHorario(ag)}');
  });

  it('agenda: a marca aparece nos cartões das duas áreas e some depois de concluído ou com falta', () => {
    for (const tela of [EMP, PROF]) {
      const t = ler(tela + 'agenda.tsx');
      // Todo cartão da grade e da busca leva a marca.
      const cartoes = t.match(/<CartaoAgendamento /g) ?? [];
      expect(cartoes.length).toBeGreaterThan(0);
      expect(t.match(/<CartaoAgendamento [^>]*marca=\{marcaDe\(ag\)\}/g)).toHaveLength(cartoes.length);
      expect(t).toContain('useMarcasDoDia(agendamentos)');
    }
    expect(ler('mobile/components/observacoes/LeituraObservacao.tsx')).toContain("a.status !== 'concluido' && a.status !== 'faltou'");
  });

  it('agendar: mostra a observação dos serviços escolhidos, e a nota vira "Só para este horário"', () => {
    const t = ler(EMP + 'novo-agendamento.tsx');
    expect(t).toContain('<ObservacoesDoHorario soAviso cliente={clienteSelecionado} servicoIds={servicoIdsForm} />');
    expect(t).toContain("temObsPorServico ? 'Só para este horário (opcional)' : 'Observação (opcional)'");
    expect(ler(PROF + 'novo-agendamento.tsx')).toContain('(empresa)/novo-agendamento');
  });

  it('comanda: lembra ao abrir, convida a anotar ao fechar e não avança sozinha enquanto anota', () => {
    const t = ler(EMP + 'nova-comanda.tsx');
    expect(t).toContain("clienteSel.id !== '__sem__' && !comandaExistenteId && clienteSel.agendamentos.length > 0");
    expect(t).toContain('<LembreteDaComanda');
    expect(t).toContain('<ObservacaoAoFechar');
    expect(t).toContain('aoEditar={() => definirAvanco(false)}');
    expect(t.match(/servicoIds: \[\.\.\.new Set\(itens\.map/g)).toHaveLength(2);
  });

  it('ficha e serviços: a aba some sem a 115', () => {
    expect(ler(EMP + 'cliente/[id].tsx')).toContain("a !== 'observacoes' || totalObs !== null");
    expect(existsSync(resolve(raiz, EMP + 'observacoes-servicos.tsx'))).toBe(true);
    expect(ler(EMP + '_layout.tsx')).toContain('observacoes-servicos');
    for (const f of ['servicos.tsx', 'pacotes.tsx']) expect(ler(EMP + f)).toContain('temObs');
  });

  it('aviso: só a dona muda o tempo e o conteúdo', () => {
    const t = ler('mobile/components/configuracoes/CardNotificacoesCelular.tsx');
    expect(t).toContain("pode('dona') && empresaAtiva && aviso.config");
    expect(t).not.toContain("'30 min antes de cada atendimento'");
  });

  it('o editor fica dentro da folha que o abriu (no iOS um modal não abre sobre o outro)', () => {
    const t = ler('mobile/components/observacoes/LeituraObservacao.tsx');
    expect(t).toContain('useEditorObservacao()');
    expect(t).toContain('{editor}');
  });
});
