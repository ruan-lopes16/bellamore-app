'use client';

import type { RefObject } from 'react';
import { Search } from 'lucide-react';

/**
 * Busca das telas de lista: "/" traz o foco (a tela liga o atalho), Esc limpa e a seta para baixo
 * entra na lista (`percorrerItens` no contêiner).
 */
export function CampoBusca({ valor, onChange, rotulo, dica, campoRef, aoEnter, className = 'sm:max-w-md' }: {
  valor: string;
  onChange: (v: string) => void;
  rotulo: string;
  dica: string;
  campoRef?: RefObject<HTMLInputElement | null>;
  /** Enter no campo: abre o primeiro resultado, por exemplo. */
  aoEnter?: () => void;
  className?: string;
}) {
  return (
    <div className={`ag-busca pc-busca relative ${className}`}>
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
      <input ref={campoRef} data-busca type="search" value={valor} onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape' && valor) { e.preventDefault(); onChange(''); }
          else if (e.key === 'Enter' && aoEnter && !e.nativeEvent.isComposing) { e.preventDefault(); aoEnter(); }
        }}
        placeholder={dica} aria-label={rotulo}
        className="w-full pl-9 pr-3 border border-border bg-surface text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
      <kbd aria-hidden>/</kbd>
    </div>
  );
}
