/**
 * Grade da timeline da agenda do app (empresa e profissional). Funções puras, sem React Native,
 * sempre em Brasília (UTC−3) via `periodos.ts`. A janela e os horários vêm de `agenda.ts`.
 * Web e app usam estas mesmas funções (o web guarda em `agenda/visoes.ts` só o que é de pixel).
 */
import { diasDaSemana, horariosDoDia, type Janela } from './agenda';
import { horaBRT, instanteMs, limitesDias } from './periodos';

/** Valor do filtro de profissional que mostra uma coluna por profissional. */
export const TODAS = 'todas' as const;
/** Profissional escolhida na agenda (id) ou "Todas". */
export type FiltroProfissional = string | typeof TODAS;

const HORA_MS = 60 * 60 * 1000;

/** Intervalo de um bloqueio (o que a grade precisa para recortar ao dia). */
type Intervalo = { data_inicio: string; data_fim: string };

/** Bloqueio como o filtro por profissional precisa (subconjunto de `BloqueioAgenda`). */
type Bloco = Intervalo & {
  profissional_id: string | null;
  /** Linhas muito antigas podem vir sem escopo: aí vale `profissional_id` nulo. */
  escopo?: 'profissional' | 'geral' | null;
};

/**
 * Bloqueio geral (agenda toda)? Critério único das duas plataformas: `escopo === 'geral'` e, sem
 * escopo (linha antiga ou consulta que não trouxe a coluna), `profissional_id` nulo. A migration 068
 * garante `(escopo = 'geral') = (profissional_id is null)`, então os dois sinais nunca divergem.
 */
export function ehBloqueioGeral(b: { escopo?: 'profissional' | 'geral' | null; profissional_id: string | null }): boolean {
  return b.escopo ? b.escopo === 'geral' : b.profissional_id === null;
}

/**
 * Horas cheias da janela (`ini` até `fim − 1`). `fim` é exclusivo: a janela de `janelaDoDia` já
 * arredonda o fim para cima, então o último atendimento cabe na última hora listada e nenhuma
 * linha vazia aparece depois dele (nas duas plataformas).
 */
export function horasDaJanela(janela: Janela): number[] {
  return horariosDoDia(janela, 60).map((h) => Number(h.slice(0, 2)));
}

/** Instante ISO de `hora`:00 do dia `dia` ("AAAA-MM-DD") em Brasília. */
export function instanteDaHora(dia: string, hora: number): string {
  return new Date(instanteMs(limitesDias(dia, dia).startIso) + hora * HORA_MS).toISOString();
}

/** Agrupa pela hora de início (Brasília), mantendo a ordem recebida. */
export function agruparPorHora<T extends { data_hora_inicio: string }>(ags: T[]): Record<number, T[]> {
  const out: Record<number, T[]> = {};
  for (const ag of ags) {
    const h = Number(horaBRT(ag.data_hora_inicio).slice(0, 2));
    (out[h] ??= []).push(ag);
  }
  return out;
}

/**
 * Bloqueios que valem para a agenda da profissional: os dela e os de escopo geral.
 * Em "Todas" devolve todos (cada coluna filtra os seus depois).
 */
export function bloqueiosDaProfissional<B extends Bloco>(bloqueios: B[], profissional: FiltroProfissional): B[] {
  if (profissional === TODAS) return bloqueios;
  return bloqueios.filter((b) => ehBloqueioGeral(b) || b.profissional_id === profissional);
}

/** Recorta o bloqueio ao dia (Brasília), em ms. `null` se não toca o dia. */
export function recortarAoDia(b: Intervalo, dia: string): { ini: number; fim: number; inicioDia: number } | null {
  const l = limitesDias(dia, dia);
  const inicioDia = instanteMs(l.startIso);
  const fimDia = instanteMs(l.endIso) + 1;
  const ini = Math.max(instanteMs(b.data_inicio), inicioDia);
  const fim = Math.min(instanteMs(b.data_fim), fimDia);
  if (Number.isNaN(ini) || Number.isNaN(fim) || fim <= ini) return null;
  return { ini, fim, inicioDia };
}

