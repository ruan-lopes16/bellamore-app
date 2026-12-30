'use client';

/** Peças comuns às abas de Relatórios: faixa de números, ranking com barra, estrelas e erro da aba. */
import type { CSSProperties, ReactNode } from 'react';
import { AlertCircle, Star } from 'lucide-react';
import { Secret } from '@/components/privacy';
import { NumerosRelatorioSkeleton } from './RelatoriosSkeleton';

export type Numero = {
  rotulo: string;
  valor: ReactNode;
  apoio?: ReactNode;
  /** Variação em % contra o período anterior; com ela, `apoio` diz contra o quê. */
  delta?: number | null;
  tom?: 'rosa' | 'ambar' | 'verde';
};

/** '+12%' ou '−8%'. */
export function Delta({ valor }: { valor: number }) {
  return <span className={valor >= 0 ? 'fin-mais' : 'fin-menos'}>{valor >= 0 ? '+' : '−'}{Math.abs(valor)}%</span>;
}

export function Numeros({ itens, carregando = false, className = '' }: { itens: Numero[]; carregando?: boolean; className?: string }) {
  if (carregando) return <NumerosRelatorioSkeleton n={itens.length}/>;
  return (
    <dl className={`pc-numeros rel-numeros ${className}`} data-n={itens.length} style={{ '--n': itens.length } as CSSProperties}>
      {itens.map(i => (
        <div key={i.rotulo} className={i.tom}>
          <dt>{i.rotulo}</dt>
          <dd>
            <b><Secret>{i.valor}</Secret></b>
            {(i.delta != null || i.apoio) && <small><Secret>{i.delta != null && <Delta valor={i.delta}/>}{i.delta != null && i.apoio ? ' ' : ''}{i.apoio}</Secret></small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type ItemRank = {
  chave: string;
  nome: ReactNode;
  /** Ao lado do nome, em cinza. */
  apoio?: ReactNode;
  valor: ReactNode;
  /** 0 a 100, relativo ao maior da lista. */
  parte: number;
  /** Cor da barra, quando ela identifica algo (categoria). */
  cor?: string;
  desenho?: ReactNode;
};

/** Do maior para o menor, com a barra proporcional. O número está sempre escrito: a barra é decorativa. */
export function Ranking({ itens, numerado = false, className = '' }: { itens: ItemRank[]; numerado?: boolean; className?: string }) {
  return (
    <ol className={`rel-ranking ${className}`}>
      {itens.map((i, n) => (
        <li key={i.chave} data-desenho={i.desenho ? '' : undefined} style={{ animationDelay: `${Math.min(n, 10) * 30}ms` }}>
          {i.desenho}
          <span className="rel-rank-nome">{numerado && <i>{n + 1}</i>}<span>{i.nome}</span>{i.apoio && <small><Secret>{i.apoio}</Secret></small>}</span>
          <b><Secret>{i.valor}</Secret></b>
          <span className="rel-trilho" aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, i.parte))}%`, background: i.cor }}/></span>
        </li>
      ))}
    </ol>
  );
}

export function Estrelas({ nota, tam = 15 }: { nota: number; tam?: number }) {
  return (
    <span className="rel-estrelas" role="img" aria-label={`${nota} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map(s => <Star key={s} size={tam} strokeWidth={1.6} data-cheia={s <= nota || undefined}/>)}
    </span>
  );
}

/** 4.5 vira '4,5'. */
export const nota1 = (n: number) => n.toFixed(1).replace('.', ',');

/** Falha de uma parte da tela: diz o quê e deixa tentar de novo, sem mostrar zero no lugar. */
export function ErroDaAba({ oQue, erro, repetir }: { oQue: string; erro: string; repetir: () => void }) {
  return (
    <div role="alert" className="cmd-aviso erro">
      <AlertCircle size={18}/>
      <span>Não foi possível carregar {oQue}: {erro}</span>
      <button type="button" className="cmd-botao pequeno" onClick={repetir}>Tentar de novo</button>
    </div>
  );
}
