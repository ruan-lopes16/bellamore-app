import { describe, expect, it } from 'vitest';
import {
  acharPessoas, compararAtendimentos, compararPagamentos, diferencaDoLucro, margemPorServico, simularComissao,
  type ComissaoServicoRow, type ServicoMargemRow,
} from '@shared/assistente/calculos';
import { calcularKpisFinanceiros, recortarDados, type ServicoExtraFinRow } from '@shared/kpis-financeiros';
import { limitesMes } from '@shared/periodos';
import { fixtureSetembro } from './fixtures/kpis-setembro-2026';

const SET = limitesMes('2026-09');
const extra = (id: string, valor: number, x: Partial<ServicoExtraFinRow> = {}): ServicoExtraFinRow => ({
  id, valor_unit: valor, quantidade: 1, profissional_id: 'p1', servico_id: 's1', cliente_id: 'c1', fechada_at: '2026-09-10T15:00:00Z', ...x,
});
const comExtras = () => ({ ...fixtureSetembro(), servicosExtras: [
  extra('e1', 40), extra('e2', 25.55, { profissional_id: null, servico_id: null, cliente_id: null }),
] });

describe('comparar', () => {
  it.each(['profissional', 'servico', 'cliente', 'dia_semana'] as const)('por %s: o total é o do Financeiro', por => {
    const d = recortarDados(comExtras(), SET);
    const k = calcularKpisFinanceiros(comExtras(), SET);
    const c = compararAtendimentos(d.agendamentos, d.servicosExtras, por);
    expect(c.total).toBe(k.receitaServicos + k.receitaServicosExtras);
    expect(c.itens.reduce((s, i) => s + i.participacao, 0)).toBeCloseTo(100, 6);
    expect(c.itens.reduce((s, i) => s + i.quantidade, 0)).toBe(k.atendimentos);
  });
  it('sessão de pacote conta na quantidade e não derruba a média', () => {
    const d = recortarDados(comExtras(), SET);
    const [ana] = compararAtendimentos(d.agendamentos, d.servicosExtras, 'profissional').itens;
    expect(ana).toMatchObject({ nome: 'Ana', valor: 240, quantidade: 2, media: 240 });
  });
  it('extra sem profissional aparece por último, para o total fechar', () => {
    const d = recortarDados(comExtras(), SET);
    const itens = compararAtendimentos(d.agendamentos, d.servicosExtras, 'profissional').itens;
    expect(itens[itens.length - 1]).toMatchObject({ nome: 'Sem profissional', valor: 25.55, media: null });
  });
  it('dia da semana segue Brasília: 23h30 de quarta não vira quinta', () => {
    const d = recortarDados(fixtureSetembro(), SET);
    expect(compararAtendimentos(d.agendamentos, [], 'dia_semana').itens.map(i => [i.nome, i.valor]))
      .toEqual([['Quinta-feira', 200], ['Quarta-feira', 150], ['Sábado', 0]]);
  });
  it('formas de pagamento com o nome das telas', () => {
    const c = compararPagamentos(recortarDados(fixtureSetembro(), SET).pagamentos);
    expect(c.total).toBe(440);
    expect(c.itens.map(i => i.nome)).toEqual(['Crédito', 'Pix', 'Débito']);
  });
});

describe('por que o lucro mudou', () => {
  const k = (mes: string, fechamentos: { mes: string; receita_bruta: number; comissao_paga: number }[] = []) =>
    calcularKpisFinanceiros({ ...comExtras(), fechamentos }, limitesMes(mes));
  const soma = (r: ReturnType<typeof diferencaDoLucro>) => Math.round(r.partes.reduce((s, p) => s + p.valor, 0) * 100) / 100;

  it('as partes somam a diferença do lucro', () => {
    const r = diferencaDoLucro(k('2026-09'), k('2026-08'));
    expect(r.diferenca).toBe(k('2026-09').lucro - k('2026-08').lucro);
    expect(soma(r)).toBe(r.diferenca);
    expect(r.partes.map(p => p.rotulo)).toContain('Despesas pagas');
  });
  it('mês importado junta o faturamento numa linha só, e a soma continua fechando', () => {
    const f = [{ mes: '2026-09-01', receita_bruta: 9000.1, comissao_paga: 3000 }];
    const r = diferencaDoLucro(k('2026-09', f), k('2026-08', f));
    expect(r.partes[0].rotulo).toBe('Faturamento');
    expect(r.partes.some(p => p.rotulo === 'Vendas')).toBe(false);
    expect(soma(r)).toBe(r.diferenca);
  });
});

