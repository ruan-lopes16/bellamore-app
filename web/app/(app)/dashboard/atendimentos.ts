import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { normalizarAnamnese, restricoesAnamnese } from '@shared/anamnese';
import { resolverCategoriaServico, type CategoriaCustom } from '@shared/categorias';
import { cartoesComandaDoDia, type AgendamentoCartao } from '@shared/comanda';
import { nomesServicosAtendimento, type AtendimentoCabecalho } from '@shared/comanda-cabecalho';
import type { ClienteDb } from '@shared/kpis-financeiros-consultas';
import { pode, type PermissoesUsuario } from '@shared/permissoes';
import { chaveDiaBRT, horaBRT, limitesDias } from '@shared/periodos';

/** Mesmas relações da Comanda em uma consulta, sem buscar detalhes a cada clique. */
export const CAMPOS_ATENDIMENTO = `
  id,status,valor,data_hora_inicio,data_hora_fim,pacote_cliente_id,comanda_id,observacao,
  cliente:clientes!agendamentos_cliente_id_fkey(id,nome),
  profissional:users!agendamentos_profissional_id_fkey(id,nome,foto_url),
  servico:servicos(id,nome,categoria,categoria_id),agendamento_servicos(ordem,servico:servicos(id,nome,categoria,categoria_id))`;

type ServicoLinha = { id?: string; nome: string; categoria?: string | null; categoria_id?: string | null } | null;

export type LinhaAtendimento = AgendamentoCartao & AtendimentoCabecalho & {
  profissional: { id: string; nome: string; foto_url?: string | null } | null;
  data_hora_fim: string | null;
  valor: number | null;
  desconto_rateado?: number | null;
  pacote_cliente_id: string | null;
  observacao: string | null;
};

/** Minutos desde a meia-noite de Brasília. O que passa da meia-noite termina em 24h. */
function minutos(hora: string): number {
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
}

/** Serviços do atendimento, na ordem da ficha. */
function servicosDoAtendimento(a: LinhaAtendimento): ServicoLinha[] {
  const linhas = (a.agendamento_servicos ?? []) as { ordem?: number | null; servico: ServicoLinha }[];
  return linhas.length ? [...linhas].sort((x, y) => (x.ordem ?? 0) - (y.ordem ?? 0)).map(l => l.servico) : [a.servico as ServicoLinha];
}

/** Cor da categoria do 1º serviço, a mesma da Agenda. */
function corDoAtendimento(a: LinhaAtendimento, categorias: CategoriaCustom[]): string {
  const primeiro = servicosDoAtendimento(a).find(s => s?.categoria || s?.categoria_id) ?? (a.servico as ServicoLinha);
  return resolverCategoriaServico(primeiro?.categoria, primeiro?.categoria_id, categorias).cor;
}

/**
 * A comanda agrupa atendimentos da mesma cliente. Se um deles não puder ser
 * alterado, o atalho também fica indisponível. A tela de destino revalida o grupo.
 */
export function atendimentosDoPainel(
  agenda: LinhaAtendimento[], userId: string, permissoes: PermissoesUsuario | null, categorias: CategoriaCustom[] = [],
) {
  const outras = pode(permissoes, 'agenda.gerenciar_outras');
  const cobraveis = agenda.filter(a => a.status !== 'faltou' && a.status !== 'cancelado' && a.cliente);
  const acoes = new Map<string, 'Ver' | 'Abrir'>();
  for (const grupo of cartoesComandaDoDia(cobraveis, [])) {
    if (!pode(permissoes, grupo.fechada ? 'comanda.editar_fechada' : 'comanda.fechar')) continue;
    if (!grupo.agendamentos.every(a => podeMexerNoAgendamento(a.profissional?.id, userId, outras))) continue;
    for (const item of grupo.agendamentos) acoes.set(item.id, grupo.fechada ? 'Ver' : 'Abrir');
  }
  return agenda.map(a => {
    const inicio = horaBRT(a.data_hora_inicio);
    const fim = a.data_hora_fim ? horaBRT(a.data_hora_fim) : null;
    const de = minutos(inicio);
    const viraODia = !!a.data_hora_fim && chaveDiaBRT(a.data_hora_fim) !== chaveDiaBRT(a.data_hora_inicio);
    return {
      id: a.id,
      clienteId: a.cliente?.id ?? null,
      nome: a.cliente?.nome || 'Cliente',
      profissional: a.profissional?.nome || '—',
      profissionalId: a.profissional?.id ?? '',
      foto: a.profissional?.foto_url ?? null,
      servico: nomesServicosAtendimento(a),
      /** Para achar a observação da cliente em cada procedimento. */
      servicoIds: servicosDoAtendimento(a).map(s => s?.id).filter((id): id is string => !!id),
      cor: corDoAtendimento(a, categorias),
      inicio,
      fim,
      de,
      /** Sem fim gravado, ocupa meia hora na linha do dia. */
      ate: viraODia ? 24 * 60 : Math.max(fim ? minutos(fim) : de + 30, de + 5),
      observacao: a.observacao,
      status: a.status,
      valor: a.valor,
      pacote: !!a.pacote_cliente_id,
      comanda: acoes.get(a.id) ?? null,
    };
  });
}

