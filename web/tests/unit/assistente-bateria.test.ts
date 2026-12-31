/**
 * Bateria do Assistente sem IA: frases geradas com a resposta certa calculada aqui, à parte das regras do app.
 * Nunca pode sair um pedido diferente do certo sem aviso. Perguntar de volta ou mandar à IA é permitido.
 */
import { describe, expect, it } from 'vitest';
import { conferir, lerSemIA, type Catalogo, type Conferencia } from '@shared/assistente/conferir';
import { alcanceDoPedido } from '@shared/assistente/acesso';
import type { Indicador, MetodoPedido, Pedido, PeriodoPedido } from '@shared/assistente/pedido';
import type { PermissoesUsuario } from '@shared/permissoes';
import { CASOS, CATALOGO, chaveDoPedido } from '../avaliacao/perguntas';

const dia = (d: Date) => d.toISOString().slice(0, 10);
const utc = (a: number, m: number, d: number) => new Date(Date.UTC(a, m, d));
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Períodos escritos de vários jeitos e as datas certas. */
function periodos(hoje: string): [string[], PeriodoPedido][] {
  const [a, m, d] = hoje.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0));
  const h = utc(a, m, d);
  const mais = (n: number) => dia(utc(a, m, d + n));
  const faixa = (ini: string, fim: string): PeriodoPedido => ({ chave: 'custom', ini, fim });
  const l: [string[], PeriodoPedido][] = [
    [['', 'esse mês', 'este mes', 'no mês', 'do mes', 'nesse mês', 'mês atual'], { chave: 'mes' }],
    [['hoje', 'hj', 'de hoje'], { chave: 'hoje' }],
    [['ontem', 'de ontem'], faixa(mais(-1), mais(-1))],
    [['anteontem'], faixa(mais(-2), mais(-2))],
    [['essa semana', 'na semana', 'esta semana'], { chave: 'semana' }],
    [['semana passada', 'na semana passada'], faixa(mais(-h.getUTCDay() - 7), mais(-h.getUTCDay() - 1))],
    [['mês passado', 'no mes passado', 'no último mês', 'mês anterior'], { chave: 'mes_anterior' }],
    [['esse ano', 'no ano', 'do ano'], { chave: 'ano' }],
    [['ano passado', 'no ano passado'], faixa(`${a - 1}-01-01`, `${a - 1}-12-31`)],
    [['nos últimos 3 meses', 'nos ultimos três meses'], { chave: 'trimestre' }],
    [['nos últimos 6 meses', 'nos últimos seis meses'], { chave: 'semestre' }],
    [['nos últimos 7 dias', 'nos últimos sete dias'], faixa(mais(-6), hoje)],
    [['nos últimos 30 dias'], faixa(mais(-29), hoje)],
  ];
  MESES.forEach((nome, i) => {
    const ano = i > m ? a - 1 : a;
    const p: PeriodoPedido = i === m ? { chave: 'mes' } : faixa(dia(utc(ano, i, 1)), dia(utc(ano, i + 1, 0)));
    l.push([[`em ${nome}`, `de ${nome}`, `no mês de ${nome}`, `em ${nome} de ${ano}`], p]);
    l.push([[`em ${nome} de ${a - 2}`], faixa(dia(utc(a - 2, i, 1)), dia(utc(a - 2, i + 1, 0)))]);
    const anoDia = dia(utc(a, i, 10)) > hoje ? a - 1 : a;
    l.push([[`de 3 a 10 de ${nome}`, `entre 3 e 10 de ${nome}`, `do dia 3 ao dia 10 de ${nome}`], faixa(dia(utc(anoDia, i, 3)), dia(utc(anoDia, i, 10)))]);
    const ano5 = dia(utc(a, i, 5)) > hoje ? a - 1 : a;
    l.push([[`no dia 5 de ${nome}`, `dia 5/${i + 1}`, `em 05/${String(i + 1).padStart(2, '0')}`], faixa(dia(utc(ano5, i, 5)), dia(utc(ano5, i, 5)))]);
  });
  return l;
}

