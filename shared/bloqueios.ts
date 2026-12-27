/**
 * Domínio de bloqueios de agenda.
 *
 * Dois tipos: "de um profissional" (`escopo='profissional'`, com
 * `profissional_id`) e "geral" (`escopo='geral'`, agenda toda). O
 * tipo "geral" só é oferecido a dona/gestora. Bloqueio pedido por
 * profissional nasce `pendente` e só vale depois que dona/gestora
 * aprova. Estas funções puras concentram todas essas regras para web
 * e mobile usarem a mesma coisa.
 */

import { instanteBRT } from './agenda';
import { chaveDiaBRT, horaBRT } from './periodos';

export type EscopoBloqueio    = 'profissional' | 'geral';
export type SituacaoBloqueio  = 'aprovado' | 'pendente';
export type MotivoBloqueio    =
  | 'folga' | 'feriado' | 'almoco' | 'reuniao' | 'manutencao' | 'outro';

export const MOTIVOS_BLOQUEIO: { key: MotivoBloqueio; label: string }[] = [
  { key: 'folga',      label: 'Folga' },
  { key: 'feriado',    label: 'Feriado' },
  { key: 'almoco',     label: 'Almoço' },
  { key: 'reuniao',    label: 'Reunião' },
  { key: 'manutencao', label: 'Manutenção' },
  { key: 'outro',      label: 'Outro' },
];

/** Rótulo em pt-BR de um motivo; travessão para nulo/desconhecido. */
export function motivoBloqueioLabel(motivo: string | null | undefined): string {
  const m = MOTIVOS_BLOQUEIO.find((x) => x.key === motivo);
  return m ? m.label : '—';
}

/** Escolher "Toda a agenda" exige `agenda.aprovar_bloqueios`. */
export function podeSelecionarEscopoGeral(podeAprovarBloqueios: boolean): boolean {
  return podeAprovarBloqueios;
}

/** Quem aprova bloqueios cria já aprovado; os demais criam pendente. */
export function situacaoInicialBloqueio(podeAprovarBloqueios: boolean): SituacaoBloqueio {
  return podeAprovarBloqueios ? 'aprovado' : 'pendente';
}

export interface MontarInsertBloqueioInput {
  /** Tem `agenda.aprovar_bloqueios` (dona sempre tem). */
  podeAprovarBloqueios: boolean;
  meuUserId: string;
  empresaId: string;
  /** Escopo pedido. Ignorado (forçado 'profissional') quando não pode aprovar bloqueios. */
  escopo: EscopoBloqueio;
  /** Profissional-alvo quando a gestão cria escopo 'profissional'. */
  profissionalId: string | null;
  motivo: MotivoBloqueio;
  titulo?: string | null;
  /** ISO string. */
  dataInicio: string;
  /** ISO string. */
  dataFim: string;
}

export interface BloqueioInsert {
  empresa_id: string;
  escopo: EscopoBloqueio;
  profissional_id: string | null;
  motivo: MotivoBloqueio;
  titulo: string;
  data_inicio: string;
  data_fim: string;
  situacao: SituacaoBloqueio;
  criado_por: string;
}

/**
 * Monta o objeto de `insert` em `agenda_bloqueios` já coerente com as
 * regras de papel — o mesmo que a RLS exige. Profissional sempre vira
 * `escopo='profissional'`, `profissional_id = meuUserId`,
 * `situacao='pendente'`, independentemente do que foi passado.
 */
export function montarInsertBloqueio(input: MontarInsertBloqueioInput): BloqueioInsert {
  const ehGestao = input.podeAprovarBloqueios;
  const escopo: EscopoBloqueio = ehGestao ? input.escopo : 'profissional';
  const profissional_id =
    escopo === 'geral'
      ? null
      : ehGestao
        ? input.profissionalId
        : input.meuUserId;

  return {
    empresa_id:      input.empresaId,
    escopo,
    profissional_id,
    motivo:          input.motivo,
    titulo:          (input.titulo ?? '').trim() || motivoBloqueioLabel(input.motivo),
    data_inicio:     input.dataInicio,
    data_fim:        input.dataFim,
    situacao:        situacaoInicialBloqueio(input.podeAprovarBloqueios),
    criado_por:      input.meuUserId,
  };
}

