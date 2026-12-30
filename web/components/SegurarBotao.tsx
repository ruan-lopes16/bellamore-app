'use client';

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

/** Tempo segurando até confirmar. */
export const TEMPO_SEGURAR = 950;

/**
 * Botão para uma ação que não tem volta: segurar até encher confirma. Um toque curto, o clique de um
 * leitor de tela ou soltar antes da hora chama `onToque`, que abre a confirmação de sempre: ninguém
 * depende de conseguir segurar. No teclado, vale segurar Enter ou espaço.
 */
export function SegurarBotao({ children, onConfirmar, onToque, disabled, className = '' }: {
  children: ReactNode;
  onConfirmar: () => void;
  onToque: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [segurando, setSegurando] = useState(false);
  const timer = useRef(0);
  /** O clique que o navegador manda ao soltar, depois de confirmado, não abre a janela. */
  const confirmou = useRef(false);

  function comecar() {
    if (disabled || timer.current) return;
    confirmou.current = false;
    setSegurando(true);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      confirmou.current = true;
      setSegurando(false);
      onConfirmar();
    }, TEMPO_SEGURAR);
  }
  /** Devolve se ainda estava enchendo. */
  function soltar() {
    if (!timer.current) return false;
    window.clearTimeout(timer.current);
    timer.current = 0;
    setSegurando(false);
    return true;
  }

  // Trocar de aba ou de janela no meio não pode terminar em pagamento.
  const largar = useEffectEvent(soltar);
  useEffect(() => {
    const parar = () => { largar(); };
    window.addEventListener('blur', parar);
    document.addEventListener('visibilitychange', parar);
    return () => {
      window.removeEventListener('blur', parar);
      document.removeEventListener('visibilitychange', parar);
      window.clearTimeout(timer.current);
      timer.current = 0;
    };
  }, []);

  function apontar(e: PointerEvent) {
    if (e.isPrimary && e.button === 0) comecar();
  }
  function teclar(e: KeyboardEvent) {
    if (e.key === 'Escape') { if (soltar()) { e.preventDefault(); e.stopPropagation(); } return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) comecar();
  }
  function destecla(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (soltar()) onToque();
  }

  return (
    <button type="button" disabled={disabled} className={`cmd-botao cheio segurar ${className}`} data-segurando={segurando || undefined}
      style={{ '--segurar': `${TEMPO_SEGURAR}ms` } as React.CSSProperties}
      onPointerDown={apontar} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar} onBlur={soltar}
      onKeyDown={teclar} onKeyUp={destecla} onContextMenu={e => { if (segurando) e.preventDefault(); }}
      onClick={e => {
        if (confirmou.current && e.detail > 0) { confirmou.current = false; return; }
        onToque();
      }}>
      <i aria-hidden/>
      <span>{children}</span>
    </button>
  );
}
