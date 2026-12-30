'use client';

import { useSyncExternalStore } from 'react';

/** Celular e tablet: a mesma largura em que o menu passa para baixo. */
const ESTREITA = '(max-width: 1023px)';

function assinar(avisar: () => void) {
  const consulta = window.matchMedia(ESTREITA);
  consulta.addEventListener('change', avisar);
  return () => consulta.removeEventListener('change', avisar);
}

export function useTelaEstreita(): boolean {
  return useSyncExternalStore(assinar, () => window.matchMedia(ESTREITA).matches, () => false);
}
