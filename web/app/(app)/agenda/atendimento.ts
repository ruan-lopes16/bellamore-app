/**
 * @file agenda/atendimento.ts
 * Tipos e rótulos do atendimento e do bloqueio, usados por todas as visões da Agenda
 * (Dia, Semana, Mês, detalhe e formulário).
 */
import {
  type CategoriaServico, type CategoriaCustom,
  resolverCategoriaServico, bgDaCor,
} from '@shared/categorias';
import type { StatusAg } from '@shared/agenda';
import { chaveDiaBRT, diasEntre, hojeBRT, horaBRT, instanteMs } from '@shared/periodos';
import { pontoNoTema } from '@/lib/cores';

export type AgServicoRef = { id: string; nome: string; categoria: CategoriaServico | null; categoria_id?: string | null };
export type AgServico = { servico_id: string; servico: AgServicoRef | null; valor: number; duracao_minutos: number; ordem: number };
export type Ag = {
  id: string; data_hora_inicio: string; data_hora_fim: string;
  status: string; valor: number; observacao?: string;
  /** Quando foi agendado (vem do `*` do fetchDia). */
  created_at?: string | null;
  pacote_cliente_id?: string | null;
  comanda_id?: string | null;
  /** Coluna da linha (vem do `*` do fetchDia). */
  profissional_id?: string | null;
  /** Parte do desconto da comanda (090); só vem quando a coluna existe. */
  desconto_rateado?: number | string | null;
  cliente: { id: string; nome: string; telefone?: string } | null;
  profissional: { id: string; nome: string } | null;
  servico: (AgServicoRef & { duracao_minutos: number }) | null;
  agendamento_servicos: AgServico[];
};

type AgComServicos = { servico: AgServicoRef | null; agendamento_servicos?: Pick<AgServico, 'servico'>[] | null };

/** Cor/fundo/label de uma chave de categoria resolvida (built-in ou id de personalizada). */
export function infoCategoria(chave: string, customs: CategoriaCustom[]): { cor: string; bg: string; label: string } {
  const c = customs.find(x => x.id === chave);
  if (c) return { cor: c.cor, bg: bgDaCor(c.cor), label: c.nome };
  const r = resolverCategoriaServico(chave, null, []);
  return { cor: r.cor, bg: r.bg, label: r.label };
}

/** Chaves de categoria distintas dos serviços de um agendamento (agendamento_servicos, com fallback pro serviço legado único). Serviços sem categoria não entram. */
export function categoriasDoAg(ag: AgComServicos, customs: CategoriaCustom[]): string[] {
  const servs = ag.agendamento_servicos?.length ? ag.agendamento_servicos.map(s => s.servico) : [ag.servico];
  const chaves = servs
    .filter((s): s is AgServicoRef => !!s && (s.categoria != null || s.categoria_id != null))
    .map(s => resolverCategoriaServico(s.categoria, s.categoria_id, customs).chave);
  return Array.from(new Set(chaves));
}
/** Cor do atendimento na agenda: a da categoria do 1º serviço (sem categoria = "outros"). */
export function corDoAg(ag: AgComServicos, customs: CategoriaCustom[]): string {
  return pontoNoTema(infoCategoria(categoriasDoAg(ag, customs)[0] ?? 'outros', customs).cor);
}
/** Mistura a cor com transparência (funciona com hex, rgb ou var()). */
export function suave(cor: string, pct: number): string {
  return `color-mix(in srgb, ${cor} ${pct}%, transparent)`;
}

export type Bloqueio   = {
  id: string;
  profissional_id: string | null;
  titulo: string;
  data_inicio: string;
  data_fim: string;
  escopo: 'profissional' | 'geral';
  motivo: string | null;
  situacao: 'aprovado' | 'pendente';
  criado_por: string | null;
};


