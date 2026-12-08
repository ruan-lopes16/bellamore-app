/**
 * Cabeçalho único das telas (padrão do dono, 2026-12), nas três visões e em desktop/PWA:
 * - linha 1: rótulo pequeno opcional + título + no máximo uma linha de apoio; à direita, ações
 *   curtas do topo (ex.: Exportar em ícone) e o olho, SEMPRE no canto superior direito;
 * - linha 2 (children): seletor de período à esquerda e ações à direita, com "+ Criar" por último.
 */
import type { ReactNode } from 'react';
import { PrivacyToggle } from '@/components/privacy';
import MigalhaSetor from '@/components/MigalhaSetor';

export function CabecalhoTela({
  titulo, rotulo, apoio, acoesTopo, semOlho = false, children, className = '',
}: {
  titulo: ReactNode;
  /** Contexto curto ao lado do setor, acima do título (ex.: "Catálogo"). */
  rotulo?: ReactNode;
  /** Uma linha de apoio, no máximo. */
  apoio?: ReactNode;
  /** Botões ao lado do olho (ex.: Exportar em ícone). */
  acoesTopo?: ReactNode;
  semOlho?: boolean;
  /** Linha 2: período à esquerda, ações à direita ("+ Criar" por último). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-3 mb-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <MigalhaSetor rotulo={rotulo} />
          <h1 className="text-[22px] lg:text-[26px]" style={{ fontWeight: 700, color: 'var(--color-ink)', letterSpacing: '-0.015em', lineHeight: 1.15 }}>
            {titulo}
          </h1>
          {apoio && (
            <p style={{ fontSize: 13.5, color: 'var(--color-ink3)', marginTop: 4 }}>{apoio}</p>
          )}
        </div>
        {(acoesTopo || !semOlho) && (
          <div className="flex items-center gap-2 flex-shrink-0">
            {acoesTopo}
            {!semOlho && <PrivacyToggle />}
          </div>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Botão "+ Criar" padrão (ação primária roxa), sempre o último da linha de ações. */
export function BotaoCriar({ rotulo, onClick, disabled }: { rotulo: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="press inline-flex items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-white text-sm font-semibold flex-shrink-0 disabled:opacity-50"
      style={{ background: 'var(--color-primary)' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
      {rotulo}
    </button>
  );
}
