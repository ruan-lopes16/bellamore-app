/**
 * Pedido → resposta pronta para a tela. Confere o acesso, busca com o login da pessoa, calcula com as
 * regras do Financeiro e escreve o texto. Erro de banco é lançado: a tela mostra "Tentar de novo",
 * nunca valores zerados.
 */
import { carregarDadosFinanceiros, type ClienteDb } from '../kpis-financeiros-consultas';
import { calcularKpisFinanceiros, DADOS_VAZIOS, notaAvulsasNoFechamento, type KpisFinanceiros } from '../kpis-financeiros';
import { carregarComissoesDoPeriodo } from '../comissoes-consultas';
import { normalizarComissoes } from '../comissoes';
import { clientesParaReconquistar, DIAS_RECONQUISTA, type ClienteReconquistar } from '../dashboard';
import { carregarUltimasVisitas } from '../dashboard-consultas';
import { chaveMesBRT, limitesDias, somarDias, uniaoLimites } from '../periodos';
import { pode, type PermissoesUsuario } from '../permissoes';
import { alcanceDoPedido, avisosDeAcesso, EU, perfilDoAssistente, veEquipe, type AlcancePedido, type PerfilAssistente } from './acesso';
import {
  acharPessoas, compararAtendimentos, compararPagamentos, diferencaDoLucro, margemPorServico, servicoCasa, simularComissao, soQuantidades,
  type Comparacao, type ComissaoSimulavel, type MargemServico, type ParteDoLucro, type PessoaEquipe, type Simulacao,
} from './calculos';
import {
  carregarAgenda, carregarAtendimentos, carregarClientesAtendidas, carregarClientesComHorario, carregarComissoesPorServico, carregarDadosDaPessoa, carregarFechamentos, carregarPagamentos,
  carregarNomesDeServicos, carregarPessoas, carregarServicosComMaterial,
} from './consultas';
import type { Catalogo, OpcaoConferida } from './conferir';
import { mesesImportados, mesesImportadosEmParte, nomeDoMes, periodoDoPedido, type PeriodoCalculado } from './periodo';
import type { Indicador, Pedido, PeriodoPedido } from './pedido';
import {
  AJUDA, FONTE, fraseDaAgenda, fraseDaComparacao, fraseDaQuantidade, fraseDasQuantidades, fraseDaMargem, fraseDaMudanca, fraseDaPessoa, fraseDaSimulacao, fraseDoFiltro, fraseDoLucro, fraseDoResumo, fraseDosAusentes,
  linhaDosMarcados, linhasDaGestora, linhasDaPessoa, linhasDoResumo, METODO, NOTA_SO_QUANTIDADE, NOTA_HOJE, NOTA_LUCRO_DO_ESTUDIO, NOTA_SEM_ANTERIOR, notaComparacaoImportada, notaImportadoEmParte, notaSemComparacao,
  notaSimulacaoImportada, POR, SEM_ACESSO_AJUDA, type Ajuda, type LinhaResumo,
} from './textos';
import { plural, type Frase } from './frase';

export type ContextoAssistente = {
  empresaId: string; usuarioId: string; permissoes: PermissoesUsuario;
  /** 'yyyy-MM-dd' em Brasília. */
  hoje: string;
};

type Base = { titulo: string; texto: Frase; notas: string[]; fonte: string };
export type Relatorio = Base & (
  /** `mudanca`: diferença para o período anterior. A tela só mostra a quem pediu. */
  | { tipo: 'resumo'; indicador: Indicador; linhas: LinhaResumo[]; mudanca: Frase | null }
  /** `emQuantidade`: `valor` e `total` são atendimentos, não dinheiro. */
  | { tipo: 'comparar'; comparacao: Comparacao; proprio: boolean; emQuantidade?: boolean }
  | { tipo: 'explicar_lucro'; lucroAtual: number; lucroAnterior: number; partes: ParteDoLucro[] }
  | { tipo: 'simular_comissao'; pessoa: PessoaEquipe; simulacao: Simulacao; base: BaseSimulacao }
  | { tipo: 'margem_servicos'; itens: MargemServico[]; semDados: string[] }
  | { tipo: 'clientes_ausentes'; clientes: ClienteReconquistar[] }
);
/** O que a tela guarda para mudar a porcentagem sem buscar de novo (`refazerSimulacao`). */
export type BaseSimulacao = { itens: ComissaoSimulavel[]; lucro: number; periodo: PeriodoCalculado };

