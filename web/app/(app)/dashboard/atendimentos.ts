import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { cartoesComandaDoDia, type AgendamentoCartao } from '@shared/comanda';
import { nomesServicosAtendimento, type AtendimentoCabecalho } from '@shared/comanda-cabecalho';
import { pode, type PermissoesUsuario } from '@shared/permissoes';
import { horaBRT } from '@shared/periodos';

/** Mesmas relações da Comanda em uma consulta, sem buscar detalhes a cada clique. */
export const CAMPOS_ATENDIMENTO = `
  id,status,valor,data_hora_inicio,data_hora_fim,pacote_cliente_id,comanda_id,observacao,
  cliente:clientes!agendamentos_cliente_id_fkey(id,nome),
  profissional:users!agendamentos_profissional_id_fkey(id,nome),
  servico:servicos(nome),agendamento_servicos(ordem,servico:servicos(nome))`;

export type LinhaAtendimento = AgendamentoCartao & AtendimentoCabecalho & {
  profissional: { id: string; nome: string } | null;
  data_hora_fim: string | null;
  valor: number | null;
  desconto_rateado?: number | null;
  pacote_cliente_id: string | null;
  observacao: string | null;
};

/**
 * A comanda agrupa atendimentos da mesma cliente. Se um deles não puder ser
 * alterado, o atalho também fica indisponível. A tela de destino revalida o grupo.
 */
export function atendimentosDoPainel(agenda: LinhaAtendimento[], userId: string, permissoes: PermissoesUsuario | null) {
  const outras = pode(permissoes, 'agenda.gerenciar_outras');
  const cobraveis = agenda.filter(a => a.status !== 'faltou' && a.status !== 'cancelado' && a.cliente);
  const acoes = new Map<string, 'Ver' | 'Abrir'>();
  for (const grupo of cartoesComandaDoDia(cobraveis, [])) {
    if (!pode(permissoes, grupo.fechada ? 'comanda.editar_fechada' : 'comanda.fechar')) continue;
    if (!grupo.agendamentos.every(a => podeMexerNoAgendamento(a.profissional?.id, userId, outras))) continue;
    for (const item of grupo.agendamentos) acoes.set(item.id, grupo.fechada ? 'Ver' : 'Abrir');
  }
  return agenda.map(a => ({
    id: a.id,
    clienteId: a.cliente?.id ?? null,
    nome: a.cliente?.nome || 'Cliente',
    profissional: a.profissional?.nome || '—',
    servico: nomesServicosAtendimento(a),
    inicio: horaBRT(a.data_hora_inicio),
    fim: a.data_hora_fim ? horaBRT(a.data_hora_fim) : null,
    observacao: a.observacao,
    status: a.status,
    valor: a.valor,
    pacote: !!a.pacote_cliente_id,
    comanda: acoes.get(a.id) ?? null,
  }));
}

export type Atendimento = ReturnType<typeof atendimentosDoPainel>[number];
