/**
 * Confere o que a IA entendeu com o que a pessoa escreveu. Regra: acertar, perguntar de volta ou dizer que
 * não sabe. Nunca responder outra coisa em silêncio.
 *
 * Pessoa, período, serviço, forma de pagamento e porcentagem citados na pergunta são lidos aqui, sem IA. Se
 * a IA esqueceu um deles, ele volta ao pedido; se não dá para atender, sai uma pergunta com opções.
 * Função pura: roda no aparelho, e a equipe e os serviços não são enviados à IA.
 */
import { normalizarBusca } from '../busca';
import { diaDaSemana, somarDias, somarMeses, ultimoDiaDoMes } from '../periodos';
import { acharPessoas, palavrasDoServico, servicoCasa, type PessoaEquipe } from './calculos';
import {
  diaValido, lerMes, MESES, type Agrupamento, type Indicador, type MetodoPedido, type Pedido, type PeriodoPedido,
} from './pedido';
import { periodoDoPedido } from './periodo';
import { INDICADOR, METODO, POR } from './textos';

export type Catalogo = {
  /** 'yyyy-MM-dd' em Brasília. */
  hoje: string;
  equipe: PessoaEquipe[];
  servicos: string[];
  /** Quem só vê os próprios números: nenhuma resposta diz quem mais existe na equipe. */
  propria?: string;
  /** A gestora logada, para "quanto eu faturei". Para a dona, "eu" é o estúdio. */
  eu?: string;
};
export type OpcaoConferida = { texto: string; pedido: Pedido };
export type Conferencia = { ok: true; pedido: Pedido } | { ok: false; texto: string; opcoes: OpcaoConferida[] };

/** Sem acento, pontuação, cumprimento nem "por favor". */
const limpar = (pergunta: string) => ` ${normalizarBusca(pergunta).replace(/[^a-z0-9%/,]+/g, ' ')} `
  .replace(/ (?:oi+|ola|opa|bom dia|boa tarde|boa noite|tudo bem|por favor|por gentileza|pfv|pf|obrigad[ao]|assistente)(?= )/g, ' ')
  .replace(/\s+/g, ' ').trim();

type ComPeriodo = Extract<Pedido, { periodo: PeriodoPedido }>;
const temPeriodo = (p: Pedido | null | undefined): p is ComPeriodo => !!p && 'periodo' in p;

/* ── O que foi entendido, em palavras ── */

export function nomeDoPeriodo(p: PeriodoPedido, hoje: string): string {
  return periodoDoPedido(p, hoje).rotulo.replace(/^em |^nos |^de (?=\d)/, '').replace(/^nesta/, 'esta');
}

/** "Faturamento", "Thalia", "novembro": as partes do pedido, para a pessoa conferir. */
export function partesDoPedido(p: Pedido, hoje: string): string[] {
  const quem = 'pessoa' in p && p.pessoa ? [p.pessoa] : [];
  const quando = temPeriodo(p) ? [nomeDoPeriodo(p.periodo, hoje)] : [];
  switch (p.tipo) {
    case 'resumo': return [INDICADOR[p.indicador], ...(quem.length ? quem : ['estúdio todo']), ...quando];
    case 'comparar': return [
      p.metodo ? `Recebido em ${METODO[p.metodo]}` : p.agrupar === 'pagamento' ? 'Recebido por forma de pagamento' : `Faturamento ${POR[p.agrupar]}`,
      ...(p.servico ? [p.servico] : []), ...quem, ...quando,
    ];
    case 'explicar_lucro': return ['Por que o lucro mudou', ...quando];
    case 'simular_comissao': return [`Comissão em ${String(p.percentual).replace('.', ',')}%`, ...quem, ...quando];
    case 'margem_servicos': return ['O que sobra por serviço', ...(p.servico ? [p.servico] : [])];
    case 'clientes_ausentes': return ['Clientes para chamar de volta'];
    default: return [];
  }
}

/* ── Leitura do período ── */

const MES = MESES.join('|');
const NUMEROS: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, trinta: 30 };
const N = `\\d{1,3}|${Object.keys(NUMEROS).join('|')}`;
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const custom = (ini: string, fim: string): PeriodoPedido => ({ chave: 'custom', ini, fim });

type PeriodoLido = { periodos: PeriodoPedido[]; vago: boolean; futuro: boolean; resto: string };