/**
 * Pode editar? Quem aprova bloqueios edita qualquer um; a profissional, só o próprio pedido
 * enquanto está pendente (mesma regra das policies 083 e 111, e da remoção).
 */
export function podeEditarBloqueio(
  b: { situacao: SituacaoBloqueio; criado_por: string | null },
  podeAprovarBloqueios: boolean,
  meuUserId: string,
): boolean {
  return podeAprovarBloqueios || (b.situacao === 'pendente' && !!meuUserId && b.criado_por === meuUserId);
}

/** Campos do formulário de bloqueio (datas e horas em Brasília). */
export interface FormBloqueio {
  escopo: EscopoBloqueio;
  profissionalId: string;
  motivo: MotivoBloqueio;
  titulo: string;
  /** "AAAA-MM-DD" */
  dataInicio: string;
  /** "AAAA-MM-DD"; igual a `dataInicio` no bloqueio de um dia só. */
  dataFim: string;
  /** "HH:mm" */
  horaInicio: string;
  horaFim: string;
}

/**
 * Preenche o formulário a partir de um bloqueio gravado. O título igual ao rótulo do motivo é o
 * padrão de quem não escreveu detalhe, então volta vazio (senão trocar o motivo deixaria o antigo).
 */
export function formDoBloqueio(b: {
  escopo?: EscopoBloqueio | null; profissional_id: string | null; motivo: string | null; titulo: string | null;
  data_inicio: string; data_fim: string;
}): FormBloqueio {
  const conhecido = MOTIVOS_BLOQUEIO.find((m) => m.key === b.motivo);
  const titulo = b.titulo ?? '';
  return {
    escopo: b.escopo ?? (b.profissional_id === null ? 'geral' : 'profissional'),
    profissionalId: b.profissional_id ?? '',
    motivo: conhecido?.key ?? 'outro',
    titulo: titulo === conhecido?.label || titulo === 'Bloqueio' ? '' : titulo,
    dataInicio: chaveDiaBRT(b.data_inicio),
    dataFim: chaveDiaBRT(b.data_fim),
    horaInicio: horaBRT(b.data_inicio),
    horaFim: horaBRT(b.data_fim),
  };
}

/** Confere o formulário e devolve os instantes (Brasília) ou a mensagem de erro. */
export function periodoDoFormBloqueio(
  f: FormBloqueio, podeAprovarBloqueios: boolean,
): { inicio: string; fim: string } | { erro: string } {
  const dia = /^\d{4}-\d{2}-\d{2}$/;
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!dia.test(f.dataInicio) || !dia.test(f.dataFim) || !hora.test(f.horaInicio) || !hora.test(f.horaFim)
    || Number.isNaN(Date.parse(`${f.dataInicio}T00:00:00Z`)) || Number.isNaN(Date.parse(`${f.dataFim}T00:00:00Z`))) {
    return { erro: 'Informe a data e os horários do bloqueio.' };
  }
  const inicio = instanteBRT(f.dataInicio, f.horaInicio);
  const fim = instanteBRT(f.dataFim, f.horaFim);
  if (Date.parse(fim) <= Date.parse(inicio)) return { erro: 'O horário de fim deve ser após o início.' };
  if (podeAprovarBloqueios && f.escopo === 'profissional' && !f.profissionalId) return { erro: 'Escolha o profissional.' };
  return { inicio, fim };
}

/** Colunas gravadas ao editar um bloqueio. */
export type BloqueioUpdate = Pick<BloqueioInsert, 'motivo' | 'titulo' | 'data_inicio' | 'data_fim'>
  & Partial<Pick<BloqueioInsert, 'escopo' | 'profissional_id'>>;

/**
 * Monta o `update` de um bloqueio. A situação nunca vai aqui: editar não aprova pedido nem devolve
 * aprovado para pendente. Só quem aprova troca a quem o bloqueio vale.
 */
