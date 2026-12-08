'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { setorDaRota } from '@/lib/navegacao';

/**
 * Linha pequena acima do título: o setor do menu em que a tela vive ("Atendimento", "Caixa"…),
 * seguido do rótulo opcional da tela. Some quando não há nenhum dos dois (ex.: Início).
 */
export default function MigalhaSetor({ rotulo }: { rotulo?: ReactNode }) {
  const setor = setorDaRota(usePathname() ?? '');
  if (!setor && !rotulo) return null;
  return (
    <p className="text-[12.5px] font-medium mb-1" style={{ color: 'var(--color-ink3)' }}>
      {setor}
      {setor && rotulo ? <span aria-hidden style={{ color: 'var(--color-ink4)' }}> · </span> : null}
      {typeof rotulo === 'string' ? rotulo.charAt(0).toUpperCase() + rotulo.slice(1) : rotulo}
    </p>
  );
}
