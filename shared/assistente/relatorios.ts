/**
 * Pedido → resposta pronta para a tela. Confere o acesso, busca com o login da pessoa, calcula com as
 * regras do Financeiro e escreve o texto. Erro de banco é lançado: a tela mostra "Tentar de novo",
 * nunca valores zerados.
 */
import { carregarDadosFinanceiros, type ClienteDb } from '../kpis-financeiros-consultas';
import { calcularKpisFinanceiros, notaAvulsasNoFechamento, type KpisFinanceiros } from '../kpis-financeiros';
import { carregarComissoesDoPeriodo } from '../comissoes-consultas';
import { normalizarComissoes } from '../comissoes';
import { clientesParaReconquistar, DIAS_RECONQUISTA, type ClienteReconquistar } from '../dashboard';
import { carregarUltimasVisitas } from '../dashboard-consultas';
import { chaveMesBRT, limitesDias, somarDias, uniaoLimites } from '../periodos';
import { pode, type PermissoesUsuario } from '../permissoes';
import { alcanceDoPedido, avisosDeAcesso } from './acesso';
import {
  acharPessoas, compararAtendimentos, compararPagamentos, diferencaDoLucro, margemPorServico, simularComissao,
  type Comparacao, type ComissaoSimulavel, type MargemServico, type ParteDoLucro, type PessoaEquipe, type Simulacao,
} from './calculos';
import {
  carregarAtendimentos, carregarClientesComHorario, carregarComissoesPorServico, carregarFechamentos, carregarPagamentos,
  carregarPessoas, carregarServicosComMaterial,
} from './consultas';
import { mesesImportados, mesesImportadosEmParte, nomeDoMes, periodoDoPedido, type PeriodoCalculado } from './periodo';
import type { Pedido, PeriodoPedido } from './pedido';
import {
  AJUDA, FONTE, fraseDaComparacao, fraseDaMargem, fraseDaSimulacao, fraseDoLucro, fraseDoResumo, fraseDosAusentes,
  linhasDoResumo, NOTA_HOJE, NOTA_SEM_ANTERIOR, notaComparacaoImportada, notaImportadoEmParte, notaSemComparacao,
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
  | { tipo: 'resumo'; linhas: LinhaResumo[] }
  | { tipo: 'comparar'; comparacao: Comparacao; proprio: boolean }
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
  | { estado: 'vazio'; texto: string }
  | { estado: 'sem_acesso'; texto: string; sugestoes: Sugestao[] }
  | { estado: 'nao_sei'; texto: string; sugestoes: Sugestao[] };

export type Sugestao = { texto: string; pedido: Pedido };

const MES: PeriodoPedido = { chave: 'mes' };
const SUGESTOES: Sugestao[] = [
  { texto: 'Como está o estúdio neste mês?', pedido: { tipo: 'resumo', indicador: 'geral', periodo: MES } },
  { texto: 'Compare o faturamento por profissional', pedido: { tipo: 'comparar', agrupar: 'profissional', periodo: MES } },
  { texto: 'Por que o lucro mudou?', pedido: { tipo: 'explicar_lucro', periodo: MES } },
  { texto: 'Quais serviços rendem menos por hora?', pedido: { tipo: 'margem_servicos' } },
  { texto: 'Quanto eu faturei por serviço?', pedido: { tipo: 'comparar', agrupar: 'servico', periodo: MES } },
  { texto: 'Meus atendimentos por dia da semana', pedido: { tipo: 'comparar', agrupar: 'dia_semana', periodo: MES } },
  { texto: 'Quem posso chamar de volta?', pedido: { tipo: 'clientes_ausentes' } },
];

/** Perguntas prontas que a pessoa pode ver. Quem vê o Financeiro não recebe as de "meus atendimentos". */
export function sugestoesPara(u: PermissoesUsuario): Sugestao[] {
  const gestao = pode(u, 'financeiro.ver');
  return SUGESTOES.filter(s => alcanceDoPedido(u, s.pedido) !== 'negado'
    && !(gestao && s.pedido.tipo === 'comparar' && s.pedido.agrupar !== 'profissional'));
}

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
    case 'explicar_lucro': return financeiro(db, ctx, pedido);
    case 'comparar': return comparar(db, ctx, pedido, alcance === 'proprio', pessoaId);
    case 'simular_comissao': return simular(db, ctx, pedido, pessoaId);
    case 'margem_servicos': return margem(db, ctx);
    case 'clientes_ausentes': return ausentes(db, ctx);
  }
}

const semAcesso = (u: PermissoesUsuario): Resposta => {
  const sugestoes = sugestoesPara(u);
  return { estado: 'sem_acesso', texto: `Seu acesso não inclui esses números.${sugestoes.length ? ' Posso mostrar:' : ''}`, sugestoes };
};

