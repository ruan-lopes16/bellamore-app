'use client';

import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { readPrivacyPref, writePrivacyPref } from '@/lib/privacy';

type PrivacyCtx = { hidden: boolean; toggle: () => void };
const Ctx = createContext<PrivacyCtx>({ hidden: false, toggle: () => {} });

const evento = 'bm:privacidade';

/** Após o script inicial, a aba mantém sua decisão mesmo com o armazenamento bloqueado. */
function lerPreferencia() {
  const estado = document.documentElement.dataset.privacy;
  return estado === undefined ? readPrivacyPref() : estado === 'on';
}

function assinar(atualizar: () => void) {
  window.addEventListener(evento, atualizar);
  return () => window.removeEventListener(evento, atualizar);
}

/** SSR e a primeira renderização do React ocultam valores e descrições acessíveis.
 * A preferência indicada pelo script no <html> só assume o controle após hidratar. */
export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const hidden = useSyncExternalStore(assinar, lerPreferencia, () => true);

  const toggle = useCallback(() => {
    const next = !lerPreferencia();
    writePrivacyPref(next);
    document.documentElement.dataset.privacy = next ? 'on' : 'off';
    window.dispatchEvent(new Event(evento));
  }, []);

  return <Ctx.Provider value={{ hidden, toggle }}>{children}</Ctx.Provider>;
}

export function usePrivacy() {
  return useContext(Ctx);
}

/**
 * Embrulha um valor sensível. Modo privado ligado → o valor se dissolve no lugar
 * (desfoque de 200ms, `.bm-secret` no globals.css), mantendo a largura, sem seleção
 * nem leitura por leitor de tela. Desligado → volta a aparecer com a mesma transição.
 */
export function Secret({ children }: { children: React.ReactNode }) {
  const { hidden } = usePrivacy();
  return (
    <span className="bm-secret" data-oculto={hidden ? '' : undefined} aria-hidden={hidden || undefined}>
      {children}
    </span>
  );
}

/** Botão de olho para o cabeçalho de cada tela. */
export function PrivacyToggle({ className = '', size = 18 }: { className?: string; size?: number }) {
  const { hidden, toggle } = usePrivacy();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={hidden}
      title={hidden ? 'Mostrar valores' : 'Ocultar valores'}
      aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
      className={`inline-flex items-center justify-center rounded-xl border border-border bg-surface text-text-2 hover:text-text hover:bg-bg transition flex-shrink-0 ${className}`}
      style={{ width: 40, height: 40 }}
    >
      {hidden ? <EyeOff size={size} strokeWidth={2} /> : <Eye size={size} strokeWidth={2} />}
    </button>
  );
}
