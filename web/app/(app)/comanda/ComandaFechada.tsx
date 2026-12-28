'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CalendarPlus, Pencil } from 'lucide-react';
import { formatarMoeda } from '@shared/moeda';
import { IconeWhats } from '@/components/IconeWhats';
import { Secret } from '@/components/privacy';
import { Sk } from '@/components/Skeleton';

/**
 * Comanda já fechada, só para leitura: o recibo fica ao lado e daqui saem as ações do depois
 * (enviar, agendar o retorno, corrigir). A edição só começa em "Corrigir comanda".
 */
export function ComandaFechada({ lendo, falhou, taxa, recebe, retorno, historico, avaliacao, aoEnviar, aoCorrigir, aoRepetir }: {
  lendo: boolean;
  /** A leitura falhou: não há o que enviar nem corrigir, só tentar de novo. */
  falhou: boolean;
  /** Descontado pela maquininha e o que cai para o salão (só com cartão com taxa). */
  taxa: number; recebe: number;
  retorno?: string;
  historico?: ReactNode;
  avaliacao?: ReactNode;
  aoEnviar?: () => void;
  aoCorrigir: () => void;
  aoRepetir: () => void;
}) {
  if (falhou) return <div className="cmd-corpo"><button type="button" className="cmd-botao" onClick={aoRepetir}>Tentar de novo</button></div>;
  return (
    <div className="cmd-corpo">
      <div className="cmd-acoes">
        {lendo ? [1, 2, 3].map(i => <Sk key={i} className="h-[42px] w-36 rounded-[11px]" />) : (
          <>
            {aoEnviar && <button type="button" className="cmd-botao" onClick={aoEnviar}><IconeWhats />Enviar recibo</button>}
            {retorno && <Link className="cmd-botao" href={retorno}><CalendarPlus size={17} />Agendar retorno</Link>}
            <button type="button" className="cmd-botao" onClick={aoCorrigir}><Pencil size={16} />Corrigir comanda</button>
          </>
        )}
      </div>
      {!lendo && taxa > 0 && (
        <dl className="cmd-taxa">
          <div><dt>Taxa da maquininha</dt><dd>− <Secret>{formatarMoeda(taxa)}</Secret></dd></div>
          <div><dt>O salão recebe</dt><dd><Secret>{formatarMoeda(recebe)}</Secret></dd></div>
        </dl>
      )}
      {!lendo && avaliacao}
      {!lendo && historico}
    </div>
  );
}