export function montarUpdateBloqueio(
  f: FormBloqueio, periodo: { inicio: string; fim: string }, podeAprovarBloqueios: boolean,
): BloqueioUpdate {
  const base: BloqueioUpdate = {
    motivo: f.motivo,
    titulo: f.titulo.trim() || motivoBloqueioLabel(f.motivo),
    data_inicio: periodo.inicio,
    data_fim: periodo.fim,
  };
  if (!podeAprovarBloqueios) return base;
  return { ...base, escopo: f.escopo, profissional_id: f.escopo === 'geral' ? null : f.profissionalId };
}

/** Zero linhas no UPDATE: a RLS barrou (ou o pedido foi aprovado/removido enquanto a tela estava aberta). */
export const MSG_BLOQUEIO_NAO_EDITADO =
  'Não foi possível salvar: este bloqueio já foi aprovado ou removido, ou você não tem permissão para editá-lo.';

/**
 * Forma mínima de um bloqueio para checagem de colisão com agendamento.
 * Tanto o tipo `Bloqueio` do web quanto `BloqueioAgenda` do mobile são
 * estruturalmente compatíveis com esta interface.
 */
export interface BlocoParaChecagem {
  escopo: EscopoBloqueio;
  profissional_id: string | null;
  situacao: SituacaoBloqueio;
  /** ISO string. */
  data_inicio: string;
  /** ISO string. */
  data_fim: string;
  motivo?: string | null;
  titulo?: string | null;
}

/** Um bloqueio vale para este profissional se é geral ou aponta para ele. */
function blocoAlcancaProfissional(b: BlocoParaChecagem, profissionalId: string): boolean {
  return b.escopo === 'geral' || b.profissional_id === profissionalId;
}

/** Bloqueio ativo = aprovado OU pendente (pendente também trava o agendamento). */
function blocoAtivo(b: BlocoParaChecagem): boolean {
  return b.situacao === 'aprovado' || b.situacao === 'pendente';
}

/**
 * Primeiro bloqueio (menor `data_inicio`) que colide com o intervalo
 * meia-aberto [inicioISO, fimISO) para o profissional dado, ou `null`.
 * Considera bloqueio "geral" e o do próprio profissional; aprovado OU
 * pendente. Encostar (fim de um == início do outro) NÃO é colisão.
 * Fonte única de verdade para web, mobile e o pré-check que espelha o
 * trigger `check_agendamento_bloqueio` do banco.
 */
export function bloqueioEmConflito(
  blocos: readonly BlocoParaChecagem[],
  profissionalId: string,
  inicioISO: string,
  fimISO: string,
): BlocoParaChecagem | null {
  const ini = Date.parse(inicioISO);
  const fim = Date.parse(fimISO);
  if (Number.isNaN(ini) || Number.isNaN(fim)) return null;

  let achado: BlocoParaChecagem | null = null;
  let achadoIni = Infinity;
  for (const b of blocos) {
    if (!blocoAtivo(b) || !blocoAlcancaProfissional(b, profissionalId)) continue;
    const bIni = Date.parse(b.data_inicio);
    const bFim = Date.parse(b.data_fim);
    if (Number.isNaN(bIni) || Number.isNaN(bFim)) continue;
    if (bIni < fim && bFim > ini && bIni < achadoIni) {
      achado = b;
      achadoIni = bIni;
    }
  }
  return achado;
}

/**
 * Bloqueio que cobre um instante pontual (usado no clique da Timeline).
 * Meia-aberto: `data_inicio <= instante < data_fim`.
 */
export function bloqueioNoInstante(
  blocos: readonly BlocoParaChecagem[],
  profissionalId: string,
  instanteISO: string,
): BlocoParaChecagem | null {
  const t = Date.parse(instanteISO);
  if (Number.isNaN(t)) return null;
  for (const b of blocos) {
    if (!blocoAtivo(b) || !blocoAlcancaProfissional(b, profissionalId)) continue;
    const bIni = Date.parse(b.data_inicio);
    const bFim = Date.parse(b.data_fim);
    if (Number.isNaN(bIni) || Number.isNaN(bFim)) continue;
    if (bIni <= t && t < bFim) return b;
  }
  return null;
}
