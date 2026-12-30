'use client';

/**
 * Barra de busca padrão das telas (mesmo visual do campo de Clientes): lupa à esquerda,
 * botão de limpar quando há texto. A regra de comparação (sem acento/maiúscula) fica em
 * `@shared/busca` — este componente só desenha o campo.
 */
import type { RefObject } from 'react';
import { Search, X } from 'lucide-react';

export function BarraBusca({ valor, onChange, placeholder, className = '', ariaLabel, campoRef, atalho }: {
  valor: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
  ariaLabel?: string;
  /** Para a tela levar o foco até o campo. */
  campoRef?: RefObject<HTMLInputElement | null>;
  /** Tecla que traz o foco para cá, mostrada no campo vazio. */
  atalho?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-4 pointer-events-none"/>
      <input
        ref={campoRef}
        value={valor}
        onChange={e => onChange(e.target.value)}
        aria-label={ariaLabel ?? placeholder}
        placeholder={placeholder}
        aria-keyshortcuts={atalho}
        className="w-full h-11 pl-10 pr-10 rounded-2xl border border-border bg-surface text-sm text-text placeholder:text-text-4 focus:outline-none focus:border-accent transition"
      />
      {atalho && !valor && <kbd aria-hidden>{atalho}</kbd>}
      {valor && (
        <button type="button" onClick={() => onChange('')} aria-label="Limpar busca"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:bg-bg transition">
          <X size={14}/>
        </button>
      )}
    </div>
  );
}
