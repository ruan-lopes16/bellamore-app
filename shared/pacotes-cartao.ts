/** Textos e contas dos cartões de pacote, iguais no web e no app. */
import type { PacoteCatalogo, PacoteVendido, ServicoDoPacote } from './pacotes-consultas';

/** "4× Drenagem linfática", "1× Design e 1× Buço", "Uso livre de Esmaltação". */
export function textoItens(servicos: Pick<ServicoDoPacote, 'nome' | 'quantidade'>[]): string {
  const partes = servicos.map(s => (s.quantidade == null ? `Uso livre de ${s.nome}` : `${s.quantidade}× ${s.nome}`));
  if (partes.length === 0) return 'Nenhum serviço vinculado';
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

/** Sessões do pacote vendido: "2 de 4 usadas", "3 usadas, sem limite" ou "Combo". `total` nulo = sem limite. */
export function textoSessoes(v: { controlaSessoes: boolean; total: number | null; usadas: number }): string {
  if (!v.controlaSessoes) return 'Combo';
  return v.total === null ? `${v.usadas} ${v.usadas === 1 ? 'usada' : 'usadas'}, sem limite` : `${v.usadas} de ${v.total} usadas`;
}

/** Quanto os mesmos serviços custam avulsos; null quando não dá para saber (uso livre ou serviço fora da lista). */
export function precoAvulso(p: { servicos: Pick<PacoteCatalogo['servicos'][number], 'servico_id' | 'quantidade'>[] }, servicos: { id: string; preco: number }[]): number | null {
  if (p.servicos.length === 0) return null;
  let centavos = 0;
  for (const item of p.servicos) {
    const s = servicos.find(x => x.id === item.servico_id);
    if (!s || item.quantidade == null) return null;
    centavos += Math.round(s.preco * 100) * item.quantidade;
  }
  return centavos / 100;
}

/** Vendas de um mês ('AAAA-MM'): a venda conta no mês do início do pacote. */
export function vendasDoMes(vendidos: Pick<PacoteVendido, 'data_inicio' | 'valor_pago'>[], mes: string): { quantidade: number; valor: number } {
  const doMes = vendidos.filter(v => (v.data_inicio ?? '').slice(0, 7) === mes);
  return { quantidade: doMes.length, valor: doMes.reduce((s, v) => s + Math.round(Number(v.valor_pago ?? 0) * 100), 0) / 100 };
}

/** Pacotes em andamento com validade entre hoje e o limite (datas 'AAAA-MM-DD', inclusive). */
export function vencemAte(vendidos: { statusExibido: string; data_validade: string | null }[], hoje: string, limite: string): number {
  return vendidos.filter(v => v.statusExibido === 'ativo' && !!v.data_validade && v.data_validade >= hoje && v.data_validade <= limite).length;
}