export type Resposta =
  | { estado: 'pronto'; relatorio: Relatorio }
  | { estado: 'ajuda'; ajuda: Ajuda; notas: string[] }
  /** Nome que serve para várias pessoas, ou para nenhuma: a tela pergunta qual, sem usar a IA. */
  | { estado: 'escolher_pessoa'; texto: string; opcoes: PessoaEquipe[] }
  /** O app não teve certeza: pergunta de volta, com opções que não usam a IA. */
  | { estado: 'confirmar'; texto: string; opcoes: OpcaoConferida[] }
  | { estado: 'vazio'; texto: string }
  | { estado: 'sem_acesso'; texto: string; sugestoes: Sugestao[] }
  | { estado: 'nao_sei'; texto: string; sugestoes: Sugestao[] };

export type Sugestao = { texto: string; pedido: Pedido };

const MES: PeriodoPedido = { chave: 'mes' };
const VOLTAR: Sugestao = { texto: 'Quem posso chamar de volta?', pedido: { tipo: 'clientes_ausentes' } };
const minhas = (indicador: Indicador): Pedido => ({ tipo: 'resumo', indicador, periodo: MES, pessoa: EU });
const SUGESTOES: Record<PerfilAssistente, Sugestao[]> = {
  dona: [
    { texto: 'Como está o estúdio neste mês?', pedido: { tipo: 'resumo', indicador: 'geral', periodo: MES } },
    { texto: 'Compare o faturamento por profissional', pedido: { tipo: 'comparar', agrupar: 'profissional', periodo: MES } },
    { texto: 'Por que o lucro mudou?', pedido: { tipo: 'explicar_lucro', periodo: MES } },
    { texto: 'Quais serviços rendem menos por hora?', pedido: { tipo: 'margem_servicos' } },
    VOLTAR,
  ],
  gestora: [
    { texto: 'Como está a agenda de hoje?', pedido: { tipo: 'resumo', indicador: 'geral', periodo: { chave: 'hoje' } } },
    { texto: 'Quanto o estúdio faturou neste mês?', pedido: { tipo: 'resumo', indicador: 'faturamento', periodo: MES } },
    { texto: 'Quem atendeu mais neste mês?', pedido: { tipo: 'comparar', agrupar: 'profissional', periodo: MES } },
    { texto: 'Quantas faltas e cancelamentos tivemos?', pedido: { tipo: 'resumo', indicador: 'faltas', periodo: MES } },
    { texto: 'Quais dias da semana têm mais movimento?', pedido: { tipo: 'comparar', agrupar: 'dia_semana', periodo: MES } },
    VOLTAR,
  ],
  profissional: [
    { texto: 'Quanto eu faturei neste mês?', pedido: minhas('faturamento') },
    { texto: 'Qual é a minha comissão neste mês?', pedido: minhas('comissoes') },
    { texto: 'Quanto eu faturei por serviço?', pedido: { tipo: 'comparar', agrupar: 'servico', periodo: MES } },
    { texto: 'Meus atendimentos por dia da semana', pedido: { tipo: 'comparar', agrupar: 'dia_semana', periodo: MES } },
    { texto: 'Quais das minhas clientes posso chamar de volta?', pedido: { tipo: 'clientes_ausentes' } },
  ],
};

/** Perguntas prontas do Assistente de cada uma. */
export const sugestoesPara = (u: PermissoesUsuario): Sugestao[] =>
  SUGESTOES[perfilDoAssistente(u)].flatMap(s => {
    const alcance = alcanceDoPedido(u, s.pedido);
    if (alcance === 'negado') return [];
    // Com o faturamento liberado, a mesma comparação vem em dinheiro.
    return [alcance === 'faturamento' ? { ...s, texto: s.texto.replace('Quem atendeu mais', 'Quem faturou mais') } : s];
  });

