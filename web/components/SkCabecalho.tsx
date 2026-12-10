'use client';
/**
 * Cabeçalho dos skeletons (redesign Fichário, 2026-12): usa o MESMO `CabecalhoTela` das telas, com o
 * título real, a faixa roxa no celular e as abas no pé — assim nada "pula" quando a tela carrega.
 * Só os pedaços que dependem de dados (apoio, linha do período, botões) viram blocos cinza.
 */
import type { ReactNode } from 'react';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Sk } from '@/components/Skeleton';

export function SkCabecalho({
  titulo, rotulo, apoio = false, acoes = 0, linha2, abas, className,
}: {
  titulo: string;
  rotulo?: string;
  /** Linha de apoio abaixo do título (texto que depende de dados). */
  apoio?: boolean;
  /** Quantidade de botões redondos ao lado do olho (ex.: Exportar). */
  acoes?: number;
  /** Linha 2 do cabeçalho (seletor de período, busca, "+ Criar"…), já em blocos cinza. */
  linha2?: ReactNode;
  /** Abas da tela, com a primeira ativa. */
  abas?: string[];
  className?: string;
}) {
  return (
    <CabecalhoTela
      titulo={titulo}
      rotulo={rotulo}
      className={className}
      // span (não div): a linha de apoio do cabeçalho é um <p>.
      apoio={apoio ? <span className="sk inline-block h-3.5 w-48 align-middle" /> : undefined}
      acoesTopo={acoes > 0 ? <>{Array.from({ length: acoes }, (_, i) => <Sk key={i} className="h-9 w-9 rounded-lg" />)}</> : undefined}
      abas={abas ? (
        <SmoothTabs variant="underline" tabs={abas.map(a => ({ key: a, label: a }))} active={abas[0]} onChange={() => {}} />
      ) : undefined}>
      {linha2}
    </CabecalhoTela>
  );
}

/** Painel de lista do Fichário: borda fina, cantos de 10px, linhas separadas por traço. */
export function SkPainelLista({ linhas = 6, colunas = 2, cabecalho = true }: { linhas?: number; colunas?: number; cabecalho?: boolean }) {
  return (
    <div className="rounded-[10px] border border-border bg-surface overflow-hidden">
      {cabecalho && (
        <div className="hidden sm:flex items-center gap-4 px-4 h-9 border-b border-border">
          <Sk className="h-2.5 w-24" />
          <div className="flex-1" />
          {Array.from({ length: colunas - 1 }, (_, i) => <Sk key={i} className="h-2.5 w-16" />)}
        </div>
      )}
      <div className="divide-y divide-[var(--color-border-soft)]">
        {Array.from({ length: linhas }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Sk className="w-8 h-8 rounded-full flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <Sk className="h-3.5 mb-1.5" style={{ width: `${45 + ((i * 17) % 30)}%` }} />
              <Sk className="h-3 w-1/4" />
            </div>
            {Array.from({ length: colunas - 1 }, (_, j) => <Sk key={j} className="hidden sm:block h-3.5 w-16" />)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Faixa de números (KPIs) do Fichário: um painel dividido em colunas. */
export function SkFaixaNumeros({ n = 3 }: { n?: number }) {
  return (
    <div className="rounded-[10px] border border-border bg-surface grid divide-x divide-[var(--color-border-soft)] mb-4"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="px-4 py-3">
          <Sk className="h-3 w-20 mb-2" />
          <Sk className="h-6 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Linha de filtros: busca + chips. */
export function SkFiltros({ chips = 4, busca = true }: { chips?: number; busca?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      {busca && <Sk className="h-10 w-full sm:w-80 rounded-lg" />}
      {Array.from({ length: chips }, (_, i) => <Sk key={i} className="h-8 rounded-full" style={{ width: 64 + (i % 3) * 14 }} />)}
    </div>
  );
}
