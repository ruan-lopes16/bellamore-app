/**
 * Contas do Assistente. Faturamento, lucro e rankings vêm de kpis-financeiros.ts; aqui ficam só as
 * que nenhuma tela tinha: dia da semana, diferença do lucro, simulação de comissão e margem por hora.
 */
import {
  arredondar, ehAtendimentoFaturavel, num, rankingAtendimentos, resumoMetodosPagamento, valorAtendimentoReceita,
  valorServicoExtra, type AgendamentoFinRow, type KpisFinanceiros, type PagamentoFinRow, type ServicoExtraFinRow, type Valor,
} from '../kpis-financeiros';
import { chaveDiaBRT, diaDaSemana } from '../periodos';
import { PAGAMENTO_METODO_LABEL } from '../dominio';
import { compararNome, normalizarBusca } from '../busca';
import type { Agrupamento } from './pedido';

export type ItemComparacao = {
  chave: string; nome: string; valor: number; quantidade: number;
  /** Valor ÷ atendimentos pagos (sem sessão de pacote). `null` sem nenhum. */
  media: number | null;
  /** Parte do total, em %. */
  participacao: number;
};
export type Comparacao = { total: number; itens: ItemComparacao[] };

const SEM = '__sem__';
const NOME_SEM: Record<Agrupamento, string> = {
  profissional: 'Sem profissional', servico: 'Sem serviço cadastrado', cliente: 'Sem cliente', dia_semana: '', pagamento: '',
};
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

function fechar(itens: Omit<ItemComparacao, 'participacao'>[]): Comparacao {
  const total = arredondar(itens.reduce((s, i) => s + i.valor, 0));
  return {
    total,
    itens: itens
      .sort((a, b) => Number(a.chave === SEM) - Number(b.chave === SEM) || b.valor - a.valor || b.quantidade - a.quantidade || compararNome(a.nome, b.nome))
      .map(i => ({ ...i, participacao: total > 0 ? (i.valor / total) * 100 : 0 })),
  };
}

/** A mesma comparação só com a quantidade: os valores não seguem para a tela. */
export function soQuantidades(c: Comparacao): Comparacao {
  const itens = c.itens.filter(i => i.quantidade > 0).sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = itens.reduce((s, i) => s + i.quantidade, 0);
  return { total, itens: itens.map(i => ({ ...i, valor: i.quantidade, media: null, participacao: (i.quantidade / total) * 100 })) };
}

/** Atendimentos concluídos + serviços extras, já recortados ao período. O total é o do Financeiro. */
export function compararAtendimentos(
  ags: AgendamentoFinRow[], extras: ServicoExtraFinRow[], por: Exclude<Agrupamento, 'pagamento'>,
): Comparacao {
  const chaveAg = (a: AgendamentoFinRow) => (por === 'dia_semana' ? String(diaDaSemana(chaveDiaBRT(a.data_hora_inicio)))
    : por === 'profissional' ? a.profissional_id : por === 'servico' ? a.servico_id : a.cliente_id) ?? SEM;
  const pagos = new Map<string, number>();
  for (const a of ags) if (ehAtendimentoFaturavel(a)) pagos.set(chaveAg(a), (pagos.get(chaveAg(a)) ?? 0) + 1);
  const media = (chave: string, valor: number) => (pagos.get(chave) ? arredondar(valor / pagos.get(chave)!) : null);

  if (por === 'dia_semana') {
    const mapa = new Map<string, { valor: number; quantidade: number }>();
    const somar = (dia: string, valor: number, quantidade: number) => {
      const m = mapa.get(dia) ?? { valor: 0, quantidade: 0 };
      mapa.set(dia, { valor: m.valor + valor, quantidade: m.quantidade + quantidade });
    };
    for (const a of ags) if (a.status === 'concluido') somar(chaveAg(a), ehAtendimentoFaturavel(a) ? valorAtendimentoReceita(a) : 0, 1);
    for (const x of extras) somar(String(diaDaSemana(chaveDiaBRT(x.fechada_at))), valorServicoExtra(x), 0);
    return fechar([...mapa].map(([chave, m]) => {
      const valor = arredondar(m.valor);
      return { chave, nome: DIAS[Number(chave)], valor, quantidade: m.quantidade, media: media(chave, valor) };
    }));
  }

  const itens = rankingAtendimentos(ags, por, extras)
    .map(r => ({ chave: r.chave, nome: r.chave === SEM ? NOME_SEM[por] : r.nome, valor: r.receita, quantidade: r.quantidade, media: media(r.chave, r.receita) }));
  // O ranking deixa de fora o extra sem profissional, serviço ou cliente. Aqui ele aparece, para o total fechar.
  const solto = arredondar(extras
    .filter(x => !(por === 'profissional' ? x.profissional_id : por === 'servico' ? x.servico_id : x.cliente_id))
    .reduce((s, x) => s + valorServicoExtra(x), 0));
  if (solto > 0) {
    const sem = itens.find(i => i.chave === SEM);
    if (sem) { sem.valor = arredondar(sem.valor + solto); sem.media = media(SEM, sem.valor); }
    else itens.push({ chave: SEM, nome: NOME_SEM[por], valor: solto, quantidade: 0, media: null });
  }
  return fechar(itens);
}