/** Opções de uma dúvida que a pessoa pode ver, com o nome do que vai aparecer. */
export const opcoesPara = (u: PermissoesUsuario, opcoes: OpcaoConferida[]): OpcaoConferida[] => opcoes.flatMap(o => {
  const alcance = alcanceDoPedido(u, o.pedido);
  if (alcance === 'negado') return [];
  return [alcance === 'agenda' ? { ...o, texto: o.texto.replace(/^Faturamento/, 'Atendimentos') } : o];
});

const pronto = (relatorio: Relatorio): Resposta => ({ estado: 'pronto', relatorio });
const semMovimento = (k: KpisFinanceiros) => k.bruto === 0 && k.despesas === 0 && k.comissoes === 0 && k.taxasCartao === 0 && k.totalAgendamentos === 0;

/** `pessoaId`: a escolha feita na tela depois de `escolher_pessoa`. */
export async function responderPedido(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Pedido, pessoaId?: string,
): Promise<Resposta> {
  const u = ctx.permissoes;
  const alcance = alcanceDoPedido(u, pedido);
  if (alcance === 'negado') return semAcesso(u);
  switch (pedido.tipo) {
    case 'fora': return { estado: 'nao_sei', texto: 'Ainda não sei responder isso. Posso ajudar com:', sugestoes: sugestoesPara(u) };
    case 'ajuda': {
      if (pedido.tema === 'outro') return { estado: 'nao_sei', texto: 'Ainda não tenho o passo a passo disso. Posso ajudar com:', sugestoes: sugestoesPara(u) };
      const ajuda = AJUDA[pedido.tema];
      return { estado: 'ajuda', ajuda, notas: ajuda.exige && !pode(u, ajuda.exige) ? [SEM_ACESSO_AJUDA] : [] };
    }
    case 'resumo':
      if (pedido.pessoa) return resumoDaPessoa(db, ctx, { ...pedido, pessoa: pedido.pessoa }, alcance, pessoaId);
      return alcance === 'agenda' ? agenda(db, ctx, pedido) : financeiro(db, ctx, pedido, alcance);
    case 'explicar_lucro': return financeiro(db, ctx, pedido, alcance);
    case 'comparar': return comparar(db, ctx, pedido, alcance, pessoaId);
    case 'simular_comissao': return simular(db, ctx, pedido, pessoaId);
    case 'margem_servicos': return margem(db, ctx, pedido.servico);
    case 'clientes_ausentes': return ausentes(db, ctx, alcance === 'proprio');
  }
}

const semAcesso = (u: PermissoesUsuario): Resposta => {
  const sugestoes = sugestoesPara(u);
  return { estado: 'sem_acesso', texto: `O seu Assistente não mostra esses números.${sugestoes.length ? ' Posso mostrar:' : ''}`, sugestoes };
};

/** Agenda do estúdio para a gestora: só quantidades, e nenhum valor é consultado. */
async function agenda(db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'resumo' }>): Promise<Resposta> {
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  const dados = { ...DADOS_VAZIOS, agendamentos: await carregarAgenda(db, ctx.empresaId, uniaoLimites(p.anterior, p.atual)) };
  const k = calcularKpisFinanceiros(dados, p.atual);
  const kAnt = calcularKpisFinanceiros(dados, p.anterior);
  if (!k.totalAgendamentos) return { estado: 'vazio', texto: 'Não há horários na agenda neste período.' };
  const linhas = linhasDaGestora(linhasDoResumo(k, kAnt.totalAgendamentos ? kAnt : null), false);
  const { indicador } = pedido;
  return pronto({
    tipo: 'resumo', indicador, titulo: `Agenda ${p.rotulo}`, fonte: FONTE.agenda, linhas: [...linhas, linhaDosMarcados(k)],
    texto: indicador === 'geral' ? fraseDaAgenda(k, p, false) : fraseDoResumo(indicador, k, p),
    mudanca: fraseDaMudanca(indicador === 'geral' ? 'atendimentos' : indicador, linhas, p),
    notas: [...(pedido.periodo.chave === 'hoje' ? [NOTA_HOJE] : []), ...(kAnt.totalAgendamentos ? [] : [NOTA_SEM_ANTERIOR]), ...avisosDeAcesso(ctx.permissoes, false)],
  });
}

