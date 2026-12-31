import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { refazerSimulacao, responderPedido, sugestoesPara, type ContextoAssistente, type Relatorio, type Resposta } from '@shared/assistente/relatorios';
import { carregarAtendimentos } from '@shared/assistente/consultas';
import { AJUDA } from '@shared/assistente/textos';
import { textoPuro } from '@shared/assistente/frase';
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
    expect(textoPuro(r.texto)).toBe('Em setembro, o lucro foi de R$ 117,00, R$ 92,00 a mais em relação a agosto.');
    expect(r.texto.filter(t => t.tom === 'valor').map(t => t.t)).toEqual(['R$ 117,00', 'R$ 92,00']);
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
    // As duas consultas são na mesma tabela: a primeira traz as visitas; a segunda, quem já tem horário.
    const a = fakeDb({ linhas: { agendamentos: visitas } }).db;
    const marcados = fakeDb({ linhas: { agendamentos: [{ cliente_id: 'c0' }] } });
    const db = { ...base.db, from: (t: string) => (n++ === 0 ? a : marcados.db).from(t) };
    const r = relatorio(await responderPedido(db, ctx(PROF), { tipo: 'clientes_ausentes' }), 'clientes_ausentes');
    const [ops] = opsDe(marcados.chamadas, 'agendamentos');
    expect(ops).toContainEqual(['not', ['status', 'in', '("cancelado","faltou")']]);
    expect(ops).toContainEqual(['gte', ['data_hora_inicio', '2026-10-05T03:00:00.000Z']]);
    expect(r.clientes.map(c => c.nome)).toEqual(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7']);
    expect(textoPuro(r.texto)).toBe('7 clientes estão há mais de 45 dias sem visita e sem horário marcado.');
    expect(r.notas).toHaveLength(1);
  });
});

describe('sem acesso, fora do assunto e ajuda', () => {
  it('só sugere o que a pessoa pode ver', () => {
    expect(sugestoesPara(PROF).map(s => s.texto)).toEqual(['Quanto eu faturei por serviço?', 'Meus atendimentos por dia da semana', 'Quem posso chamar de volta?']);
    expect(sugestoesPara(DONA)).toHaveLength(5);
  });
  it('negado não consulta nada', async () => {
    const { db, chamadas } = banco();
    expect(await responderPedido(db, ctx(PROF), { tipo: 'resumo', indicador: 'lucro', periodo: SET })).toMatchObject({ estado: 'sem_acesso', sugestoes: [{}, {}, {}] });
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