/** Lê os períodos escritos na pergunta (já sem acento) e devolve o texto sem eles. */
export function lerPeriodos(texto: string, hoje: string): PeriodoLido {
  let t = ` ${texto} `;
  const periodos: PeriodoPedido[] = [];
  let vago = false;
  let futuro = false;
  const por = (p: PeriodoPedido | null) => {
    if (!p) { futuro = true; return; }
    if (!periodos.some(x => JSON.stringify(x) === JSON.stringify(p))) periodos.push(p);
  };
  const tirar = (re: string, ler: (g: string[]) => void) => {
    t = t.replace(new RegExp(`\\b(?:${re})(?![a-z0-9/])`, 'g'), (...a) => { ler(a.slice(1, -2) as string[]); return ' '; });
  };
  const mes = (m: string) => MESES.indexOf(m as (typeof MESES)[number]) + 1;
  const ano = (a?: string) => (a ? Number(a.length === 2 ? `20${a}` : a) : undefined);
  const mesDe = (nome: string, a?: string) => lerMes(MESES.indexOf(nome as (typeof MESES)[number]) + 1, ano(a), hoje);
  const dois = (n: number) => String(n).padStart(2, '0');
  /** Dia de um mês; sem mês, o mais recente que já chegou. */
  const dia = (d: string, m?: number, a?: number): string | null => {
    let chave = `${a ?? hoje.slice(0, 4)}-${dois(m ?? Number(hoje.slice(5, 7)))}`;
    if (`${chave}-${dois(Number(d))}` > hoje && a === undefined) chave = m ? `${Number(chave.slice(0, 4)) - 1}${chave.slice(4)}` : somarMeses(chave, -1);
    return diaValido(`${chave}-${dois(Number(d))}`);
  };
  // Mês abreviado: "jan a mar".
  t = t.replace(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g, a => MESES.find(x => x.startsWith(a)) ?? a);
  // "No mês de novembro" é novembro, não novembro e este mês.
  t = t.replace(new RegExp(`\\b(?:mes|meses) (?:de |d[oa] )?(?=(?:${MES})\\b)`, 'g'), '');
  const intervalo = (ini: string | null, fim: string | null) => {
    if (!ini || !fim || ini > fim) vago = true;
    else if (ini > hoje) futuro = true;
    else por(custom(ini, fim > hoje ? hoje : fim));
  };
  const A = '(?: (?:de |do ano de )?((?:20)\\d{2}))?';

  tirar('dias? da semana', () => {});
  t = t.replace(/\bsemana (?=(de|do dia) \d)/g, ' ').replace(/\s+/g, ' ');
  tirar('(?:depois de )?amanha|proxim[oa]s? (?:\\S+ )?(?:dia|semana|mes|ano|meses)s?|(?:semana|mes|ano) que vem', () => { futuro = true; });
  tirar('desde o (?:comeco|inicio) d[oe](?:ss?e|ste)? (ano|mes)', ([x]) => por({ chave: x as 'ano' | 'mes' }));
  const DESDE = '(?:desde|a partir d[eo]|de) (?:[oa] )?';
  const ATE_HOJE = ' (?:ate|pra) (?:hoje|agora|ca)';
  for (const [antes, depois] of [['(?:desde|a partir d[eo]) (?:[oa] )?', `(?:${ATE_HOJE})?`], [DESDE, ATE_HOJE]]) {
    tirar(`${antes}(?:dia )?(\\d{1,2})(?: de (${MES})|/(\\d{1,2}))?${depois}`, ([d, m, n]) => intervalo(dia(d, m ? mes(m) : n ? Number(n) : undefined), hoje));
    tirar(`${antes}(${MES})${depois}`, ([m]) => { const p = mesDe(m); if (!p) futuro = true; else intervalo(p.chave === 'custom' ? p.ini : `${hoje.slice(0, 7)}-01`, hoje); });
  }
  tirar(`(?:antes|depois) d[eo] (?:dia )?(?:\\d{1,2}|${MES})`, () => { vago = true; });
  tirar('ate (?:hoje|agora)', () => {});
  // "Mais que mês passado": o período é o atual, e a resposta já compara com o anterior.
  tirar('(?:do que|que|comparad[oa] (?:com|a|ao)|em relacao ao?) (?:n?[oa] )?(mes|semana|ano) (?:passad[oa]|anterior)', ([x]) => por({ chave: x as 'mes' | 'semana' | 'ano' }));
  tirar('(?:deu|fechou|foi|total do|caixa do|faturamento do) (?:o )?dia$', () => por({ chave: 'hoje' }));
  tirar(`(?:comeco|inicio|fim|final|meio|metade|primeir[ao]s?|segund[ao]|terceir[ao]|quart[ao]|ultim[ao]) (?:(?:quinzena|semana|metade|parte|dias?|sabado|domingo) )?d(?:[oae]|ess[ea]|est[ea]) (?:mes|ano|semana|${MES})(?: passad[oa])?`, () => { vago = true; });
  tirar('(?:primeir|segund|terceir|quart)[oa] (?:semestre|trimestre|quinzena|semana|bimestre)|quinzena|bimestre|natal|carnaval|pascoa|ferias|feriado|verao|inverno|outono|primavera|black friday|reveillon|dia d[ao]s (?:maes|pais|namorados)|fi(?:m|nal|ns) de semana', () => { vago = true; });
  tirar(`(?:toda |todo |aos? |as |nos |nas |cada )(?:${SEMANA.join('|')})s(?: feiras?)?|tod[oa] (?:${SEMANA.join('|')})`, () => { vago = true; });

  tirar('(?:de |do dia |entre )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))? (?:a|ate|e) (\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', ([d1, m1, a1, d2, m2, a2]) => intervalo(dia(d1, Number(m1), ano(a1)), dia(d2, Number(m2), ano(a2))));
  tirar(`(?:de |do dia |dos? dias? |entre (?:o dia )?)?(\\d{1,2}) (?:ao?|ate|e) (?:o )?(?:dia )?(\\d{1,2}) de (${MES})${A}`, ([d1, d2, m, a]) => intervalo(dia(d1, mes(m), ano(a)), dia(d2, mes(m), ano(a))));
  tirar('(?:de |do dia |dos? dias? )(\\d{1,2}) (?:ao?|ate) (?:o )?(?:dia )?(\\d{1,2})', ([d1, d2]) => {
    const fim = dia(d2); intervalo(fim && diaValido(`${fim.slice(0, 7)}-${dois(Number(d1))}`), fim);
  });
  tirar(`(?:n?[od]?o? ?dia )?(\\d{1,2}|primeiro) de (${MES})${A}`, ([d, m, a]) => { const x = dia(d === 'primeiro' ? '1' : d, mes(m), ano(a)); intervalo(x, x); });
  tirar('(?:dia )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', ([d, m, a]) => { const x = dia(d, Number(m), ano(a)); intervalo(x, x); });
  tirar('dia (\\d{1,2}|primeiro)', ([d]) => { const x = dia(d === 'primeiro' ? '1' : d); intervalo(x, x); });

  const limites = (p: PeriodoPedido | null) => (!p ? null : p.chave === 'custom' ? p : { ini: `${hoje.slice(0, 7)}-01`, fim: hoje });
  tirar(`(?:de |desde |entre )?(${MES})${A} (?:a|ate) (${MES})${A}`, ([m1, a1, m2, a2]) => {
    const fim = limites(mesDe(m2, a2));
    let ini = limites(mesDe(m1, a1 ?? a2));
    if (ini && fim && ini.ini > fim.ini && !a1) ini = limites(mesDe(m1, String(Number(fim.ini.slice(0, 4)) - 1)));
    if (!ini || !fim) futuro = true; else intervalo(ini.ini, fim.fim);
  });
  tirar(`(${MES})(?: (?:de |do ano de )?((?:20)\\d{2})| (?:do )?(ano passado))?`, ([m, a, passado]) => por(mesDe(m, passado ? String(Number(hoje.slice(0, 4)) - 1) : a)));

  tirar('anteontem|antes de ontem', () => por(custom(somarDias(hoje, -2), somarDias(hoje, -2))));
  tirar('ontem', () => por(custom(somarDias(hoje, -1), somarDias(hoje, -1))));
  tirar('hoje|hj', () => por({ chave: 'hoje' }));
  tirar('semana (?:passada|anterior)|ultima semana', () => { const s = somarDias(hoje, -diaDaSemana(hoje) - 1); por(custom(somarDias(s, -6), s)); });
  tirar('mes retrasado', () => { const m = somarMeses(hoje.slice(0, 7), -2); por(custom(`${m}-01`, ultimoDiaDoMes(m))); });
  tirar('mes (?:passado|anterior)|ultimo mes', () => por({ chave: 'mes_anterior' }));
  tirar('ano (?:passado|anterior)|ultimo ano', () => { const a = Number(hoje.slice(0, 4)) - 1; por(custom(`${a}-01-01`, `${a}-12-31`)); });
  tirar(`(?:nos |dos |n?esses )?(?:ultim[oa]s )?(${N}) (?:ultim[oa]s )?(dia|semana|mese?)s`, ([n, unidade]) => {
    const q = NUMEROS[n] ?? Number(n);
    if (!q) vago = true;
    else if (unidade.startsWith('mes')) por(q === 3 ? { chave: 'trimestre' } : q === 6 ? { chave: 'semestre' } : custom(`${somarMeses(hoje.slice(0, 7), 1 - q)}-01`, hoje));
    else por(custom(somarDias(hoje, 1 - q * (unidade === 'dia' ? 1 : 7)), hoje));
  });
  tirar('trimestre', () => por({ chave: 'trimestre' }));
  tirar('semestre', () => por({ chave: 'semestre' }));
  tirar(`(?:n[oa] |ness[ae] |ness[ae] ultim[oa] )?(${SEMANA.join('|')})(?: feira)?(?: passad[oa])?`, ([d]) => {
    const x = somarDias(hoje, -((diaDaSemana(hoje) - SEMANA.indexOf(d) + 7) % 7)); por(custom(x, x));
  });
  tirar('(?:em |de |ano de )?(20\\d{2})', ([a]) => {
    const atual = hoje.slice(0, 4);
    por(a > atual ? null : a === atual ? { chave: 'ano' } : custom(`${a}-01-01`, `${a}-12-31`));
  });
  tirar('(?:n?ess[ae]|n?est[ae]|d?ess[ae]|n[oa]|d[oa])? ?(semana|mes|ano)(?: (?:atual|todo|toda|inteir[oa]))?', ([x]) => por({ chave: x as 'semana' | 'mes' | 'ano' }));
  return { periodos, vago, futuro, resto: t.replace(/\s+/g, ' ').trim() };
}