async function financeiro(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'resumo' | 'explicar_lucro' }>, alcance: AlcancePedido,
): Promise<Resposta> {
  const tudo = alcance === 'tudo';
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  const dados = await carregarDadosFinanceiros(db, ctx.empresaId, uniaoLimites(p.anterior, p.atual));
  const k = calcularKpisFinanceiros(dados, p.atual);
  const kAnt = calcularKpisFinanceiros(dados, p.anterior);
  const meses = (chaves: string[]) => chaves.map(c => nomeDoMes(c, ctx.hoje));

  // Mês importado só vale inteiro: comparar um pedaço dele com outro período daria um resultado falso.
  const parcial = mesesImportadosEmParte(dados.fechamentos, p.atual);
  const andamento = p.atual.endDate > ctx.hoje ? mesesImportados(dados.fechamentos, p.atual).filter(m => m === ctx.hoje.slice(0, 7)) : [];
  const travas = [...new Set([...mesesImportadosEmParte(dados.fechamentos, p.anterior), ...parcial, ...andamento])];
  const comparavel = travas.length === 0 && !semMovimento(kAnt);
  if (semMovimento(k) && (pedido.tipo === 'resumo' || !comparavel)) return { estado: 'vazio', texto: 'Não houve movimento neste período.' };

  const notas = [
    ...(pedido.periodo.chave === 'hoje' ? [NOTA_HOJE] : []),
    ...(parcial.length ? [notaImportadoEmParte(meses(parcial))] : []),
    ...(comparavel ? [] : [travas.length ? notaSemComparacao(meses(travas)) : NOTA_SEM_ANTERIOR]),
    ...[notaAvulsasNoFechamento(k)].filter((n): n is string => n !== null),
    ...avisosDeAcesso(ctx.permissoes, tudo),
  ];
  if (pedido.tipo === 'resumo') {
    const todas = linhasDoResumo(k, comparavel ? kAnt : null);
    const linhas = tudo ? todas : linhasDaGestora(todas, true);
    const texto = !tudo && pedido.indicador === 'geral' ? fraseDaAgenda(k, p, true) : fraseDoResumo(pedido.indicador, k, p);
    return pronto({ tipo: 'resumo', titulo: `Resumo do estúdio ${p.rotulo}`, texto, notas, fonte: tudo ? FONTE.resumo : FONTE.faturamento, linhas,
      indicador: pedido.indicador, mudanca: fraseDaMudanca(pedido.indicador, linhas, p) });
  }
  if (!comparavel) return { estado: 'vazio', texto: notas.find(n => n.startsWith('Sem comparação'))! };
  const { diferenca, partes } = diferencaDoLucro(k, kAnt);
  return pronto({
    tipo: 'explicar_lucro', titulo: `Lucro ${p.rotulo}`, texto: fraseDoLucro(diferenca, partes, p), notas, fonte: FONTE.resumo,
    lucroAtual: k.lucro, lucroAnterior: kAnt.lucro, partes,
  });
}

/** Pessoa do pedido: a escolhida na tela, a única que serve para o nome, ou uma pergunta. */
async function resolverPessoa(db: ClienteDb, empresaId: string, nome: string, pessoaId?: string): Promise<PessoaEquipe | Resposta> {
  const equipe = await carregarPessoas(db, empresaId);
  const achadas = pessoaId ? equipe.filter(x => x.id === pessoaId) : acharPessoas(nome, equipe);
  if (achadas.length === 1) return achadas[0];
  return achadas.length
    ? { estado: 'escolher_pessoa', texto: `Há mais de uma pessoa para “${nome}”. Qual delas?`, opcoes: achadas }
    : { estado: 'escolher_pessoa', texto: `Não encontrei “${nome}” na equipe. Quem você quer ver?`, opcoes: equipe.filter(x => x.ativo) };
}

