/** Tipos e textos comuns às abas de Pacotes. */
import { format, parseISO } from 'date-fns';
import type { PacoteVendido } from '@shared/pacotes-consultas';
import { textoSessoes as textoUso } from '@shared/pacotes-cartao';
import { saldoSessoes, statusPacoteCliente, totalSessoes, type StatusPacoteCliente } from '@shared/pacotes';

export type Servico = { id: string; nome: string; preco: number };

/** Pacote vendido com o status exibido e o saldo calculados pela regra única. */
export type Vendido = PacoteVendido & {
  statusExibido: StatusPacoteCliente;
  /** null = ilimitado; combo não usa. */
  total: number | null;
  usadas: number;
};

export const SELO_STATUS: Record<StatusPacoteCliente, string> = { ativo: 'verde', concluido: '', expirado: 'rosa', cancelado: '' };

export const fmtData = (d: string | null) => (d ? format(parseISO(d), 'dd/MM/yyyy') : 'Sem validade');

export function enriquecer(v: PacoteVendido, hoje: string): Vendido {
  const combo = !v.pacote.controla_sessoes;
  const saldo = saldoSessoes(v.pacote.servicos, v.usos, combo);
  return {
    ...v,
    statusExibido: statusPacoteCliente({ data_validade: v.data_validade, status: v.status, combo }, saldo, v.usos.length, hoje),
    total: combo ? null : totalSessoes(v.pacote.servicos),
    usadas: v.usos.length,
  };
}

export { precoAvulso, textoItens } from '@shared/pacotes-cartao';

/** Sessões do pacote vendido: "2 de 4 usadas", "3 usadas, sem limite" ou "Combo". */
export const textoSessoes = (v: Vendido): string => textoUso({ controlaSessoes: v.pacote.controla_sessoes, total: v.total, usadas: v.usadas });
