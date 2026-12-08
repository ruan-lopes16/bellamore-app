/**
 * Helpers puros do dashboard pessoal da profissional — sem I/O, sem
 * dependência de Supabase. As telas (web e mobile) buscam os dados e
 * chamam essas funções pra classificar/calcular.
 */

import { chaveDiaBRT, somarDias, type Limites } from './periodos';

export type VisitaClienteProfissional = {
  clienteId: string;
  nome: string;
  /** ISO 8601 — data do último atendimento concluído dela com esse cliente. */
  ultimaVisita: string;
  /** Total de atendimentos concluídos dela com esse cliente (não da empresa). */
  totalVisitas: number;
};

export type ClienteReconquista = VisitaClienteProfissional & {
  diasSemVisita: number;
};

export type ReconquistaClassificacao = {
  /** Já voltou mais de uma vez, mas está há 45+ dias sem retornar. */
  emRisco: ClienteReconquista[];
  /** Veio 1 vez só e não voltou em 30+ dias — provavelmente não vai voltar sem contato. */
  naoRetornou: ClienteReconquista[];
};

const DIAS_EM_RISCO = 45;
const DIAS_NAO_RETORNOU = 30;

/**
 * Classifica os clientes que a profissional já atendeu em duas listas de
 * reconquista, mutuamente exclusivas — um cliente de 1 visita só nunca cai
 * em "em risco" mesmo que a visita tenha sido há mais de 45 dias, porque
 * "não retornou" já é o balde mais específico pra esse caso.
 */
export function classificarClientesReconquista(
  visitas: VisitaClienteProfissional[],
  agora: Date = new Date(),
): ReconquistaClassificacao {
  const emRisco: ClienteReconquista[] = [];
  const naoRetornou: ClienteReconquista[] = [];

  for (const v of visitas) {
    const diasSemVisita = Math.floor(
      (agora.getTime() - new Date(v.ultimaVisita).getTime()) / 86_400_000,
    );
    const item: ClienteReconquista = { ...v, diasSemVisita };

    if (v.totalVisitas === 1 && diasSemVisita >= DIAS_NAO_RETORNOU) {
      naoRetornou.push(item);
    } else if (v.totalVisitas >= 2 && diasSemVisita >= DIAS_EM_RISCO) {
      emRisco.push(item);
    }
  }

  emRisco.sort((a, b) => b.diasSemVisita - a.diasSemVisita);
  naoRetornou.sort((a, b) => b.diasSemVisita - a.diasSemVisita);
  return { emRisco, naoRetornou };
}

/**
 * Progresso do faturamento bruto do mês contra a meta pessoal da
 * profissional. Sem meta definida (null ou <= 0), temMeta vem false e a
 * tela decide não desenhar a barra.
 */
export function progressoMetaPessoal(
  faturamentoBrutoMes: number,
  metaMensalPessoal: number | null,
): { temMeta: boolean; percentual: number; restante: number } {
  if (!metaMensalPessoal || metaMensalPessoal <= 0) {
    return { temMeta: false, percentual: 0, restante: 0 };
  }
  const percentual = Math.min(100, Math.round((faturamentoBrutoMes / metaMensalPessoal) * 100));
  const restante = Math.max(0, metaMensalPessoal - faturamentoBrutoMes);
  return { temMeta: true, percentual, restante };
}

/**
 * Faturamento bruto acumulado dia a dia da profissional (padrão do dono, 2026-12): soma o
 * `valor_servico` das comissões dela pelo dia de `created_at` em Brasília, do início de `l` até
 * `ateDia` (inclusive). É a série da linha de desempenho do card roxo do Início (web e app).
 */
export function brutoAcumuladoPorDia(
  rows: { created_at: string; valor_servico: number | string | null }[],
  l: Limites,
  ateDia: string,
): number[] {
  const porDia = new Map<string, number>();
  for (const r of rows) {
    const dia = chaveDiaBRT(r.created_at);
    porDia.set(dia, (porDia.get(dia) ?? 0) + Math.round(Number(r.valor_servico ?? 0) * 100));
  }
  const fim = ateDia < l.endDate ? ateDia : l.endDate;
  const out: number[] = [];
  let acumulado = 0;
  for (let dia = l.startDate; dia <= fim; dia = somarDias(dia, 1)) {
    acumulado += porDia.get(dia) ?? 0;
    out.push(acumulado / 100);
  }
  return out;
}
