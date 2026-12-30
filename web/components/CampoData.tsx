'use client';

import { EntradaData } from '@/components/EntradaData';
import { useState } from 'react';

/** Data digitada: o ano passa por '0002' antes de '2026', então só vale depois de completo. */
export function CampoData({ rotulo, valor, min, max, onChange }: {
  rotulo: string; valor: string; min?: string; max?: string; onChange: (v: string) => void;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);
  return (
    <EntradaData className="pc-entrada" aria-label={rotulo} value={rascunho ?? valor} min={min} max={max} onBlur={() => setRascunho(null)}
      onChange={e => {
        const v = e.target.value;
        const completa = v >= '2000-01-01';
        setRascunho(completa ? null : v);
        if (completa) onChange(v);
      }}/>
  );
}
