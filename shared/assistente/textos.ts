/** Frases, notas e ajuda do Assistente. Nada aqui vem da IA. */
import type { KpisFinanceiros } from '../kpis-financeiros';
import type { Acesso } from '../permissoes';
import type { Comparacao, MargemServico, Simulacao, ParteDoLucro } from './calculos';
import type { Agrupamento, Indicador, MetodoPedido, TemaAjuda } from './pedido';
import type { PeriodoCalculado } from './periodo';
import { dinheiro, forte, frase, lista, plural, porcento, type Frase, type Trecho } from './frase';

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export const POR: Record<Agrupamento, string> = {
  profissional: 'por profissional', servico: 'por serviço', cliente: 'por cliente',
  dia_semana: 'por dia da semana', pagamento: 'por forma de pagamento',
};

export const INDICADOR: Record<Indicador, string> = {
  geral: 'Resumo', faturamento: 'Faturamento', lucro: 'Lucro', despesas: 'Despesas', taxas: 'Taxas de cartão', comissoes: 'Comissão',
  ticket_medio: 'Ticket médio', atendimentos: 'Atendimentos', faltas: 'Faltas e cancelamentos',
};
export const METODO: Record<MetodoPedido, string> = {
  pix: 'Pix', dinheiro: 'dinheiro', cartao: 'cartão', credito: 'crédito', debito: 'débito', cortesia: 'cortesia',
};

export type LinhaResumo = {
  id: 'faturamento' | 'taxas' | 'comissoes' | 'despesas' | 'lucro' | 'ticket_medio' | 'atendimentos' | 'faltas' | 'cancelados' | 'marcados';
  rotulo: string; formato: 'moeda' | 'numero';
  valor: number;
  /** `null` quando não dá para comparar. */
  anterior: number | null;
};

const LINHAS: { id: LinhaResumo['id']; rotulo: string; formato: LinhaResumo['formato']; ler: (k: KpisFinanceiros) => number }[] = [
  { id: 'faturamento', rotulo: 'Faturamento', formato: 'moeda', ler: k => k.bruto },
  { id: 'taxas', rotulo: 'Taxas de cartão', formato: 'moeda', ler: k => k.taxasCartao },
  { id: 'comissoes', rotulo: 'Comissões', formato: 'moeda', ler: k => k.comissoes },
  { id: 'despesas', rotulo: 'Despesas pagas', formato: 'moeda', ler: k => k.despesas },
  { id: 'lucro', rotulo: 'Lucro', formato: 'moeda', ler: k => k.lucro },
  { id: 'ticket_medio', rotulo: 'Ticket médio', formato: 'moeda', ler: k => k.ticketMedio },
  { id: 'atendimentos', rotulo: 'Atendimentos', formato: 'numero', ler: k => k.atendimentos },
  { id: 'faltas', rotulo: 'Faltas', formato: 'numero', ler: k => k.faltas },
  { id: 'cancelados', rotulo: 'Cancelamentos', formato: 'numero', ler: k => k.cancelados },
];
const DA_AGENDA: LinhaResumo['id'][] = ['atendimentos', 'faltas', 'cancelados'];
const DO_FATURAMENTO: LinhaResumo['id'][] = ['faturamento', 'ticket_medio', ...DA_AGENDA];

/** Linhas que o Assistente da gestora mostra. Com `valores`, entra o faturamento; lucro, despesas, taxas e comissões nunca. */
export const linhasDaGestora = (linhas: LinhaResumo[], valores: boolean): LinhaResumo[] =>
  linhas.filter(l => (valores ? DO_FATURAMENTO : DA_AGENDA).includes(l.id));

/** Horários que ainda não aconteceram nem foram cancelados. */
export const linhaDosMarcados = (k: KpisFinanceiros): LinhaResumo => ({
  id: 'marcados', rotulo: 'Ainda marcados', formato: 'numero', anterior: null, valor: marcados(k),
});
const marcados = (k: KpisFinanceiros) => Math.max(0, k.totalAgendamentos - k.atendimentos - k.faltas - k.cancelados);
const listaDaAgenda = (k: KpisFinanceiros): (string | Trecho)[] => [
  forte(plural(k.atendimentos, 'atendimento concluído', 'atendimentos concluídos')),
  `, ${plural(k.faltas, 'falta', 'faltas')} e ${plural(k.cancelados, 'cancelamento', 'cancelamentos')}`,
];