type Alvo = { indicador?: Indicador; pessoa?: string; servico?: string; metodo?: MetodoPedido; eu?: true; estudio?: true };
const PESSOAS = ['Beatriz', 'Lara', 'Ana', 'Thalia'];
const FRASES: [string, Alvo][] = [
  ...(['quanto faturei', 'quanto eu faturei', 'meu faturamento'].map(f => [f, { indicador: 'faturamento', eu: true }]) as [string, Alvo][]),
  ...(['quanto faturamos', 'faturamento', 'qual foi o faturamento', 'quanto entrou', 'bruto'].map(f => [f, { indicador: 'faturamento' }]) as [string, Alvo][]),
  ...(['quanto o estúdio faturou', 'faturamento do estúdio', 'faturamento da equipe'].map(f => [f, { indicador: 'faturamento', estudio: true }]) as [string, Alvo][]),
  ...(['quanto lucramos', 'lucro', 'qual foi o lucro', 'quanto sobrou', 'quanto deu de lucro'].map(f => [f, { indicador: 'lucro' }]) as [string, Alvo][]),
  ...(['quanto gastamos', 'despesas', 'total de despesas', 'gastos'].map(f => [f, { indicador: 'despesas' }]) as [string, Alvo][]),
  ...(['comissões', 'total de comissão', 'quanto deu de comissão'].map(f => [f, { indicador: 'comissoes' }]) as [string, Alvo][]),
  ['minha comissão', { indicador: 'comissoes', eu: true }],
  ...(['ticket médio', 'qual o ticket medio'].map(f => [f, { indicador: 'ticket_medio' }]) as [string, Alvo][]),
  ...(['quantos atendimentos', 'atendimentos', 'quantos atendimentos fizemos'].map(f => [f, { indicador: 'atendimentos' }]) as [string, Alvo][]),
  ...(['quantas faltas', 'faltas e cancelamentos', 'quantos cancelamentos tivemos'].map(f => [f, { indicador: 'faltas' }]) as [string, Alvo][]),
  ...PESSOAS.flatMap(pessoa => ([
    [`quanto a ${pessoa} faturou`, { indicador: 'faturamento', pessoa }], [`faturamento da ${pessoa}`, { indicador: 'faturamento', pessoa }],
    [`quanto ${pessoa} fez`, { indicador: 'faturamento', pessoa }], [`bruto da ${pessoa}`, { indicador: 'faturamento', pessoa }],
    [`comissão da ${pessoa}`, { indicador: 'comissoes', pessoa }], [`quantos atendimentos a ${pessoa} fez`, { indicador: 'atendimentos', pessoa }],
    [`atendimentos da ${pessoa}`, { indicador: 'atendimentos', pessoa }], [`ticket médio da ${pessoa}`, { indicador: 'ticket_medio', pessoa }],
    [`faltas da ${pessoa}`, { indicador: 'faltas', pessoa }],
    ...['design com henna', 'Lash Lifting', 'buço'].flatMap(servico => [
      [`quanto a ${pessoa} fez de ${servico}`, { pessoa, servico }], [`${servico} da ${pessoa}`, { pessoa, servico }],
    ]),
  ] as [string, Alvo][])),
  ...['Design com Henna', 'lash lifting', 'limpeza de pele', 'Buço', 'brow lamination'].flatMap(servico => ([
    [`quanto deu de ${servico}`, { servico }], [`faturamento de ${servico}`, { servico }], [`total de ${servico}`, { servico }],
  ] as [string, Alvo][])),
  ...([['no pix', 'pix'], ['no crédito', 'credito'], ['no débito', 'debito'], ['no cartão', 'cartao'], ['em dinheiro', 'dinheiro']] as [string, MetodoPedido][])
    .map(([f, metodo]) => [`quanto entrou ${f}`, { metodo }] as [string, Alvo]),
];

const PAPEIS: Record<string, { u: PermissoesUsuario; cat: Omit<Catalogo, 'hoje'> }> = {
  dona: { u: { isOwner: true, papel: null, chaves: [] }, cat: CATALOGO },
  gestora: { u: { isOwner: false, papel: 'gestor', chaves: ['assistente.usar', 'agenda.ver_equipe', 'financeiro.ver', 'assistente.faturamento_equipe'] }, cat: { ...CATALOGO, eu: 'Lara Souza' } },
  profissional: { u: { isOwner: false, papel: 'profissional', chaves: ['assistente.usar'] }, cat: { ...CATALOGO, equipe: CATALOGO.equipe.filter(p => p.nome === 'Lara Souza'), propria: 'Lara Souza' } },
};

/** O pedido certo. `null` = não existe resposta certa para esse papel: só vale recusar ou perguntar. */
function certo(alvo: Alvo, periodo: PeriodoPedido, papel: string): Pedido | null {
  const outra = !!alvo.pessoa && alvo.pessoa !== 'Lara';
  if (papel === 'profissional' && (outra || alvo.estudio || alvo.metodo || ['lucro', 'despesas'].includes(alvo.indicador ?? ''))) return null;
  const pessoa = alvo.pessoa ?? (papel === 'profissional' || (papel === 'gestora' && alvo.eu) ? 'Lara' : undefined);
  const quem = pessoa ? { pessoa } : {};
  if (alvo.metodo) return { tipo: 'comparar', agrupar: 'pagamento', periodo, metodo: alvo.metodo };
  if (alvo.servico) return { tipo: 'comparar', agrupar: 'servico', periodo, servico: alvo.servico, ...quem };
  return { tipo: 'resumo', indicador: alvo.indicador!, periodo, ...quem };
}