/* ── Leitura do resto ── */

/** Som do nome: "Talia", "Thaliaa" e "Thalia" ficam iguais. */
const som = (t: string) => normalizarBusca(t).replace(/ph/g, 'f').replace(/h/g, '').replace(/y/g, 'i').replace(/w/g, 'v').replace(/k/g, 'c').replace(/z/g, 's').replace(/(.)\1+/g, '$1');

/** Uma letra trocada, a mais, a menos ou fora do lugar. */
function quaseIgual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const FAMILIAS: [Indicador, RegExp][] = [
  ['faturamento', /\b(fatur\w*|brut[oa]|entrou|entrad\w*|produ[zc]\w*|receb(i|emos|iment\w*)|rend\w+)\b/],
  ['lucro', /\b(lucr\w*|sobr(a|ou|aram)|resultado)\b/],
  ['despesas', /\b(despes\w*|gast(ei|amos|os?))\b/],
  ['taxas', /\b(taxas?|cobrou|cobraram|descontou)\b/],
  ['comissoes', /\b(comiss\w*|(devo|pagar|pago|paguei) (pra|para) )/],
  ['ticket_medio', /\bticket\b/],
  ['atendimentos', /\b(atendiment\w*|atend(i|eu|emos|eram))\b/],
  ['faltas', /\b(falt(a|as|ou|aram)|cancel\w*)\b(?! (pra|para|pro) )/],
];
const METODOS_LIDOS: [MetodoPedido, RegExp][] = [
  ['pix', /\bpix\b/], ['credito', /\bcredito\b/], ['debito', /\bdebito\b/], ['cartao', /\b(cartao|cartoes|maquininhas?)\b/],
  ['dinheiro', /\b((em|no) dinheiro|(pix|cartao|credito|debito) (e|ou) (o |no |em )?dinheiro|dinheiro (e|ou) (o |no )?(pix|cartao)|dinheiro vivo|especie)\b/], ['cortesia', /\bcortesias?\b/],
];
const GRUPOS: [Agrupamento, RegExp][] = [
  ['cliente', /\b((qual|quais|que|top|por|cada) (as? )?(\d+ )?clientes?|(melhor|melhores|pior|piores|principal|principais) clientes?|quem (mais )?gast(ou|a))\b/],
  ['profissional', /\b(quem|por profissional|qua(l|is) profissiona\w+|cada (uma|profissional)|ranking das meninas|(melhor|pior|qual|que|cada) (funcionaria|menina))\b/],
  ['servico', /\b((qual|quais|que|por|cada) (o |os )?(servicos?|procedimentos?)|mais (fez|faz|fazem)|o que (\w+ ){0,2}mais)\b|^(os )?servicos (que|d[aeo])\b/],
  ['dia_semana', /\b((que|q|qual|qual o) dia|(por )?dias? da semana|dia mais)\b/],
  ['pagamento', /\bformas? de pagamento\b/],
];

const EM_RELATORIOS = 'Isso está em Relatórios.';
/** O que o Assistente ainda não calcula. Sem isto, sairia o número geral no lugar. */
const AINDA_NAO: [RegExp, string][] = [
  [/\bgast(ei|amos|o) (com|em|de) (?!(despes|tudo|comiss|taxa|total))[a-z]|\bdespesas? (fixas?|variaveis|variavel|pessoais|pessoal)\b/, 'Ainda não separo as despesas por tipo. A lista está em Financeiro, na aba Despesas.'],
  [/\b(deix\w+|fic(a|ou)|sobr(a|ou)) (pra|pro|para [oa]) (casa|estudio|salao)\b/, 'Ainda não calculo quanto fica para o estúdio por pessoa. Veja o bruto e a comissão no resumo dela.'],
  [/\b(custa|custam|precos?|mais (caro|barato)s?)\b/, 'Ainda não respondo sobre preços. Veja em Serviços e pacotes.'],
  [/\bperd\w+ (com|por|de) (as )?(faltas?|cancelamentos?)/, 'Ainda não calculo o valor perdido com faltas, só quantas foram.'],
  [/\bmedi[oa] por \w+/, 'Ainda não calculo essa média.'],
  [/\bprodutos?\b/, `Ainda não separo a venda de produtos. ${EM_RELATORIOS}`],
  [/\bpacotes?\b/, `Ainda não respondo sobre pacotes. ${EM_RELATORIOS}`],
  [/\bestoque\b/, 'Ainda não respondo sobre estoque. Veja em Estoque.'],
  [/\bmetas?\b/, 'Ainda não respondo sobre metas.'],
  [/\b(pro labore|retiradas?)\b/, 'Ainda não respondo sobre retiradas. Veja em Financeiro, na aba Retiradas.'],
  [/\baniversari\w*/, 'Ainda não respondo sobre aniversários.'],
  [/\b(clientes? nov[ao]s?|nov[ao]s clientes)\b/, `Ainda não conto clientes novas. ${EM_RELATORIOS}`],
  [/\b(horarios?|que horas?|de manha|a tarde|de tarde|a noite|de noite)\b/, `Ainda não separo por horário. ${EM_RELATORIOS}`],
  [/\b(mes a mes|dia a dia|por mes|cada mes|por semana|cada semana|cada dia|por ano|evolucao|(qual|em que|melhor|pior) (semana|mes|ano)|media (por|de|diaria|mensal))\b|\bpor dia\b(?! da semana)/, 'Ainda não mostro dia a dia nem mês a mês.'],
  [/\b((acima|abaixo) de|(mais|menos) de (r )?\d)/, 'Ainda não filtro por valor.'],
];

