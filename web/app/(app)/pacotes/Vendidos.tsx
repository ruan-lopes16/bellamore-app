'use client';

/** Pacotes das clientes: uma linha por venda, com as sessões usadas. A linha abre a gaveta com as ações. */
import { ChevronRight } from 'lucide-react';
import { Sessoes } from '@/components/Campos';
import { Retrato } from '@/components/Retrato';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { ROTULO_STATUS_PACOTE, estaACobrar } from '@shared/pacotes';
import { MSG_VENDIDO_A_COBRAR } from '@shared/pacotes-venda';
import { SELO_STATUS, fmtData, textoSessoes, type Vendido } from './tipos';

export function SelosVendido({ v }: { v: Vendido }) {
  return (
    <span className="pac-selos">
      {estaACobrar(v) && <span className="pc-selo ambar" title={MSG_VENDIDO_A_COBRAR}>A cobrar</span>}
      <span className={`pc-selo ${SELO_STATUS[v.statusExibido]}`}>{ROTULO_STATUS_PACOTE[v.statusExibido]}</span>
    </span>
  );
}

export function Vendidos({ vendidos, onAbrir }: { vendidos: Vendido[]; onAbrir: (v: Vendido) => void }) {
  return (
    <section className="pc-painel">
      <ul className="pac-vendidos">
        {vendidos.map(v => (
          <li key={v.id} className={v.statusExibido === 'ativo' ? undefined : 'parado'}>
            <Retrato nome={v.cliente.nome} tam={40}/>
            <span className="pac-quem">
              <button type="button" data-item onClick={() => onAbrir(v)}>{v.cliente.nome}</button>
              <small>{v.pacote.nome}{v.observacao && <i> “{v.observacao}”</i>}</small>
            </span>
            <span className="pac-uso">
              {v.pacote.controla_sessoes && <Sessoes total={v.total} usadas={v.usadas}/>}
              <small>{textoSessoes(v)}</small>
            </span>
            <span className="pac-ate">{v.data_validade ? `até ${fmtData(v.data_validade)}` : 'Sem validade'}</span>
            <b className="pac-valor">{v.valor_pago != null ? fmtBRL(v.valor_pago) : '—'}</b>
            <SelosVendido v={v}/>
            <ChevronRight size={17} aria-hidden/>
          </li>
        ))}
      </ul>
    </section>
  );
}