/** Resumo sem lucro: a agenda e, com `valores`, o faturamento. */
export const fraseDaAgenda = (k: KpisFinanceiros, p: PeriodoCalculado, valores: boolean, quem?: string): Frase => frase(
  `${maiuscula(p.rotulo)}, `, ...(quem ? [forte(quem), ' teve '] : valores ? ['o estúdio faturou ', dinheiro(k.bruto), ', com '] : ['foram ']), ...listaDaAgenda(k),
  ...(marcados(k) && !quem ? ['. Ainda há ', forte(plural(marcados(k), 'horário marcado', 'horários marcados'))] : []), '.',
);

export const linhasDoResumo = (atual: KpisFinanceiros, anterior: KpisFinanceiros | null): LinhaResumo[] =>
  LINHAS.map(({ ler, ...l }) => ({ ...l, valor: ler(atual), anterior: anterior ? ler(anterior) : null }));

/** Lucro negativo é dito como prejuízo. */
const lucroOuPrejuizo = (v: number): (string | Trecho)[] =>
  v < 0 ? ['o prejuízo foi de ', dinheiro(-v)] : ['o lucro foi de ', dinheiro(v)];

export function fraseDoResumo(indicador: Indicador, k: KpisFinanceiros, p: PeriodoCalculado): Frase {
  const quando = `${maiuscula(p.rotulo)}, `;
  if (indicador === 'geral') return frase(quando, 'o estúdio faturou ', dinheiro(k.bruto), ' e ', ...lucroOuPrejuizo(k.lucro), '.');
  const principal: Record<Exclude<Indicador, 'geral'>, (string | Trecho)[]> = {
    faturamento: ['o faturamento foi de ', dinheiro(k.bruto)],
    lucro: lucroOuPrejuizo(k.lucro),
    despesas: ['as despesas pagas somaram ', dinheiro(k.despesas)],
    taxas: ['as taxas de cartão somaram ', dinheiro(k.taxasCartao)],
    comissoes: ['as comissões somaram ', dinheiro(k.comissoes), ...(k.comissoesPendentes > 0 ? [' (', dinheiro(k.comissoesPendentes), ' ainda a pagar)'] : [])],
    ticket_medio: ['o ticket médio foi de ', dinheiro(k.ticketMedio)],
    atendimentos: ['foram ', forte(plural(k.atendimentos, 'atendimento concluído', 'atendimentos concluídos'))],
    faltas: ['houve ', forte(plural(k.faltas, 'falta', 'faltas')), ` e ${plural(k.cancelados, 'cancelamento', 'cancelamentos')}`],
  };
  return frase(quando, ...principal[indicador], '.');
}

/** "São R$ 10,00 a mais em relação a outubro.", só para quem pediu a comparação. `null` = não dá para comparar. */
export function fraseDaMudanca(indicador: Indicador, linhas: LinhaResumo[], p: PeriodoCalculado): Frase | null {
  const l = linhas.find(x => x.id === indicador) ?? linhas.find(x => x.id === 'faturamento');
  const dif = l && l.anterior !== null ? Math.round((l.valor - l.anterior) * 100) / 100 : null;
  if (!l || dif === null) return null;
  return dif === 0 ? frase(`Sem mudança em relação ${p.comparadoCom}.`)
    : frase(l.formato === 'moeda' ? dinheiro(Math.abs(dif)) : forte(String(Math.abs(dif))), ` a ${dif > 0 ? 'mais' : 'menos'} em relação ${p.comparadoCom}.`);
}

const DA_PESSOA: LinhaResumo['id'][] = ['faturamento', 'comissoes', 'ticket_medio', 'atendimentos', 'faltas', 'cancelados'];

/** Só o que é de uma pessoa: despesas, taxas e lucro são do estúdio. */
export const linhasDaPessoa = (atual: KpisFinanceiros, anterior: KpisFinanceiros | null, comComissao: boolean): LinhaResumo[] =>
  linhasDoResumo(atual, anterior)
    .filter(l => DA_PESSOA.includes(l.id) && (comComissao || l.id !== 'comissoes'))
    .map(l => (l.id === 'comissoes' ? { ...l, rotulo: 'Comissão' } : l));