/** Palavras comuns nas perguntas. Uma palavra fora daqui, no lugar de um nome, é dita de volta à pessoa. */
const COMUNS = new Set((
  'a ai agora alguem ainda algum alguma ano anos ao aos apenas as ate atende atendeu atendi atendimento atendimentos atual bem bruta bruto caiu cada caixa cancelamento cancelamentos '
  + 'cartao casa cliente clientes com comissao comissoes como compara comparar compare conta cortesia credito cresceu da dado das de debito dela dele delas deles dentro desde despesa despesas '
  + 'deu dia dias dinheiro do dos e ela elas ele eles em empresa entrada entrou equipe era especie essa esse esta estudio este eu fala falta faltas fatura faturado faturamento faturar faturei faturou '
  + 'faturamos fazem fazer fez fiz fizemos fizeram foi forma formas foram funcionaria funcionarias ganha ganhou ganho gastar gastei gasto gastos gastou gente geral hoje indicador isso ja la loja lucrar lucrei lucro lucrou '
  + 'separado separada separados separar dividido dividida dividir mensal maior maiores mais maquininha margem me mim media medio melhor melhores menina meninas menor menos mes meses mesmo mesma meu meus minha minhas mostra mostrar movimento muda mudar mudou muito na nas negocio no nos nossa nosso num numero '
  + 'numeros o ontem os ou outra outras outro paga pagamento pagamentos pagar pago paguei para partir passado passada pela pelo periodo pessoa pessoal pix por porque pq pra pro procedimento procedimentos producao produziu produziram '
  + 'profissional profissionais quais qual qualquer quando quanta quantas quanto quantos qto qnto que queda quem quero ranking real reais receber recebi recebido recebimento recebimentos recebeu receita relatorio rende rendeu '
  + 'resultado resumo saber saiu salao se semana ser servico servicos seu seus so sobe sobra sobrou soma subiu sua suas taxa taxas tem tenho ter ticket tirar tive tivemos tipo toda todas todo todos top total tudo um uma '
  + 'uso usada valor valores vai vale vamos ve vem venda vendas vende vendeu ver vez vezes vou cancelou lugar relacao comparacao comparado historico momento pior piores trabalho rendimento repasse espaco clinica agenda'
).split(' '));

/** Sinais de cada tipo na frase. Se a IA escolher um tipo sem nenhum sinal, o app pergunta. */
const SINAIS: Partial<Record<Pedido['tipo'], RegExp>> = {
  clientes_ausentes: /\b(sum\w+|volt\w+|retorn\w*|cham\w+|reconquist\w*|resgat\w*|recuper\w*|ausent\w*|inativ\w*|afast\w*|par(ou|aram)|vieram|veio|vem|vindo|aparec\w+|desaparec\w+|tempo|perd\w+)\b/,
  margem_servicos: /\b(rend(e|em)|val(e|em)|compens\w*|marge\w*|prejuizo|retorno|lucrativ\w*|o que (da|deixa|traz) mais|por hora|servicos?|procedimentos?)\b/,
  explicar_lucro: /\b(por ?que|pq|motivo|razao|expli\w*|entend\w*|aconteceu|houve|mud\w*|sub(iu|ir|iram)|ca(iu|ir|iram)|qued\w*|aument\w*|diminu\w*|cresc\w*|vari\w*|pior\w*|melhor(ou|aram))\b/,
  comparar: /\b(quem|quais|por|cada|ranking|top|mais|menos|melhor\w*|pior\w*|maior\w*|menor\w*|principa\w+|compar\w*|divid\w*|divis\w*|separ\w*|distribu\w*|entre|servicos|procedimentos|clientes|profissionais|meninas|dias?|formas?|que (servico|procedimento))\b/,
};

const iguais = (a?: string, b?: string) => !!a && !!b && som(a) === som(b);

/* ── Conferência ── */