describe('simular comissão', () => {
  const s = (valorServico: number, percentual = 40) => ({ valorServico, percentual, valorComissao: Math.round(valorServico * percentual) / 100, ajuste: false });
  it('muda comissão e lucro pelo mesmo valor', () => {
    expect(simularComissao([s(200), s(100)], 45, 1000)).toEqual({
      percentual: 45, percentualAtual: 40, servicos: 2, comissaoAtual: 120, comissaoNova: 135, diferenca: 15, lucroAtual: 1000, lucroNovo: 985,
    });
  });
  it('a porcentagem de hoje não muda nada, e porcentagens misturadas ficam sem rótulo', () => {
    expect(simularComissao([s(199.9), s(33.33)], 40, 0).diferenca).toBe(0);
    expect(simularComissao([s(200, 40), s(100, 35)], 45, 0).percentualAtual).toBeNull();
  });
  it('ajuste de comanda reaberta fica igual', () => {
    const r = simularComissao([s(200), { valorServico: -50, percentual: 40, valorComissao: -20, ajuste: true }], 50, 100);
    expect(r).toMatchObject({ comissaoAtual: 60, comissaoNova: 80, servicos: 1 });
  });
  it('arredonda cada serviço como a coluna do banco (meio centavo para cima)', () => {
    for (let centavos = 1; centavos < 4000; centavos += 7) {
      for (const pct of [35, 37.5, 12.35, 50]) {
        const banco = Number((BigInt(centavos) * BigInt(Math.round(pct * 100)) + BigInt(5000)) / BigInt(10000)) / 100;
        expect(simularComissao([s(centavos / 100)], pct, 0).comissaoNova).toBe(banco);
      }
    }
  });
});

describe('margem por hora', () => {
  const servico = (id: string, x: Partial<ServicoMargemRow> = {}): ServicoMargemRow => ({ id, nome: id, preco: 100, custo: 0, duracao_minutos: 60, insumos: [], ...x });
  const com = (servico_id: string, valor: number, comissao: number, x: Partial<ComissaoServicoRow> = {}): ComissaoServicoRow =>
    ({ id: servico_id, valor_servico: valor, valor_comissao: comissao, ajuste_descricao: null, agendamento: { servico_id }, item: null, ...x });
  it('preço menos material e comissão média, por hora; o pior primeiro', () => {
    const r = margemPorServico(
      [servico('A', { duracao_minutos: 30, custo: 10 }), servico('B', { preco: '80.00', insumos: [{ quantidade: 2, produto: { preco_custo: 5 } }] })],
      [com('A', 100, 40), com('A', 100, 50), com('B', 80, 32)],
    );
    expect(r.itens.map(i => [i.nome, i.material, i.comissao, i.sobra, i.porHora])).toEqual([['B', 10, 32, 38, 38], ['A', 10, 45, 45, 90]]);
  });
  it('custo digitado e materiais não somam duas vezes', () => {
    const [i] = margemPorServico([servico('A', { custo: 12, insumos: [{ quantidade: 1, produto: { preco_custo: 9 } }] })], [com('A', 100, 0)]).itens;
    expect(i.material).toBe(12);
  });
  it('avisa material incompleto e separa quem não tem dados', () => {
    const r = margemPorServico(
      [servico('A', { insumos: [{ quantidade: 1, produto: { preco_custo: 0 } }] }), servico('B'), servico('C', { duracao_minutos: 0 }), servico('D')],
      [com('A', 100, 40), com('C', 100, 40), com('D', 100, 40, { ajuste_descricao: 'Ajuste' }), com('B', 100, 40, { agendamento: null, item: { servico_id: 'B' } })],
    );
    expect(r.itens.map(i => [i.nome, i.semMaterial])).toEqual([['A', true], ['B', true]]);
    expect(r.semDados).toEqual(['C', 'D']);
  });
});

describe('achar a pessoa pelo nome', () => {
  const equipe = ['Ana Souza', 'Ana Clara Lima', 'Mariana Reis', 'Beatriz Ávila', 'Lara'].map((nome, i) => ({ id: String(i), nome, ativo: true }));
  const nomes = (q: string) => acharPessoas(q, equipe).map(p => p.nome);
  it('acha sem acento, por parte do nome, e pergunta quando há mais de uma', () => {
    expect(nomes('beatriz avila')).toEqual(['Beatriz Ávila']);
    expect(nomes('ana')).toEqual(['Ana Souza', 'Ana Clara Lima']);
    expect(nomes('ana lima')).toEqual(['Ana Clara Lima']);
    expect(nomes('LARA')).toEqual(['Lara']);
    expect(nomes('Joana')).toEqual([]);
    expect(nomes('  ')).toEqual([]);
  });
});
