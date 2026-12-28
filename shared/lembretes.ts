/**
 * @file shared/lembretes.ts
 * Funções puras do motor de lembretes de atendimento. Sem I/O — o chamador
 * (a rota /api/cron/lembretes) faz as queries e os envios de push.
 *
 * Cadência: 1 push único antes de cada atendimento, com a antecedência que a empresa escolheu
 * (`empresas.aviso_antecedencia_min`, 30 min por padrão) e a observação da cliente (migration 115).
 * O resumo diário (nº de agendamentos, despesas, estoque) é de outra rota
 * (/api/cron/resumo-diario) e não usa este módulo.
 */
import { formatarMoeda } from './moeda';
import { horaBRT, instanteMs } from './periodos';

export type AgLembrete = {
  id: string;
  profissional_id: string;
  /** Instante com offset. A hora do texto sai sempre em Brasília. */
  data_hora_inicio: string;
  cliente_nome: string | null;
  /** Serviço(s) do atendimento OU nome do pacote, já resolvido pelo chamador. */
  descricao_servico: string | null;
  /** Quando o aviso saiu, seja qual for a antecedência (o nome da coluna é de antes da 115). */
  lembrete_30min_em: string | null;
};

/** Antecedência quando a empresa não escolheu outra (ou sem a 115). */
export const ALVO_MIN = 30;
/** Folga depois do alvo (cobre o cron rodando a cada 5 min). */
export const FOLGA_MIN = 5;
/** Horário marcado em cima da hora ainda recebe aviso, desde que falte pelo menos isto. */
export const MINIMO_MIN = 10;

/**
 * Atendimentos que devem receber o push agora:
 * - ainda não avisados (`lembrete_30min_em` nulo)
 * - já dentro da antecedência (com a folga), inclusive os marcados em cima da hora
 * - nunca com menos de `MINIMO_MIN` minutos nem depois do início
 * O chamador já filtrou por status (agendado/confirmado) e empresa.
 */
export function selecionarLembrete<T extends AgLembrete>(ags: T[], agora: Date, antecedencia: number = ALVO_MIN): T[] {
  const nowMs = agora.getTime();
  const minMs = nowMs + MINIMO_MIN * 60_000;
  const maxMs = nowMs + (antecedencia + FOLGA_MIN) * 60_000;
  return ags.filter(a => {
    if (a.lembrete_30min_em) return false;
    const t = instanteMs(a.data_hora_inicio);
    return !Number.isNaN(t) && t >= minMs && t <= maxMs;
  });
}

/** "em 30 min", "em 1 hora", "em 1h30". Arredonda para o minuto cheio mais perto. */
export function faltaPara(inicio: string, agora: Date): string {
  const m = Math.max(1, Math.round((instanteMs(inicio) - agora.getTime()) / 60_000));
  if (m < 60) return `em ${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `em ${h}h${String(r).padStart(2, '0')}` : `em ${h} ${h === 1 ? 'hora' : 'horas'}`;
}

/** Título do push: "Marina Alves às 11:30". */
export function tituloLembrete(ag: AgLembrete): string {
  return `${ag.cliente_nome ?? 'Cliente'} às ${horaBRT(ag.data_hora_inicio)}`;
}

/**
 * Corpo do push: serviço e quanto falta, depois as linhas da observação (o que está em andamento
 * antes, porque o celular corta textos longos).
 */
export function corpoLembrete(ag: AgLembrete, agora: Date, observacao: string[] = []): string {
  return [`${ag.descricao_servico ?? 'Atendimento'}, ${faltaPara(ag.data_hora_inicio, agora)}`, ...observacao].join('\n');
}

/** IDs de usuário que recebem o push de um agendamento: o profissional + owners/gestores. */
export function destinatarios(
  profissionalIdDoAg: string,
  membros: { user_id: string; role: string }[],
): string[] {
  const set = new Set<string>([profissionalIdDoAg]);
  for (const m of membros) {
    if (m.role === 'owner' || m.role === 'gestor') set.add(m.user_id);
  }
  return [...set];
}

/**
 * Corpo do resumo diário (dono/gestor) — visão da empresa toda. Só entra
 * linha com contagem > 0; se tudo zero, retorna string vazia (o chamador
 * não envia nada).
 */
export function corpoResumoDiario(n: { agendamentos: number; despesasVencendo: number; estoqueBaixo: number }): string {
  const linhas: string[] = [];
  if (n.agendamentos > 0)     linhas.push(`📅 ${n.agendamentos} atendimento${n.agendamentos === 1 ? '' : 's'} hoje`);
  if (n.despesasVencendo > 0) linhas.push(`💰 ${n.despesasVencendo} despesa${n.despesasVencendo === 1 ? '' : 's'} vencendo hoje`);
  if (n.estoqueBaixo > 0)     linhas.push(`📦 ${n.estoqueBaixo} produto${n.estoqueBaixo === 1 ? '' : 's'} com estoque baixo`);
  return linhas.join('\n');
}

/**
 * Corpo do resumo diário para profissional (não dona/gestora) — visão
 * pessoal, não da empresa: quantos atendimentos ela tem hoje e quanto já
 * comissionou hoje (soma de `comissoes` dos atendimentos dela já
 * concluídos, não uma projeção do dia inteiro). Sem atendimento hoje,
 * retorna string vazia (o chamador não envia nada).
 */
export function corpoResumoDiarioProfissional(n: { atendimentos: number; comissao: number }): string {
  if (n.atendimentos === 0) return '';
  const valor = formatarMoeda(n.comissao);
  return `📅 ${n.atendimentos} atendimento${n.atendimentos === 1 ? '' : 's'} hoje\n💰 ${valor} em comissão hoje`;
}

/**
 * Corpo do resumo diário de UM membro, já respeitando as permissões dele (Paridade
 * Configurações, spec "Push"): a linha de despesas só vai para quem tem `financeiro.ver`, e a de
 * estoque só para quem tem `estoque.acessar` (antes a gestora recebia tudo sem checagem).
 * - `visao: 'empresa'` (dona/gestora): atendimentos da empresa + despesas/estoque permitidos.
 * - `visao: 'pessoal'` (profissional): atendimentos e comissão dela (se tiver atendimento hoje)
 *   + despesas/estoque, se alguém tiver liberado essas chaves para ela.
 * Nada a reportar → string vazia (o chamador não envia nada).
 */
export function corpoResumoDoMembro(n: {
  visao: 'empresa' | 'pessoal';
  agendamentosEmpresa: number;
  atendimentosDela: number;
  comissaoDela: number;
  despesasVencendo: number;
  estoqueBaixo: number;
  podeFinanceiro: boolean;
  podeEstoque: boolean;
}): string {
  const despesasVencendo = n.podeFinanceiro ? n.despesasVencendo : 0;
  const estoqueBaixo = n.podeEstoque ? n.estoqueBaixo : 0;
  if (n.visao === 'empresa') {
    return corpoResumoDiario({ agendamentos: n.agendamentosEmpresa, despesasVencendo, estoqueBaixo });
  }
  return [
    corpoResumoDiarioProfissional({ atendimentos: n.atendimentosDela, comissao: n.comissaoDela }),
    corpoResumoDiario({ agendamentos: 0, despesasVencendo, estoqueBaixo }),
  ].filter(Boolean).join('\n');
}