/** Quem não vê a equipe só acha a si mesma, e a recusa não diz quem mais existe. */
async function pessoaPermitida(db: ClienteDb, ctx: ContextoAssistente, nome: string, alcance: AlcancePedido, pessoaId?: string): Promise<PessoaEquipe | Resposta> {
  const u = ctx.permissoes;
  if (nome === EU || !veEquipe(u)) {
    const eu = (await carregarPessoas(db, ctx.empresaId)).find(x => x.id === ctx.usuarioId);
    return eu && (!pessoaId || pessoaId === eu.id) && (nome === EU || acharPessoas(nome, [eu]).length) ? eu : semAcesso(u);
  }
  const achada = await resolverPessoa(db, ctx.empresaId, nome, pessoaId);
  return alcance === 'proprio' && 'id' in achada && achada.id !== ctx.usuarioId ? semAcesso(u) : achada;
}

/** Equipe e serviços, para ler e conferir a pergunta no aparelho. As listas não vão para a IA. */
export async function carregarCatalogo(db: ClienteDb, ctx: ContextoAssistente): Promise<Catalogo> {
  const [equipe, servicos] = await Promise.all([carregarPessoas(db, ctx.empresaId), carregarNomesDeServicos(db, ctx.empresaId)]);
  const base = { hoje: ctx.hoje, equipe, servicos };
  const eu = equipe.filter(p => p.id === ctx.usuarioId);
  if (veEquipe(ctx.permissoes)) return ctx.permissoes.isOwner || !eu.length ? base : { ...base, eu: eu[0].nome };
  // Só a própria pessoa: assim nenhuma resposta revela quem mais existe na equipe.
  return { ...base, equipe: eu, propria: eu[0]?.nome ?? '' };
}

/** Faturamento igual ao da comparação por profissional; comissão igual à de Comissões. */
async function resumoDaPessoa(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'resumo' }> & { pessoa: string }, alcance: AlcancePedido, pessoaId?: string,
): Promise<Resposta> {
  const pessoa = await pessoaPermitida(db, ctx, pedido.pessoa, alcance, pessoaId);
  if ('estado' in pessoa) return pessoa;
  const dona = alcance === 'tudo';
  const propria = !dona && pessoa.id === ctx.usuarioId;
  const valores = dona || propria || alcance === 'faturamento';
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  const limites = uniaoLimites(p.anterior, p.atual);
  const comComissao = dona || propria;
  const [dela, fechamentos] = await Promise.all([
    carregarDadosDaPessoa(db, ctx.empresaId, limites, pessoa.id, comComissao),
    carregarFechamentos(db, ctx.empresaId, limites),
  ]);
  // Sem os fechamentos nas contas: o valor importado é do estúdio inteiro.
  const dados = { ...DADOS_VAZIOS, ...dela };
  const k = calcularKpisFinanceiros(dados, p.atual);
  const kAnt = calcularKpisFinanceiros(dados, p.anterior);
  if (semMovimento(k)) return { estado: 'vazio', texto: `${propria ? 'Você' : pessoa.nome} não teve movimento neste período.` };

  const importados = (l: PeriodoCalculado['atual']) =>
    [...mesesImportados(fechamentos, l), ...mesesImportadosEmParte(fechamentos, l)].map(m => nomeDoMes(m, ctx.hoje));
  const noAtual = importados(p.atual);
  const noAnterior = importados(p.anterior);
  const comparavel = !noAtual.length && !noAnterior.length && !semMovimento(kAnt);
  const todas = linhasDaPessoa(k, comparavel ? kAnt : null, comComissao);
  const linhas = dona || propria ? todas : linhasDaGestora(todas, valores);
  const { indicador } = pedido;
  return pronto({
    tipo: 'resumo', titulo: propria ? `Seus números ${p.rotulo}` : `Resumo de ${pessoa.nome} ${p.rotulo}`, linhas,
    texto: !valores && indicador === 'geral' ? fraseDaAgenda(k, p, false, pessoa.nome) : fraseDaPessoa(pessoa.nome, indicador, k, p, linhas, propria),
    indicador, mudanca: fraseDaMudanca(!valores && indicador === 'geral' ? 'atendimentos' : indicador, linhas, p),
    fonte: valores ? FONTE.pessoa : FONTE.agenda,
    notas: [
      ...(indicador === 'lucro' || indicador === 'despesas' || indicador === 'taxas' ? [NOTA_LUCRO_DO_ESTUDIO] : []),
      ...(pedido.periodo.chave === 'hoje' ? [NOTA_HOJE] : []),
      ...(noAtual.length ? valores ? [notaComparacaoImportada(noAtual)] : [] : noAnterior.length ? [notaSemComparacao(noAnterior)] : comparavel ? [] : [NOTA_SEM_ANTERIOR]),
      ...(propria ? [] : avisosDeAcesso(ctx.permissoes, false)),
    ],
  });
}

