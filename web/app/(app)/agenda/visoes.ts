/**
 * Regras puras das visões da Agenda do web (Timeline, Semana e Mês) que são só do web: pixels,
 * clique, semana/mês em Date. Janela, horas, colunas e bloqueios por profissional moram em
 * `@shared/agenda-grade` (as mesmas funções do app).
 *
 * - Horas sempre em Brasília (`@shared/periodos`), como a janela de `janelaDoDia`.
 * - Semana de domingo a sábado (`diasDaSemana`) em todas as visões.
 * - "Todas as profissionais" (`TODAS`, de `@shared/agenda-grade`) só vale com `agenda.ver_equipe`.
 */
import { conflitosDeHorario, diasDaSemana, horariosDoDia, instanteBRT, type Janela } from '@shared/agenda';
import { bloqueioEmConflito } from '@shared/bloqueios';
import { TODAS, ehBloqueioGeral, recortarAoDia, type FiltroProfissional } from '@shared/agenda-grade';
import { chaveDiaBRT, chaveDiaExibido, horaBRT, instanteMs, limitesDias, somarDias } from '@shared/periodos';

/** Pixels por hora na timeline. */
export const TL_HOUR_H = 84;
/** Pixels por minuto na timeline. */
export const TL_MIN_H = TL_HOUR_H / 60;

type BloqLike = {
  profissional_id: string | null; escopo?: 'profissional' | 'geral' | null; data_inicio: string; data_fim: string;
  situacao: 'aprovado' | 'pendente'; criado_por: string | null;
};

/**
 * "todas" sem `agenda.ver_equipe` volta para a própria pessoa (a RLS só mostraria a agenda dela
 * de qualquer jeito). Derivado, não grava estado: a permissão pode chegar depois da preferência.
 */
export function filtroEfetivo(filtro: FiltroProfissional, verEquipe: boolean, meuUserId: string): FiltroProfissional {
  return filtro === TODAS && !verEquipe ? meuUserId : filtro;
}

function limitesMsDoDia(chaveDia: string): { ini: number; fim: number } {
  const l = limitesDias(chaveDia, chaveDia);
  return { ini: instanteMs(l.startIso), fim: instanteMs(l.endIso) + 1 };
}

/** Indica se [inicio, fim) toca o dia `chaveDia` de Brasília. */
function tocaODia(inicio: string, fim: string, chaveDia: string): boolean {
  const d = limitesMsDoDia(chaveDia);
  return instanteMs(inicio) < d.fim && instanteMs(fim) > d.ini;
}

/** Altura total (px) da grade da janela. */
export function alturaDaJanela(j: Janela): number {
  return (j.fim - j.ini) * TL_HOUR_H;
}

/** Minutos desde 00:00 (Brasília) de `chaveDia`, limitados a 0..1440. */
export function minutosNoDia(iso: string, chaveDia: string): number {
  const m = (instanteMs(iso) - limitesMsDoDia(chaveDia).ini) / 60000;
  return Math.min(1440, Math.max(0, m));
}

/**
 * Topo e altura (px) de um item na grade. Altura mínima `minPx`; quando o mínimo passaria do fim
 * da janela, o card sobe para caber (nenhum card fica cortado).
 */
export function posicaoNaTimeline(
  inicioIso: string, fimIso: string, chaveDia: string, j: Janela, minPx: number,
): { top: number; height: number } {
  const total = alturaDaJanela(j);
  const base = j.ini * 60;
  const top = Math.min(total, Math.max(0, (minutosNoDia(inicioIso, chaveDia) - base) * TL_MIN_H));
  const fundo = Math.min(total, Math.max(0, (minutosNoDia(fimIso, chaveDia) - base) * TL_MIN_H));
  const height = Math.max(fundo - top, minPx);
  return { top: top + height > total ? Math.max(0, total - height) : top, height };
}

