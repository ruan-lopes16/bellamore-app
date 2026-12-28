'use client';

/**
 * Seletor de mês único (padrão do dono, 2026-12): pílula branca com setas de 34px e o mês
 * no meio. O mesmo componente vale para Dashboard, Financeiro, Comissões, Relatórios, Estoque,
 * Pacotes, Equipe e o Início da profissional — nas três visões (dono, gestora, profissional).
 *
 * `onSeguinte = null` desliga a seta da direita (ex.: limite de meses futuros).
 */
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function SeletorMes({
  rotulo, onAnterior, onSeguinte, anteriorDesligado = false, ocupado = false, className = '',
  setas = ['Mês anterior', 'Próximo mês'],
}: {
  /** Texto do meio, ex.: "Dezembro 2026". */
  rotulo: ReactNode;
  onAnterior: () => void;
  onSeguinte: (() => void) | null;
  anteriorDesligado?: boolean;
  /** Troca em curso: o rótulo já mostra o mês pedido, o resto da tela ainda é o anterior. */
  ocupado?: boolean;
  /** Nome das setas quando o período não é um mês. */
  setas?: [string, string];
  className?: string;
}) {
  const seta = 'flex items-center justify-center rounded-full transition-colors hover:bg-[var(--color-bg)] active:scale-90 disabled:opacity-30 disabled:pointer-events-none';
  return (
    <div className={`inline-flex items-center flex-shrink-0 ${className}`}
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 999, padding: 3 }}>
      <button type="button" onClick={onAnterior} disabled={anteriorDesligado} aria-label={setas[0]} className={seta}
        style={{ width: 34, height: 34, color: 'var(--color-ink2)' }}>
        <ChevronLeft size={18} strokeWidth={2.4} />
      </button>
      <span aria-live="polite" aria-busy={ocupado}
        style={{ fontFamily: 'var(--font-sans)', fontSize: 13.5, fontWeight: 700, color: 'var(--color-ink)', minWidth: 124, textAlign: 'center', textTransform: 'capitalize', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', opacity: ocupado ? 0.7 : 1 }}>
        {rotulo}
      </span>
      <button type="button" onClick={() => onSeguinte?.()} disabled={!onSeguinte} aria-label={setas[1]} className={seta}
        style={{ width: 34, height: 34, color: 'var(--color-ink2)' }}>
        <ChevronRight size={18} strokeWidth={2.4} />
      </button>
    </div>
  );
}
