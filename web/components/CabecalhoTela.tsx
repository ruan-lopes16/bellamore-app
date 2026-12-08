/**
 * Cabeçalho único das telas (padrão do dono, 2026-12), nas três visões e em desktop/PWA:
 * - linha 1: rótulo pequeno opcional + título + no máximo uma linha de apoio; à direita, ações
 *   curtas do topo (ex.: Exportar em ícone) e o olho, SEMPRE no canto superior direito;
 * - linha 2 (children): seletor de período à esquerda e ações à direita, com "+ Criar" por último.
 */
import type { ReactNode } from 'react';
import { PrivacyToggle } from '@/components/privacy';

export function CabecalhoTela({
  titulo, rotulo, apoio, acoesTopo, semOlho = false, children, className = '',
}: {
  titulo: ReactNode;
  /** Texto pequeno em caixa alta acima do título (ex.: "Catálogo"). */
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
          {rotulo && (
            <p className="capitalize" style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5, fontWeight: 700, color: 'var(--color-ink3)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 2 }}>
              {rotulo}
            </p>
          )}
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(22px, 5.5vw, 30px)', fontWeight: 600, color: 'var(--color-ink)', letterSpacing: '-0.01em', lineHeight: 1.05 }}>
            {titulo}
          </h1>
          {apoio && (
            <p style={{ fontFamily: 'var(--font-sans)', fontSize: 13, color: 'var(--color-ink3)', marginTop: 6 }}>{apoio}</p>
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

/** Botão "+ Criar" padrão (pílula roxa), sempre o último da linha de ações. */
export function BotaoCriar({ rotulo, onClick, disabled }: { rotulo: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="press inline-flex items-center gap-1.5 h-10 pl-3 pr-4 rounded-full text-white text-sm font-bold flex-shrink-0 disabled:opacity-50"
      style={{ background: 'var(--color-primary)', boxShadow: '0 6px 20px rgba(44,23,80,0.18)', fontFamily: 'var(--font-sans)' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
      {rotulo}
    </button>
  );
}