/** "HH:mm" do clique na altura `y` (px), de 15 em 15 min, dentro da janela. */
export function horaDoClique(y: number, j: Janela): string {
  let min = j.ini * 60 + Math.round(Math.max(0, y) / TL_MIN_H / 15) * 15;
  min = Math.min(min, j.fim * 60 - 15);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Topo (px) da linha de "agora", ou null se `agoraIso` não é do dia ou está fora da janela. */
export function topoAgora(agoraIso: string, chaveDia: string, j: Janela): number | null {
  if (chaveDiaBRT(agoraIso) !== chaveDia) return null;
  const m = minutosNoDia(agoraIso, chaveDia);
  if (m < j.ini * 60 || m >= j.fim * 60) return null;
  return (m - j.ini * 60) * TL_MIN_H;
}

/**
 * Bloqueios que a tela mostra: do filtro (em "todas", todos; senão os da profissional e os gerais)
 * e, se pendentes, só para quem aprova ou quem criou (a RLS já filtra; aqui é defesa visual).
 */
export function bloqueiosVisiveis<B extends BloqLike>(
  bloqueios: B[], filtro: FiltroProfissional, meuUserId: string, podeAprovar: boolean,
): B[] {
  return bloqueios
    .filter((b) => filtro === TODAS || ehBloqueioGeral(b) || b.profissional_id === filtro)
    .filter((b) => b.situacao === 'aprovado' || podeAprovar || b.criado_por === meuUserId);
}

/** Bloqueios que tocam o dia (Brasília), em ordem de início. */
export function bloqueiosDoDia<B extends { data_inicio: string; data_fim: string }>(bloqueios: B[], chaveDia: string): B[] {
  return bloqueios
    .filter((b) => tocaODia(b.data_inicio, b.data_fim, chaveDia))
    .sort((a, b) => instanteMs(a.data_inicio) - instanteMs(b.data_inicio));
}

/** Dias (dentre `dias`) que têm algum bloqueio. */
export function diasComBloqueio(bloqueios: { data_inicio: string; data_fim: string }[], dias: string[]): Set<string> {
  const out = new Set<string>();
  for (const dia of dias) if (bloqueios.some((b) => tocaODia(b.data_inicio, b.data_fim, dia))) out.add(dia);
  return out;
}

/** Rótulo do horário do bloqueio no dia: "Dia inteiro" ou "HH:mm–HH:mm" cortado no dia. */
export function faixaDoBloqueioNoDia(b: { data_inicio: string; data_fim: string }, chaveDia: string): string {
  const d = limitesMsDoDia(chaveDia);
  if (instanteMs(b.data_inicio) <= d.ini && instanteMs(b.data_fim) >= d.fim - 1) return 'Dia inteiro';
  const r = recortarAoDia(b, chaveDia);
  if (!r) return '';
  // O fim do dia é 23:59:59.999 (não 00:00 do dia seguinte), para o rótulo não virar "00:00".
  const fim = Math.min(r.fim, r.inicioDia + 24 * 60 * 60 * 1000 - 1);
  return `${horaBRT(new Date(r.ini).toISOString())}–${horaBRT(new Date(fim).toISOString())}`;
}

function dataLocal(chave: string): Date {
  const [a, m, d] = chave.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/** Os 7 dias (domingo primeiro, `diasDaSemana`) da semana do Date da tela. */
export function semanaDoDia(d: Date): Date[] {
  return diasDaSemana(chaveDiaExibido(d)).map(dataLocal);
}

/** Grade de 6 semanas (42 dias) do mês exibido, começando no domingo da semana do dia 1. */
export function gradeDoMes(mes: Date): Date[] {
  const primeiro = `${chaveDiaExibido(mes).slice(0, 7)}-01`;
  const inicio = diasDaSemana(primeiro)[0];
  return Array.from({ length: 42 }, (_, i) => dataLocal(somarDias(inicio, i)));
}

/**
 * Lê todas as páginas de uma consulta (o PostgREST corta em 1000 linhas sem avisar). Diferente
 * de `buscarTodasPaginas` de shared, um erro em qualquer página vira exceção — lista cortada em
 * silêncio pareceria "dia sem atendimentos".
 */
export async function buscarPaginas<T>(
  montar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  tamanho = 1000,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await montar(de, de + tamanho - 1);
    if (error) throw error;
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < tamanho) return todas;
  }
}

/** Intervalo livre a partir do qual a Semana mostra "1h30 livre". */
export const LIVRE_MIN = 60;
/** Bloqueio geral com esta duração no dia (ou mais) atravessa todas as faixas da Semana. */
const GERAL_LONGO_MIN = 8 * 60;

export type ItemDaSemana<A, B> =
  | { tipo: 'ag'; ini: number; fim: number; ag: A }
  | { tipo: 'bloqueio'; ini: number; fim: number; bloqueio: B }
  | { tipo: 'livre'; ini: number; fim: number };