/** `pedido` nulo ou 'fora' também passa por aqui: a continuação curta ("e a Lara?") ainda pode ser lida. */
export function conferir(pergunta: string, bruto: Pedido | null, anterior: Pedido | null, cat: Catalogo): Conferencia {
  const { hoje, equipe } = cat;
  const restrito = cat.propria !== undefined;
  let pedido: Pedido = bruto ?? { tipo: 'fora' };
  const t = limpar(pergunta);
  const opcao = (p: Pedido): OpcaoConferida => ({ texto: partesDoPedido(p, hoje).join(' · '), pedido: p });
  const duvida = (texto: string, ...ps: Pedido[]): Conferencia => ({ ok: false, texto, opcoes: ps.map(opcao) });
  const tem = (re: RegExp) => re.test(t);

  /** As palavras como a pessoa escreveu, com acento e plural. */
  const originais = pergunta.split(/[\s,.;:!?()"“”]+/).filter(Boolean);
  const escrito = (texto: string) => (cat.servicos.includes(texto) ? texto
    : texto.split(' ').map(w => originais.find(o => normalizarBusca(o) === w || palavrasDoServico(o)[0] === w) ?? w).join(' '));

  if (pedido.tipo === 'ajuda') return { ok: true, pedido };
  const lido = lerPeriodos(t, hoje);
  const { resto } = lido;
  const familias = FAMILIAS.filter(([, re]) => re.test(resto)).map(([f]) => f);
  const sumidas = tem(/\b(sumi(u|ram|das?)|chamar de volta|nao volt\w+)\b/);
  if (sumidas && familias.length && pedido.tipo !== 'fora') {
    const periodo = lido.periodos[0] ?? { chave: 'mes' };
    return duvida('São duas perguntas. Por qual começo?', { tipo: 'resumo', indicador: familias[0], periodo }, { tipo: 'clientes_ausentes' });
  }

  /* Pessoas citadas */
  const palavras = resto.split(/[^a-z0-9]+/).filter(Boolean);
  const primeiros = [...new Map(equipe.map(p => { const n = p.nome.trim().split(/\s+/)[0]; return [som(n), n] as const; })).entries()];
  const depoisDeCliente = (i: number) => palavras[i - 1] === 'cliente';
  const citadas = primeiros.filter(([s]) => s.length > 1 && palavras.some((w, i) => som(w) === s && !depoisDeCliente(i))).map(([, n]) => n);
  const ehNome = (w: string) => primeiros.some(([s]) => s === som(w));

  /* Serviço e forma de pagamento citados */
  const servicos = servicosCitados(resto, cat.servicos, ehNome).map(escrito);
  const servico = servicos.length === 1 ? servicos[0] : undefined;
  const metodos = METODOS_LIDOS.filter(([, re]) => re.test(resto)).map(([m]) => m)
    .filter((m, _, l) => m !== 'cartao' || !(l.includes('credito') || l.includes('debito')));
  // "dia da semana" sai do texto na leitura do período: aqui vale a pergunta inteira.
  const lidoGrupo = GRUPOS.find(([g, re]) => re.test(g === 'dia_semana' ? t : resto))?.[0];
  // "Pix ou cartão, o que entra mais?" compara formas de pagamento, não serviços.
  const grupo = lidoGrupo === 'servico' && metodos.length && !tem(/\b(servicos?|procedimentos?)\b/) ? undefined : lidoGrupo;

  /* Continuação da conversa */
  const quantoFez = /\b(quanto|qnto|qto|qnt)\b.*\b(fez|fiz|fizemos|fizeram)\b/.test(resto);
  // "Quem sumiu" é sempre a lista de clientes para chamar de volta.
  if (sumidas && !familias.length && !servicos.length && pedido.tipo !== 'fora') return { ok: true, pedido: { tipo: 'clientes_ausentes' } };
  const estudioTodo = tem(/\b(estudio|salao|equipe|geral|todas|todo mundo)\b/);
  const nova = tem(/\b(menina|funcionaria|profissional) nova\b/);
  const dela = nova || tem(/\b(ela|dela|ele|dele)\b/);
  const base = temPeriodo(anterior) || anterior?.tipo === 'margem_servicos' ? anterior : null;
  // O gasto "em novembro" não é um tipo de despesa: esse vale sem o período.
  const faltaSaber = AINDA_NAO.find(([re], i) => re.test(i === 0 ? resto : t));
  const semAssunto = !familias.length && !servicos.length && !metodos.length && !grupo && !faltaSaber && !sumidas;
  const continua = !!base && (/^(e|agora|mas|so|quero (saber|ver) o) /.test(`${t} `) || semAssunto);
  const numero = /(?:^| )(\d{1,3}(?:[.,]\d+)?)(?: ?%| por cento|$| )/.exec(resto)?.[1];
  if (continua && semAssunto && temPeriodo(base) && (citadas.length === 1 || dela || estudioTodo || lido.periodos.length || (numero && base.tipo === 'simular_comissao'))) {
    pedido = { ...base };
    if (base.tipo === 'simular_comissao' && numero) pedido = { ...base, percentual: Number(numero.replace(',', '.')) };
  }
  // A IA não entendeu, mas a frase é clara: por que o lucro mudou, ou um mês comparado com o anterior.
  if (!bruto && pedido.tipo === 'fora') {
    if (tem(/^(e |mas )?(por ?que|pq)\b/) && familias.length === 1 && familias[0] === 'lucro') pedido = { tipo: 'explicar_lucro', periodo: { chave: 'mes' } };
    else if (tem(/\bcompar\w+/) && lido.periodos.length === 2 && !servicos.length && !metodos.length && !grupo && !faltaSaber) {
      pedido = { tipo: 'resumo', indicador: familias[0] ?? 'geral', periodo: { chave: 'mes' } };
    }
  }
  if (pedido.tipo === 'fora') return { ok: true, pedido };
  // A frase fala de um número, e nada nela lembra o tipo que a IA escolheu: não adivinha.
  const doItem = pedido.tipo === 'margem_servicos' ? servicos.length > 0 && familias.includes('lucro') : pedido.tipo === 'comparar' && (!!grupo || citadas.length > 1 || (pedido.agrupar === 'servico' && servicos.length > 0) || (pedido.agrupar === 'pagamento' && metodos.length > 0));
  if (!continua && !doItem && SINAIS[pedido.tipo]?.test(t) === false) {
    if (!quantoFez && !familias.length && !servicos.length && !metodos.length) {
      return citadas.length || grupo ? conferir(pergunta, grupo ? { tipo: 'comparar', agrupar: grupo, periodo: { chave: 'mes' } } : { tipo: 'resumo', indicador: 'geral', periodo: { chave: 'mes' } }, anterior, cat)
        : duvida('Não tenho certeza se entendi. É isto?', pedido);
    }
    const lida = conferir(pergunta, { tipo: 'resumo', indicador: familias[0] ?? 'faturamento', periodo: { chave: 'mes' } }, anterior, cat);
    return lida.ok && lida.pedido.tipo !== 'fora' ? duvida('Não tenho certeza do que você quer ver. É isto?', lida.pedido, pedido) : lida;
  }
  if (pedido.tipo === 'clientes_ausentes') return { ok: true, pedido };
  // "Quanto a Ana fez" é faturamento, não o número que a IA escolher.
  if (pedido.tipo === 'resumo' && !familias.length && !continua && quantoFez) pedido = { ...pedido, indicador: 'faturamento' };
  // Conversa solta ("tudo bem?"): nada na frase pede um número, então o relatório foi invenção da IA.
  if (semAssunto && !continua && !citadas.length && !lido.periodos.length && pedido.tipo === 'resumo'
    && !tem(/\b(quant\w*|qnt\w*|qto|total|valor|numeros?|como|resumo|relatorio|caixa|movimento|mostra\w*|estudio|salao)\b/)) return { ok: true, pedido: { tipo: 'fora' } };

  /* Pedidos que ele ainda não sabe atender */
  const periodoCerto = lido.periodos.length === 1 ? lido.periodos[0] : undefined;
  const geral: Pedido = { tipo: 'resumo', indicador: familias[0] ?? (pedido.tipo === 'resumo' ? pedido.indicador : 'geral'), periodo: periodoCerto ?? { chave: 'mes' } };
  const porProfissional: Pedido = { tipo: 'comparar', agrupar: 'profissional', periodo: geral.periodo };
  if (lido.futuro) return duvida('Ainda não faço previsão. Posso mostrar até hoje:', geral);
  const nomeSolto = [...primeiros.map(([, n]) => normalizarBusca(n)), ...cat.servicos.flatMap(palavrasDoServico)].join('|');
  if (nomeSolto && new RegExp(`\\b(sem|exceto|tirando|menos|fora) (a |o |as |os )?(${nomeSolto})\\b`).test(resto)) {
    return duvida('Ainda não sei tirar uma pessoa ou um serviço da conta. Posso mostrar separado:', citadas.length ? porProfissional : { ...porProfissional, agrupar: 'servico' } as Pedido);
  }
  if (tem(/\bliquid[oa]\b/)) {
    return duvida('“Líquido” pode ser o lucro ou o que entrou. Qual deles?', { ...geral, indicador: 'lucro' }, { ...geral, indicador: 'faturamento' });
  }
  if (tem(/\b(melhor|pior) dia\b(?! da semana)/)) {
    return duvida('Ainda não mostro um dia específico. Posso mostrar por dia da semana:', { tipo: 'comparar', agrupar: 'dia_semana', periodo: geral.periodo });
  }
  const falta = faltaSaber;
  if (falta && pedido.tipo !== 'margem_servicos' && pedido.tipo !== 'simular_comissao') {
    return citadas.length === 1 ? duvida(`${falta[1]} Posso mostrar:`, comPessoa(geral, citadas[0])) : duvida(`${falta[1]} Posso mostrar o geral:`, geral);
  }
  const deCliente = /\b(?:a|da|minha|pela) cliente ([a-z]{3,})/.exec(resto)?.[1];
  if (deCliente && !COMUNS.has(deCliente)) {
    return duvida('Ainda não mostro os números de uma cliente só. Posso mostrar quem mais gastou:', { tipo: 'comparar', agrupar: 'cliente', periodo: geral.periodo });
  }
  if (pedido.tipo !== 'simular_comissao' && tem(/\b(simul\w*|e se|se (eu|a|o) )/)) {
    return duvida('Para simular, escreva a pessoa e a nova porcentagem. Por exemplo: “e se a comissão dela for 45%?”.');
  }

  /* Período */
  /** Período que a IA trouxe e a frase não diz. */
  let inventado: PeriodoPedido | null = null;
  if (temPeriodo(pedido)) {
    if (lido.vago) return duvida('Não sei quais dias entram nesse período. Escreva as datas, como “de 1 a 7 de dezembro”, ou escolha:', { ...pedido, periodo: periodoCerto ?? { chave: 'mes' } } as Pedido);
    if (lido.periodos.length > 1) {
      const recente = maisRecente(lido.periodos, hoje);
      // Meses seguidos: a resposta do mais recente já compara com o anterior.
      if (!recente || pedido.tipo === 'comparar') {
        const p = pedido;
        return duvida('Mostro um período por vez. Qual deles?', ...lido.periodos.slice(0, 3).map(periodo => ({ ...p, periodo }) as Pedido));
      }
      pedido = { ...pedido, periodo: recente };
      if (pedido.tipo === 'resumo' && !familias.length) pedido.indicador = 'geral';
    } else if (periodoCerto) pedido = { ...pedido, periodo: periodoCerto };
    else if (continua && temPeriodo(base)) pedido = { ...pedido, periodo: base.periodo };
    else if (pedido.periodo.chave !== 'mes') { inventado = pedido.periodo; pedido = { ...pedido, periodo: { chave: 'mes' } }; }
  }

  if (servicos.length > 1) {
    const quando: PeriodoPedido = temPeriodo(pedido) ? pedido.periodo : geral.periodo;
    return duvida('Mostro um serviço por vez. Qual deles?', ...servicos.slice(0, 4).map((s): Pedido => ({ tipo: 'comparar', agrupar: 'servico', periodo: quando, servico: s })));
  }

  /* Simulação: pessoa e porcentagem têm de estar na pergunta ou na conversa */
  if (pedido.tipo === 'simular_comissao') {
    const { percentual } = pedido;
    const ditos = [...resto.matchAll(/\d+(?:[.,]\d+)?/g)].map(m => Number(m[0].replace(',', '.')));
    if (tem(/\bmetade\b/)) ditos.push(50);
    const daConversa = continua && base?.tipo === 'simular_comissao' && base.percentual === percentual;
    if (!ditos.includes(percentual) && !daConversa) return duvida('Qual é a nova porcentagem? Escreva, por exemplo: “e se a comissão dela for 45%?”.');
    if (servico) return duvida('Ainda não simulo a comissão de um serviço só. Posso simular em todos:', pedido);
    if (citadas.length === 1) pedido = { ...pedido, pessoa: citadas[0] };
    return { ok: true, pedido };
  }

  /* Margem */
  const querMargem = !!servico && (familias.includes('lucro') || tem(/\b(vale a pena|rende por hora|compensa)\b/));
  if (pedido.tipo === 'margem_servicos' || querMargem) {
    const pedidoServico = pedido.tipo === 'margem_servicos' ? pedido.servico : undefined;
    if (!servico && pedidoServico && !(continua && base?.tipo === 'margem_servicos')) return naoAchei(pedidoServico, { tipo: 'margem_servicos' });
    return { ok: true, pedido: { tipo: 'margem_servicos', ...(servico ? { servico } : {}) } };
  }
  const periodo = pedido.periodo;
  function naoAchei(nome: string, ...ps: Pedido[]): Conferencia {
    return duvida(`Não encontrei “${escrito(nome)}”${restrito ? '' : ' na equipe nem nos serviços'}. Confira o nome, ou veja:`, ...ps);
  }

  /* Pessoa */
  let pessoa = 'pessoa' in pedido ? pedido.pessoa : undefined;
  if (citadas.length === 1) {
    if (!pessoa || !acharPessoas(pessoa, equipe).length || !normalizarBusca(pessoa).trim().split(/\s+/).every(w => palavras.includes(w))) pessoa = citadas[0];
  } else if (citadas.length > 1) pessoa = undefined;
  else if (dela) {
    const antes = !nova && anterior && 'pessoa' in anterior ? anterior.pessoa : undefined;
    if (!antes) {
      const p: Pedido = familias.length && pedido.tipo === 'resumo' ? { ...pedido, indicador: familias[0] } : pedido;
      return duvida('De quem você está falando?', ...(restrito ? [] : equipe.filter(x => x.ativo).slice(0, 6).map(x => comPessoa(p, x.nome))));
    }
    pessoa = antes;
  } else if (estudioTodo) pessoa = undefined;
  else {
    const daBase = continua && base && 'pessoa' in base ? base.pessoa : undefined;
    const citada = !!pessoa && normalizarBusca(pessoa).split(/\s+/).some(w => palavras.includes(w));
    if (!citada) pessoa = grupo === 'profissional' ? undefined : daBase;
  }
  const eu = cat.propria || cat.eu;
  if (!pessoa && eu && tem(/\b(eu|meus?|minhas?|faturei|fiz|ganhei|recebi|atendi|lucrei|vou receber)\b/)) pessoa = eu;
  if (!citadas.length && !restrito) {
    for (const w of palavras) {
      if (w.length < 5 || COMUNS.has(w)) continue;
      const parecido = primeiros.find(([s]) => s.length > 3 && s[0] === som(w)[0] && quaseIgual(som(w), s));
      if (parecido) return duvida(`Não encontrei “${w}”. Você quis dizer ${parecido[1]}?`, comPessoa(pedido, parecido[1]), { ...geral, periodo });
    }
  }

  /* Palavra que ninguém reconheceu no lugar de um nome ou serviço */
  const conhecida = (w: string) => w.length < 3 || /\d/.test(w) || COMUNS.has(w) || ehNome(w) || iguais(w, pessoa)
    || (!!pessoa && normalizarBusca(pessoa).split(/\s+/).includes(w)) || cat.servicos.some(s => palavrasDoServico(s).includes(palavrasDoServico(w)[0]))
    || FAMILIAS.some(([, re]) => re.test(w)) || METODOS_LIDOS.some(([, re]) => re.test(w));
  const solta = palavras.find((w, i) => !conhecida(w) && /^(a|o|da|do|de|com|no|na|pra|pro|pela|pelo|deu|dona|faturamento|comissao|bruto|atendimentos)$/.test(palavras[i - 1] ?? '')
    || !conhecida(w) && /^(fez|faturou|atendeu|ganhou|recebeu|produziu|vendeu|rendeu|lucrou)$/.test(palavras[i + 1] ?? ''));
  // Quem só vê os próprios números: um nome desconhecido, em qualquer lugar da frase, não pode virar os dela.
  const estranha = !pessoa && cat.propria ? palavras.find(w => !conhecida(w)) : undefined;
  if (estranha) return naoAchei(estranha, { ...geral, periodo, pessoa: cat.propria } as Pedido, { tipo: 'comparar', agrupar: 'servico', periodo });
  if (solta) return naoAchei(solta, { ...geral, periodo }, { tipo: 'comparar', agrupar: 'servico', periodo });
  // Só sobra dúvida se há palavra que o app não conhece: pode ser um período que ele não sabe ler.
  if (inventado && !palavras.every(conhecida)) {
    const p = pedido;
    return duvida('Não tenho certeza do período. Qual deles?', { ...p, periodo: inventado } as Pedido, p);
  }
  // No Assistente da profissional, "faturamento do mês" é o dela. Com palavra desconhecida ou pedindo o estúdio, não supõe.
  if (!pessoa && cat.propria && !estudioTodo && grupo !== 'profissional' && palavras.every(conhecida)) pessoa = cat.propria;
  if ('servico' in pedido && pedido.servico && !servico && !(continua && base && 'servico' in base && base.servico === pedido.servico)) {
    return naoAchei(pedido.servico, { tipo: 'comparar', agrupar: 'servico', periodo });
  }

  /* Tipo, com o que foi citado */
  const soComparaFaturamento = familias.length > 0 && !familias.some(f => f === 'faturamento' || f === 'atendimentos' || f === 'ticket_medio');
  if (citadas.length > 1) {
    if (soComparaFaturamento && !servico) {
      return duvida('Mostro uma pessoa por vez nesse número. Qual delas?', ...citadas.slice(0, 4).map((n): Pedido => ({ tipo: 'resumo', indicador: familias[0], periodo, pessoa: n })));
    }
    if (servico || (grupo && grupo !== 'profissional')) {
      const p = pedido;
      return duvida('Mostro uma pessoa por vez nessa conta. Qual delas?', ...citadas.slice(0, 4).map(n => comPessoa(p, n)));
    }
    return { ok: true, pedido: { tipo: 'comparar', agrupar: 'profissional', periodo } };
  }
  if (familias.includes('taxas')) return { ok: true, pedido: { tipo: 'resumo', indicador: 'taxas', periodo, ...(pessoa ? { pessoa } : {}) } };
  if (metodos.length && familias.includes('despesas')) return duvida('Ainda não separo as despesas por forma de pagamento. Posso mostrar o total:', { tipo: 'resumo', indicador: 'despesas', periodo });
  if (metodos.length) {
    if (pessoa || servico || (grupo && grupo !== 'pagamento')) {
      return duvida('O pagamento é da comanda inteira: não separo por pessoa, serviço ou cliente. Posso mostrar:', { tipo: 'comparar', agrupar: 'pagamento', periodo, ...(metodos.length === 1 ? { metodo: metodos[0] } : {}) });
    }
    return { ok: true, pedido: { tipo: 'comparar', agrupar: 'pagamento', periodo, ...(metodos.length === 1 ? { metodo: metodos[0] } : {}) } };
  }
  let agrupar: Agrupamento | undefined = grupo ?? (pedido.tipo === 'comparar' ? pedido.agrupar : undefined);
  if (servico && !agrupar) agrupar = 'servico';
  // "Quem faturou mais" com um nome só é a pessoa, a não ser que a pergunta compare com as outras.
  const contraOutras = tem(/\b(mais|menos|melhor|pior) (do )?que\b/);
  if (agrupar === 'profissional' && pessoa && !servico && !contraOutras && grupo !== 'profissional') agrupar = undefined;
  if (agrupar && pedido.tipo !== 'explicar_lucro') {
    if (agrupar === 'servico' && familias.includes('lucro') && !pessoa) return { ok: true, pedido: { tipo: 'margem_servicos', ...(servico ? { servico } : {}) } };
    if (soComparaFaturamento) {
      return duvida('Só comparo o faturamento e a quantidade de atendimentos. Posso mostrar:', { tipo: 'comparar', agrupar, periodo, ...(pessoa && agrupar !== 'profissional' ? { pessoa } : {}) });
    }
    const servicoFinal = servico ?? (continua && base?.tipo === 'comparar' && pedido.tipo === 'comparar' ? base.servico : undefined);
    const metodoFinal = agrupar === 'pagamento' && continua && base?.tipo === 'comparar' ? base.metodo : undefined;
    return { ok: true, pedido: {
      tipo: 'comparar', agrupar, periodo,
      ...(pessoa && agrupar !== 'profissional' ? { pessoa } : {}),
      ...(servicoFinal && agrupar !== 'pagamento' ? { servico: servicoFinal } : {}), ...(metodoFinal ? { metodo: metodoFinal } : {}),
    } };
  }
  if (pedido.tipo === 'explicar_lucro') {
    if (servico) return duvida('Ainda não explico o lucro de um serviço só. Posso mostrar quanto sobra nele:', { tipo: 'margem_servicos', servico });
    return { ok: true, pedido: pessoa ? { tipo: 'resumo', indicador: 'lucro', periodo, pessoa } : { tipo: 'explicar_lucro', periodo } };
  }
  // "Por que faturei menos": só o lucro tem explicação, e ela mostra a parte do faturamento.
  if (!pessoa && tem(/^(e |mas )?(por ?que|pq)\b/)) {
    const explicar: Pedido = { tipo: 'explicar_lucro', periodo };
    return !familias.length || familias.includes('lucro') ? { ok: true, pedido: explicar }
      : duvida('Ainda só explico a mudança do lucro, que mostra também quanto mudou no faturamento e nas despesas:', explicar);
  }
  const daIA: Indicador = pedido.tipo === 'resumo' ? pedido.indicador : 'faturamento';
  const querResumo = !familias.length && !continua && tem(/\b(resumo|relatorio|balanco|fechamento|como (foi|esta|vai|anda|estao|estamos|vamos))\b/);
  const indicador = familias.length === 1 ? familias[0] : querResumo ? 'geral' : continua && semAssunto && base?.tipo === 'resumo' ? base.indicador : daIA;
  return { ok: true, pedido: { tipo: 'resumo', indicador, periodo, ...(pessoa ? { pessoa } : {}) } };
}

/* ── Leitura sem a IA ── */

/** Ajuda, ação, hipótese ou motivo: quem separa isso é a IA. */
const PRECISA_IA = /\b(como|onde|jeito|passo|cadastr\w*|marc(?!o\b)\w*|mud(a|ar|e)|alter\w*|mand\w*|envi\w*|cancel(a|e|ar)|senha|alergi\w*|por ?que|pq|simul\w*|se|receber|recebi|deve\w*|pag(a|as|o|os|amento|amentos|ar|uei|ou)|tempo|preco|custa|valor d\w+)\b/;
/** Palavras que mudam o sentido da conta: na dúvida, a IA lê. */
const NUANCE = /\b(mais|menos|maior\w*|menor\w*|melhor\w*|pior\w*|outr\w+|so|apenas|cada|medi[ao]s?|historico|queda|cresceu|subiu|caiu|ranking|quem|vale)\b/;

/**
 * Lê a pergunta clara sem gastar a cota: um número, um período e, se houver, uma pessoa, um serviço ou uma
 * forma de pagamento, só com palavras conhecidas. Qualquer dúvida devolve `null`, e a IA lê.
 */
export function lerSemIA(pergunta: string, anterior: Pedido | null, cat: Catalogo): Conferencia | null {
  const t = limpar(pergunta);
  if (t.length > 120 || PRECISA_IA.test(t) || NUANCE.test(t.replace(/ticket medio/g, 'ticket'))) return null;
  const { resto, periodos } = lerPeriodos(t, cat.hoje);
  const palavras = resto.split(/[^a-z0-9]+/).filter(Boolean);
  const nomes = cat.equipe.flatMap(p => normalizarBusca(p.nome).split(/\s+/));
  const primeiros = new Set(cat.equipe.map(p => som(p.nome.trim().split(/\s+/)[0])));
  const ehNome = (w: string) => primeiros.has(som(w));
  const familias = FAMILIAS.filter(([, re]) => re.test(resto)).map(([f]) => f);
  const temItem = METODOS_LIDOS.some(([, re]) => re.test(resto)) || servicosCitados(resto, cat.servicos, ehNome).length > 0;
  const quantoFez = /\b(quanto|qnto|qto|qnt|total)\b/.test(resto) && /\b(fez|fiz|fizemos|fizeram|deu)\b/.test(resto);
  const continua = temPeriodo(anterior) && /^(e|agora) /.test(t) && (periodos.length === 1 || palavras.some(ehNome) || familias.length === 1);
  // "Quanto o Pix cobrou de taxa": o app não separa assim, e o Pix não pode sumir da resposta.
  if (METODOS_LIDOS.some(([, re]) => re.test(resto)) && familias.some(f => f !== 'faturamento')) return null;
  if (familias.length > 1 || !(familias.length === 1 || temItem || quantoFez || continua)) return null;

  const r = conferir(pergunta, { tipo: 'resumo', indicador: familias[0] ?? 'faturamento', periodo: { chave: 'mes' } }, anterior, cat);
  // Pergunta de número que o app não sabe atender: a IA também não saberia, e a dúvida sai na hora.
  if (!r.ok) return /^(e )?(quant|qnt|qto)/.test(t) ? r : null;
  const conhecida = (w: string) => /^\d+$/.test(w) || COMUNS.has(w) || nomes.includes(w) || ehNome(w)
    || cat.servicos.some(s => palavrasDoServico(s).includes(palavrasDoServico(w)[0]))
    || FAMILIAS.some(([, re]) => re.test(w)) || METODOS_LIDOS.some(([, re]) => re.test(w));
  return r.pedido.tipo !== 'fora' && palavras.every(conhecida) ? r : null;
}

/** A pessoa pediu para comparar? Sem isso, a resposta traz só o número pedido. */
export const pedeComparacao = (pergunta: string): boolean =>
  /\b(compar\w*|(a|do que|que) (mais|menos)|(mais|menos|melhor|pior) (do )?que|em relacao|diferenca|cresc\w*|subi\w*|cai\w*|aument\w*|diminu\w*|mudou|evolu\w*|versus|vs)\b/.test(normalizarBusca(pergunta));

/** O mesmo pedido, só de uma pessoa. */
export function comPessoa(p: Pedido, pessoa: string): Pedido {
  if (p.tipo === 'comparar' && p.agrupar !== 'profissional' && p.agrupar !== 'pagamento') return { ...p, pessoa };
  const periodo: PeriodoPedido = temPeriodo(p) ? p.periodo : { chave: 'mes' };
  return { tipo: 'resumo', indicador: p.tipo === 'resumo' ? p.indicador : p.tipo === 'explicar_lucro' ? 'lucro' : 'faturamento', periodo, pessoa };
}

/** Serviços citados: pelo nome inteiro do cadastro ou por palavras que aparecem em algum ("sobrancelha"). */
function servicosCitados(texto: string, servicos: string[], ehNome: (w: string) => boolean): string[] {
  let ditas = palavrasDoServico(texto);
  const achados: string[] = [];
  const tamanho = (s: string) => palavrasDoServico(s).length;
  for (const s of [...servicos].sort((a, b) => tamanho(b) - tamanho(a))) {
    const ps = palavrasDoServico(s);
    if (!ps.length || !` ${ditas.join(' ')} `.includes(` ${ps.join(' ')} `) || (ps.length === 1 && ehNome(ps[0]))) continue;
    achados.push(s);
    ditas = ` ${ditas.join(' ')} `.replace(` ${ps.join(' ')} `, ' | ').trim().split(' ');
  }
  const soltas = [...new Set(ditas.filter(w => w.length > 3 && !COMUNS.has(w) && !ehNome(w) && servicos.some(s => palavrasDoServico(s).includes(w))))];
  if (!soltas.length) return achados;
  const juntas = soltas.join(' ');
  return [...achados, ...(servicos.some(s => servicoCasa(s, juntas)) ? [juntas] : soltas)];
}

/** Dois meses inteiros seguidos: devolve o mais recente. */
function maisRecente(ps: PeriodoPedido[], hoje: string): PeriodoPedido | null {
  if (ps.length !== 2) return null;
  const l = ps.map(p => ({ p, ...periodoDoPedido(p, hoje) })).sort((a, b) => (a.atual.startDate < b.atual.startDate ? 1 : -1));
  const doMes = l.every(x => x.atual.startDate.endsWith('-01') && x.atual.startDate.slice(0, 7) === x.atual.endDate.slice(0, 7));
  return doMes && l[0].anterior.startDate === l[1].atual.startDate ? l[0].p : null;
}
