import type { CSSProperties } from 'react';

/**
 * Símbolo do PIX (o losango do Banco Central) desenhado em linha, na grade de 24 e no traço 2 dos
 * ícones do lucide: ao lado de "Dinheiro" e "Crédito", a versão preenchida parecia de outra família.
 * Aceita as mesmas propriedades. É decorativo: o texto "PIX" vem sempre ao lado.
 */
export function IconePix({ size = 24, color = 'currentColor', strokeWidth = 2, className, style }: {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d="M9.9 2.9a3 3 0 0 1 4.2 0l7 7a3 3 0 0 1 0 4.2l-7 7a3 3 0 0 1-4.2 0l-7-7a3 3 0 0 1 0-4.2z"/>
      <path d="M5.5 7.3h1.3a2 2 0 0 1 1.4.6l1.9 1.9a2.7 2.7 0 0 0 3.8 0l1.9-1.9a2 2 0 0 1 1.4-.6h1.3"/>
      <path d="M5.5 16.7h1.3a2 2 0 0 0 1.4-.6l1.9-1.9a2.7 2.7 0 0 1 3.8 0l1.9 1.9a2 2 0 0 0 1.4.6h1.3"/>
    </svg>
  );
}
