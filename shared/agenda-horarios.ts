/**
 * Horário livre e o que impede um atendimento de ficar num horário. A mesma regra serve para arrastar
 * na agenda do web e para sugerir horários ao agendar, no web e no app.
 */
import { conflitosDeHorario, horariosDoDia, instanteBRT, type Janela } from './agenda';
import { bloqueioEmConflito } from './bloqueios';
import { horaBRT, instanteMs } from './periodos';

/** Minutos do dia → "HH:mm" (para abrir o agendamento no começo do intervalo livre). */
export function horaDosMinutos(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Destino de um atendimento que está sendo movido: dia, profissional e minuto do dia em que começa. */
export type AlvoMover = { dia: string; profId: string; ini: number };

export type AgDoMover = {
  id: string; data_hora_inicio: string; data_hora_fim: string; status: string;
  cliente?: { nome: string } | null; profissional?: { id: string } | null;
};
export type BloqDoMover = Parameters<typeof bloqueioEmConflito>[0][number];

/** O que impede o atendimento de ir para o destino. As mesmas regras do formulário (`conflitosDeHorario` e bloqueio). */
export type Impedimento =
  | { tipo: 'atendimento'; cliente: string | null; hora: string }
  | { tipo: 'bloqueio'; motivo: string | null };

/** Começo e fim (ISO) do atendimento no destino, com a duração que ele já tem. */
export function periodoNoAlvo(alvo: AlvoMover, duracaoMin: number): { inicioIso: string; fimIso: string } {
  const inicioIso = instanteBRT(alvo.dia, horaDosMinutos(alvo.ini));
  return { inicioIso, fimIso: new Date(instanteMs(inicioIso) + duracaoMin * 60000).toISOString() };
}

export function impedimentoParaMover(
  id: string, duracaoMin: number, alvo: AlvoMover, ags: AgDoMover[], bloqueios: readonly BloqDoMover[],
): Impedimento | null {
  const { inicioIso, fimIso } = periodoNoAlvo(alvo, duracaoMin);
  const bloqueio = bloqueioEmConflito(bloqueios, alvo.profId, inicioIso, fimIso);
  if (bloqueio) return { tipo: 'bloqueio', motivo: (bloqueio as { motivo?: string | null }).motivo ?? null };
  const [choque] = conflitosDeHorario(
    { profissional_id: alvo.profId, inicioIso, fimIso },
    ags.map((a) => ({
      id: a.id, profissional_id: a.profissional?.id ?? '', inicio: a.data_hora_inicio, fim: a.data_hora_fim,
      status: a.status, cliente_nome: a.cliente?.nome ?? null,
    })),
    id,
  );
  return choque ? { tipo: 'atendimento', cliente: choque.cliente_nome, hora: horaBRT(choque.inicio) } : null;
}

/** Janela das sugestões de horário do formulário: comercial, sem impedir de digitar outra hora. */
const JANELA_SUGESTOES: Janela = { ini: 8, fim: 20 };

/**
 * Horários em que cabe o atendimento inteiro, de meia em meia hora, para sugerir no formulário.
 * No dia de hoje, só do próximo em diante.
 */
export function horariosLivres(
  dia: string, profId: string, duracaoMin: number, ags: AgDoMover[], bloqueios: readonly BloqDoMover[],
  agoraMs: number, ignorarId = '',
): string[] {
  return horariosDoDia(JANELA_SUGESTOES, 30).filter((hora) => {
    const alvo = { dia, profId, ini: Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3)) };
    return alvo.ini + duracaoMin <= JANELA_SUGESTOES.fim * 60
      && instanteMs(instanteBRT(dia, hora)) >= agoraMs
      && !impedimentoParaMover(ignorarId, duracaoMin, alvo, ags, bloqueios);
  });
}
