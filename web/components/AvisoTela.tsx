'use client';

import { useEffect, useEffectEvent } from 'react';
import { createPortal } from 'react-dom';

export type AvisoDeTela = {
  /** Muda a cada aviso, para o tempo recomeçar mesmo com o texto igual. */
  chave: number;
  texto: string;
  erro?: boolean;
  desfazer?: () => void;
};

/** Aviso no rodapé que some sozinho. Com "Desfazer" fica mais tempo; erro só sai no toque. */
export function AvisoTela({ aviso, sair }: { aviso: AvisoDeTela | null; sair: () => void }) {
  const fechar = useEffectEvent(sair);
  const chave = aviso?.chave;
  const espera = !aviso || aviso.erro ? 0 : aviso.desfazer ? 6000 : 3200;
  useEffect(() => {
    if (chave === undefined || !espera) return;
    const timer = window.setTimeout(() => fechar(), espera);
    return () => window.clearTimeout(timer);
  }, [chave, espera]);

  if (!aviso || typeof document === 'undefined') return null;
  return createPortal(
    <div key={aviso.chave} role={aviso.erro ? 'alert' : 'status'} className={`aviso-tela${aviso.erro ? ' erro' : ''}`}>
      <span>{aviso.texto}</span>
      {aviso.desfazer && (
        <button type="button" onClick={() => { aviso.desfazer?.(); sair(); }}>Desfazer</button>
      )}
      {aviso.erro && <button type="button" onClick={sair}>Ok</button>}
    </div>,
    document.body,
  );
}
