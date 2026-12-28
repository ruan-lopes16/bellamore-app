import type { ComponentType, ReactNode } from 'react';

/** Lista vazia: o que falta, por quê e o próximo passo. */
export function Vazio({ icone: Icone, titulo, children, acao }: {
  icone: ComponentType<{ size?: number; strokeWidth?: number }>;
  titulo: ReactNode;
  children?: ReactNode;
  acao?: ReactNode;
}) {
  return (
    <div className="pc-vazio">
      <span aria-hidden><Icone size={26} strokeWidth={1.7} /></span>
      <b>{titulo}</b>
      {children && <p>{children}</p>}
      {acao}
    </div>
  );
}