export function compararPagamentos(pags: PagamentoFinRow[]): Comparacao {
  return fechar(resumoMetodosPagamento(pags).map(m => ({
    chave: m.metodo, nome: PAGAMENTO_METODO_LABEL[m.metodo as keyof typeof PAGAMENTO_METODO_LABEL] ?? m.metodo,
    valor: m.valor, quantidade: m.quantidade, media: arredondar(m.valor / m.quantidade),
  })));
}

export type ParteDoLucro = { rotulo: string; valor: number };

/** Quanto cada parte somou (+) ou tirou (−) do lucro. A soma das partes é a diferença do lucro. */
export function diferencaDoLucro(atual: KpisFinanceiros, anterior: KpisFinanceiros): { diferenca: number; partes: ParteDoLucro[] } {
  const d = (f: (k: KpisFinanceiros) => number) => arredondar(f(atual) - f(anterior));
  const faturamento = d(k => k.bruto);
  const receitas: ParteDoLucro[] = [];
  if (atual.mesesComFechamento.length || anterior.mesesComFechamento.length) {
    // O fechamento importado só tem o total do mês: não dá para separar serviço de venda.
    receitas.push({ rotulo: 'Faturamento', valor: faturamento });
  } else {
    const vendas = d(k => k.avulsasForaDoFechamento.vendas);
    const taxas = d(k => k.avulsasForaDoFechamento.taxasReserva + k.avulsasForaDoFechamento.taxasCancelamento);
    const saldo = d(k => k.avulsasForaDoFechamento.saldoClientes);
    const ajustes = d(k => k.avulsasForaDoFechamento.ajustesComandas);
    receitas.push(
      { rotulo: 'Serviços e extras', valor: arredondar(faturamento - vendas - taxas - saldo - ajustes) },
      { rotulo: 'Vendas', valor: vendas },
      { rotulo: 'Taxas de reserva e cancelamento', valor: taxas },
      { rotulo: 'Saldo de clientes', valor: saldo },
      { rotulo: 'Ajustes de comandas', valor: ajustes },
    );
  }
  const partes = [
    ...receitas,
    { rotulo: 'Despesas pagas', valor: d(k => -k.despesas) },
    { rotulo: 'Comissões', valor: d(k => -k.comissoes) },
    { rotulo: 'Taxas de cartão', valor: d(k => -k.taxasCartao) },
  ].filter(p => p.valor !== 0).sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  return { diferenca: d(k => k.lucro), partes };
}

export type ComissaoSimulavel = { valorServico: number; percentual: number; valorComissao: number; ajuste: boolean };
export type Simulacao = {
  percentual: number;
  /** Porcentagem de hoje; `null` quando há mais de uma no período. */
  percentualAtual: number | null;
  servicos: number;
  comissaoAtual: number; comissaoNova: number; diferenca: number;
  lucroAtual: number; lucroNovo: number;
};

/** Mesmo arredondamento da coluna `comissoes.valor_comissao` (por serviço, em centavos). */
const comissaoDe = (valorServico: number, percentual: number) =>
  Math.round((Math.round(valorServico * 100) * Math.round(percentual * 100)) / 10000) / 100;

/** Troca a porcentagem de cada serviço feito. Ajuste de comanda reaberta fica como está. */
export function simularComissao(itens: ComissaoSimulavel[], percentual: number, lucro: number): Simulacao {
  const servicos = itens.filter(i => !i.ajuste);
  const comissaoAtual = arredondar(itens.reduce((s, i) => s + i.valorComissao, 0));
  const comissaoNova = arredondar(itens.reduce((s, i) => s + (i.ajuste ? i.valorComissao : comissaoDe(i.valorServico, percentual)), 0));
  const diferenca = arredondar(comissaoNova - comissaoAtual);
  const usados = new Set(servicos.map(i => i.percentual));
  return {
    percentual, percentualAtual: usados.size === 1 ? [...usados][0] : null, servicos: servicos.length,
    comissaoAtual, comissaoNova, diferenca, lucroAtual: lucro, lucroNovo: arredondar(lucro - diferenca),
  };
}