async function comparar(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'comparar' }>, alcance: AlcancePedido, pessoaId?: string,
): Promise<Resposta> {
  const u = ctx.permissoes;
  const { agrupar, servico, metodo } = pedido;
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  let pessoa: PessoaEquipe | null = null;
  if (pedido.pessoa) {
    if (agrupar === 'pagamento') {
      return {
        estado: 'nao_sei', texto: 'O pagamento é da comanda inteira, não de uma profissional. Posso mostrar os serviços dela:',
        sugestoes: [{ texto: `Serviços de ${pedido.pessoa}`, pedido: { ...pedido, agrupar: 'servico' } }],
      };
    }
    const achada = await pessoaPermitida(db, ctx, pedido.pessoa, alcance, pessoaId);
    if ('estado' in achada) return achada;
    pessoa = achada;
  }
  const proprio = alcance === 'proprio' || (alcance !== 'tudo' && pessoa?.id === ctx.usuarioId);
  const emQuantidade = alcance === 'agenda' && !proprio;

  let comparacao: Comparacao;
  const notas: string[] = pedido.periodo.chave === 'hoje' ? [NOTA_HOJE] : [];
  if (agrupar === 'pagamento') {
    const todos = await carregarPagamentos(db, ctx.empresaId, p.atual);
    const pags = metodo ? todos.filter(x => (metodo === 'cartao' ? x.metodo === 'credito' || x.metodo === 'debito' : x.metodo === metodo)) : todos;
    if (!pags.length) return { estado: 'vazio', texto: `Não houve pagamentos${metodo ? ` em ${METODO[metodo]}` : ''} neste período.` };
    comparacao = compararPagamentos(pags);
    if (!metodo && pags.some(x => x.metodo === 'cortesia' || x.metodo === 'saldo')) notas.push('Cortesia e saldo usado aparecem na lista, mas não são dinheiro novo.');
  } else {
    const dono = proprio ? ctx.usuarioId : pessoa?.id;
    const [todos, fechamentos] = await Promise.all([
      carregarAtendimentos(db, ctx.empresaId, p.atual, dono),
      carregarFechamentos(db, ctx.empresaId, p.atual),
    ]);
    const agendamentos = servico ? todos.agendamentos.filter(a => servicoCasa(a.servico?.nome, servico)) : todos.agendamentos;
    const extras = servico ? todos.extras.filter(x => servicoCasa(x.servico?.nome ?? x.descricao, servico)) : todos.extras;
    if (!agendamentos.length && !extras.length) return { estado: 'vazio', texto: `Não houve atendimentos${servico ? ` de ${servico}` : ''} neste período.` };
    if (servico && extras.length) notas.push('Extra de comanda entra no valor, não na quantidade.');
    comparacao = compararAtendimentos(agendamentos, extras, agrupar);
    if (emQuantidade) return emNumeros(ctx, pedido, p, soQuantidades(comparacao), pessoa);
    const importados = mesesImportados(fechamentos, p.atual);
    if (importados.length) notas.push(notaComparacaoImportada(importados.map(m => nomeDoMes(m, ctx.hoje))));
    const sessoes = agendamentos.filter(a => a.pacote_cliente_id).length;
    if (sessoes) notas.push(`${plural(sessoes, 'sessão de pacote conta', 'sessões de pacote contam')} na quantidade, não no valor.`);
    if (!proprio) notas.push(...avisosDeAcesso(u, false));
  }
  const oque = metodo ? `Recebido em ${METODO[metodo]}` : agrupar === 'pagamento' ? 'Recebido' : `Faturamento${servico ? ` de ${servico}` : ''}`;
  const quem = pessoa && !proprio ? pessoa.nome : undefined;
  // "Quanto deu de sobrancelha" quer o total; "quem mais faz sobrancelha" quer quem lidera.
  const filtro = metodo ? { metodo } : servico && agrupar === 'servico' ? { servico } : null;
  return pronto({
    tipo: 'comparar', titulo: `${oque} ${metodo ? '' : `${POR[agrupar]} `}${p.rotulo}${quem ? `, ${quem}` : ''}`,
    texto: filtro ? fraseDoFiltro(filtro, comparacao, p, quem ?? (proprio ? 'você' : undefined)) : fraseDaComparacao(agrupar, comparacao, proprio), notas,
    fonte: agrupar === 'pagamento' ? FONTE.pagamento : FONTE.atendimentos, comparacao, proprio,
  });
}