export const STATUS: Record<string, { label: string; bg: string; text: string; bdr: string }> = {
  agendado:   { label: 'Agendado',   bg: 'bg-bg2',          text: 'text-text-2',  bdr: 'rgba(76,66,96,0.30)'    },
  confirmado: { label: 'Confirmado', bg: 'bg-primary-soft', text: 'text-primary', bdr: 'rgba(44,23,80,0.25)'    },
  concluido:  { label: 'Concluído',  bg: 'bg-green-soft',   text: 'text-green',   bdr: 'rgba(21,122,91,0.35)'   },
  cancelado:  { label: 'Cancelado',  bg: 'bg-red-soft',     text: 'text-red',     bdr: 'rgba(201,82,127,0.35)'  },
  faltou:     { label: 'Faltou',     bg: 'bg-red-soft',     text: 'text-red',     bdr: 'rgba(201,82,127,0.35)'  },
};

/** Cor do texto de cada status no seletor. As opções vêm de `statusPermitidos` (regra única com o app). */
export const STATUS_COR: Record<StatusAg, string> = {
  agendado: 'text-text-2', confirmado: 'text-primary', concluido: 'text-green', cancelado: 'text-red', faltou: 'text-red',
};


/** Nomes de todos os serviços de um agendamento, unidos por " + " (fallback: serviço legado). */
export function nomesServicosDoAg(ag: { agendamento_servicos?: { ordem: number; servico?: { nome?: string | null } | null }[]; servico?: { nome?: string | null } | null }): string {
  const multi = ag.agendamento_servicos ?? [];
  if (multi.length > 0) {
    return [...multi].sort((a, b) => a.ordem - b.ordem).map(s => s.servico?.nome).filter(Boolean).join(' + ') || '—';
  }
  return ag.servico?.nome ?? '—';
}

/** O que a busca da Agenda compara: cliente, telefone, todos os serviços e a profissional. */
export function camposDaBusca(ag: {
  cliente?: { nome: string; telefone?: string | null } | null; profissional?: { nome: string } | null;
} & Parameters<typeof nomesServicosDoAg>[0]): (string | null | undefined)[] {
  return [ag.cliente?.nome, ag.cliente?.telefone, nomesServicosDoAg(ag), ag.profissional?.nome];
}

/** Serviços do atendimento em linhas (nome, duração e valor), com o serviço legado único como reserva. */
export function linhasDoAg(ag: Ag): { id: string; nome: string; minutos: number; valor: number }[] {
  if (ag.agendamento_servicos?.length) {
    return [...ag.agendamento_servicos].sort((a, b) => a.ordem - b.ordem)
      .map(s => ({ id: s.servico_id, nome: s.servico?.nome ?? 'Serviço', minutos: s.duracao_minutos, valor: Number(s.valor) }));
  }
  return ag.servico ? [{ id: ag.servico.id, nome: ag.servico.nome, minutos: duracaoDoAg(ag), valor: Number(ag.valor) }] : [];
}

/** Duração marcada, em minutos. */
export function duracaoDoAg(ag: Pick<Ag, 'data_hora_inicio' | 'data_hora_fim'>): number {
  return Math.max(0, Math.round((instanteMs(ag.data_hora_fim) - instanteMs(ag.data_hora_inicio)) / 60000));
}

export const primeiroNome = (nome: string | null | undefined) => (nome ?? '').trim().split(/\s+/)[0] ?? '';

/** "hoje", "amanhã", "ontem" ou "dia 24/12". */
export function quandoE(dia: string, hoje = hojeBRT()): string {
  const n = diasEntre(hoje, dia);
  return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n === -1 ? 'ontem' : `dia ${dia.slice(8)}/${dia.slice(5, 7)}`;
}

/** Texto que abre pronto no WhatsApp para lembrar a cliente. Quem envia é a pessoa, no próprio WhatsApp. */
export function mensagemLembrete(ag: Ag, hoje = hojeBRT()): string {
  const com = ag.profissional ? ` com ${primeiroNome(ag.profissional.nome)}` : '';
  return `Oi, ${primeiroNome(ag.cliente?.nome)}! Passando para lembrar do seu horário ${quandoE(chaveDiaBRT(ag.data_hora_inicio), hoje)} às ${horaBRT(ag.data_hora_inicio)}${com}: ${nomesServicosDoAg(ag)}. Posso confirmar?`;
}
