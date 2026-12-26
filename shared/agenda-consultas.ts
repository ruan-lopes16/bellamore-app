/**
 * Acesso ao banco da Agenda compartilhado por web e app: preferência de abertura da agenda e
 * avaliação do atendimento (migration 094). `ClienteDb` é estrutural para shared/ não depender do
 * pacote @supabase/*. Toda função LANÇA `Error` com a mensagem em português para a tela.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';
import { mensagemErroBanco } from './erros';
import { formatarMoeda } from './moeda';
import { limitesDias, somarDias } from './periodos';

/** Client com `rpc` (web: @supabase/ssr; mobile: @supabase/supabase-js). */
export type ClienteDbAgenda = ClienteDb & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): any;
};

/** Onde a agenda abre: só na própria pessoa ou em "Todas as profissionais". */
export type PreferenciaAgenda = 'propria' | 'todas';

type ErroDb = { code?: string | null; message?: string | null } | null | undefined;

/** Coluna `agenda_abre_em` ainda não criada (sem a 094): Postgres 42703 ou PostgREST PGRST204. */
const colunaInexistente = (e: ErroDb) => e?.code === '42703' || e?.code === 'PGRST204';

/** Mensagem quando a função da 094 ainda não existe no banco. */
export const MENSAGEM_SEM_094 = 'Atualização do banco pendente: peça para rodar a migration 094.';

/**
 * Preferência de abertura da agenda da pessoa na empresa (`empresa_membros.agenda_abre_em`).
 * Sem linha ou valor desconhecido, devolve `'propria'`. Sem a 094 (coluna inexistente) devolve `null`
 * (as telas escondem o campo e abrem na própria pessoa). Outros erros lançam.
 *
 * @param db        client do Supabase
 * @param empresaId empresa ativa
 * @param userId    `auth.uid()` da pessoa logada
 */
export async function carregarPreferenciaAgenda(db: ClienteDb, empresaId: string, userId: string): Promise<PreferenciaAgenda | null> {
  const { data, error } = await db.from('empresa_membros')
    .select('agenda_abre_em')
    .eq('empresa_id', empresaId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    if (colunaInexistente(error)) return null;
    throw new Error(mensagemErroBanco(error, 'carregar a preferência da agenda'));
  }
  return (data as { agenda_abre_em?: unknown } | null)?.agenda_abre_em === 'todas' ? 'todas' : 'propria';
}

/**
 * Grava a preferência pela função `salvar_preferencia_agenda` (094): só a linha da própria pessoa,
 * e `'todas'` só com `agenda.ver_equipe` (conferido no banco). Sem a 094 (`PGRST202`) lança
 * `MENSAGEM_SEM_094`.
 */
export async function salvarPreferenciaAgenda(db: ClienteDbAgenda, empresaId: string, valor: PreferenciaAgenda): Promise<void> {
  const { error } = await db.rpc('salvar_preferencia_agenda', { p_empresa: empresaId, p_valor: valor });
  if (!error) return;
  if (error.code === 'PGRST202') throw new Error(MENSAGEM_SEM_094);
  throw new Error(mensagemErroBanco(error, 'salvar a preferência da agenda'));
}

/**
 * Cria ou edita a avaliação (1 a 5) de um atendimento — uma por atendimento (`agendamento_id` é
 * único). Nunca manda `profissional_id`: o trigger da 094 preenche com o vínculo da profissional do
 * atendimento e confere empresa e cliente. Confere o erro e as linhas (0 linhas = RLS recusou).
 */
export async function salvarAvaliacao(
  db: ClienteDb,
  d: { empresaId: string; agendamentoId: string; clienteId: string; nota: number; comentario?: string | null },
): Promise<void> {
  if (!Number.isInteger(d.nota) || d.nota < 1 || d.nota > 5) throw new Error('Escolha uma nota de 1 a 5.');
  const comentario = (d.comentario ?? '').trim();
  const { data, error } = await db.from('avaliacoes')
    .upsert({
      empresa_id:     d.empresaId,
      agendamento_id: d.agendamentoId,
      cliente_id:     d.clienteId,
      nota:           d.nota,
      comentario:     comentario || null,
    }, { onConflict: 'agendamento_id' })
    .select('id');
  if (error) throw new Error(mensagemErroBanco(error, 'salvar a avaliação'));
  if (!data || (data as unknown[]).length === 0) throw new Error(mensagemErroBanco({ code: '42501' }, 'salvar a avaliação'));
}

/**
 * Avaliação já gravada do atendimento (uma por atendimento), ou `null` se ainda não há.
 * LANÇA `Error` em português se a consulta falhar.
 */
export async function carregarAvaliacao(
  db: ClienteDb,
  agendamentoId: string,
): Promise<{ nota: number; comentario: string | null } | null> {
  const { data, error } = await db.from('avaliacoes')
    .select('nota, comentario')
    .eq('agendamento_id', agendamentoId)
    .maybeSingle();
  if (error) throw new Error(mensagemErroBanco(error, 'carregar a avaliação'));
  return (data as { nota: number; comentario: string | null } | null) ?? null;
}

/**
 * Chaves de topo do React Query do app ligadas à agenda (lista do dia, dias do mês, bloqueios,
 * agenda e dias da profissional, KPIs do dia). Mudou um atendimento? `invalidarAgenda` renova todas.
 */
export const CHAVES_AGENDA = [
  'agenda-dia',
  'dias-agendados',
  'bloqueios-dia',
  'bloqueios-pendentes',
  'bloqueios-prof-dia',
  'prof-agenda',
  'prof-dias',
  'prof-kpis-dia',
];

