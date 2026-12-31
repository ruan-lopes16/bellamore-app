/**
 * Estúdios fictícios sorteados num banco que filtra de verdade: confere as contas do Assistente com uma soma
 * feita aqui, à parte, e procura números e nomes que não são da pessoa em toda resposta possível.
 */
import { describe, expect, it } from 'vitest';
import { carregarCatalogo, responderPedido, type ContextoAssistente, type Relatorio } from '@shared/assistente/relatorios';
import { exportacaoDoRelatorio } from '@shared/exportacao/assistente';
import { AGRUPAMENTOS, INDICADORES, METODOS, type Pedido } from '@shared/assistente/pedido';
import { CHAVES_PERMISSAO, type ChavePermissao, type PermissoesUsuario } from '@shared/permissoes';
import type { ClienteDb } from '@shared/kpis-financeiros-consultas';
import { bancoReal, centavos, EQUIPE, estudio, HOJE, PERIODOS, diaBR, somar, sorteio, type Linha } from './fixtures/estudio-assistente';

const DONA: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const ctx = (permissoes: PermissoesUsuario, usuarioId: string): ContextoAssistente => ({ empresaId: 'emp', usuarioId, permissoes, hoje: HOJE });
const SEMENTES = process.env.BATERIA ? Array.from({ length: 40 }, (_, i) => i + 1) : [1, 2, 3];
async function pedir(db: ClienteDb, c: ContextoAssistente, p: Pedido): Promise<Relatorio | null> {
  const r = await responderPedido(db, c, p);
  return r.estado === 'pronto' ? r.relatorio : null;
}

describe('contas conferidas com uma soma à parte', () => {
  it.each(SEMENTES)('estúdio %i: resumo, pessoas e comparações batem ao centavo', async semente => {
    const e = estudio(semente);
    const estranhos: string[] = [];
    const { db } = bancoReal(e as unknown as Record<string, Linha[]>, estranhos);
    for (const [periodo, ini, fim] of PERIODOS) {
      const rotulo = `${semente} ${ini}..${fim}`;
      const certo = somar(e, ini, fim);
      const geral = await pedir(db, ctx(DONA, 'dona'), { tipo: 'resumo', indicador: 'geral', periodo });
      if (geral?.tipo === 'resumo') {
        const l = Object.fromEntries(geral.linhas.map(x => [x.id, x.valor]));
        expect([centavos(l.faturamento), centavos(l.comissoes), l.atendimentos, l.faltas, l.cancelados], rotulo).toEqual([certo.servicos + certo.vendas, certo.comissoes, certo.feitos, certo.faltas, certo.cancelados]);
      } else expect(certo.servicos + certo.vendas + certo.feitos, rotulo).toBe(0);
      for (const agrupar of ['profissional', 'servico', 'cliente', 'dia_semana'] as const) {
        const c = await pedir(db, ctx(DONA, 'dona'), { tipo: 'comparar', agrupar, periodo });
        if (c?.tipo !== 'comparar') { expect(certo.servicos, rotulo).toBe(0); continue; }
        expect(centavos(c.comparacao.total), `${rotulo} ${agrupar}`).toBe(certo.servicos);
        expect(c.comparacao.itens.reduce((s, i) => s + i.quantidade, 0) >= certo.feitos, `${rotulo} ${agrupar}`).toBe(true);
        // Só sessão de pacote no período: não há valor para repartir.
        expect(c.comparacao.itens.reduce((s, i) => s + i.participacao, 0)).toBeCloseTo(certo.servicos ? 100 : 0, 5);
      }
      for (const [id, nome] of EQUIPE) {
        const dela = somar(e, ini, fim, id);
        const p = await pedir(db, ctx(DONA, 'dona'), { tipo: 'resumo', indicador: 'geral', periodo, pessoa: nome });
        if (p?.tipo !== 'resumo') { expect(dela.servicos + dela.feitos + dela.faltas + dela.cancelados, `${rotulo} ${nome}`).toBe(0); continue; }
        const l = Object.fromEntries(p.linhas.map(x => [x.id, x.valor]));
        expect([centavos(l.faturamento), centavos(l.comissoes), l.atendimentos, l.faltas, l.cancelados], `${rotulo} ${nome}`).toEqual([dela.servicos, dela.comissoes, dela.feitos, dela.faltas, dela.cancelados]);
      }
      // Serviço e forma de pagamento sozinhos
      const no = (iso: string) => diaBR(iso) >= ini && diaBR(iso) <= fim;
      const hennas = e.agendamentos.filter(a => a.empresa_id === 'emp' && a.servico_id === 's2' && a.status === 'concluido' && !a.pacote_cliente_id && no(a.data_hora_inicio)).reduce((s, a) => s + centavos(a.valor), 0)
        + e.comanda_itens.filter(x => x.servico_id === 's2' && x.comanda.status === 'fechada' && no(x.comanda.fechada_at)).reduce((s, x) => s + centavos(x.valor_unit) * x.quantidade, 0);
      const h = await pedir(db, ctx(DONA, 'dona'), { tipo: 'comparar', agrupar: 'servico', periodo, servico: 'henna' });
      expect(h?.tipo === 'comparar' ? centavos(h.comparacao.total) : 0, rotulo).toBe(hennas);
      const pix = await pedir(db, ctx(DONA, 'dona'), { tipo: 'comparar', agrupar: 'pagamento', periodo, metodo: 'pix' });
      expect(pix?.tipo === 'comparar' ? centavos(pix.comparacao.total) : 0, rotulo).toBe(e.pagamentos.filter(g => g.status === 'pago' && g.metodo === 'pix' && no(g.created_at)).reduce((s, g) => s + centavos(g.valor), 0));
    }
    expect(estranhos, 'filtro que o banco de teste não conhece').toEqual([]);
  }, 60_000);
});

