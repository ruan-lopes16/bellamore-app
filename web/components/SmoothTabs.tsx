'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { movimentoReduzido } from '@/lib/aparelho';

export type SmoothTabItem = {
  key: string;
  label: React.ReactNode;
  icon?: React.ComponentType<{ size?: number }>;
  /** Cor do indicador quando esta aba está ativa (default: var(--color-primary) / var(--color-accent)) */
  activeColor?: string;
};

/**
 * SmoothTabs — barra de abas com indicador que desliza suavemente até a
 * aba ativa (em vez de só trocar cor/borda instantaneamente).
 *
 * variant 'pill'      — indicador preenchido atrás do texto (filtros)
 * variant 'underline' — indicador fino embaixo do texto (abas principais)
 */
export function SmoothTabs({
  tabs, active, onChange, variant = 'pill', className = '', fundo = 'branco',
  'aria-label': nome,
}: {
  tabs: SmoothTabItem[];
  active: string;
  onChange: (key: string) => void;
  'aria-label'?: string;
  variant?: 'pill' | 'underline';
  /** Pílula: 'branco' (filtros, padrão) ou 'neutro' (seletor de visão como o Semana/Mês da Comanda, visual antigo). */
  fundo?: 'branco' | 'neutro';
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    const btn = btnRefs.current[active];
    const container = containerRef.current;
    if (btn && container) {
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      setIndicator({ left: bRect.left - cRect.left, width: bRect.width });
    }
  }, [active, tabs]);

  // No celular a aba ativa pode estar cortada na borda: rola só a barra, com folga para ver que há mais.
  useEffect(() => {
    const btn = btnRefs.current[active];
    const rolo = containerRef.current?.parentElement;
    if (!btn || !rolo || rolo.scrollWidth <= rolo.clientWidth) return;
    const b = btn.getBoundingClientRect();
    const r = rolo.getBoundingClientRect();
    const left = b.right + 40 > r.right ? b.right + 40 - r.right : Math.min(0, b.left - 40 - r.left);
    if (left) rolo.scrollBy({ left, behavior: movimentoReduzido() ? 'auto' : 'smooth' });
  }, [active, tabs.length]);

  const isPill = variant === 'pill';
  const activeItem = tabs.find(t => t.key === active);
  const foco = activeItem ?? tabs[0];
  const indicatorColor = activeItem?.activeColor ?? (isPill ? 'var(--color-primary)' : 'var(--color-accent)');

  /** Um único ponto de Tab. As setas ativam a aba e acompanham a rolagem horizontal. */
  function navegar(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const n = tabs.length;
    let destino: number;
    switch (e.key) {
      case 'ArrowLeft': destino = (indice + n - 1) % n; break;
      case 'ArrowRight': destino = (indice + 1) % n; break;
      case 'Home': destino = 0; break;
      case 'End': destino = n - 1; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    const chave = tabs[destino].key;
    const aba = btnRefs.current[chave];
    aba?.focus({ preventScroll: true });
    aba?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (chave !== active) onChange(chave);
  }

  return (
    <div className={`overflow-x-auto no-scrollbar w-full ${className}`} style={{ touchAction: 'pan-x', overscrollBehaviorX: 'contain' }}>
      <div ref={containerRef}
        role="tablist"
        aria-label={nome}
        className={`relative flex gap-1 whitespace-nowrap w-fit ${isPill ? `p-1 rounded-full border border-border ${fundo === 'neutro' ? 'bg-bg' : 'bg-surface'}` : 'border-b border-border'}`}>
        {indicator && (
          <div
            className={isPill ? 'absolute rounded-full shadow-sm' : 'absolute rounded-full'}
            style={{
              left: indicator.left,
              width: indicator.width,
              top: isPill ? 4 : undefined,
              bottom: isPill ? 4 : -1,
              height: isPill ? undefined : 2,
              background: indicatorColor,
              transition: 'left 300ms cubic-bezier(.2,.9,.3,1), width 300ms cubic-bezier(.2,.9,.3,1), background-color 200ms',
            }}
          />
        )}
        {tabs.map((t, i) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active === t.key}
            tabIndex={foco === t ? 0 : -1}
            onKeyDown={e => navegar(e, i)}
            ref={el => { btnRefs.current[t.key] = el; }}
            onClick={() => onChange(t.key)}
            style={active === t.key && !isPill ? { color: t.activeColor ?? 'var(--color-accent)' } : undefined}
            className={
              isPill
                ? `relative z-10 flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors duration-200 ${active === t.key ? 'text-on-solid' : `${fundo === 'neutro' ? 'text-text-3' : 'text-text-2'} hover:text-text`}`
                :`relative z-10 flex-shrink-0 flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold transition-colors duration-200 ${active === t.key ? '' : 'text-text-3 hover:text-text'}`
            }
          >
            {t.icon && <t.icon size={14} />}
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
