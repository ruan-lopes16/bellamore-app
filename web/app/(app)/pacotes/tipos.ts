/** Tipos e textos comuns às abas de Pacotes. */
import { format, parseISO } from 'date-fns';
import type { PacoteCatalogo, PacoteVendido, ServicoDoPacote } from '@shared/pacotes-consultas';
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

/** "4× Drenagem linfática", "1× Design e 1× Buço", "Uso livre de Esmaltação". */
export function textoItens(servicos: ServicoDoPacote[]): string {
  const partes = servicos.map(s => (s.quantidade == null ? `Uso livre de ${s.nome}` : `${s.quantidade}× ${s.nome}`));
  if (partes.length === 0) return 'Nenhum serviço vinculado';
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

/** Sessões do pacote vendido: "2 de 4 usadas", "3 usadas, sem limite" ou "Combo". */
export function textoSessoes(v: Vendido): string {
  if (!v.pacote.controla_sessoes) return 'Combo';
  return v.total === null ? `${v.usadas} ${v.usadas === 1 ? 'usada' : 'usadas'}, sem limite` : `${v.usadas} de ${v.total} usadas`;
}

/** Quanto os mesmos serviços custam avulsos; null quando não dá para saber (uso livre ou serviço fora da lista). */
export function precoAvulso(p: Pick<PacoteCatalogo, 'servicos'>, servicos: Servico[]): number | null {
  if (p.servicos.length === 0) return null;
  let centavos = 0;
  for (const item of p.servicos) {
    const s = servicos.find(x => x.id === item.servico_id);
    if (!s || item.quantidade == null) return null;
    centavos += Math.round(s.preco * 100) * item.quantidade;
  }
  return centavos / 100;
}