/** Comparação da gestora sem os valores: quantos atendimentos, e nada de dinheiro. */
function emNumeros(ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'comparar' }>, p: PeriodoCalculado, comparacao: Comparacao, pessoa: PessoaEquipe | null): Resposta {
  const { agrupar, servico, periodo } = pedido;
  if (!comparacao.total) return { estado: 'vazio', texto: `Não houve atendimentos${servico ? ` de ${servico}` : ''} neste período.` };
  return pronto({
    tipo: 'comparar', comparacao, proprio: false, emQuantidade: true, fonte: FONTE.quantidade,
    titulo: `Atendimentos${servico ? ` de ${servico}` : ''} ${POR[agrupar]} ${p.rotulo}${pessoa ? `, ${pessoa.nome}` : ''}`,
    texto: servico && agrupar === 'servico' ? fraseDaQuantidade(servico, comparacao, p, pessoa?.nome) : fraseDasQuantidades(comparacao),
    notas: [NOTA_SO_QUANTIDADE, ...(periodo.chave === 'hoje' ? [NOTA_HOJE] : []), ...(pode(ctx.permissoes, 'agenda.ver_equipe') ? [] : avisosDeAcesso(ctx.permissoes, false))],
  });
}

async function simular(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'simular_comissao' }>, pessoaId?: string,
): Promise<Resposta> {
  const pessoa = await resolverPessoa(db, ctx.empresaId, pedido.pessoa, pessoaId);
  if ('estado' in pessoa) return pessoa;
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  const [dados, linhas] = await Promise.all([
    carregarDadosFinanceiros(db, ctx.empresaId, p.atual),
    carregarComissoesDoPeriodo(db, ctx.empresaId, p.atual, { profissionalId: pessoa.id }),
  ]);
  const importados = mesesImportados(dados.fechamentos, p.atual);
  const nota = importados.length ? [notaSimulacaoImportada(importados.map(m => nomeDoMes(m, ctx.hoje)))] : [];
  const itens = normalizarComissoes(linhas)
    .filter(c => !importados.includes(chaveMesBRT(c.criadaEm)))
    .map(({ valorServico, percentual, valorComissao, ajuste }) => ({ valorServico, percentual, valorComissao, ajuste }));
  if (!itens.some(i => !i.ajuste)) return { estado: 'vazio', texto: nota[0] ?? `${pessoa.nome} não tem comissões neste período.` };
  const base: BaseSimulacao = { itens, lucro: calcularKpisFinanceiros(dados, p.atual).lucro, periodo: p };
  return pronto({
    tipo: 'simular_comissao', titulo: `Comissão de ${pessoa.nome} ${p.rotulo}`, pessoa, base, ...refazerSimulacao(pessoa, base, pedido.percentual),
    notas: [
      ...(itens.some(i => i.ajuste) ? ['Os ajustes de comandas reabertas ficam como estão.'] : []),
      ...nota, ...avisosDeAcesso(ctx.permissoes, true),
    ],
    fonte: FONTE.simulacao,
  });
}