/** "45min", "2h", "1h30". */
export function rotuloDuracao(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/**
 * Um dia de uma faixa da Semana: atendimentos e bloqueios em ordem de início e, com `comLivres`, os
 * intervalos de 1h ou mais ENTRE eles. Faltou aparece mas não ocupa o horário. Minutos no dia de
 * Brasília. Atendimento fica no dia em que começa.
 */
export function itensDoDiaNaSemana<
  A extends { data_hora_inicio: string; data_hora_fim: string; status: string },
  B extends { data_inicio: string; data_fim: string },
>(ags: A[], bloqueios: B[], chaveDia: string, comLivres: boolean): ItemDaSemana<A, B>[] {
  const itens: ItemDaSemana<A, B>[] = [
    ...ags.filter((a) => chaveDiaBRT(a.data_hora_inicio) === chaveDia).map((ag) => ({
      tipo: 'ag' as const, ag, ini: minutosNoDia(ag.data_hora_inicio, chaveDia), fim: minutosNoDia(ag.data_hora_fim, chaveDia),
    })),
    ...bloqueiosDoDia(bloqueios, chaveDia).map((bloqueio) => ({
      tipo: 'bloqueio' as const, bloqueio, ini: minutosNoDia(bloqueio.data_inicio, chaveDia), fim: minutosNoDia(bloqueio.data_fim, chaveDia),
    })),
  ].sort((a, b) => a.ini - b.ini || a.fim - b.fim);
  if (!comLivres) return itens;
  const out: ItemDaSemana<A, B>[] = [];
  let ocupadoAte: number | null = null;
  for (const i of itens) {
    const ocupa = !(i.tipo === 'ag' && i.ag.status === 'faltou');
    if (ocupa && ocupadoAte !== null && i.ini - ocupadoAte >= LIVRE_MIN) out.push({ tipo: 'livre', ini: ocupadoAte, fim: i.ini });
    out.push(i);
    if (ocupa) ocupadoAte = Math.max(ocupadoAte ?? 0, i.fim);
  }
  return out;
}

/**
 * Bloqueio geral que atravessa todas as faixas do dia (feriado, por exemplo): longo e único item do
 * dia. Com qualquer outro item no dia, volta a ser um cartão em cada faixa, para nada ficar coberto.
 */
export function bloqueioQueAtravessa<B extends BloqLike>(
  ags: { data_hora_inicio: string }[], bloqueios: B[], chaveDia: string,
): B | null {
  const doDia = bloqueiosDoDia(bloqueios, chaveDia);
  if (doDia.length !== 1 || !ehBloqueioGeral(doDia[0])) return null;
  if (ags.some((a) => chaveDiaBRT(a.data_hora_inicio) === chaveDia)) return null;
  const [b] = doDia;
  return minutosNoDia(b.data_fim, chaveDia) - minutosNoDia(b.data_inicio, chaveDia) >= GERAL_LONGO_MIN ? b : null;
}

/** Minutos do dia → "HH:mm" (para abrir o agendamento no começo do intervalo livre). */
export function horaDosMinutos(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Expediente de referência de uma profissional, usado só para o tamanho da barra de ocupação. */
const EXPEDIENTE_MIN = 7 * 60;

/** Quanto do dia já está ocupado (0 a 1), para as barras da faixa da semana. */
export function ocupacaoDoDia(minutos: number, profissionais: number): number {
  return Math.min(1, Math.max(0, minutos / (Math.max(1, profissionais) * EXPEDIENTE_MIN)));
}

/** Passo do arrastar, das setas e do clique na grade. */
export const PASSO_MIN = 15;

/** Destino de um atendimento que está sendo movido: dia, profissional e minuto do dia em que começa. */
export type AlvoMover = { dia: string; profId: string; ini: number };

type AgDoMover = {
  id: string; data_hora_inicio: string; data_hora_fim: string; status: string;
  cliente?: { nome: string } | null; profissional?: { id: string } | null;
};
type BloqDoMover = Parameters<typeof bloqueioEmConflito>[0][number];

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

/**
 * Próximo horário aceito na direção da seta, pulando os ocupados. `null` quando não há lugar até o
 * fim da janela (ou quando a coluna ao lado está ocupada nesse horário).
 */
export function proximoAlvo(
  alvo: AlvoMover, passoMin: number, duracaoMin: number, janela: Janela, livre: (a: AlvoMover) => boolean,
): AlvoMover | null {
  for (let ini = alvo.ini + passoMin; ini >= janela.ini * 60 && ini + duracaoMin <= janela.fim * 60; ini += passoMin) {
    const a = { ...alvo, ini };
    if (livre(a)) return a;
  }
  return null;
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

/** "%_ul__%" para "Julia": aceita acento no banco (o `ilike` diferencia); a conferência exata é da `casaBusca`. */
export function padraoSemAcento(texto: string): string {
  return `%${texto.replace(/[aeioucn]/g, '_').replace(/[^a-z0-9_ ]/g, '_')}%`;
}