/** Invalida todas as consultas de `CHAVES_AGENDA` (casa por prefixo, qualquer empresa/dia). */
export function invalidarAgenda(qc: { invalidateQueries: (f: { queryKey: unknown[] }) => unknown }): void {
  for (const k of CHAVES_AGENDA) qc.invalidateQueries({ queryKey: [k] });
}

/** Mensagem quando não dá para conferir as taxas antes de excluir (web e app não excluem). */
export const MSG_ERRO_TAXAS_EXCLUIR = 'Não foi possível conferir as taxas deste atendimento. Tente novamente.';

/**
 * Antes de excluir um atendimento: soma as taxas de reserva e de cancelamento já pagas dele (somem
 * junto, por cascata, e saem do faturamento) e devolve o trecho do aviso de exclusão. Sem taxa paga
 * devolve ''. LANÇA `MSG_ERRO_TAXAS_EXCLUIR` se qualquer consulta falhar: web e app mostram o erro e
 * não excluem, para nunca apagar receita sem avisar.
 */
export async function avisoTaxaPagaAoExcluir(db: ClienteDb, agendamentoId: string): Promise<string> {
  const [rTr, rTc] = await Promise.all([
    db.from('taxas_reserva').select('valor, status, paga_em').eq('agendamento_id', agendamentoId),
    db.from('taxas_cancelamento').select('valor, status, paga_em').eq('agendamento_id', agendamentoId),
  ]);
  if (rTr.error || rTc.error) throw new Error(MSG_ERRO_TAXAS_EXCLUIR);
  type Taxa = { valor: number | string | null; status: string | null; paga_em: string | null };
  const pagas = [...((rTr.data ?? []) as Taxa[]), ...((rTc.data ?? []) as Taxa[])].filter(
    (t) => t.paga_em != null || t.status === 'pago' || t.status === 'paga',
  );
  const totalPago = pagas.reduce((s, t) => s + Number(t.valor || 0), 0);
  if (totalPago <= 0) return '';
  return ` A taxa de ${formatarMoeda(totalPago)} (paga) também será removida e sai do faturamento daquele período.`;
}

/**
 * Limites para achar os atendimentos da véspera que atravessam a meia-noite: início dentro do dia
 * anterior (Brasília) e fim depois do começo do dia exibido. Função pura, testável sem banco.
 */
export function limitesVesperaQueContinua(dia: string): { inicioDeIso: string; inicioAteIso: string; fimDepoisDeIso: string } {
  const vespera = limitesDias(somarDias(dia, -1), somarDias(dia, -1));
  return {
    inicioDeIso: vespera.startIso,
    inicioAteIso: vespera.endIso,
    fimDepoisDeIso: limitesDias(dia, dia).startIso,
  };
}

/**
 * Atendimentos que começaram na véspera e terminam depois das 00:00 do dia `dia` (ex.: 23:00–01:30),
 * sem cancelados. Servem SÓ para desenhar a continuação na grade do dia: nunca entram no resumo,
 * nas contagens nem nos KPIs. `profissionalId` filtra igual às cargas do dia (omitido = todas).
 * `select` é o mesmo da carga do dia, para os tipos baterem. Uma consulta só; LANÇA `Error` em
 * português se falhar (quem chama mostra a grade sem as continuações).
 */
export async function carregarContinuacoesDaVespera<T>(
  db: ClienteDb,
  opcoes: { empresaId: string; dia: string; profissionalId?: string | null; select: string },
): Promise<T[]> {
  const lim = limitesVesperaQueContinua(opcoes.dia);
  let q = db.from('agendamentos')
    .select(opcoes.select)
    .eq('empresa_id', opcoes.empresaId)
    .gte('data_hora_inicio', lim.inicioDeIso)
    .lte('data_hora_inicio', lim.inicioAteIso)
    .gt('data_hora_fim', lim.fimDepoisDeIso)
    .neq('status', 'cancelado');
  if (opcoes.profissionalId) q = q.eq('profissional_id', opcoes.profissionalId);
  const { data, error } = await q.order('data_hora_inicio', { ascending: true });
  if (error) throw new Error(mensagemErroBanco(error, 'carregar os atendimentos da véspera'));
  return (data ?? []) as T[];
}

export type AtendimentoNoPeriodo = { id: string; data_hora_inicio: string; data_hora_fim: string; cliente: { nome: string } | null };

/**
 * Atendimentos que caem dentro de um bloqueio (para avisar antes de salvar; eles continuam
 * marcados). Cancelado e faltou não ocupam horário. Sem `profissionalId` = agenda toda.
 */
export async function carregarAtendimentosNoPeriodo(
  db: ClienteDb,
  o: { empresaId: string; inicioIso: string; fimIso: string; profissionalId?: string | null },
): Promise<AtendimentoNoPeriodo[]> {
  let q = db.from('agendamentos')
    .select('id, data_hora_inicio, data_hora_fim, cliente:clientes!agendamentos_cliente_id_fkey(nome)')
    .eq('empresa_id', o.empresaId)
    .lt('data_hora_inicio', o.fimIso)
    .gt('data_hora_fim', o.inicioIso)
    .not('status', 'in', '(cancelado,faltou)');
  if (o.profissionalId) q = q.eq('profissional_id', o.profissionalId);
  const { data, error } = await q.order('data_hora_inicio', { ascending: true }).limit(50);
  if (error) throw new Error(mensagemErroBanco(error, 'conferir os atendimentos do horário'));
  return (data ?? []) as AtendimentoNoPeriodo[];
}