describe('vazamento entre papéis', () => {
  const pedidos: Pedido[] = PERIODOS.slice(2, 5).flatMap(([periodo]) => [undefined, 'eu', ...EQUIPE.map(p => p[1]), 'Bia', 'bia reis'].flatMap(pessoa => {
    const quem = pessoa ? { pessoa } : {};
    return [
      ...INDICADORES.map((indicador): Pedido => ({ tipo: 'resumo', indicador, periodo, ...quem })),
      ...AGRUPAMENTOS.map((agrupar): Pedido => ({ tipo: 'comparar', agrupar, periodo, ...quem })),
      ...METODOS.slice(0, 2).map((metodo): Pedido => ({ tipo: 'comparar', agrupar: 'pagamento', periodo, metodo, ...quem })),
      { tipo: 'comparar', agrupar: 'servico', periodo, servico: 'henna', ...quem },
      { tipo: 'explicar_lucro', periodo }, { tipo: 'simular_comissao', pessoa: pessoa ?? 'Ana Souza', percentual: 45, periodo }, { tipo: 'margem_servicos' }, { tipo: 'clientes_ausentes' },
    ] as Pedido[];
  }));
  const TODAS = CHAVES_PERMISSAO as readonly ChavePermissao[];
  const combinacoes = (papel: 'gestor' | 'profissional', n: number): PermissoesUsuario[] => {
    const r = sorteio(n);
    return [[], ['assistente.usar'], TODAS.filter(c => c !== 'assistente.faturamento_equipe'), ...Array.from({ length: process.env.BATERIA ? 30 : 4 }, () => ['assistente.usar', ...TODAS.filter(c => c !== 'assistente.usar' && c !== 'assistente.faturamento_equipe' && r() < 0.5)])]
      .map(chaves => ({ isOwner: false, papel, chaves: chaves as ChavePermissao[] }));
  };
  const reais = (n: number) => (n / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  it('profissional: nome, valor ou cliente das outras nunca aparece, com qualquer permissão', async () => {
    const e = estudio(11);
    const { db } = bancoReal(e as unknown as Record<string, Linha[]>);
    const minhas = new Set(e.agendamentos.filter(a => a.profissional_id === 'p2' && a.empresa_id === 'emp').map(a => a.cliente_id));
    const proibido = PERIODOS.slice(2, 5).flatMap(([, ini, fim]) => [undefined, 'p1', 'p3', 'p4'].flatMap(q => { const s = somar(e, ini, fim, q); return [s.servicos, s.comissoes, ...(q ? [] : [s.servicos + s.vendas])].filter(v => v > 0).map(reais); }));
    let prontas = 0;
    for (const u of [...combinacoes('profissional', 5), { isOwner: false, papel: 'profissional' as const, chaves: [...TODAS] }]) for (const p of pedidos) {
      const r = await responderPedido(db, ctx(u, 'p2'), p);
      const texto = JSON.stringify(r);
      const onde = `${u.chaves.length} permissões, ${JSON.stringify(p)}`;
      if (!u.chaves.includes('assistente.usar') && p.tipo !== 'ajuda') expect(r.estado, onde).toBe('sem_acesso');
      expect(texto, onde).not.toMatch(/Ana Souza|Clara Lima|Duda Melo/);
      if (r.estado !== 'pronto') continue;
      prontas++;
      for (const v of proibido) expect(texto.includes(v), `${onde} mostrou ${v}`).toBe(false);
      if (r.relatorio.tipo === 'clientes_ausentes') for (const c of r.relatorio.clientes) expect(minhas.has(c.clienteId), onde).toBe(true);
      if (r.relatorio.tipo === 'comparar') expect(centavos(r.relatorio.comparacao.total), onde).toBeLessThanOrEqual(somar(e, '2026-08-01', HOJE, 'p2').servicos);
    }
    expect(prontas).toBeGreaterThan(100);
  }, 120_000);

  it('gestora sem a permissão extra: dinheiro só o dela; com ela, nunca lucro, despesa nem comissão das outras', async () => {
    const e = estudio(12);
    const { db, consultadas } = bancoReal(e as unknown as Record<string, Linha[]>);
    let quantidades = 0;
    for (const extra of [false, true]) for (const base of combinacoes('gestor', 6)) {
      const u: PermissoesUsuario = extra ? { ...base, chaves: [...base.chaves, 'assistente.faturamento_equipe'] } : base;
      for (const p of pedidos) {
        const r = await responderPedido(db, ctx(u, 'p2'), p);
        if (r.estado !== 'pronto') continue;
        const x = r.relatorio;
        const onde = `extra ${extra}, ${JSON.stringify(u.chaves)}, ${JSON.stringify(p)}`;
        expect(['resumo', 'comparar', 'clientes_ausentes'], onde).toContain(x.tipo);
        const propria = 'pessoa' in p && ['eu', 'Bia', 'Bia Reis', 'bia reis'].includes(p.pessoa ?? '');
        if (x.tipo === 'resumo') {
          expect(x.linhas.map(l => l.id).filter(i => ['lucro', 'despesas', 'taxas'].includes(i)), onde).toEqual([]);
          if (!propria) expect(x.linhas.map(l => l.id), onde).not.toContain('comissoes');
        }
        if (propria || x.tipo === 'clientes_ausentes' || (extra && u.chaves.includes('financeiro.ver'))) continue;
        quantidades++;
        const arquivo = exportacaoDoRelatorio(x);
        expect(JSON.stringify([x, arquivo.linhas, arquivo.definicao.colunas.map(c => c.cabecalho)]), onde).not.toMatch(/R\$|"moeda"|"[^"]*\d,\d\d"/);
      }
    }
    expect(quantidades).toBeGreaterThan(100);
    expect([...consultadas]).not.toContain('servicos');
  }, 120_000);

  it('catálogo da profissional só traz ela mesma', async () => {
    const { db } = bancoReal(estudio(13) as unknown as Record<string, Linha[]>);
    const c = await carregarCatalogo(db, ctx({ isOwner: false, papel: 'profissional', chaves: [...TODAS] }, 'p2'));
    expect(c.equipe.map(p => p.nome)).toEqual(['Bia Reis']);
    expect(c.propria).toBe('Bia Reis');
  });
});
