'use client';

import { useEffect, useState } from 'react';

/** Hora atual, atualizada a cada meio minuto com a aba visível. */
export function useAgora() {
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    const atualizar = () => { if (!document.hidden) setAgora(new Date().toISOString()); };
    const timer = window.setInterval(atualizar, 30_000);
    document.addEventListener('visibilitychange', atualizar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', atualizar);
    };
  }, []);
  return agora;
}
