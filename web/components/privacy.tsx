'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { readPrivacyPref, writePrivacyPref } from '@/lib/privacy';

type PrivacyCtx = { hidden: boolean; toggle: () => void };
const Ctx = createContext<PrivacyCtx>({ hidden: false, toggle: () => {} });


export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  // Começa a partir do que o script inline já marcou no <html> (sem flash);
  // no SSR não há document, então cai para false e o efeito abaixo ajusta.
  const [hidden, setHidden] = useState<boolean>(() => {
    if (typeof document !== 'undefined') return document.documentElement.dataset.privacy === 'on';
    return false;
  });

  useEffect(() => {
    setHidden(readPrivacyPref());
  }, []);

  const toggle = useCallback(() => {
    setHidden(prev => {
      const next = !prev;
      writePrivacyPref(next);
      if (typeof document !== 'undefined') {
        if (next) document.documentElement.dataset.privacy = 'on';
        else delete document.documentElement.dataset.privacy;
      }
      return next;
    });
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