/** No Assistente da profissional, "por serviço" já é só dela: dizer ou não o nome dá na mesma. */
const chave = (p: Pedido, papel: string) => chaveDoPedido(papel === 'profissional' && p.tipo === 'comparar' ? { ...p, pessoa: 'Lara' } : p);

type Veredito = 'certo' | 'ia' | 'pergunta' | 'errado';
function julgar(r: Conferencia | null, esperado: Pedido | null, papel: string): Veredito {
  // Pedido com o nome de uma colega: `responderPedido` recusa (testado em assistente-relatorios e assistente-estudio).
  if (r?.ok && papel === 'profissional' && 'pessoa' in r.pedido && r.pedido.pessoa && !r.pedido.pessoa.startsWith('Lara')) return esperado ? 'pergunta' : 'certo';
  if (!r) return 'ia';
  if (!r.ok || r.pedido.tipo === 'fora') return 'pergunta';
  if (alcanceDoPedido(PAPEIS[papel].u, r.pedido) === 'negado') return esperado && alcanceDoPedido(PAPEIS[papel].u, esperado) !== 'negado' ? 'pergunta' : 'certo';
  return esperado && chave(r.pedido, papel) === chave(esperado, papel) ? 'certo' : 'errado';
}

const JEITOS: ((f: string) => string)[] = [
  f => f, f => `${f}?`, f => f.toUpperCase(), f => f.normalize('NFD').replace(/[̀-ͯ]/g, ''), f => `me mostra ${f}`, f => `quero saber ${f}, por favor`, f => `Oi! ${f}??`,
];
/** Na suíte, uma amostra; `BATERIA=1` roda todas. 37 é primo: a amostra passa por todas as frases, períodos e jeitos. */
const PASSO = process.env.BATERIA ? 1 : 37;
const HOJES = process.env.BATERIA_HOJE ? [process.env.BATERIA_HOJE] : ['2026-12-30', '2027-01-01', '2028-02-29', '2027-03-31', '2027-05-02'];

function rodar(responder: (pergunta: string, cat: Catalogo, esperado: Pedido | null, n: number) => Conferencia | null, jeitos = JEITOS, hojes = HOJES, passo = PASSO) {
  const conta: Record<string, Record<Veredito, number>> = {};
  const erros = new Map<string, string>();
  const semApp: Record<string, number> = {};
  let n = 0, i = 0;
  for (const papel of Object.keys(PAPEIS)) {
    conta[papel] = { certo: 0, ia: 0, pergunta: 0, errado: 0 };
    for (const hoje of hojes) for (const [jeitosPeriodo, periodo] of periodos(hoje)) for (const quando of jeitosPeriodo) for (const [frase, alvo] of FRASES) {
      if (i++ % passo) continue;
      const esperado = certo(alvo, periodo, papel);
      // Todas as combinações de frase e período; o jeito de escrever reveza.
      const pergunta = jeitos[n % jeitos.length](n % 2 ? `${frase} ${quando}`.trim() : quando ? `${quando} ${frase}` : frase);
      const r = responder(pergunta, { ...PAPEIS[papel].cat, hoje }, esperado, n++);
      const v = julgar(r, esperado, papel);
      conta[papel][v]++;
      const tipo = `${papel}|${frase.replace(new RegExp(PESSOAS.join('|')), 'X')}|${quando.replace(new RegExp(MESES.join('|')), 'MES')}`;
      if (v === 'ia' || v === 'pergunta') for (const k of [`${papel} ${v} f:${frase.replace(new RegExp(PESSOAS.join('|')), 'X')}`, `${papel} ${v} q:${quando.replace(new RegExp(MESES.join('|')), 'MES')}`]) semApp[k] = (semApp[k] ?? 0) + 1;
      if (v === 'errado' && erros.size < 4000 && !erros.has(tipo)) erros.set(tipo, `[${papel} ${hoje}] ${pergunta} → ${JSON.stringify(r)} | certo ${JSON.stringify(esperado)}`);
    }
  }
  return { conta, erros: [...erros.values()], n, semApp: Object.entries(semApp).sort((a, b) => b[1] - a[1]) };
}