export type ServicoMargemRow = {
  id: string; nome: string; preco: Valor; custo: Valor; duracao_minutos: number | null;
  insumos: { quantidade: Valor; produto: { preco_custo: Valor } | null }[] | null;
};
export type ComissaoServicoRow = {
  id: string; valor_servico: Valor; valor_comissao: Valor; ajuste_descricao: string | null;
  agendamento: { servico_id: string | null } | null; item: { servico_id: string | null } | null;
};
export type MargemServico = {
  id: string; nome: string; preco: number; material: number; comissao: number; sobra: number; minutos: number; porHora: number;
  /** Sem custo no serviço nem nos materiais: a sobra real é menor. */
  semMaterial: boolean;
};

/**
 * Sobra por hora = (preço − material − comissão) ÷ duração. Material: o custo digitado no serviço
 * (o mesmo da tela Serviços) ou, sem ele, a soma dos materiais cadastrados; nunca os dois.
 * Comissão: média praticada no serviço. Sem comissão registrada, vai para `semDados`.
 */
export function margemPorServico(servicos: ServicoMargemRow[], comissoes: ComissaoServicoRow[]): { itens: MargemServico[]; semDados: string[] } {
  const feitos = new Map<string, { valor: number; comissao: number }>();
  for (const c of comissoes) {
    const id = c.agendamento?.servico_id ?? c.item?.servico_id;
    if (!id || c.ajuste_descricao) continue;
    const f = feitos.get(id) ?? { valor: 0, comissao: 0 };
    feitos.set(id, { valor: f.valor + num(c.valor_servico), comissao: f.comissao + num(c.valor_comissao) });
  }
  const itens: MargemServico[] = [];
  const semDados: string[] = [];
  for (const s of servicos) {
    const f = feitos.get(s.id);
    const minutos = s.duracao_minutos ?? 0;
    const preco = num(s.preco);
    if (!f || f.valor <= 0 || minutos <= 0 || preco <= 0) { semDados.push(s.nome); continue; }
    const insumos = (s.insumos ?? []).map(i => num(i.quantidade) * num(i.produto?.preco_custo));
    const material = arredondar(num(s.custo) > 0 ? num(s.custo) : insumos.reduce((a, b) => a + b, 0));
    const comissao = arredondar(preco * (f.comissao / f.valor));
    const sobra = arredondar(preco - material - comissao);
    itens.push({
      id: s.id, nome: s.nome, preco, material, comissao, sobra, minutos, porHora: arredondar((sobra / minutos) * 60),
      semMaterial: num(s.custo) <= 0 && (insumos.length === 0 || insumos.some(v => v <= 0)),
    });
  }
  return { itens: itens.sort((a, b) => a.porHora - b.porHora || compararNome(a.nome, b.nome)), semDados: semDados.sort(compararNome) };
}

export type PessoaEquipe = { id: string; nome: string; ativo: boolean };

const LIGACAO = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'e', 'em', 'no', 'na', 'a', 'o']);
/** Palavras que identificam um serviço, sem acento, sem ligação e no singular simples. */
export const palavrasDoServico = (t: string): string[] =>
  normalizarBusca(t).split(/[^a-z0-9]+/).filter(w => w && !LIGACAO.has(w)).map(w => (w.length > 3 ? w.replace(/s$/, '') : w));

/** O serviço tem todas as palavras do filtro? "sobrancelha" serve para "Design de Sobrancelha". */
export function servicoCasa(servico: string | null | undefined, filtro: string): boolean {
  const nome = palavrasDoServico(servico ?? '');
  const alvo = palavrasDoServico(filtro);
  return alvo.length > 0 && alvo.every(w => nome.includes(w));
}

/** Quem serve para o nome digitado: nome completo igual vence; senão, cada palavra começa alguma do nome. */
export function acharPessoas(digitado: string, equipe: PessoaEquipe[]): PessoaEquipe[] {
  const alvo = normalizarBusca(digitado);
  const iguais = equipe.filter(p => normalizarBusca(p.nome) === alvo);
  if (iguais.length) return iguais;
  const palavras = alvo.split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  return equipe.filter(p => {
    const nomes = normalizarBusca(p.nome).split(/\s+/);
    return palavras.every(q => nomes.some(n => n.startsWith(q)));
  });
}