/** Nova porcentagem escolhida na tela, com os dados já carregados. */
export function refazerSimulacao(pessoa: PessoaEquipe, base: BaseSimulacao, percentual: number): { simulacao: Simulacao; texto: Frase } {
  const simulacao = simularComissao(base.itens, percentual, base.lucro);
  return { simulacao, texto: fraseDaSimulacao(pessoa.nome, simulacao, base.periodo) };
}

async function margem(db: ClienteDb, ctx: ContextoAssistente, servico?: string): Promise<Resposta> {
  const [servicos, comissoes] = await Promise.all([
    carregarServicosComMaterial(db, ctx.empresaId),
    carregarComissoesPorServico(db, ctx.empresaId, limitesDias(somarDias(ctx.hoje, -89), ctx.hoje)),
  ]);
  if (!servicos.length) return { estado: 'vazio', texto: 'Não há serviços ativos cadastrados.' };
  const { itens, semDados } = margemPorServico(servico ? servicos.filter(s => servicoCasa(s.nome, servico)) : servicos, comissoes);
  if (servico && !itens.length) {
    return { estado: 'vazio', texto: semDados.length
      ? `Falta preço, duração ou comissão nos últimos 90 dias para calcular o que sobra em ${servico}.` : `Não há serviço ativo com o nome ${servico}.` };
  }
  const semMaterial = itens.filter(i => i.semMaterial).length;
  return pronto({
    tipo: 'margem_servicos', titulo: servico ? `O que sobra em ${servico}` : 'O que sobra por serviço', texto: fraseDaMargem(itens, servico), itens, semDados, fonte: FONTE.margem,
    notas: [
      ...(semMaterial ? [`${plural(semMaterial, 'serviço está', 'serviços estão')} sem custo de material completo: a sobra real é menor.`] : []),
      ...(semDados.length ? [`${plural(semDados.length, 'serviço ficou', 'serviços ficaram')} de fora por falta de preço, duração ou comissão nos últimos 90 dias.`] : []),
    ],
  });
}

async function ausentes(db: ClienteDb, ctx: ContextoAssistente, soAtendidas: boolean): Promise<Resposta> {
  const [visitas, comHorario, dela] = await Promise.all([
    // A última visita vale com qualquer profissional; a lista é que fica só com quem ela atendeu.
    carregarUltimasVisitas(db, ctx.empresaId),
    carregarClientesComHorario(db, ctx.empresaId, ctx.hoje),
    soAtendidas ? carregarClientesAtendidas(db, ctx.empresaId, ctx.usuarioId) : null,
  ]);
  const clientes = clientesParaReconquistar(visitas, ctx.hoje, { limite: visitas.size }).filter(c => !comHorario.has(c.clienteId) && (!dela || dela.has(c.clienteId)));
  return pronto({
    tipo: 'clientes_ausentes', titulo: 'Para chamar de volta', texto: fraseDosAusentes(clientes.length, DIAS_RECONQUISTA), clientes, fonte: FONTE.ausentes,
    // Sem ver a agenda da equipe, a visita com outra profissional não aparece.
    notas: pode(ctx.permissoes, 'agenda.ver_equipe') ? [] : ['Conta só os seus atendimentos: a cliente pode ter vindo com outra profissional.'],
  });
}
