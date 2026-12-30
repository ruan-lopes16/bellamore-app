/**
 * Linhas de "De onde veio e para onde foi", iguais no mês e na visão Geral: o que entrou, o que saiu e
 * o que sobrou. Só organiza números já calculados por shared/kpis-financeiros.
 */
import { cartoesReceitasAvulsas, resultadoAposRetiradas, resumoMetodosPagamento, type KpisFinanceiros, type PagamentoFinRow } from './kpis-financeiros';

export type Destino = 'despesas' | 'retiradas' | 'taxas' | 'vendas' | 'comissoes';

export type LinhaCascata = {
  chave: string;
  rotulo: string;
  /** Sempre positivo nas saídas; o sinal vem do `papel`. */
  valor: number;
  /** origem: parte do que entrou; saida: desconta; total/subtotal/resultado: acumulado até ali. */
  papel: 'origem' | 'total' | 'saida' | 'subtotal' | 'resultado';
  apoio?: string;
  destino?: Destino;
};

const DESTINO_AVULSA: Record<string, Destino | undefined> = { taxasCancelamento: 'taxas', taxasReserva: 'taxas' };

export function linhasDemonstrativo(kpis: KpisFinanceiros, { importado = 0, retiradas = 0, resultado }: {
  /** Parte do bruto que veio de fechamento importado (não dá para separar serviço de produto). */
  importado?: number;
  /** Retiradas da dona no período; 0 esconde as duas linhas. */
  retiradas?: number;
  /** 'Lucro do mês' ou 'Lucro do período'. */
  resultado: string;
}): LinhaCascata[] {
  const avulsas = cartoesReceitasAvulsas(kpis);
  const vendas = kpis.avulsasForaDoFechamento.vendas;
  const servicos = Math.round((kpis.bruto - importado - vendas - avulsas.reduce((s, c) => s + c.valor, 0)) * 100) / 100;
  const origens: LinhaCascata[] = [
    ...(importado > 0 ? [{ chave: 'importado', rotulo: 'Fechamentos importados', valor: importado, papel: 'origem' as const }] : []),
    ...(servicos !== 0 ? [{ chave: 'servicos', rotulo: 'Serviços', valor: servicos, papel: 'origem' as const }] : []),
    ...(vendas > 0 ? [{ chave: 'vendas', rotulo: 'Vendas', valor: vendas, papel: 'origem' as const, destino: 'vendas' as const }] : []),
    ...avulsas.map(c => ({
      chave: c.id, rotulo: c.rotulo, valor: c.valor, papel: 'origem' as const, apoio: c.sub ?? undefined, destino: DESTINO_AVULSA[c.id],
    })),
  ];
  return [
    // Só serviços (ou só o importado) repetiria o total: aí basta o faturamento.
    ...(origens.length === 1 && ['servicos', 'importado'].includes(origens[0].chave) ? [] : origens),
    { chave: 'bruto', rotulo: 'Faturamento bruto', valor: kpis.bruto, papel: 'total' },
    { chave: 'cartao', rotulo: 'Taxas de cartão', valor: kpis.taxasCartao, papel: 'saida' },
    { chave: 'liquido', rotulo: 'Líquido após taxas', valor: kpis.liquidoAposTaxas, papel: 'subtotal' },
    { chave: 'comissoes', rotulo: 'Comissões', valor: kpis.comissoes, papel: 'saida', destino: 'comissoes' },
    { chave: 'despesas', rotulo: 'Despesas pagas', valor: kpis.despesas, papel: 'saida', destino: 'despesas' },
    { chave: 'lucro', rotulo: resultado, valor: kpis.lucro, papel: 'resultado' },
    ...(retiradas > 0 ? [
      { chave: 'retiradas', rotulo: 'Retiradas da dona', valor: retiradas, papel: 'saida' as const, destino: 'retiradas' as const },
      { chave: 'apos', rotulo: 'Após retiradas', valor: resultadoAposRetiradas(kpis.lucro, retiradas), papel: 'subtotal' as const },
    ] : []),
  ];
}

/** Posição (em %) da barra de cada linha: as origens somam, as saídas voltam do ponto em que a conta estava. */
export function posicoesCascata(linhas: LinhaCascata[]): { inicio: number; largura: number }[] {
  let corrente = 0;
  const trechos = linhas.map(l => {
    if (l.papel === 'origem') { const de = corrente; corrente += l.valor; return [de, corrente]; }
    if (l.papel === 'saida') { const de = corrente; corrente -= l.valor; return [corrente, de]; }
    corrente = l.valor;
    return [0, l.valor];
  });
  const pontos = trechos.flat();
  const min = Math.min(0, ...pontos);
  const escala = Math.max(0, ...pontos) - min || 1;
  return trechos.map(([a, b]) => ({
    inicio: ((Math.min(a, b) - min) / escala) * 100,
    largura: (Math.abs(b - a) / escala) * 100,
  }));
}

export type FormaDoMes = { metodo: string; valor: number; liquido: number; quantidade: number; percentual: number };

/** Formas de pagamento das linhas recebidas, com o que cai na conta em cada uma. */
export function formasDoPeriodo(pagamentos: PagamentoFinRow[]): FormaDoMes[] {
  const liquido: Record<string, number> = {};
  for (const p of pagamentos) liquido[p.metodo] = (liquido[p.metodo] ?? 0) + Number(p.valor_liquido ?? p.valor ?? 0);
  return resumoMetodosPagamento(pagamentos).map(f => ({ ...f, liquido: Math.round((liquido[f.metodo] ?? 0) * 100) / 100 }));
}
