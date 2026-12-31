/** Consultas que só o Assistente faz. Todas lançam o erro do banco; as demais vêm dos módulos existentes. */
import {
  buscarComDescontoRateado, buscarTodasOuLancar, carregarServicosExtras, COLUNAS_AGENDAMENTO_FIN,
  COLUNAS_AGENDAMENTO_FIN_LEGADO, type ClienteDb,
} from '../kpis-financeiros-consultas';
import type { AgendamentoFinRow, ComissaoFinRow, DadosFinanceiros, PagamentoFinRow, ServicoExtraFinRow } from '../kpis-financeiros';
import type { FinanceiroFechamentoRow } from '../fechamentos-mensais';
import { limitesDias, type Limites } from '../periodos';
import type { ComissaoServicoRow, PessoaEquipe, ServicoMargemRow } from './calculos';

/** Concluídos e extras do período. `profissionalId` = só os dela. */
export async function carregarAtendimentos(
  db: ClienteDb, empresaId: string, l: Limites, profissionalId?: string,
): Promise<{ agendamentos: AgendamentoFinRow[]; extras: ServicoExtraFinRow[] }> {
  const [agendamentos, extras] = await Promise.all([
    buscarComDescontoRateado<AgendamentoFinRow>(COLUNAS_AGENDAMENTO_FIN, COLUNAS_AGENDAMENTO_FIN_LEGADO, colunas => (de, ate) => {
      let q = db.from('agendamentos').select(colunas).eq('empresa_id', empresaId).eq('status', 'concluido')
        .gte('data_hora_inicio', l.startIso).lte('data_hora_inicio', l.endIso);
      if (profissionalId) q = q.eq('profissional_id', profissionalId);
      return q.order('data_hora_inicio').order('id').range(de, ate);
    }),
    carregarServicosExtras(db, empresaId, l),
  ]);
  return { agendamentos, extras: profissionalId ? extras.filter(x => x.profissional_id === profissionalId) : extras };
}

export function carregarPagamentos(db: ClienteDb, empresaId: string, l: Limites): Promise<PagamentoFinRow[]> {
  return buscarTodasOuLancar<PagamentoFinRow>((de, ate) => db.from('pagamentos')
    .select('id, metodo, valor, valor_liquido, created_at')
    .eq('empresa_id', empresaId).eq('status', 'pago')
    .gte('created_at', l.startIso).lte('created_at', l.endIso)
    .order('created_at').order('id').range(de, ate));
}

export function carregarFechamentos(db: ClienteDb, empresaId: string, l: Limites): Promise<FinanceiroFechamentoRow[]> {
  return buscarTodasOuLancar<FinanceiroFechamentoRow>((de, ate) => db.from('financeiro_ajustes_mensais')
    .select('mes, receita_bruta, comissao_paga').eq('empresa_id', empresaId)
    .gte('mes', `${l.startDate.slice(0, 7)}-01`).lte('mes', l.endDate)
    .order('mes').order('id').range(de, ate));
}

/** Equipe inteira, inclusive quem saiu: os números antigos continuam sendo dela. */
export async function carregarPessoas(db: ClienteDb, empresaId: string): Promise<PessoaEquipe[]> {
  const linhas = await buscarTodasOuLancar<{ user_id: string; ativo: boolean | null; user: { nome: string | null } | null }>((de, ate) =>
    db.from('empresa_membros').select('user_id, ativo, user:users(nome)').eq('empresa_id', empresaId)
      .order('ativo', { ascending: false }).order('id').range(de, ate));
  return linhas.filter(m => m.user?.nome).map(m => ({ id: m.user_id, nome: m.user!.nome!, ativo: m.ativo !== false }));
}

/** Nomes de todos os serviços, inclusive os desativados: os números antigos continuam sendo deles. */
export async function carregarNomesDeServicos(db: ClienteDb, empresaId: string): Promise<string[]> {
  const linhas = await buscarTodasOuLancar<{ nome: string | null }>((de, ate) => db.from('servicos')
    .select('id, nome').eq('empresa_id', empresaId).order('nome').order('id').range(de, ate));
  return [...new Set(linhas.map(s => s.nome?.trim()).filter((n): n is string => !!n))];
}