/**
 * Bloqueios por hora da grade: um bloqueio ocupa todas as horas que cruza no dia
 * (10:00–12:00 → 10 e 11; fim na hora cheia não conta aquela hora). Só horas de `horas`.
 */
export function bloqueiosPorHora<B extends Intervalo>(bloqueios: B[], dia: string, horas: number[]): Record<number, B[]> {
  const out: Record<number, B[]> = {};
  for (const b of bloqueios) {
    const r = recortarAoDia(b, dia);
    if (!r) continue;
    const hIni = Math.floor((r.ini - r.inicioDia) / HORA_MS);
    const hFim = Math.ceil((r.fim - r.inicioDia) / HORA_MS);
    for (let h = hIni; h < hFim; h++) {
      if (!horas.includes(h)) continue;
      (out[h] ??= []).push(b);
    }
  }
  return out;
}

/**
 * Continuações por hora da grade: atendimento que atravessa a hora sem começar nela
 * (9:00–11:00 → 10; 9:30–10:15 → 10; 9:00–10:00 → nenhuma). Mesma conta de `bloqueiosPorHora`,
 * sem a hora de início. Cancelado e faltou ficam fora. Só horas de `horas`.
 */
export function continuacoesPorHora<T extends { data_hora_inicio: string; data_hora_fim: string; status?: string | null }>(
  ags: T[],
  dia: string,
  horas: number[],
): Record<number, T[]> {
  const out: Record<number, T[]> = {};
  for (const a of ags) {
    if (a.status === 'cancelado' || a.status === 'faltou') continue;
    const r = recortarAoDia({ data_inicio: a.data_hora_inicio, data_fim: a.data_hora_fim }, dia);
    if (!r) continue;
    const hIni = Math.floor((r.ini - r.inicioDia) / HORA_MS);
    const hFim = Math.ceil((r.fim - r.inicioDia) / HORA_MS);
    // Começou na véspera: a hora 0 do dia exibido já é continuação.
    const comecouAntes = instanteMs(a.data_hora_inicio) < r.inicioDia;
    for (let h = comecouAntes ? hIni : hIni + 1; h < hFim; h++) {
      if (!horas.includes(h)) continue;
      (out[h] ??= []).push(a);
    }
  }
  return out;
}

/**
 * Atendimentos da véspera que passam da meia-noite, como intervalos para `itensDaJanela`: ele já
 * recorta ao dia exibido, então só a parte depois de 00:00 estica a janela. Faltou fica de fora,
 * igual a `continuacoesPorHora`.
 */
export function intervalosDaVespera(
  vespera: { data_hora_inicio: string; data_hora_fim: string; status?: string | null }[],
): Intervalo[] {
  return vespera
    .filter((a) => a.status !== 'cancelado' && a.status !== 'faltou')
    .map((a) => ({ data_inicio: a.data_hora_inicio, data_fim: a.data_hora_fim }));
}

/** Itens para `janelaDoDia`: atendimentos do dia e bloqueios recortados ao dia exibido. */
export function itensDaJanela(
  dia: string,
  ags: { data_hora_inicio: string; data_hora_fim: string }[],
  bloqueios: Intervalo[],
): { inicio: string; fim: string }[] {
  const itens = ags.map((a) => ({ inicio: a.data_hora_inicio, fim: a.data_hora_fim }));
  for (const b of bloqueios) {
    const r = recortarAoDia(b, dia);
    if (r) itens.push({ inicio: new Date(r.ini).toISOString(), fim: new Date(r.fim).toISOString() });
  }
  return itens;
}

/**
 * Colunas da timeline por profissional. Em `TODAS`, uma por profissional da lista; senão só a
 * escolhida. Quem tem atendimento no dia e não está na lista (ex.: desativada depois) ganha coluna
 * também, para nenhum atendimento sumir da grade. `quem` diz a profissional de cada atendimento.
 */