export type Atendimento = ReturnType<typeof atendimentosDoPainel>[number];

/** Horário bloqueado na linha do dia. Sem profissional, vale para o estúdio todo. */
export type BloqueioDoDia = { id: string; profissionalId: string | null; titulo: string; de: number; ate: number };

type LinhaBloqueio = { id: string; profissional_id: string | null; titulo: string; data_inicio: string; data_fim: string };

/** Recorta o bloqueio no dia (ele pode ter começado antes ou terminar depois). */
export function bloqueiosNoDia(linhas: LinhaBloqueio[], dia: string): BloqueioDoDia[] {
  return linhas.map(b => ({
    id: b.id, profissionalId: b.profissional_id, titulo: b.titulo,
    de: chaveDiaBRT(b.data_inicio) < dia ? 0 : minutos(horaBRT(b.data_inicio)),
    ate: chaveDiaBRT(b.data_fim) > dia ? 24 * 60 : minutos(horaBRT(b.data_fim)),
  })).filter(b => b.ate > b.de);
}

/**
 * Restrições da ficha de anamnese das clientes que ainda serão atendidas hoje. É só um lembrete:
 * sem a permissão ou com falha na leitura não mostra nada (a ficha continua no perfil da cliente).
 */
async function carregarRestricoes(
  db: ClienteDb, agenda: LinhaAtendimento[], permissoes: PermissoesUsuario | null,
): Promise<Record<string, string>> {
  const ids = [...new Set(agenda.filter(a => a.status === 'agendado' || a.status === 'confirmado')
    .map(a => a.cliente?.id).filter((id): id is string => !!id))];
  if (ids.length === 0 || !pode(permissoes, 'anamnese.ver')) return {};
  const { data, error } = await db.from('anamnese_fichas').select('cliente_id,respostas').in('cliente_id', ids);
  if (error) return {};
  const avisos: Record<string, string> = {};
  for (const f of (data ?? []) as { cliente_id: string; respostas: unknown }[]) {
    const lista = restricoesAnamnese(normalizarAnamnese(f.respostas));
    if (lista.length > 0) avisos[f.cliente_id] = lista.join('; ');
  }
  return avisos;
}

/**
 * O que a linha do dia mostra além dos atendimentos: horários bloqueados, cores das categorias e
 * restrições das clientes. Sem as categorias, as cores são as de fábrica.
 */
export async function carregarExtrasDoDia(
  db: ClienteDb, empresaId: string, hoje: string, agenda: PromiseLike<{ data: unknown }>, permissoes: PermissoesUsuario | null,
) {
  const { startIso, endIso } = limitesDias(hoje, hoje);
  const [bloqueios, categorias, restricoes] = await Promise.all([
    db.from('agenda_bloqueios').select('id,profissional_id,titulo,data_inicio,data_fim')
      .eq('empresa_id', empresaId).eq('situacao', 'aprovado')
      .lte('data_inicio', endIso).gte('data_fim', startIso).order('data_inicio'),
    db.from('categorias_servico').select('*').eq('empresa_id', empresaId),
    agenda.then(r => carregarRestricoes(db, (r.data ?? []) as LinhaAtendimento[], permissoes)),
  ]);
  if (bloqueios.error) throw bloqueios.error;
  return {
    bloqueios: bloqueiosNoDia((bloqueios.data ?? []) as LinhaBloqueio[], hoje),
    categorias: (categorias.data ?? []) as CategoriaCustom[],
    restricoes,
  };
}
