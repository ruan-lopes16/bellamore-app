'use client';

import type { ReactNode } from 'react';
import { formatarMoeda } from '@shared/moeda';
import { Secret } from '@/components/privacy';

const dinheiro = (v: number) => <Secret>{formatarMoeda(v)}</Secret>;

export type LinhaRecibo = { id: string; nome: ReactNode; valor: number; texto?: string; saindo?: boolean; entrando?: boolean };

function Linha({ nome, children, tom }: { nome: ReactNode; children: ReactNode; tom?: 'menos' | 'falta' | 'ok' }) {
  return <li className={tom}><span>{nome}</span><i aria-hidden /><b>{children}</b></li>;
}

/**
 * Recibo ao lado da comanda: mostra a conta enquanto ela é montada e fica igual depois de fechada.
 * Só desenha os números que recebe; as regras de total, troco e taxa continuam em `shared`.
 */
export function Recibo({
  quando, cliente, itens, subtotal, desconto, rotuloDesconto, reserva, total,
  acrescimo = 0, clientePaga, pagamentos, falta = 0, troco = 0, trocoGuardado = false,
}: {
  quando: string; cliente: string; itens: LinhaRecibo[];
  subtotal: number; desconto: number; rotuloDesconto?: string; reserva: number; total: number;
  /** 109: taxa repassada à cliente (não entra no total da comanda). */
  acrescimo?: number; clientePaga?: number;
  pagamentos: { id: string; nome: string; valor: number }[];
  falta?: number; troco?: number; trocoGuardado?: boolean;
}) {
  return (
    <div className="cmd-recibo">
      <p className="cmd-recibo-topo"><b>Recibo</b><span>{quando}</span></p>
      <p className="cmd-recibo-cliente">{cliente}</p>
      <ul>
        {itens.map(i => (
          <li key={i.id} className={`bm-linha${i.entrando ? ' bm-linha-entra' : ''}${i.saindo ? ' bm-linha-sai' : ''}`}>
            <div className="cmd-recibo-item"><span>{i.nome}</span><i aria-hidden /><b>{i.texto ?? dinheiro(i.valor)}</b></div>
          </li>
        ))}
        {(desconto > 0 || reserva > 0) && <Linha nome="Subtotal">{dinheiro(subtotal)}</Linha>}
        {desconto > 0 && <Linha nome={`Desconto${rotuloDesconto ? ` ${rotuloDesconto}` : ''}`} tom="menos">− {dinheiro(desconto)}</Linha>}
        {reserva > 0 && <Linha nome="Taxa de reserva paga" tom="menos">− {dinheiro(reserva)}</Linha>}
      </ul>
      <p className="cmd-recibo-total"><span>Total</span><b>{dinheiro(total)}</b></p>
      {(pagamentos.length > 0 || acrescimo > 0) && (
        <ul className="cmd-recibo-pagos">
          {pagamentos.map(p => <Linha key={p.id} nome={p.nome}>{dinheiro(p.valor)}</Linha>)}
          {acrescimo > 0 && <Linha nome="Taxa repassada">+ {dinheiro(acrescimo)}</Linha>}
          {acrescimo > 0 && clientePaga !== undefined && <Linha nome="Cliente paga">{dinheiro(clientePaga)}</Linha>}
          {falta > 0.01 && <Linha nome="Falta" tom="falta">{dinheiro(falta)}</Linha>}
          {troco > 0.01 && <Linha nome={trocoGuardado ? 'Guardado como saldo' : 'Troco'}>{dinheiro(troco)}</Linha>}
        </ul>
      )}
    </div>
  );
}
