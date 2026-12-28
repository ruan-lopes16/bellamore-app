'use client';

import { useEffect, useEffectEvent } from 'react';
import { atalhosLigados } from '@/lib/aparelho';
import { camadaAberta } from '@/lib/atalhosTeclado';

const CAMPO = 'input, textarea, select, [contenteditable=true], [role=combobox]';

/**
 * Atalhos de uma tecla só da tela (ex.: { '/': buscar, n: agendar }). Valem fora dos campos, sem
 * Ctrl, Alt ou ⌘, e cedem a qualquer janela, menu ou lista aberta. Letras em minúsculas. A pessoa
 * pode desligá-los em Configurações > Aparência.
 */
export function useAtalhos(teclas: Record<string, (() => void) | undefined | false>) {
  const agir = useEffectEvent((e: KeyboardEvent) => {
    const acao = teclas[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!acao) return;
    e.preventDefault();
    acao();
  });

  useEffect(() => {
    function teclar(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest(CAMPO)) return;
      if (!atalhosLigados() || camadaAberta()) return;
      agir(e);
    }
    window.addEventListener('keydown', teclar);
    return () => window.removeEventListener('keydown', teclar);
  }, []);
}