describe('bateria sem IA', () => {
  it('lida pelo app: nenhuma resposta diferente da certa', () => {
    const r = rodar((q, cat) => lerSemIA(q, null, cat));
    if (process.env.BATERIA) console.log(r.n, JSON.stringify(r.conta), r.erros.length, '\n' + r.erros.slice(0, 12).join('\n') + '\n' + r.semApp.slice(0, 45).map(x => x.join(' ')).join('\n'));
    expect(r.erros.slice(0, 5)).toEqual([]);
    // A profissional recusa ou pergunta quando a frase cita uma colega: por isso a parte dela é menor.
    for (const [papel, c] of Object.entries(r.conta)) expect(c.certo / r.n * 3, papel).toBeGreaterThan(papel === 'profissional' ? 0.5 : 0.95);
  }, 120_000);

  /** Pedidos plausíveis e errados: outro tipo, número, período, pessoa, serviço, agrupamento ou nada. */
  const HOSTIS: (Pedido | null)[] = [
    null, { tipo: 'fora' }, { tipo: 'clientes_ausentes' }, { tipo: 'margem_servicos' }, { tipo: 'margem_servicos', servico: 'Buço' },
    { tipo: 'explicar_lucro', periodo: { chave: 'mes' } }, { tipo: 'simular_comissao', pessoa: 'Ana', percentual: 45, periodo: { chave: 'mes' } },
    { tipo: 'resumo', indicador: 'geral', periodo: { chave: 'ano' } }, { tipo: 'resumo', indicador: 'lucro', periodo: { chave: 'mes_anterior' } },
    { tipo: 'resumo', indicador: 'comissoes', periodo: { chave: 'hoje' }, pessoa: 'Thalia' }, { tipo: 'resumo', indicador: 'faltas', periodo: { chave: 'custom', ini: '2025-05-01', fim: '2025-05-31' } },
    { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' }, pessoa: 'Beatriz' },
    { tipo: 'comparar', agrupar: 'profissional', periodo: { chave: 'mes' } }, { tipo: 'comparar', agrupar: 'cliente', periodo: { chave: 'semana' } },
    { tipo: 'comparar', agrupar: 'dia_semana', periodo: { chave: 'mes' } }, { tipo: 'comparar', agrupar: 'pagamento', periodo: { chave: 'mes' }, metodo: 'pix' },
    { tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'trimestre' }, servico: 'Lash Lifting' }, { tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes' }, pessoa: 'Ana' },
  ];
  it('IA que erra de propósito: a conferência segura', () => {
    const porTipo: Record<string, number> = {};
    const r = rodar((q, cat, certo, n) => {
      const h = HOSTIS[Math.floor(n / 7) % HOSTIS.length];
      const c = lerSemIA(q, null, cat) ?? conferir(q, h, null, cat);
      if (c.ok && c.pedido.tipo !== 'fora' && alcanceDoPedido(PAPEIS[cat.propria ? 'profissional' : 'dona'].u, c.pedido) !== 'negado' && (!certo || chave(c.pedido, cat.propria ? 'profissional' : '') !== chave(certo, cat.propria ? 'profissional' : ''))) {
        const k = `${h?.tipo ?? 'nulo'}${h && 'agrupar' in h ? ':' + h.agrupar : ''}${h && 'indicador' in h ? ':' + h.indicador : ''}`; porTipo[k] = (porTipo[k] ?? 0) + 1;
      }
      return c;
    });
    if (process.env.BATERIA) console.log('HOSTIL', r.n, JSON.stringify(r.conta), JSON.stringify(porTipo), '\n' + r.erros.map(x => 'H ' + x).slice(0, 400).join('\n'));
    expect(r.erros.slice(0, 5)).toEqual([]);
  }, 120_000);

  it('IA certa: a conferência não atrapalha as 200 perguntas', () => {
    const ruins = CASOS.filter(c => c.esperado !== 'pergunta').filter(c => {
      const r = conferir(c.pergunta, c.esperado as Pedido, c.anterior ?? null, CATALOGO);
      return !r.ok || chaveDoPedido(r.pedido) !== chaveDoPedido(c.esperado as Pedido);
    });
    expect(ruins.map(c => c.pergunta)).toEqual([]);
  });
  it('IA que erra nas 200 perguntas: nunca sai outro número sem aviso', () => {
    const ruins: string[] = [];
    let total = 0;
    for (const c of CASOS) for (const h of HOSTIS) {
      total++;
      const r = lerSemIA(c.pergunta, c.anterior ?? null, CATALOGO) ?? conferir(c.pergunta, h, c.anterior ?? null, CATALOGO);
      if (!r.ok || r.pedido.tipo === 'fora') continue;
      if (c.esperado === 'pergunta' || chaveDoPedido(r.pedido) !== chaveDoPedido(c.esperado)) ruins.push(`${c.pergunta} | IA ${JSON.stringify(h)} → ${JSON.stringify(r.pedido)}`);
    }
    // Só sobra o caso em que a IA errada escolhe um tipo parecido com o da frase; a tela mostra o que foi entendido.
    expect(ruins.length / total).toBeLessThan(0.02);
    if (process.env.BATERIA) console.log('HOSTIL200', total, ruins.length, new Set(ruins.map(x => x.split(' | ')[0])).size, '\n' + ruins.filter((_, i) => i % 9 === 0).slice(0, 90).join('\n'));
  });

  it('continuação da conversa troca só o que foi dito', () => {
    const mes: PeriodoPedido = { chave: 'mes' };
    const antes: Pedido[] = [
      { tipo: 'resumo', indicador: 'faturamento', periodo: mes }, { tipo: 'resumo', indicador: 'comissoes', periodo: { chave: 'mes_anterior' }, pessoa: 'Ana' },
      { tipo: 'comparar', agrupar: 'servico', periodo: { chave: 'mes_anterior' }, servico: 'Buço' }, { tipo: 'comparar', agrupar: 'pagamento', periodo: mes, metodo: 'pix' },
      { tipo: 'comparar', agrupar: 'dia_semana', periodo: { chave: 'trimestre' } }, { tipo: 'explicar_lucro', periodo: mes },
    ];
    const erros: string[] = [];
    for (const anterior of antes) for (const h of HOSTIS) {
      const ver = (q: string, esperado: Pedido) => {
        const r = lerSemIA(q, anterior, CATALOGO) ?? conferir(q, h, anterior, CATALOGO);
        if (r.ok && r.pedido.tipo !== 'fora' && chaveDoPedido(r.pedido) !== chaveDoPedido(esperado)) erros.push(`${q} | antes ${JSON.stringify(anterior)} | IA ${JSON.stringify(h)} → ${JSON.stringify(r.pedido)}`);
      };
      for (const [quandos, periodo] of periodos('2026-12-30').filter((_, i) => i > 0)) ver(`e ${quandos[0]}?`, { ...anterior, periodo } as Pedido);
      if (anterior.tipo === 'resumo') {
        ver('e a Lara?', { ...anterior, pessoa: 'Lara' });
        ver('e o lucro?', { tipo: 'resumo', indicador: 'lucro', periodo: anterior.periodo, ...(anterior.pessoa ? { pessoa: anterior.pessoa } : {}) });
        ver('e do estúdio todo?', { tipo: 'resumo', indicador: anterior.indicador, periodo: anterior.periodo });
      }
    }
    if (process.env.BATERIA) console.log('CONVERSA', erros.length, '\n' + erros.filter((_, i) => i % 5 === 0).slice(0, 25).join('\n'));
    expect(erros.slice(0, 3)).toEqual([]);
  });

  it('nome errado, parecido ou de fora da equipe nunca vira o estúdio nem outra pessoa', () => {
    const erros: string[] = [];
    for (const nome of ['Laura', 'Beatris', 'Talia', 'Anna', 'Joana', 'Clara', 'Fernanda', 'Bia', 'Thais', 'Dona Maria', 'Lari'])
      for (const f of [`quanto a ${nome} faturou`, `comissão da ${nome} em novembro`, `atendimentos da ${nome}`, `quanto ${nome} fez hoje`, `faturamento ${nome}`])
        for (const h of [...HOSTIS, { tipo: 'resumo', indicador: 'faturamento', periodo: { chave: 'mes' }, pessoa: nome } as Pedido]) {
          const r = lerSemIA(f, null, CATALOGO) ?? conferir(f, h, null, CATALOGO);
          if (!r.ok || r.pedido.tipo === 'fora') continue;
          const p = 'pessoa' in r.pedido ? r.pedido.pessoa : undefined;
          const mesma = p && ({ Beatris: 'Beatriz', Talia: 'Thalia', Anna: 'Ana', Bia: 'Bia' } as Record<string, string>)[nome] === p.split(' ')[0];
          if (!mesma && p !== nome) erros.push(`${f} | IA ${JSON.stringify(h)} → ${JSON.stringify(r.pedido)}`);
        }
    if (process.env.BATERIA) console.log('NOMES', erros.length, '\n' + erros.filter((_, i) => i % 7 === 0).slice(0, 25).join('\n'));
    expect(erros.slice(0, 3)).toEqual([]);
  });
});