export function carregarServicosComMaterial(db: ClienteDb, empresaId: string): Promise<ServicoMargemRow[]> {
  return buscarTodasOuLancar<ServicoMargemRow>((de, ate) => db.from('servicos')
    .select('id, nome, preco, custo, duracao_minutos, insumos:servico_produtos(quantidade, produto:produtos(preco_custo))')
    .eq('empresa_id', empresaId).eq('ativo', true).order('nome').order('id').range(de, ate));
}

export function carregarComissoesPorServico(db: ClienteDb, empresaId: string, l: Limites): Promise<ComissaoServicoRow[]> {
  return buscarTodasOuLancar<ComissaoServicoRow>((de, ate) => db.from('comissoes')
    .select('id, valor_servico, valor_comissao, ajuste_descricao, agendamento:agendamentos(servico_id), item:comanda_itens(servico_id)')
    .eq('empresa_id', empresaId).gte('created_at', l.startIso).lte('created_at', l.endIso)
    .order('created_at').order('id').range(de, ate));
}

/** Agenda (todos os status), extras e comissões de uma pessoa. `comComissoes` falso não consulta comissões. */
export async function carregarDadosDaPessoa(
  db: ClienteDb, empresaId: string, l: Limites, profissionalId: string, comComissoes: boolean,
): Promise<Pick<DadosFinanceiros, 'agendamentos' | 'servicosExtras' | 'comissoes'>> {
  const dela = (x: { profissional_id: string | null }) => x.profissional_id === profissionalId;
  const [agendamentos, extras, comissoes] = await Promise.all([
    buscarComDescontoRateado<AgendamentoFinRow>(COLUNAS_AGENDAMENTO_FIN, COLUNAS_AGENDAMENTO_FIN_LEGADO, colunas => (de, ate) =>
      db.from('agendamentos').select(colunas).eq('empresa_id', empresaId).eq('profissional_id', profissionalId)
        .gte('data_hora_inicio', l.startIso).lte('data_hora_inicio', l.endIso)
        .order('data_hora_inicio').order('id').range(de, ate)),
    carregarServicosExtras(db, empresaId, l),
    comComissoes ? buscarTodasOuLancar<ComissaoFinRow>((de, ate) => db.from('comissoes')
      .select('id, profissional_id, valor_comissao, status, created_at').eq('empresa_id', empresaId).eq('profissional_id', profissionalId)
      .gte('created_at', l.startIso).lte('created_at', l.endIso)
      .order('created_at').order('id').range(de, ate)) : [],
  ]);
  return { agendamentos: agendamentos.filter(dela), servicosExtras: extras.filter(dela), comissoes: comissoes.filter(dela) };
}

/** Só o dia e a situação de cada horário: nenhum valor sai do banco. */
export async function carregarAgenda(db: ClienteDb, empresaId: string, l: Limites): Promise<AgendamentoFinRow[]> {
  const linhas = await buscarTodasOuLancar<{ id: string; status: string; data_hora_inicio: string }>((de, ate) => db.from('agendamentos')
    .select('id, status, data_hora_inicio').eq('empresa_id', empresaId)
    .gte('data_hora_inicio', l.startIso).lte('data_hora_inicio', l.endIso)
    .order('data_hora_inicio').order('id').range(de, ate));
  return linhas.map(a => ({ ...a, valor: 0, pacote_cliente_id: null, cliente_id: null, profissional_id: null, servico_id: null }));
}

/** Clientes que a pessoa já atendeu. */
export async function carregarClientesAtendidas(db: ClienteDb, empresaId: string, profissionalId: string): Promise<Set<string>> {
  const linhas = await buscarTodasOuLancar<{ cliente_id: string | null }>((de, ate) => db.from('agendamentos')
    .select('cliente_id').eq('empresa_id', empresaId).eq('status', 'concluido').eq('profissional_id', profissionalId)
    .order('id').range(de, ate));
  return new Set(linhas.map(l => l.cliente_id).filter((x): x is string => !!x));
}

/** Clientes com horário de hoje em diante (sem cancelado nem falta). */
export async function carregarClientesComHorario(db: ClienteDb, empresaId: string, hoje: string): Promise<Set<string>> {
  const linhas = await buscarTodasOuLancar<{ cliente_id: string | null }>((de, ate) => db.from('agendamentos')
    .select('cliente_id').eq('empresa_id', empresaId).not('status', 'in', '("cancelado","faltou")')
    .gte('data_hora_inicio', limitesDias(hoje, hoje).startIso).order('id').range(de, ate));
  return new Set(linhas.map(l => l.cliente_id).filter((x): x is string => !!x));
}