export function fraseDaPessoa(nome: string, indicador: Indicador, k: KpisFinanceiros, p: PeriodoCalculado, linhas: LinhaResumo[], propria = false): Frase {
  const linha = linhas.find(l => l.id === indicador) ?? linhas.find(l => l.id === 'faturamento');
  const quem = forte(nome);
  if (propria) {
    const suas: Partial<Record<LinhaResumo['id'], (string | Trecho)[]>> = {
      comissoes: ['a sua comissão foi de ', dinheiro(k.comissoes)],
      ticket_medio: ['o seu ticket médio foi de ', dinheiro(k.ticketMedio)],
      atendimentos: ['você fez ', forte(plural(k.atendimentos, 'atendimento', 'atendimentos'))],
      faltas: ['você teve ', forte(plural(k.faltas, 'falta', 'faltas')), ` e ${plural(k.cancelados, 'cancelamento', 'cancelamentos')}`],
    };
    return frase(`${maiuscula(p.rotulo)}, `, ...(suas[linha!.id] ?? ['você faturou ', dinheiro(k.bruto)]), '.');
  }
  const partes: Partial<Record<LinhaResumo['id'], (string | Trecho)[]>> = {
    comissoes: ['a comissão de ', quem, ' foi de ', dinheiro(k.comissoes)],
    ticket_medio: ['o ticket médio de ', quem, ' foi de ', dinheiro(k.ticketMedio)],
    atendimentos: [quem, ' fez ', forte(plural(k.atendimentos, 'atendimento', 'atendimentos'))],
    faltas: [quem, ' teve ', forte(plural(k.faltas, 'falta', 'faltas')), ` e ${plural(k.cancelados, 'cancelamento', 'cancelamentos')}`],
  };
  return frase(`${maiuscula(p.rotulo)}, `, ...(partes[linha!.id] ?? [quem, ' faturou ', dinheiro(k.bruto)]), '.');
}

export function fraseDaComparacao(por: Agrupamento, c: Comparacao, proprio: boolean): Frase {
  const [a, b] = c.itens.filter(i => i.chave !== '__sem__');
  if (!a || c.total <= 0) return frase('Os atendimentos deste período não têm valor cobrado.');
  // "Quem atendeu mais" pode não ser quem faturou mais: diz os dois quando são diferentes.
  const q = c.itens.filter(i => i.chave !== '__sem__').reduce((x, y) => (y.quantidade > x.quantidade ? y : x));
  return frase(
    forte(a.nome), por === 'pagamento' ? ' concentra ' : ' lidera com ', dinheiro(a.valor), `, ${Math.round(a.participacao)}% do total`,
    ...(b && b.valor > 0 ? [`. Em seguida vem ${b.nome}, com `, dinheiro(b.valor)] : []), '.',
    ...(por !== 'pagamento' && q.quantidade > a.quantidade ? [' Em quantidade, lidera ', forte(q.nome), `, com ${plural(q.quantidade, 'atendimento', 'atendimentos')}.`] : []),
    ...(proprio ? [' São só os seus atendimentos.'] : []),
  );
}

export function fraseDasQuantidades(c: Comparacao): Frase {
  const [a, b] = c.itens.filter(i => i.chave !== '__sem__');
  if (!a) return frase('Não há atendimentos para comparar neste período.');
  return frase(forte(a.nome), ' lidera com ', forte(plural(a.quantidade, 'atendimento', 'atendimentos')), `, ${Math.round(a.participacao)}% do total.`,
    ...(b ? [` Em seguida vem ${b.nome}, com ${b.quantidade}.`] : []));
}
export const fraseDaQuantidade = (servico: string, c: Comparacao, p: PeriodoCalculado, quem?: string): Frase =>
  frase(`${maiuscula(p.rotulo)}, `, c.total === 1 ? 'foi ' : 'foram ', forte(plural(c.total, 'atendimento', 'atendimentos')), ` de ${servico}${quem ? `, com ${quem}` : ''}.`);

/** Um serviço ou uma forma de pagamento só: o que interessa é o total, não quem lidera. */
export function fraseDoFiltro(oque: { servico: string } | { metodo: MetodoPedido }, c: Comparacao, p: PeriodoCalculado, quem?: string): Frase {
  const n = c.itens.reduce((s, i) => s + i.quantidade, 0);
  const inicio = `${maiuscula(p.rotulo)}, `;
  if ('metodo' in oque) {
    return oque.metodo === 'cortesia'
      ? frase(inicio, 'as cortesias somaram ', dinheiro(c.total), `, em ${plural(n, 'registro', 'registros')}.`)
      : frase(inicio, 'entraram ', dinheiro(c.total), ' em ', forte(METODO[oque.metodo]), `, em ${plural(n, 'pagamento', 'pagamentos')}.`);
  }
  return frase(inicio, forte(oque.servico), ' somou ', dinheiro(c.total), `, em ${plural(n, 'atendimento', 'atendimentos')}${quem ? ` de ${quem}` : ''}.`);
}

