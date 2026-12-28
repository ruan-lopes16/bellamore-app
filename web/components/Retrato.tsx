'use client';

import { useState, type ReactNode } from 'react';

type Props = {
  nome: string;
  tam?: number;
  equipe?: boolean;
  src?: string | null;
  children?: ReactNode;
};

/** Fotografia do cadastro quando disponível. Sem imagem, mantém as iniciais da pessoa. */
export function Retrato({ nome, tam, equipe, src, children }: Props) {
  const [falha, setFalha] = useState<string>();
  const palavras = nome.trim().split(/\s+/);
  const iniciais = ((palavras[0]?.[0] || '') + (palavras.length > 1 ? palavras.at(-1)?.[0] || '' : '')).toUpperCase();
  const foto = src && /^https?:\/\//i.test(src) && falha !== src ? src : null;

  return (
    <span className={equipe ? 'retrato equipe' : 'retrato'} aria-hidden
      style={{ width: tam ?? '100%', height: tam ?? '100%' }}>
      {foto ? (
        // A URL de cadastro é dinâmica. A falha de uma foto não afeta as outras.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={foto} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setFalha(foto)} />
      ) : (children ?? (iniciais || '•'))}
    </span>
  );
}