async function financeiro(db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'resumo' | 'explicar_lucro' }>): Promise<Resposta> {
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
    ...avisosDeAcesso(ctx.permissoes, true),
  ];
  if (pedido.tipo === 'resumo') {
    const linhas = linhasDoResumo(k, comparavel ? kAnt : null);
    return pronto({ tipo: 'resumo', titulo: `Resumo ${p.rotulo}`, texto: fraseDoResumo(pedido.indicador, k, p, linhas), notas, fonte: FONTE.resumo, linhas });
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

async function comparar(
  db: ClienteDb, ctx: ContextoAssistente, pedido: Extract<Pedido, { tipo: 'comparar' }>, proprio: boolean, pessoaId?: string,
): Promise<Resposta> {
  const u = ctx.permissoes;
  const { agrupar } = pedido;
  const p = periodoDoPedido(pedido.periodo, ctx.hoje);
  let pessoa: PessoaEquipe | null = null;
  if (pedido.pessoa) {
    if (agrupar === 'pagamento') {
      return {
        estado: 'nao_sei', texto: 'O pagamento é da comanda inteira, não de uma profissional. Posso mostrar os serviços dela:',
        sugestoes: [{ texto: `Serviços de ${pedido.pessoa}`, pedido: { ...pedido, agrupar: 'servico' } }],
      };
    }
    const achada = await resolverPessoa(db, ctx.empresaId, pedido.pessoa, pessoaId);
    // Sem o Financeiro, só os próprios números, e sem dizer quem mais existe na equipe.
    if (proprio && !('id' in achada && achada.id === ctx.usuarioId)) return semAcesso(u);
    if ('estado' in achada) return achada;
    pessoa = achada;
  }

  let comparacao: Comparacao;
  const notas: string[] = pedido.periodo.chave === 'hoje' ? [NOTA_HOJE] : [];
  if (agrupar === 'pagamento') {
    const pags = await carregarPagamentos(db, ctx.empresaId, p.atual);
    if (!pags.length) return { estado: 'vazio', texto: 'Não houve pagamentos neste período.' };
    comparacao = compararPagamentos(pags);
    if (pags.some(x => x.metodo === 'cortesia' || x.metodo === 'saldo')) notas.push('Cortesia e saldo usado aparecem na lista, mas não são dinheiro novo.');
  } else {
    const dono = proprio ? ctx.usuarioId : pessoa?.id;
    const [{ agendamentos, extras }, fechamentos] = await Promise.all([
      carregarAtendimentos(db, ctx.empresaId, p.atual, dono),
      carregarFechamentos(db, ctx.empresaId, p.atual),
    ]);
    if (!agendamentos.length && !extras.length) return { estado: 'vazio', texto: 'Não houve atendimentos neste período.' };
    comparacao = compararAtendimentos(agendamentos, extras, agrupar);
    const importados = mesesImportados(fechamentos, p.atual);
    if (importados.length) notas.push(notaComparacaoImportada(importados.map(m => nomeDoMes(m, ctx.hoje))));
    const sessoes = agendamentos.filter(a => a.pacote_cliente_id).length;
    if (sessoes) notas.push(`${plural(sessoes, 'sessão de pacote conta', 'sessões de pacote contam')} na quantidade, não no valor.`);
    if (!proprio) notas.push(...avisosDeAcesso(u, false));
  }
  const oque = agrupar === 'pagamento' ? 'Recebido' : 'Faturamento';
  return pronto({
    tipo: 'comparar', titulo: `${oque} ${POR[agrupar]} ${p.rotulo}${pessoa && !proprio ? `, ${pessoa.nome}` : ''}`,
    texto: fraseDaComparacao(agrupar, comparacao, proprio), notas,
    fonte: agrupar === 'pagamento' ? FONTE.pagamento : FONTE.atendimentos, comparacao, proprio,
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

async function margem(db: ClienteDb, ctx: ContextoAssistente): Promise<Resposta> {
  const [servicos, comissoes] = await Promise.all([
    carregarServicosComMaterial(db, ctx.empresaId),
    carregarComissoesPorServico(db, ctx.empresaId, limitesDias(somarDias(ctx.hoje, -89), ctx.hoje)),
  ]);
  if (!servicos.length) return { estado: 'vazio', texto: 'Não há serviços ativos cadastrados.' };
  const { itens, semDados } = margemPorServico(servicos, comissoes);
  const semMaterial = itens.filter(i => i.semMaterial).length;
  return pronto({
    tipo: 'margem_servicos', titulo: 'O que sobra por serviço', texto: fraseDaMargem(itens), itens, semDados, fonte: FONTE.margem,
    notas: [
      ...(semMaterial ? [`${plural(semMaterial, 'serviço está', 'serviços estão')} sem custo de material completo: a sobra real é menor.`] : []),
      ...(semDados.length ? [`${plural(semDados.length, 'serviço ficou', 'serviços ficaram')} de fora por falta de preço, duração ou comissão nos últimos 90 dias.`] : []),
    ],
  });
}

async function ausentes(db: ClienteDb, ctx: ContextoAssistente): Promise<Resposta> {
  const [visitas, comHorario] = await Promise.all([
    carregarUltimasVisitas(db, ctx.empresaId),
    carregarClientesComHorario(db, ctx.empresaId, ctx.hoje),
  ]);
  const clientes = clientesParaReconquistar(visitas, ctx.hoje, { limite: visitas.size }).filter(c => !comHorario.has(c.clienteId));
  return pronto({
    tipo: 'clientes_ausentes', titulo: 'Para chamar de volta', texto: fraseDosAusentes(clientes.length, DIAS_RECONQUISTA), clientes, fonte: FONTE.ausentes,
    // Sem ver a agenda da equipe, a visita com outra profissional não aparece.
    notas: pode(ctx.permissoes, 'agenda.ver_equipe') ? [] : ['Conta só os seus atendimentos: a cliente pode ter vindo com outra profissional.'],
  });
}
