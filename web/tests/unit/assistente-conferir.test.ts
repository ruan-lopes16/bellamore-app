import { describe, expect, it } from 'vitest';
import { conferir, lerSemIA, pedeComparacao, type Conferencia } from '@shared/assistente/conferir';
import { palavrasDoServico } from '@shared/assistente/calculos';
import type { Pedido } from '@shared/assistente/pedido';
import { CASOS, CATALOGO, chaveDoPedido, type Caso } from '../avaliacao/perguntas';

const rodar = (c: Caso, ia: Pedido | null): Conferencia => conferir(c.pergunta, ia, c.anterior ?? null, CATALOGO);
const generica: Pedido = { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' } };
/** Erros silenciosos: respondeu um número, mas não o que foi pedido. */
function silenciosos(casos: Caso[], ia: (c: Caso) => Pedido | null): string[] {
  return casos.flatMap(c => {
    const r = rodar(c, ia(c));
    if (!r.ok || r.pedido.tipo === 'fora') return [];
    if (c.esperado !== 'pergunta' && chaveDoPedido(r.pedido) === chaveDoPedido(c.esperado)) return [];
    return [`${c.pergunta} → ${chaveDoPedido(r.pedido)}`];
  });
}
const numericos = CASOS.filter(c => c.esperado === 'pergunta' || c.esperado.tipo === 'resumo' || c.esperado.tipo === 'comparar');

describe('nunca responde outra coisa em silêncio', () => {
  it('quando a IA acerta, a conferência não estraga nem pergunta à toa', () => {
    const certos = CASOS.filter(c => c.esperado !== 'pergunta');
    const mudou = certos.filter(c => { const r = rodar(c, c.esperado as Pedido); return !r.ok || chaveDoPedido(r.pedido) !== chaveDoPedido(c.esperado as Pedido); });
    expect(mudou.map(c => `${c.pergunta} → ${JSON.stringify(rodar(c, c.esperado as Pedido))}`)).toEqual([]);
  });
  it('IA que devolve sempre o faturamento geral do mês', () => {
    expect(silenciosos(numericos, () => generica)).toEqual([]);
  });
  it('IA que devolve sempre o resumo geral ou o ranking por profissional, sem o que foi citado', () => {
    const citam = numericos.filter(c => c.esperado === 'pergunta');
    expect(silenciosos(citam, () => ({ ...generica, indicador: 'geral' }) as Pedido)).toEqual([]);
    expect(silenciosos(citam, () => ({ tipo: 'comparar', agrupar: 'profissional', periodo: { chave: 'mes' } }))).toEqual([]);
    expect(silenciosos(citam, () => ({ tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' } }))).toEqual([]);
  });
  it.each(['pessoa', 'servico', 'metodo', 'periodo'] as const)('IA que acerta o resto, mas esquece: %s', campo => {
    const casos = CASOS.filter(c => c.esperado !== 'pergunta' && campo in c.esperado && c.esperado.tipo !== 'simular_comissao');
    expect(casos.length).toBeGreaterThan(5);
    expect(silenciosos(casos, c => {
      const p = { ...(c.esperado as Pedido) } as Record<string, unknown>;
      if (campo === 'periodo') p.periodo = { chave: 'mes' }; else delete p[campo];
      return p as Pedido;
    })).toEqual([]);
  });
  it('IA que não entende continua não respondendo', () => {
    expect(silenciosos(CASOS, () => null)).toEqual([]);
  });
  it('as opções oferecidas são pedidos completos, com texto', () => {
    for (const c of CASOS) {
      const r = rodar(c, generica);
      if (r.ok) continue;
      expect(r.texto, c.pergunta).toMatch(/\S/);
      for (const o of r.opcoes) expect(o.texto, c.pergunta).not.toMatch(/undefined|^$/);
      expect(new Set(r.opcoes.map(o => o.texto)).size, c.pergunta).toBe(r.opcoes.length);
    }
  });
});

/** Frases que passaram batido na primeira versão das travas. */
describe('frases da segunda rodada', () => {
  const r = (q: string, ia: Pedido | null = generica) => conferir(q, ia, null, CATALOGO);
  it.each([
    ['quanto a gente fez de dinheiro esse mês', { indicador: 'faturamento' }],
    ['quanto gastamos em novembro', { indicador: 'despesas' }],
    ['quanto a maquininha cobrou esse mês', { indicador: 'taxas' }],
    ['quanto devo pagar pra Lara', { indicador: 'comissoes', pessoa: 'Lara' }],
    ['quanto sobrou pra mim no mês passado', { indicador: 'lucro' }],
    ['porque o lucro caiu tanto', { tipo: 'explicar_lucro' }],
    ['o que mais vende aqui', { tipo: 'comparar', agrupar: 'servico' }],
    ['como estamos indo esse mês', { indicador: 'geral' }],
    ['faturamento de cílios', { agrupar: 'servico', servico: 'cílios' }],
    ['quanto fizemos desde 10 de dezembro', { periodo: { chave: 'custom', ini: '2026-12-10', fim: '2026-12-30' } }],
    ['faturamento desde outubro', { periodo: { chave: 'custom', ini: '2026-10-01', fim: '2026-12-30' } }],
    ['faturamento de jan a mar', { periodo: { chave: 'custom', ini: '2026-01-01', fim: '2026-03-31' } }],
    ['quanto gastei a mais que mês passado', { indicador: 'despesas', periodo: { chave: 'mes' } }],
    ['top 5 clientes', { tipo: 'comparar', agrupar: 'cliente' }],
    ['quem é minha melhor cliente', { tipo: 'comparar', agrupar: 'cliente' }],
    ['qual a minha melhor funcionária', { tipo: 'comparar', agrupar: 'profissional' }],
    ['qual cliente veio mais vezes', { tipo: 'comparar', agrupar: 'cliente' }],
    ['e aí, tudo bem?', { tipo: 'fora' }],
    ['quanto rendeu a semana de 14 a 20 de dezembro', { periodo: { chave: 'custom', ini: '2026-12-14', fim: '2026-12-20' } }],
  ])('responde: %s', (q, esperado) => { expect(r(q)).toMatchObject({ ok: true, pedido: esperado }); });
  it.each([
    'quanto a menina nova fez', 'qual semana foi melhor', 'despesas fixas do mês', 'qual o serviço mais caro',
    'quanto a Ana fez de comissão e a Lara?', 'quanto gastei no cartão', 'quanto custa o lash lifting', 'quanto a Lara deixou pra casa',
    'quanto foi de extensão e lash lifting', 'faturamento líquido de novembro', 'qual foi meu melhor dia em novembro',
    'quanto perdemos com faltas', 'por que faturei menos em dezembro', 'qual o faturamento médio por cliente', 'quanto deu a promoção de novembro',
  ])('pergunta de volta: %s', q => { expect(r(q).ok).toBe(false); });
  // Respostas reais da IA na medição de 2026-12-30.
  it('período que a IA inventou não vale', () => {
    const hoje: Pedido = { ...generica, periodo: { chave: 'hoje' } } as Pedido;
    expect(r('faturamento de unha do pé', hoje)).toEqual({ ok: true, pedido: { tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' }, servico: 'Unha do Pé' } });
    expect(r('faturamento na expobeleza', hoje).ok).toBe(false);
  });
  it('a IA não entendeu, mas a frase é clara', () => {
    expect(r('Por que o lucro mudou?', null)).toEqual({ ok: true, pedido: { tipo: 'explicar_lucro', periodo: { chave: 'mes' } } });
    expect(r('compare novembro com outubro', null)).toMatchObject({ ok: true, pedido: { indicador: 'geral', periodo: { ini: '2026-11-01' } } });
    expect(r('como pago a comissão da Lara', null)).toEqual({ ok: true, pedido: { tipo: 'fora' } });
  });
  it('duas formas de pagamento: mostra todas, não só uma', () => {
    expect(r('valor total recebido por pix e dinheiro')).toEqual({ ok: true, pedido: { tipo: 'comparar', agrupar: 'pagamento', periodo: { chave: 'mes' } } });
  });
  it('repete a palavra como foi escrita', () => {
    expect(r('quanto deu a promoção de novembro')).toMatchObject({ texto: expect.stringContaining('“promoção”') });
  });
});

it('serviços: ignora acento, plural e ligação', () => {
  expect(palavrasDoServico('Extensão de Cílios')).toEqual(['extensao', 'cilio']);
});

describe('leitura sem a IA', () => {
  it('nas 200 perguntas, o que o app lê sozinho nunca sai errado', () => {
    const lidas = CASOS.flatMap(c => { const l = lerSemIA(c.pergunta, c.anterior ?? null, CATALOGO); return l ? [{ c, l }] : []; });
    for (const { c, l } of lidas) if (l.ok || c.esperado === 'pergunta' || c.esperado.tipo !== 'fora') expect(l.ok ? chaveDoPedido(l.pedido) : 'pergunta', c.pergunta).toEqual(c.esperado === 'pergunta' ? 'pergunta' : chaveDoPedido(c.esperado));
    // Abaixo disso, a economia da cota se perdeu.
    expect(lidas.length).toBeGreaterThanOrEqual(80);
  });
  it.each(['quanto falta receber', 'recebi o pagamento da Ana?', 'quanto tenho pra pagar esse mês', 'quanto o pix cobrou de taxa', 'valor do lash lifting',
    'como cancelo um horário', 'quanto a Ana me deve', 'comissão paga pra Ana', 'quem faturou mais', 'por que o lucro caiu'])('na dúvida, deixa para a IA: %s', q => {
    expect(lerSemIA(q, null, CATALOGO)).toBeNull();
  });
  it('só quem pede recebe a comparação', () => {
    for (const q of ['quanto thalia fez de bruto esse mês?', 'lucro de novembro', 'quanto entrou no pix']) expect(pedeComparacao(q), q).toBe(false);
    for (const q of ['compare novembro com outubro', 'faturei mais que no mês passado?', 'o lucro cresceu?', 'faturamento em relação a outubro']) expect(pedeComparacao(q), q).toBe(true);
  });
});
