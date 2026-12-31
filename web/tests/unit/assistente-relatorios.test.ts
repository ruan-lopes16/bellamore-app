import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { carregarCatalogo, opcoesPara, refazerSimulacao, responderPedido, sugestoesPara, type ContextoAssistente, type Relatorio, type Resposta } from '@shared/assistente/relatorios';
import { carregarAtendimentos } from '@shared/assistente/consultas';
import { AJUDA } from '@shared/assistente/textos';
import { textoPuro } from '@shared/assistente/frase';
import { conferir } from '@shared/assistente/conferir';
import type { Pedido, PeriodoPedido } from '@shared/assistente/pedido';
import { calcularKpisFinanceiros } from '@shared/kpis-financeiros';
import { limitesMes } from '@shared/periodos';
import type { PermissoesUsuario } from '@shared/permissoes';
import { fakeDb, opsDe } from './fixtures/fake-db';
import { fixtureSetembro } from './fixtures/kpis-setembro-2026';

const DONA: PermissoesUsuario = { isOwner: true, papel: null, chaves: [] };
const PROF: PermissoesUsuario = { isOwner: false, papel: 'profissional', chaves: ['assistente.usar'] };
const ctx = (permissoes = DONA, hoje = '2026-10-05', usuarioId = 'dona'): ContextoAssistente => ({ empresaId: 'emp', usuarioId, permissoes, hoje });
const SET: PeriodoPedido = { chave: 'custom', ini: '2026-09-01', fim: '2026-09-30' };
const equipe = [
  { user_id: 'p1', ativo: true, user: { nome: 'Ana Souza' } },
  { user_id: 'p2', ativo: true, user: { nome: 'Bia Reis' } },
  { user_id: 'p3', ativo: false, user: { nome: 'Ana Lima' } },
];
function banco(mais: Record<string, unknown[]> = {}, opcoes: Parameters<typeof fakeDb>[0] = {}) {
  const d = fixtureSetembro();
  return fakeDb({ linhas: {
    agendamentos: d.agendamentos, vendas: d.vendas, taxas_cancelamento: d.taxasCancelamento, taxas_reserva: d.taxasReserva,
    pagamentos: d.pagamentos, comissoes: d.comissoes, despesas: d.despesas, empresa_membros: equipe, ...mais,
  }, ...opcoes });
}
function relatorio<T extends Relatorio['tipo']>(r: Resposta, tipo: T): Extract<Relatorio, { tipo: T }> {
  if (r.estado !== 'pronto' || r.relatorio.tipo !== tipo) throw new Error(`Veio ${JSON.stringify(r)}`);
  return r.relatorio as Extract<Relatorio, { tipo: T }>;
}
const fechamento = (mes: string) => ({ financeiro_ajustes_mensais: [{ mes, receita_bruta: 9000, comissao_paga: 3000 }] });

