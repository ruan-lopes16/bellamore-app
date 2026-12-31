/** Período do pedido → limites iguais aos dos Relatórios, período de comparação e rótulos. */
import {
  diasEntre, limitesDias, limitesDoPeriodo, mesesDoIntervalo, mesesInteirosDoIntervalo, rotuloDataBR,
  rotuloMesAno, somarDias, somarMeses, ultimoDiaDoMes, type Limites,
} from '../periodos';
import { getFechamentoForMonth, type FinanceiroFechamentoRow } from '../fechamentos-mensais';
import type { PeriodoPedido } from './pedido';

export type PeriodoCalculado = {
  atual: Limites;
  anterior: Limites;
  /** Dentro da frase: 'em dezembro', 'hoje', 'de 01/12/2026 a 15/12/2026'. */
  rotulo: string;
  /** Já com a preposição: 'aos mesmos dias de novembro'. */
  comparadoCom: string;
};

const menor = (a: string, b: string) => (a < b ? a : b);

/** Mês em português; o ano só aparece quando não é o atual. */
export function nomeDoMes(chave: string, hoje: string): string {
  const [mes, ...ano] = rotuloMesAno(chave).toLowerCase().split(' ');
  return chave.slice(0, 4) === hoje.slice(0, 4) ? mes : `${mes} de ${ano[ano.length - 1]}`;
}

/** O intervalo é formado só por meses inteiros? Devolve quantos. */
function mesesCheios(l: Limites): number {
  const inteiros = mesesInteirosDoIntervalo(l).length;
  return inteiros === mesesDoIntervalo(l).length ? inteiros : 0;
}

/** Período em andamento é comparado até o mesmo ponto do anterior. */
function cortar(chave: PeriodoPedido['chave'], anterior: Limites, hoje: string): Limites {
  if (chave === 'semana') return limitesDias(anterior.startDate, somarDias(hoje, -7));
  const mes = chave === 'ano' ? `${Number(hoje.slice(0, 4)) - 1}-${hoje.slice(5, 7)}` : anterior.endDate.slice(0, 7);
  return limitesDias(anterior.startDate, menor(`${mes}-${hoje.slice(8, 10)}`, ultimoDiaDoMes(mes)));
}

export function periodoDoPedido(p: PeriodoPedido, hoje: string): PeriodoCalculado {
  const { atual, anterior: base } = limitesDoPeriodo(p.chave, hoje, p.chave === 'custom' ? { custom: p } : {});
  const cheios = p.chave === 'custom' ? mesesCheios(atual) : 0;
  let anterior = base;
  if (cheios) {
    const ini = somarMeses(atual.startDate.slice(0, 7), -cheios);
    anterior = limitesDias(`${ini}-01`, somarDias(atual.startDate, -1));
  }
  const andamento = atual.endDate > hoje;
  if (andamento) anterior = cortar(p.chave, anterior, hoje);

  const datas = (l: Limites) => `${rotuloDataBR(l.startDate)} a ${rotuloDataBR(l.endDate)}`;
  const mesAtual = nomeDoMes(atual.startDate, hoje);
  const mesAnterior = nomeDoMes(anterior.startDate, hoje);
  let rotulo: string;
  let comparadoCom = `ao período anterior (${datas(anterior)})`;
  switch (p.chave) {
    case 'hoje': rotulo = 'hoje'; comparadoCom = 'a ontem'; break;
    case 'semana':
      rotulo = 'nesta semana';
      comparadoCom = andamento ? 'aos mesmos dias da semana passada' : 'à semana passada';
      break;
    case 'mes':
    case 'mes_anterior':
      rotulo = `em ${mesAtual}`;
      comparadoCom = andamento ? `aos mesmos dias de ${mesAnterior}` : `a ${mesAnterior}`;
      break;
    case 'trimestre': rotulo = 'nos últimos 3 meses'; break;
    case 'semestre': rotulo = 'nos últimos 6 meses'; break;
    case 'ano': rotulo = `em ${atual.startDate.slice(0, 4)}`; break;
    case 'custom':
      if (cheios === 1) { rotulo = `em ${mesAtual}`; comparadoCom = `a ${mesAnterior}`; }
      else if (diasEntre(atual.startDate, atual.endDate) === 0) rotulo = `em ${rotuloDataBR(atual.startDate)}`;
      else rotulo = `de ${datas(atual)}`;
  }
  return { atual, anterior, rotulo, comparadoCom };
}

/** Meses com fechamento importado que o período cobre por inteiro (o Financeiro usa o valor importado). */
export function mesesImportados(fechamentos: FinanceiroFechamentoRow[], l: Limites): string[] {
  return mesesInteirosDoIntervalo(l).filter(k => getFechamentoForMonth(fechamentos, k));
}

/** Meses importados que o período só toca em parte: o fechamento vale para o mês todo e não se aplica. */
export function mesesImportadosEmParte(fechamentos: FinanceiroFechamentoRow[], l: Limites): string[] {
  const inteiros = new Set(mesesInteirosDoIntervalo(l));
  return mesesDoIntervalo(l).filter(k => !inteiros.has(k) && getFechamentoForMonth(fechamentos, k));
}