export function fraseDoLucro(diferenca: number, partes: ParteDoLucro[], p: PeriodoCalculado): Frase {
  if (diferenca === 0) return frase(`${maiuscula(p.rotulo)}, o lucro ficou igual em relação ${p.comparadoCom}.`);
  const peso = partes.find(x => Math.sign(x.valor) === Math.sign(diferenca));
  return frase(
    `${maiuscula(p.rotulo)}, o lucro ${diferenca > 0 ? 'subiu' : 'caiu'} `, dinheiro(Math.abs(diferenca)), ` em relação ${p.comparadoCom}.`,
    ...(peso ? [' O que mais pesou: ', forte(peso.rotulo.toLowerCase()), ` (${peso.valor > 0 ? 'ajudou' : 'tirou'} `, dinheiro(Math.abs(peso.valor)), ').'] : []),
  );
}

export function fraseDaSimulacao(nome: string, s: Simulacao, p: PeriodoCalculado): Frase {
  const inicio = [`Com `, forte(porcento(s.percentual)), `, a comissão de ${nome} ${p.rotulo} `];
  if (s.diferenca === 0) return frase(...inicio, 'ficaria igual.');
  const sobe = s.diferenca > 0;
  return frase(...inicio, sobe ? 'subiria ' : 'cairia ', dinheiro(Math.abs(s.diferenca)), `, e o lucro ${sobe ? 'cairia' : 'subiria'} o mesmo valor.`);
}

export function fraseDaMargem(itens: MargemServico[], servico?: string): Frase {
  const [x] = itens;
  if (x && servico && itens.length === 1) {
    return x.sobra < 0
      ? frase('Em ', forte(x.nome), ', faltam ', dinheiro(-x.sobra), ' para cobrir material e comissão.')
      : frase('Em ', forte(x.nome), ', sobram ', dinheiro(x.sobra), ' por atendimento, ou ', dinheiro(x.porHora), ' por hora de cadeira.');
  }
  if (!x) return frase('Ainda não há dados suficientes para calcular o que sobra por serviço.');
  return x.sobra < 0
    ? frase(forte(x.nome), ' é o que menos rende: hoje faltam ', dinheiro(-x.sobra), ' para cobrir material e comissão.')
    : frase(forte(x.nome), ' é o que menos rende: sobram ', dinheiro(x.sobra), `, ou `, dinheiro(x.porHora), ' por hora de cadeira.');
}

export const fraseDosAusentes = (n: number, dias: number): Frase => (n === 0
  ? frase('Nenhuma cliente está sumida agora. Todas têm visita recente ou horário marcado.')
  : frase(forte(plural(n, 'cliente está', 'clientes estão')), ` há mais de ${dias} dias sem visita e sem horário marcado.`));

export const NOTA_LUCRO_DO_ESTUDIO = 'Lucro, despesas e taxas são do estúdio inteiro, não de cada pessoa.';
export const NOTA_SO_QUANTIDADE = 'O seu Assistente mostra a quantidade, não os valores.';
export const NOTA_HOJE = 'O dia de hoje ainda não terminou.';
export const notaSemComparacao = (meses: string[]) =>
  `Sem comparação: ${lista(meses)} ${meses.length === 1 ? 'tem' : 'têm'} fechamento importado, que só vale para o mês inteiro.`;
export const NOTA_SEM_ANTERIOR = 'Sem comparação: não há registros no período anterior.';
export const notaImportadoEmParte = (meses: string[]) =>
  `${maiuscula(lista(meses))} ${meses.length === 1 ? 'tem' : 'têm'} fechamento importado, que só vale para o mês inteiro. Aqui aparecem os registros do app.`;
export const notaComparacaoImportada = (meses: string[]) =>
  `${maiuscula(lista(meses))} ${meses.length === 1 ? 'tem' : 'têm'} fechamento importado: o faturamento do Financeiro pode ser diferente deste total.`;
export const notaSimulacaoImportada = (meses: string[]) =>
  `${maiuscula(lista(meses))} ${meses.length === 1 ? 'ficou' : 'ficaram'} fora da simulação: a comissão desse período veio do fechamento importado.`;

export const FONTE = {
  agenda: 'Horários da agenda no período.',
  quantidade: 'Atendimentos concluídos no período.',
  faturamento: 'Mesmo faturamento do Financeiro.',
  resumo: 'Mesmas contas do Financeiro. Lucro antes das retiradas.',
  atendimentos: 'Atendimentos concluídos e extras de comanda. Venda de produto, pacote, taxas, saldo e ajustes não entram.',
  pessoa: 'Atendimentos concluídos, extras de comanda e comissões da pessoa. Venda de produto, pacote, taxas e saldo não entram.',
  pagamento: 'Pagamentos recebidos, não o faturamento. Saldo adicionado na ficha da cliente não entra.',
  simulacao: 'Simulação: nada é salvo.',
  margem: 'Preço menos material e comissão média dos últimos 90 dias. Aluguel, taxa de cartão e outras contas não entram.',
  ausentes: 'Última visita e agenda. Anamnese e observações não são usadas.',
} as const;

