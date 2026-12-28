'use client';

import Link from 'next/link';
import { UserRound } from 'lucide-react';
import { formatarMoeda } from '@shared/moeda';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { Gaveta } from '@/components/Gaveta';
import { IconeWhats } from '@/components/IconeWhats';
import { Secret } from '@/components/privacy';
import { useScrollLock } from '@/lib/useScrollLock';
import { Recibo } from '../comanda/Recibo';

/** Venda gravada, como o Histórico a carrega. */
export type VendaHistorico = {
  id: string;
  created_at: string;
  /** Diz de onde a venda veio quando não foi o balcão: "Via comanda", "Pacote". */
  observacao?: string | null;
  cliente: { id?: string; nome: string; telefone?: string | null } | null;
  valor_total: number;
  desconto: number;
  valor_final: number;
  itens: { produto: { nome: string } | null; quantidade: number; preco_unitario: number }[];
  pagamentos_venda: { metodo: string; valor: number; bandeira: string | null; parcelas: number | null }[];
};

export const veioDaComanda = (v: VendaHistorico) => /comanda/i.test(v.observacao ?? '');

/** "2× Gel de sobrancelhas, Espuma de limpeza". Venda sem produtos é a de um pacote. */
export function nomeDaVenda(v: VendaHistorico): string {
  if (v.itens.length === 0) return /pacote/i.test(v.observacao ?? '') ? 'Pacote' : 'Venda sem itens';
  return v.itens.map(i => `${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${i.produto?.nome ?? 'Produto excluído'}`).join(', ');
}

/** Recibo de uma venda do histórico, com o reenvio por WhatsApp. Só leitura. */
export function DetalheVenda({ venda, rotuloPagamento, aoEnviar, aoFechar }: {
  venda: VendaHistorico;
  rotuloPagamento: (p: VendaHistorico['pagamentos_venda'][number]) => string;
  aoEnviar: (v: VendaHistorico) => void;
  aoFechar: () => void;
}) {
  useScrollLock();
  const { cliente } = venda;
  return (
    <Gaveta titulo="Venda" aoFechar={aoFechar}>
      <div className="gaveta-corpo">
        <div className="vd-recibo">
          <Recibo
            quando={rotuloDataHoraBRT(venda.created_at)}
            cliente={cliente?.nome ?? 'Venda avulsa'}
            itens={venda.itens.length ? venda.itens.map((i, k) => ({
              id: String(k), nome: `${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${i.produto?.nome ?? 'Produto excluído'}`, valor: i.preco_unitario * i.quantidade,
            })) : [{ id: 'venda', nome: nomeDaVenda(venda), valor: Number(venda.valor_total) }]}
            subtotal={Number(venda.valor_total)} desconto={Number(venda.desconto)} reserva={0} total={Number(venda.valor_final)}
            pagamentos={venda.pagamentos_venda.map((p, k) => ({ id: String(k), nome: rotuloPagamento(p), valor: Number(p.valor) }))}
          />
        </div>
        {venda.pagamentos_venda.length === 0 && veioDaComanda(venda) && (
          <p className="pc-nota">Cobrada junto com o atendimento, na comanda. O pagamento aparece lá.</p>
        )}
        {venda.desconto > 0 && <p className="sr-only">Sem o desconto: <Secret>{formatarMoeda(Number(venda.valor_total))}</Secret></p>}
      </div>
      {cliente && (
        <div className="gaveta-pe">
          {cliente.id && <Link href={`/clientes/${cliente.id}`} className="cmd-botao"><UserRound size={17}/>Abrir ficha</Link>}
          {cliente.telefone && <button type="button" className="cmd-botao cheio" onClick={() => aoEnviar(venda)}><IconeWhats tam={18}/>Enviar recibo</button>}
        </div>
      )}
    </Gaveta>
  );
}