describe('resumo e lucro', () => {
  it('traz os mesmos números do Financeiro', async () => {
    const k = calcularKpisFinanceiros(fixtureSetembro(), limitesMes('2026-09'));
    const r = relatorio(await responderPedido(banco().db, ctx(), { tipo: 'resumo', indicador: 'lucro', periodo: SET }), 'resumo');
    expect(Object.fromEntries(r.linhas.map(l => [l.id, l.valor]))).toMatchObject({ faturamento: k.bruto, lucro: k.lucro, despesas: k.despesas, comissoes: k.comissoes });
    expect(textoPuro(r.texto)).toBe('Em setembro, o lucro foi de R$ 117,00.');
    expect(r.texto.filter(t => t.tom === 'valor').map(t => t.t)).toEqual(['R$ 117,00']);
    // A comparação vem separada: a tela só mostra a quem pediu.
    expect(textoPuro(r.mudanca!)).toBe('R$ 92,00 a mais em relação a agosto.');
  });
  it('explica a diferença e aponta o que mais pesou na mesma direção', async () => {
    const r = relatorio(await responderPedido(banco().db, ctx(), { tipo: 'explicar_lucro', periodo: SET }), 'explicar_lucro');
    expect([r.lucroAnterior, r.lucroAtual]).toEqual([25, 117]);
    expect(textoPuro(r.texto)).toBe('Em setembro, o lucro subiu R$ 92,00 em relação a agosto. O que mais pesou: serviços e extras (ajudou R$ 350,00).');
  });
  it('mês importado não é comparado pela metade', async () => {
    const c = ctx(DONA, '2026-10-01');
    const r = relatorio(await responderPedido(banco(fechamento('2026-09-01')).db, c, { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' } }), 'resumo');
    expect(r.linhas.every(l => l.anterior === null)).toBe(true);
    expect(r.notas).toContain('Sem comparação: setembro tem fechamento importado, que só vale para o mês inteiro.');
    expect(await responderPedido(banco(fechamento('2026-09-01')).db, c, { tipo: 'explicar_lucro', periodo: { chave: 'mes' } }))
      .toEqual({ estado: 'vazio', texto: 'Sem comparação: setembro tem fechamento importado, que só vale para o mês inteiro.' });
  });
  it('sem registros no período anterior, não inventa comparação', async () => {
    const r = relatorio(await responderPedido(banco({ taxas_reserva: [] }).db, ctx(), { tipo: 'resumo', indicador: 'lucro', periodo: SET }), 'resumo');
    expect(textoPuro(r.texto)).toMatch(/^Em setembro, o lucro foi de R\$ [\d,]+\.$/);
    expect(r.notas).toContain('Sem comparação: não há registros no período anterior.');
  });
  it('período sem movimento não vira zeros', async () => {
    expect(await responderPedido(fakeDb().db, ctx(), { tipo: 'resumo', indicador: 'geral', periodo: SET })).toEqual({ estado: 'vazio', texto: 'Não houve movimento neste período.' });
  });
  it('falha no banco é lançada, nunca vira zero', async () => {
    await expect(responderPedido(banco({}, { erroTabelas: { despesas: 'caiu' } }).db, ctx(), { tipo: 'resumo', indicador: 'geral', periodo: SET })).rejects.toThrow('caiu');
  });
});

describe('resumo de uma pessoa', () => {
  const ag = (id: string, profissional_id: string, valor: number, mais: object = {}) => ({
    id, valor, status: 'concluido', data_hora_inicio: '2026-09-10T15:00:00Z', pacote_cliente_id: null, cliente_id: 'c1', profissional_id, servico_id: 's1', ...mais,
  });
  const com = (id: string, profissional_id: string, valor_comissao: number, created_at = '2026-09-10T15:00:00Z') => ({ id, profissional_id, valor_comissao, status: 'pendente', created_at });
  const dados = {
    agendamentos: [
      ag('1', 'p1', 900), ag('2', 'p2', 100), ag('3', 'p2', 50, { desconto_rateado: 10 }), ag('4', 'p2', 80, { status: 'faltou' }),
      ag('5', 'p2', 70, { status: 'cancelado' }), ag('6', 'p2', 30, { data_hora_inicio: '2026-08-10T15:00:00Z' }),
    ],
    comanda_itens: [
      { id: 'x', valor_unit: 20, quantidade: 1, profissional_id: 'p2', servico_id: 's1', comanda: { fechada_at: '2026-09-10T15:00:00Z', clientes_id: null } },
      { id: 'y', valor_unit: 500, quantidade: 1, profissional_id: 'p1', servico_id: 's1', comanda: { fechada_at: '2026-09-10T15:00:00Z', clientes_id: null } },
    ],
    comissoes: [com('k1', 'p1', 400), com('k2', 'p2', 60), com('k3', 'p2', 12, '2026-08-10T15:00:00Z')],
  };
  const pedido = (x: object = {}): Pedido => ({ tipo: 'resumo', indicador: 'faturamento', periodo: SET, pessoa: 'Bia', ...x });

  it('traz só os números dela, nunca os do estúdio', async () => {
    const { db, chamadas } = banco(dados);
    const r = relatorio(await responderPedido(db, ctx(), pedido()), 'resumo');
    expect(Object.fromEntries(r.linhas.map(l => [l.id, [l.valor, l.anterior]]))).toEqual({
      faturamento: [160, 30], comissoes: [60, 12], ticket_medio: [80, 30], atendimentos: [2, 1], faltas: [1, 0], cancelados: [1, 0],
    });
    expect(r.titulo).toBe('Resumo de Bia Reis em setembro');
    expect(textoPuro(r.texto)).toBe('Em setembro, Bia Reis faturou R$ 160,00.');
    for (const t of ['agendamentos', 'comissoes']) expect(opsDe(chamadas, t)[0]).toContainEqual(['eq', ['profissional_id', 'p2']]);
  });
  it('o faturamento é o mesmo da comparação por profissional', async () => {
    const so = { ...dados, agendamentos: dados.agendamentos.filter(a => a.status === 'concluido' && a.id !== '6') };
    const c = relatorio(await responderPedido(banco(so).db, ctx(), { tipo: 'comparar', agrupar: 'profissional', periodo: SET }), 'comparar');
    const r = relatorio(await responderPedido(banco(so).db, ctx(), pedido()), 'resumo');
    expect(r.linhas[0].valor).toBe(c.comparacao.itens.find(i => i.chave === 'p2')!.valor);
  });
  it('cada indicador tem a sua frase', async () => {
    const f = async (indicador: string) => textoPuro(relatorio(await responderPedido(banco(dados).db, ctx(), pedido({ indicador })), 'resumo').texto);
    expect(await f('comissoes')).toBe('Em setembro, a comissão de Bia Reis foi de R$ 60,00.');
    expect(await f('ticket_medio')).toBe('Em setembro, o ticket médio de Bia Reis foi de R$ 80,00.');
    expect(await f('atendimentos')).toBe('Em setembro, Bia Reis fez 2 atendimentos.');
    expect(await f('faltas')).toBe('Em setembro, Bia Reis teve 1 falta e 1 cancelamento.');
  });
  it('lucro com nome avisa que o lucro é do estúdio inteiro', async () => {
    const r = relatorio(await responderPedido(banco(dados).db, ctx(), pedido({ indicador: 'lucro' })), 'resumo');
    expect(r.notas).toContain('Lucro, despesas e taxas são do estúdio inteiro, não de cada pessoa.');
    expect(r.linhas.map(l => l.id)).not.toContain('lucro');
  });
  it('sem movimento dela não mostra o estúdio nem zeros', async () => {
    expect(await responderPedido(banco({ ...dados, agendamentos: [ag('1', 'p1', 900)], comanda_itens: [], comissoes: [] }).db, ctx(), pedido()))
      .toEqual({ estado: 'vazio', texto: 'Bia Reis não teve movimento neste período.' });
  });
  it('mês importado: avisa e não compara', async () => {
    const r = relatorio(await responderPedido(banco({ ...dados, ...fechamento('2026-08-01') }).db, ctx(), pedido()), 'resumo');
    expect(r.linhas.every(l => l.anterior === null)).toBe(true);
    expect(r.mudanca).toBeNull();
    expect(r.notas[0]).toMatch(/^Sem comparação: agosto/);
  });
  it('profissional: vê os próprios, na segunda pessoa; das outras, nada', async () => {
    const c = ctx({ ...PROF, chaves: [...PROF.chaves, 'financeiro.ver', 'comissoes.ver_todas', 'agenda.ver_equipe'] }, '2026-10-05', 'p2');
    for (const quem of ['Bia', 'eu']) {
      const r = relatorio(await responderPedido(banco(dados).db, c, pedido({ pessoa: quem })), 'resumo');
      expect(textoPuro(r.texto)).toBe('Em setembro, você faturou R$ 160,00.');
      expect(r.titulo).toBe('Seus números em setembro');
    }
    const outra = await responderPedido(banco(dados).db, c, pedido({ pessoa: 'Ana Souza' }));
    expect(outra.estado).toBe('sem_acesso');
    expect(JSON.stringify(outra)).not.toContain('Ana');
    expect((await responderPedido(banco(dados).db, c, pedido({ pessoa: 'Bia' }), 'p1')).estado).toBe('sem_acesso');
  });

  const chavesGestora = ['assistente.usar', 'financeiro.ver', 'agenda.ver_equipe', 'comissoes.ver_todas'] as const;
  const gestora = (id = 'g', extra = false) => ctx({ isOwner: false, papel: 'gestor', chaves: [...chavesGestora, ...(extra ? ['assistente.faturamento_equipe' as const] : [])] }, '2026-10-05', id);
  it('gestora: nenhuma resposta de quantidade traz dinheiro', async () => {
    const pedidos: Pedido[] = [
      { tipo: 'resumo', indicador: 'geral', periodo: SET }, { tipo: 'resumo', indicador: 'faltas', periodo: SET }, { tipo: 'resumo', indicador: 'geral', periodo: SET, pessoa: 'Bia' },
      ...(['profissional', 'servico', 'cliente', 'dia_semana'] as const).map((agrupar): Pedido => ({ tipo: 'comparar', agrupar, periodo: SET })),
    ];
    for (const p of pedidos) {
      const r = await responderPedido(banco(dados).db, gestora(), p);
      if (r.estado !== 'pronto') { expect(r.estado, JSON.stringify(p)).toBe('vazio'); continue; }
      const { relatorio: x } = r;
      expect(JSON.stringify(x), JSON.stringify(p)).not.toMatch(/R\$|"moeda"/);
      if (x.tipo === 'comparar') { expect(x.emQuantidade).toBe(true); for (const l of x.comparacao.itens) expect([l.valor, l.media]).toEqual([l.quantidade, null]); }
    }
  });
  it('gestora: a agenda do estúdio só consulta horários', async () => {
    const { db, chamadas } = banco(dados);
    await responderPedido(db, gestora(), { tipo: 'resumo', indicador: 'geral', periodo: SET });
    expect([...new Set(chamadas.map(x => x.tabela))]).toEqual(['agendamentos']);
    expect(JSON.stringify(opsDe(chamadas, 'agendamentos')[0])).not.toContain('valor');
  });
  it('gestora: vê os próprios valores, não os das outras', async () => {
    const dela = relatorio(await responderPedido(banco(dados).db, gestora('p2'), pedido({ indicador: 'comissoes' })), 'resumo');
    expect(textoPuro(dela.texto)).toBe('Em setembro, a sua comissão foi de R$ 60,00.');
    for (const indicador of ['faturamento', 'comissoes', 'ticket_medio']) expect((await responderPedido(banco(dados).db, gestora(), pedido({ indicador }))).estado).toBe('sem_acesso');
    expect(relatorio(await responderPedido(banco(dados).db, gestora('p2'), { tipo: 'comparar', agrupar: 'servico', periodo: SET, pessoa: 'Bia' }), 'comparar').emQuantidade).toBeFalsy();
  });
  it('gestora com a permissão extra: faturamento sim; lucro, despesas e comissão das outras, não', async () => {
    const estudio = relatorio(await responderPedido(banco(dados).db, gestora('g', true), { tipo: 'resumo', indicador: 'geral', periodo: SET }), 'resumo');
    expect(estudio.linhas.map(l => l.id)).toEqual(['faturamento', 'ticket_medio', 'atendimentos', 'faltas', 'cancelados']);
    expect(textoPuro(estudio.texto)).toMatch(/^Em setembro, o estúdio faturou R\$/);
    expect(JSON.stringify(estudio)).not.toMatch(/lucro|despesa|comiss/i);
    const { db, chamadas } = banco(dados);
    const bia = relatorio(await responderPedido(db, gestora('g', true), pedido()), 'resumo');
    expect(textoPuro(bia.texto)).toBe('Em setembro, Bia Reis faturou R$ 160,00.');
    expect(bia.linhas.map(l => l.id)).not.toContain('comissoes');
    expect(chamadas.map(x => x.tabela)).not.toContain('comissoes');
  });
  it('sem nome, o título diz que é do estúdio', async () => {
    expect(relatorio(await responderPedido(banco().db, ctx(), { tipo: 'resumo', indicador: 'geral', periodo: SET }), 'resumo').titulo).toBe('Resumo do estúdio em setembro');
  });
});

type Banco = ReturnType<typeof banco>['db'];
/** O mesmo caminho da tela: carrega as listas e confere o pedido da IA. */
const entender = async (db: Banco, x: ContextoAssistente, pergunta: string, p: Pedido | null, antes: Pedido | null) => ({ conferencia: conferir(pergunta, p, antes, await carregarCatalogo(db, x)) });

describe('entender: confere a pergunta com a equipe e os serviços', () => {
  const time = [
    { user_id: 'p1', ativo: true, user: { nome: 'Ana Paula Reis' } }, { user_id: 'p2', ativo: true, user: { nome: 'Thalia Prado' } },
  ];
  const estudio: Pedido = { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' } };
  const db = () => banco({ empresa_membros: time, servicos: [{ id: 's1', nome: 'Lash Lifting' }] }).db;
  const c = async (pergunta: string, p: Pedido | null = estudio, antes: Pedido | null = null, x = ctx()) =>
    (await entender(db(), x, pergunta, p, antes)).conferencia;
  it.each(['qual o bruto da thalia?', 'quero saber o da Thalia', 'e a THÁLIA', 'quanto a talia fez'])('nome que a IA esqueceu: %s', async q => {
    expect(await c(q)).toEqual({ ok: true, pedido: { ...estudio, pessoa: 'Thalia' } });
  });
  it('duas com o mesmo primeiro nome: não escolhe uma por conta própria', async () => {
    const duas = banco({ servicos: [] }).db;
    const r = await entender(duas, ctx(), 'quanto a Ana faturou', { ...estudio, pessoa: 'Ana Lima' }, null);
    expect(r.conferencia).toMatchObject({ ok: true, pedido: { pessoa: 'Ana' } });
    expect(await responderPedido(duas, ctx(), { ...estudio, pessoa: 'Ana' })).toMatchObject({ estado: 'escolher_pessoa' });
  });
  it('sem o Financeiro: "quanto fiz" é da própria pessoa, e a dúvida não mostra quem é da equipe', async () => {
    const eu = ctx(PROF, '2026-10-05', 'p2');
    expect(await c('quanto eu faturei', estudio, null, eu)).toEqual({ ok: true, pedido: { ...estudio, pessoa: 'Thalia Prado' } });
    for (const quem of [eu, ctx(PROF, '2026-10-05', 'sem-nome')]) {
      for (const q of ['quanto ela faturou', 'quanto a anna fez', 'quanto o Rodrigo fez']) {
        expect(JSON.stringify(await c(q, estudio, null, quem)), q).not.toMatch(/Ana|Clara/);
      }
    }
  });
  it('profissional: sem dizer de quem, é dela; pedindo o estúdio ou um nome que não conhece, não supõe', async () => {
    const eu = ctx(PROF, '2026-10-05', 'p2');
    expect(await c('faturamento do mês', estudio, null, eu)).toEqual({ ok: true, pedido: { ...estudio, pessoa: 'Thalia Prado' } });
    for (const q of ['quanto o estúdio faturou', 'quanto Júlia faturou']) {
      const r = await c(q, estudio, null, eu);
      expect(r.ok && 'pessoa' in r.pedido && r.pedido.pessoa, q).toBeFalsy();
    }
  });
  it('profissional: nome que não é o dela não fala de equipe', async () => {
    const r = await c('quanto a Júlia faturou', estudio, null, ctx(PROF, '2026-10-05', 'p2'));
    expect(r).toMatchObject({ ok: false, texto: expect.stringMatching(/^Não encontrei “.+”\. Confira o nome/) });
  });
  it('gestora: "eu" é ela; sem dizer de quem, é o estúdio', async () => {
    const g = ctx({ isOwner: false, papel: 'gestor', chaves: ['assistente.usar', 'agenda.ver_equipe'] }, '2026-10-05', 'p2');
    expect(await c('quanto eu faturei', estudio, null, g)).toEqual({ ok: true, pedido: { ...estudio, pessoa: 'Thalia Prado' } });
    expect(await c('faturamento do mês', estudio, null, g)).toEqual({ ok: true, pedido: estudio });
  });
  it('se a equipe não carregar, lança o erro em vez de responder sem conferir', async () => {
    await expect(entender(banco({}, { erroEm: 'empresa_membros' }).db, ctx(), 'a Thalia', estudio, null)).rejects.toThrow();
  });
});

describe('um serviço ou uma forma de pagamento só', () => {
  const d = fixtureSetembro();
  const feitos = d.agendamentos.filter(a => a.status === 'concluido' && a.servico?.nome);
  const nome = feitos[0].servico!.nome;
  it('o serviço filtrado tem o mesmo valor da linha dele no ranking', async () => {
    const tudo = relatorio(await responderPedido(banco().db, ctx(), { tipo: 'comparar', agrupar: 'servico', periodo: SET }), 'comparar');
    const so = relatorio(await responderPedido(banco().db, ctx(), { tipo: 'comparar', agrupar: 'servico', periodo: SET, servico: nome }), 'comparar');
    const linha = tudo.comparacao.itens.find(i => i.nome === nome)!;
    expect(so.comparacao.itens).toHaveLength(1);
    expect(so.comparacao.total).toBe(linha.valor);
    expect(so.comparacao.total).toBeLessThan(tudo.comparacao.total);
    expect(so.titulo).toContain(nome);
    expect(textoPuro(so.texto)).toContain(`${nome} somou`);
  });
  it('cartão = crédito + débito; Pix sozinho bate com a linha dele', async () => {
    const p = (metodo?: 'cartao' | 'pix') => responderPedido(banco().db, ctx(), { tipo: 'comparar', agrupar: 'pagamento', periodo: SET, ...(metodo ? { metodo } : {}) });
    const itens = relatorio(await p(), 'comparar').comparacao.itens;
    const valor = (n: string) => itens.find(i => i.nome === n)!.valor;
    expect(relatorio(await p('cartao'), 'comparar').comparacao.total).toBe(valor('Crédito') + valor('Débito'));
    expect(relatorio(await p('pix'), 'comparar').comparacao.total).toBe(valor('Pix'));
  });
  it('sem movimento, diz de quê', async () => {
    expect(await responderPedido(banco().db, ctx(), { tipo: 'comparar', agrupar: 'servico', periodo: SET, servico: 'Botox' }))
      .toEqual({ estado: 'vazio', texto: 'Não houve atendimentos de Botox neste período.' });
    expect(await responderPedido(banco().db, ctx(), { tipo: 'comparar', agrupar: 'pagamento', periodo: SET, metodo: 'dinheiro' }))
      .toEqual({ estado: 'vazio', texto: 'Não houve pagamentos em dinheiro neste período.' });
  });
  it('taxas de cartão: o mesmo valor do Financeiro', async () => {
    const k = calcularKpisFinanceiros(d, limitesMes('2026-09'));
    const r = relatorio(await responderPedido(banco().db, ctx(), { tipo: 'resumo', indicador: 'taxas', periodo: SET }), 'resumo');
    expect(r.linhas.find(l => l.id === 'taxas')?.valor).toBe(k.taxasCartao);
    expect(textoPuro(r.texto)).toContain('as taxas de cartão somaram');
  });
});

describe('comparar', () => {
  const pedido = (x: Partial<Extract<Pedido, { tipo: 'comparar' }>> = {}): Pedido => ({ tipo: 'comparar', agrupar: 'servico', periodo: SET, ...x });
  const concluidos = { agendamentos: fixtureSetembro().agendamentos.filter(a => a.status === 'concluido' && a.id !== 'a6') };
  it('por serviço, com a nota do pacote', async () => {
    const r = relatorio(await responderPedido(banco(concluidos).db, ctx(), pedido()), 'comparar');
    expect(r.comparacao.total).toBe(350);
    expect(textoPuro(r.texto)).toBe('Limpeza de pele lidera com R$ 200,00, 57% do total. Em seguida vem Drenagem, com R$ 150,00.');
    expect(r.notas).toContain('1 sessão de pacote conta na quantidade, não no valor.');
  });
  it('profissional: o banco só é consultado pelos atendimentos dela', async () => {
    const { db, chamadas } = banco(concluidos);
    const r = relatorio(await responderPedido(db, ctx(PROF, '2026-10-05', 'p1'), pedido()), 'comparar');
    expect(r.proprio).toBe(true);
    expect(opsDe(chamadas, 'agendamentos')[0]).toContainEqual(['eq', ['profissional_id', 'p1']]);
    expect(chamadas.map(c => c.tabela)).not.toContain('despesas');
  });
  it('extras de outra profissional não entram nos próprios', async () => {
    const item = (id: string, profissional_id: string) => ({ id, valor_unit: 10, quantidade: 1, profissional_id, servico_id: 's1', comanda: { fechada_at: '2026-09-10T15:00:00Z', clientes_id: null } });
    const { extras } = await carregarAtendimentos(banco({ comanda_itens: [item('x', 'p1'), item('y', 'p2')] }).db, 'emp', limitesMes('2026-09'), 'p1');
    expect(extras.map(e => e.id)).toEqual(['x']);
  });
  it('profissional pode dizer o próprio nome, mas não o de outra', async () => {
    const c = ctx(PROF, '2026-10-05', 'p2');
    expect((await responderPedido(banco(concluidos).db, c, pedido({ pessoa: 'Bia' }))).estado).toBe('pronto');
    for (const pessoa of ['Ana', 'Ana Souza', 'Ninguém']) expect((await responderPedido(banco(concluidos).db, c, pedido({ pessoa }))).estado).toBe('sem_acesso');
    expect((await responderPedido(banco(concluidos).db, c, pedido({ pessoa: 'Bia' }), 'p1')).estado).toBe('sem_acesso');
  });
  it('nome repetido pergunta; a escolha responde sem a IA', async () => {
    const r = await responderPedido(banco(concluidos).db, ctx(), pedido({ pessoa: 'Ana' }));
    expect(r).toMatchObject({ estado: 'escolher_pessoa', opcoes: [{ id: 'p1' }, { id: 'p3', ativo: false }] });
    const { db, chamadas } = banco(concluidos);
    expect((await responderPedido(db, ctx(), pedido({ pessoa: 'Ana' }), 'p1')).estado).toBe('pronto');
    expect(opsDe(chamadas, 'agendamentos')[0]).toContainEqual(['eq', ['profissional_id', 'p1']]);
  });
  it('nome desconhecido oferece a equipe ativa', async () => {
    expect(await responderPedido(banco().db, ctx(), pedido({ pessoa: 'Joana' }))).toMatchObject({ estado: 'escolher_pessoa', opcoes: [{ id: 'p1' }, { id: 'p2' }] });
  });
  it('pagamento é da comanda: com nome, oferece os serviços dela', async () => {
    expect(await responderPedido(banco().db, ctx(), pedido({ agrupar: 'pagamento', pessoa: 'Bia' }))).toMatchObject({ estado: 'nao_sei', sugestoes: [{ pedido: { agrupar: 'servico', pessoa: 'Bia' } }] });
  });
  it('avisa quando o Financeiro usa fechamento importado', async () => {
    const r = relatorio(await responderPedido(banco({ ...concluidos, ...fechamento('2026-09-01') }).db, ctx(), pedido()), 'comparar');
    expect(r.notas[0]).toMatch(/^Setembro tem fechamento importado/);
  });
});

describe('simular comissão', () => {
  const linha = { id: 'k', profissional_id: 'p2', agendamento_id: 'a', valor_servico: '200.00', percentual: '40', valor_comissao: '80.00', status: 'pendente', created_at: '2026-09-10T13:30:00Z' };
  const pedido: Pedido = { tipo: 'simular_comissao', pessoa: 'Bia', percentual: 45, periodo: SET };
  it('calcula, e a tela refaz com outra porcentagem sem consultar', async () => {
    const r = relatorio(await responderPedido(banco({ comissoes: [linha] }).db, ctx(), pedido), 'simular_comissao');
    expect(textoPuro(r.texto)).toBe('Com 45%, a comissão de Bia Reis em setembro subiria R$ 10,00, e o lucro cairia o mesmo valor.');
    expect(textoPuro(refazerSimulacao(r.pessoa, r.base, 37.5).texto)).toContain('Com 37,5%, a comissão de Bia Reis em setembro cairia R$ 5,00');
  });
  it('mês importado não é simulado', async () => {
    expect(await responderPedido(banco({ comissoes: [linha], ...fechamento('2026-09-01') }).db, ctx(), pedido))
      .toEqual({ estado: 'vazio', texto: 'Setembro ficou fora da simulação: a comissão desse período veio do fechamento importado.' });
  });
});

describe('margem e clientes ausentes', () => {
  it('margem com os avisos', async () => {
    const { db, chamadas } = banco({
      servicos: [{ id: 's1', nome: 'Limpeza', preco: 100, custo: 0, duracao_minutos: 60, insumos: [] }, { id: 's2', nome: 'Peeling', preco: 90, custo: 5, duracao_minutos: 60, insumos: [] }],
      comissoes: [{ id: 'k', valor_servico: 100, valor_comissao: 40, ajuste_descricao: null, agendamento: { servico_id: 's1' }, item: null }],
    });
    const r = relatorio(await responderPedido(db, ctx(), { tipo: 'margem_servicos' }), 'margem_servicos');
    // 90 dias contando hoje (05/10): de 08/07 a 05/10.
    expect(opsDe(chamadas, 'comissoes')[0]).toContainEqual(['gte', ['created_at', '2026-07-08T03:00:00.000Z']]);
    expect(textoPuro(r.texto)).toBe('Limpeza é o que menos rende: sobram R$ 60,00, ou R$ 60,00 por hora de cadeira.');
    expect(r.notas).toHaveLength(2);
  });
  it('ausentes: mais de 45 dias e sem horário marcado; a lista vem inteira', async () => {
    const visitas = Array.from({ length: 8 }, (_, i) => ({ cliente_id: `c${i}`, data_hora_inicio: '2026-08-01T13:00:00Z', cliente: { nome: `C${i}`, ativo: true } }));
    const base = banco();
    let n = 0;
    // As consultas são na mesma tabela: a primeira traz as visitas; a segunda, quem já tem horário.
    const a = fakeDb({ linhas: { agendamentos: visitas } }).db;
    // A terceira, só da profissional, traz quem ela já atendeu: a C7 é de outra.
    const atendidas = fakeDb({ linhas: { agendamentos: visitas.slice(0, 7) } });
    const marcados = fakeDb({ linhas: { agendamentos: [{ cliente_id: 'c0' }] } });
    const db = { ...base.db, from: (t: string) => ([a, marcados.db, atendidas.db][n++]).from(t) };
    const r = relatorio(await responderPedido(db, ctx(PROF), { tipo: 'clientes_ausentes' }), 'clientes_ausentes');
    const [ops] = opsDe(marcados.chamadas, 'agendamentos');
    expect(ops).toContainEqual(['not', ['status', 'in', '("cancelado","faltou")']]);
    expect(ops).toContainEqual(['gte', ['data_hora_inicio', '2026-10-05T03:00:00.000Z']]);
    expect(r.clientes.map(c => c.nome)).toEqual(['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
    expect(textoPuro(r.texto)).toBe('6 clientes estão há mais de 45 dias sem visita e sem horário marcado.');
    expect(r.notas).toHaveLength(1);
    expect(opsDe(atendidas.chamadas, 'agendamentos')[0]).toContainEqual(['eq', ['profissional_id', 'dona']]);
  });
});

describe('sem acesso, fora do assunto e ajuda', () => {
  it('só sugere o que a pessoa pode ver', () => {
    expect(sugestoesPara(PROF).map(s => s.texto)).toEqual(['Quanto eu faturei neste mês?', 'Qual é a minha comissão neste mês?', 'Quanto eu faturei por serviço?', 'Meus atendimentos por dia da semana', 'Quais das minhas clientes posso chamar de volta?']);
    expect(sugestoesPara(DONA)).toHaveLength(5);
    const g = (...mais: PermissoesUsuario['chaves'][number][]) => sugestoesPara({ isOwner: false, papel: 'gestor', chaves: ['assistente.usar', 'financeiro.ver', 'agenda.ver_equipe', ...mais] }).map(x => x.texto);
    expect(g().join()).not.toMatch(/fatur|lucro|rende/);
    expect(g('assistente.faturamento_equipe')).toEqual(expect.arrayContaining(['Quanto o estúdio faturou neste mês?', 'Quem faturou mais neste mês?']));
    expect(g()).toContain('Quem atendeu mais neste mês?');
  });
  it('opções de uma dúvida: tira o que não pode ver e diz "Atendimentos" quando não há valores', () => {
    const u: PermissoesUsuario = { isOwner: false, papel: 'gestor', chaves: ['assistente.usar', 'agenda.ver_equipe'] };
    expect(opcoesPara(u, [
      { texto: 'Lucro · estúdio todo', pedido: { tipo: 'resumo', indicador: 'lucro', periodo: SET } },
      { texto: 'Faturamento por serviço', pedido: { tipo: 'comparar', agrupar: 'servico', periodo: SET } },
    ]).map(o => o.texto)).toEqual(['Atendimentos por serviço']);
  });
  it('negado não consulta nada', async () => {
    const { db, chamadas } = banco();
    expect(await responderPedido(db, ctx(PROF), { tipo: 'resumo', indicador: 'lucro', periodo: SET })).toMatchObject({ estado: 'sem_acesso', sugestoes: [{}, {}, {}, {}, {}] });
    expect(chamadas).toEqual([]);
  });
  it('fora do assunto mostra o que dá para perguntar', async () => {
    expect(await responderPedido(banco().db, ctx(), { tipo: 'fora' })).toMatchObject({ estado: 'nao_sei', sugestoes: expect.arrayContaining([expect.objectContaining({ texto: 'Por que o lucro mudou?' })]) });
  });
  it('ajuda avisa quando a ação não está liberada', async () => {
    expect(await responderPedido(banco().db, ctx(PROF), { tipo: 'ajuda', tema: 'pagar_comissao' })).toMatchObject({ estado: 'ajuda', notas: [expect.stringContaining('não inclui')] });
    expect(await responderPedido(banco().db, ctx(), { tipo: 'ajuda', tema: 'pagar_comissao' })).toMatchObject({ estado: 'ajuda', notas: [] });
  });
  it('todo botão citado na ajuda existe nas telas', () => {
    const ler = (pasta: string): string => readdirSync(pasta, { withFileTypes: true })
      .map(e => (e.isDirectory() ? ler(join(pasta, e.name)) : /\.tsx?$/.test(e.name) ? readFileSync(join(pasta, e.name), 'utf8') : '')).join('\n');
    const fontes = ler('app/(app)') + ler('components') + readFileSync('../shared/dominio.ts', 'utf8');
    const citados = Object.values(AJUDA).flatMap(a => [...a.passos, a.nota ?? ''].flatMap(t => [...t.matchAll(/“([^”]+)”/g)].map(m => m[1])));
    expect(citados.length).toBeGreaterThan(8);
    expect(citados.filter(c => !new RegExp(`(^|[>'"\\s])${c}\\s*(['"<\\n]|$)`, 'm').test(fontes))).toEqual([]);
  });
});
