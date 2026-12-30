'use client';

/** "De onde veio e para onde foi": cada linha com a barra partindo de onde a anterior parou. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { formatarMoeda } from '@shared/moeda';
import { posicoesCascata, type Destino, type LinhaCascata } from './demonstrativo';

/** Para onde a linha leva: um endereço ou uma ação da própria tela. Sem destino, é só leitura. */
export type Destinos = Partial<Record<Destino, string | (() => void)>>;

export function Cascata({ linhas, destinos = {} }: { linhas: LinhaCascata[]; destinos?: Destinos }) {
  const barras = posicoesCascata(linhas);
  const bruto = linhas.find(l => l.papel === 'total')?.valor ?? 0;
  return (
    <ul className="fin-cascata">
      {linhas.map((l, i) => {
        const valor = l.papel === 'saida' ? -l.valor : l.valor;
        const parte = bruto > 0 ? Math.round((l.valor / bruto) * 100) : null;
        const conteudo: ReactNode = <>
          <span className="fin-cas-nome">{l.rotulo}{l.apoio && <small>{l.apoio}</small>}</span>
          <span className="fin-cas-trilho" aria-hidden>
            <i style={{ left: `${barras[i].inicio}%`, width: `${barras[i].largura}%`, animationDelay: `${60 + i * 34}ms` }}/>
          </span>
          <b><Secret>{valor < 0 ? `− ${formatarMoeda(-valor)}` : formatarMoeda(valor)}</Secret></b>
          <small className="fin-cas-parte">{parte === null || l.papel === 'total' ? '' : <Secret>{parte}%</Secret>}</small>
        </>;
        const destino = l.destino && destinos[l.destino];
        const classe = `fin-cas ${l.papel}${valor < 0 && l.papel !== 'saida' ? ' negativo' : ''}`;
        return (
          <li key={l.chave}>
            {typeof destino === 'string' ? <Link className={classe} href={destino} data-item>{conteudo}<ChevronRight size={16} aria-hidden/></Link>
              : destino ? <button type="button" className={classe} onClick={destino} data-item>{conteudo}<ChevronRight size={16} aria-hidden/></button>
              : <div className={classe}>{conteudo}</div>}
          </li>
        );
      })}
    </ul>
  );
}
