/**
 * @file comanda-alteracoes.ts
 * Reabertura de comanda fechada (migration 110, spec 2026-12-17): resumo das mudanças antes de
 * gravar (simulação no banco, números exatos), histórico de alterações e textos comuns a web e app.
 */
import type { ClienteDb } from './kpis-financeiros-consultas';
import { formatarMoeda } from './moeda';
import { chaveMesBRT, rotuloDataHoraBRT, rotuloMesAno } from './periodos';
import { mensagemErroBanco } from './erros';
import { erroDaFuncao, type ClienteDbRpc, type PayloadEdicao } from './comanda-gravacao';

export { MSG_DATA_SEM_110 } from './comanda-gravacao';

/** Uma mudança registrada pela 110 (dia de um atendimento, ou valor de um atendimento/extra). */
export type Mudanca =
  | { tipo: 'data'; alvo: 'atendimento'; id: string; descricao: string; antes: string; depois: string }
  | { tipo: 'valor'; alvo: 'atendimento' | 'extra'; id: string; descricao: string; antes: number; depois: number };

/** O que a edição vai mudar: mudanças, total e a diferença de comissão de cada profissional no mês atual. */
export type ResumoAlteracao = {
  mudancas: Mudanca[];
  totalAntes: number;
  totalDepois: number;
  comissoes: { profissionalId: string; nome: string; valor: number }[];
};

/** Uma linha do histórico (`comanda_alteracoes`). */
export type AlteracaoComanda = {
  id: string; feitaEm: string; autor: string; totalAntes: number; totalDepois: number; mudancas: Mudanca[];
};

export const TITULO_RESUMO_ALTERACAO = 'Confirmar alterações?';
export const ROTULO_CONFIRMAR_ALTERACAO = 'Confirmar';
export const TITULO_HISTORICO = 'Alterações';
export const ROTULO_DIA_HORA = 'Dia e hora';

/** Instante ISO de um dia 'yyyy-MM-dd' e hora 'HH:mm' de Brasília. */
export function instanteBRT(dia: string, hora: string): string {
  return `${dia}T${hora}:00-03:00`;
}

/** Máscara do campo de dia do app: só dígitos, 'DD/MM/AAAA'. */
export function mascararDataBR(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** Máscara do campo de hora do app: só dígitos, 'HH:mm'. */
export function mascararHora(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

/** 'DD/MM/AAAA' → 'yyyy-MM-dd' se for um dia de verdade; senão null. */
export function diaDeDataBR(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const [, dd, mm, aaaa] = m;
  const d = new Date(Date.UTC(Number(aaaa), Number(mm) - 1, Number(dd)));
  if (d.getUTCFullYear() !== Number(aaaa) || d.getUTCMonth() !== Number(mm) - 1 || d.getUTCDate() !== Number(dd)) return null;
  return `${aaaa}-${mm}-${dd}`;
}

/** 'HH:mm' válido (00:00–23:59)? */
export function horaValida(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);
}

const comSinal = (v: number) => (v > 0 ? `+${formatarMoeda(v)}` : formatarMoeda(v));

/** Texto de uma mudança, igual no resumo e no histórico. */
export function linhasMudanca(m: Mudanca): string {
  const nome = m.alvo === 'extra' ? `${m.descricao} (extra)` : m.descricao;
  if (m.tipo === 'data') return `${nome}: ${rotuloDataHoraBRT(m.antes)} → ${rotuloDataHoraBRT(m.depois)}`;
  const antes = Number(m.antes);
  const depois = Number(m.depois);
  const dif = Math.round((depois - antes) * 100) / 100;
  return `${nome}: ${formatarMoeda(antes)} → ${formatarMoeda(depois)} (${comSinal(dif)})`;
}

/** Linhas do resumo antes de gravar: mudanças, comissão por profissional (no mês atual) e total. */
export function linhasResumoAlteracao(r: ResumoAlteracao, agoraIso: string): string[] {
  const mes = rotuloMesAno(chaveMesBRT(agoraIso));
  return [
    ...r.mudancas.map(linhasMudanca),
    ...r.comissoes.map(c => `Comissão de ${c.nome}: ${comSinal(c.valor)} em ${mes}`),
    ...(r.totalAntes !== r.totalDepois ? [`Total da comanda: ${formatarMoeda(r.totalAntes)} → ${formatarMoeda(r.totalDepois)}`] : []),
  ];
}

type ResumoBanco = {
  mudancas?: Mudanca[]; total_antes?: number | string; total_depois?: number | string;
  comissoes?: { profissional_id: string; nome: string; valor: number | string }[];
};

/**
 * Simula a gravação (`editar_comanda_v3` com `simular`): o banco faz tudo, devolve o resumo no erro
 * BM001 e desfaz. `null` = banco sem a 110 (a tela grava direto, como antes). Recusa da função (regra,
 * permissão) lança `ErroGravacaoComanda` com a mensagem pronta para a tela.
 */
export async function simularEdicaoComanda(db: ClienteDbRpc, payload: PayloadEdicao): Promise<ResumoAlteracao | null> {
  const { error } = await db.rpc('editar_comanda_v3', { p: { ...payload, simular: true } });
  if (error?.code === 'PGRST202') return null;
  if (!error || error.code !== 'BM001') {
    throw erroDaFuncao(error ?? { code: 'XX000', message: '' }, 'conferir as alterações', 'Sem resposta do servidor. Tente de novo.');
  }
  const r = JSON.parse(error.message ?? '{}') as ResumoBanco;
  return {
    mudancas: r.mudancas ?? [],
    totalAntes: Number(r.total_antes ?? 0),
    totalDepois: Number(r.total_depois ?? 0),
    comissoes: (r.comissoes ?? []).map(c => ({ profissionalId: c.profissional_id, nome: c.nome, valor: Number(c.valor) })),
  };
}

type AlteracaoRow = {
  id: string; feita_em: string; total_antes: string | number; total_depois: string | number;
  mudancas: Mudanca[] | null; autor: { nome: string | null } | null;
};

/** Histórico da comanda, mais recente primeiro. Banco sem a 110 → lista vazia. */
export async function carregarAlteracoesComanda(db: ClienteDb, comandaId: string): Promise<AlteracaoComanda[]> {
  const { data, error } = await db.from('comanda_alteracoes')
    .select('id, feita_em, total_antes, total_depois, mudancas, autor:users!comanda_alteracoes_feita_por_fkey(nome)')
    .eq('comanda_id', comandaId)
    .order('feita_em', { ascending: false });
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw new Error(mensagemErroBanco(error, 'carregar as alterações da comanda'));
  }
  return ((data ?? []) as AlteracaoRow[]).map(x => ({
    id: x.id, feitaEm: x.feita_em, autor: x.autor?.nome || '—',
    totalAntes: Number(x.total_antes), totalDepois: Number(x.total_depois), mudancas: x.mudancas ?? [],
  }));
}