export type Ajuda = { titulo: string; passos: string[]; ir: { rotulo: string; href: string }; nota?: string; exige?: Acesso };
export const SEM_ACESSO_AJUDA = 'Seu acesso não inclui esta ação. Fale com a dona do estúdio.';

export const AJUDA: Record<Exclude<TemaAjuda, 'outro'>, Ajuda> = {
  reabrir_comanda: {
    titulo: 'Reabrir uma comanda',
    passos: ['Em Comanda, escolha o dia do atendimento.', 'Toque na comanda fechada e mude o que precisar.', 'Toque em “Salvar edição” e confira o resumo.'],
    nota: 'A diferença de valor entra no mês atual como ajuste. O mês original não muda.',
    ir: { rotulo: 'Ir para Comanda', href: '/comanda' }, exige: 'comanda.editar_fechada',
  },
  fechar_comanda: {
    titulo: 'Fechar uma comanda',
    passos: ['Em Comanda, toque na cliente.', 'Confira os itens e escolha a forma de pagamento.', 'Toque em “Fechar comanda”.'],
    ir: { rotulo: 'Ir para Comanda', href: '/comanda' }, exige: 'comanda.fechar',
  },
  agendar: {
    titulo: 'Marcar um horário',
    passos: ['Em Agenda, toque em “Agendar”.', 'Escolha a cliente, o serviço, o dia e a hora.', 'Confira e confirme.'],
    ir: { rotulo: 'Ir para Agenda', href: '/agenda' },
  },
  bloquear_horario: {
    titulo: 'Bloquear um horário',
    passos: ['Em Agenda, toque em “Bloquear”.', 'Escolha o dia e o horário.', 'Toque em “Bloquear” ou “Pedir bloqueio”.'],
    nota: 'Sem permissão para aprovar, o pedido fica pendente até a gestão responder.',
    ir: { rotulo: 'Ir para Agenda', href: '/agenda' },
  },
  cadastrar_cliente: {
    titulo: 'Cadastrar uma cliente',
    passos: ['Em Clientes, toque em “Nova cliente”.', 'Preencha o nome e o contato.', 'Salve.'],
    ir: { rotulo: 'Ir para Clientes', href: '/clientes' }, exige: 'clientes.cadastrar',
  },
  saldo_cliente: {
    titulo: 'Adicionar saldo para uma cliente',
    passos: ['Em Clientes, abra a ficha dela.', 'Toque em “Adicionar saldo”.', 'Informe o valor e a forma de pagamento.'],
    nota: 'Na comanda, escolha “Saldo da cliente” como forma de pagamento.',
    ir: { rotulo: 'Ir para Clientes', href: '/clientes' },
  },
  vender_pacote: {
    titulo: 'Vender um pacote',
    passos: ['Em Serviços e pacotes, abra a aba Pacotes.', 'Toque em “Vender” no pacote.', 'Escolha a cliente e confira a cobrança.'],
    ir: { rotulo: 'Ir para Pacotes', href: '/pacotes' }, exige: 'pacotes.vender',
  },
  comprar_estoque: {
    titulo: 'Registrar uma compra',
    passos: ['Em Estoque, toque em “Comprei”.', 'Escolha os produtos, a quantidade e quanto pagou.', 'Confira e salve.'],
    nota: 'A entrada, o custo e a despesa são gravados juntos.',
    ir: { rotulo: 'Ir para Estoque', href: '/estoque' }, exige: 'estoque.acessar',
  },
  pagar_comissao: {
    titulo: 'Pagar uma comissão',
    passos: ['Em Comissões, escolha o período.', 'Toque na profissional.', 'Toque em “Pagar”.'],
    nota: 'Só as comissões pendentes do período escolhido são pagas.',
    ir: { rotulo: 'Ir para Comissões', href: '/comissoes' }, exige: 'comissoes.pagar',
  },
  convidar_equipe: {
    titulo: 'Convidar alguém para a equipe',
    passos: ['Em Equipe, toque em “Convidar profissional”.', 'Preencha os dados dela.', 'Envie o convite.'],
    ir: { rotulo: 'Ir para Equipe', href: '/equipe' }, exige: 'equipe.gerenciar',
  },
};