export function colunasComExtras<T>(
  ags: T[],
  profissionais: { id: string; nome: string }[],
  filtro: FiltroProfissional,
  quem: (a: T) => { id: string; nome?: string | null } | null,
): { profissional: { id: string; nome: string }; itens: T[] }[] {
  const mapa = new Map<string, string>();
  for (const p of profissionais) if (filtro === TODAS || p.id === filtro) mapa.set(p.id, p.nome);
  for (const a of ags) {
    const q = quem(a);
    if (q && !mapa.has(q.id)) mapa.set(q.id, q.nome ?? 'Profissional');
  }
  return Array.from(mapa, ([id, nome]) => ({
    profissional: { id, nome },
    itens: ags.filter((a) => quem(a)?.id === id),
  }));
}

/** "AAAA-MM-DD" → Date no calendário local do aparelho (para componentes que ainda pedem Date). */
export function dataDoDia(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/**
 * Meses ("AAAA-MM") que a semana de `dia` (domingo a sábado, Brasília) toca: um, ou dois quando a
 * semana cruza a virada do mês. A faixa da semana consulta a contagem de cada um.
 */
export function mesesDaSemana(dia: string): string[] {
  const semana = diasDaSemana(dia);
  const ini = semana[0].slice(0, 7);
  const fim = semana[6].slice(0, 7);
  return ini === fim ? [ini] : [ini, fim];
}

/**
 * Junta as contagens por dia de vários meses. Se algum mês ainda não chegou (ou falhou), devolve
 * `undefined`: a faixa não mostra pontinhos pela metade.
 */
export function juntarContagens(
  contagens: (Map<string, number> | undefined)[],
): Map<string, number> | undefined {
  if (contagens.some((c) => !c)) return undefined;
  const out = new Map<string, number>();
  for (const c of contagens) for (const [d, n] of c!) out.set(d, (out.get(d) ?? 0) + n);
  return out;
}

/**
 * Profissionais marcadas na agenda: `null` = todas (inclui quem foi desativada e ainda tem
 * atendimento). Marcar uma a uma até completar a lista também vira `null`.
 */
export type SelecaoProfissionais = string[] | null;

/** Marca/desmarca uma profissional. A última marcada não desmarca (a agenda nunca fica sem ninguém). */
export function alternarProfissional(sel: SelecaoProfissionais, id: string, todas: string[]): SelecaoProfissionais {
  const atuais = sel ?? todas;
  const novas = atuais.includes(id) ? atuais.filter((x) => x !== id) : todas.filter((x) => x === id || atuais.includes(x));
  if (novas.length === 0) return sel;
  return todas.every((x) => novas.includes(x)) ? null : novas;
}

/** Filtro equivalente à seleção: uma só = o id dela; duas ou mais = `TODAS` (recortado por `daSelecao`). */
export function filtroDaSelecao(sel: SelecaoProfissionais): FiltroProfissional {
  return sel?.length === 1 ? sel[0] : TODAS;
}

/** Itens (atendimentos, bloqueios) das profissionais marcadas. `quem` nulo = vale para todas. */
export function daSelecao<T>(itens: T[], sel: SelecaoProfissionais, quem: (i: T) => string | null | undefined): T[] {
  if (!sel) return itens;
  return itens.filter((i) => { const id = quem(i); return !id || sel.includes(id); });
}

/**
 * Filtro inicial da agenda da empresa: "Todas" só quando a preferência é `'todas'` E a pessoa tem
 * `agenda.ver_equipe` (a gestora pode mudar a preferência de outras pessoas pelo banco, então a
 * tela não confia só nela). Senão, a própria pessoa. Só vale para o valor inicial: a troca manual
 * na tela não altera a preferência.
 */
export function filtroInicialAgenda(preferencia: 'propria' | 'todas', verEquipe: boolean, meuUserId: string): FiltroProfissional {
  return preferencia === 'todas' && verEquipe ? TODAS : meuUserId;
}
