'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { ModalTeclado } from '@/components/ModalTeclado';

/**
 * Painel que entra pela direita no computador e sobe de baixo no celular, para cadastros e ações que
 * não precisam esconder a tela. Quem usa chama `useScrollLock()` no próprio componente, como nos
 * demais modais. Dentro dela, `.gaveta-corpo` rola e `.gaveta-pe` fica preso embaixo (num formulário,
 * os dois ficam dentro de `.gaveta-form`).
 */
export function Gaveta({ titulo, apoio, rotulo, aoFechar, focoNoFechar = false, fundoFecha = true, acoes, children, className = '' }: {
  titulo: ReactNode;
  apoio?: ReactNode;
  /** Nome para leitores de tela, quando o título não é texto simples. */
  rotulo?: string;
  aoFechar: () => void;
  /** Abre com o foco no X, quando o primeiro campo não é o começo natural (ex.: revisar o carrinho). */
  focoNoFechar?: boolean;
  /** `false` quando um toque fora perderia algo que só aparece uma vez (ex.: senha recém-criada). */
  fundoFecha?: boolean;
  /** Botões ao lado do X (ex.: abrir em tela inteira). */
  acoes?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ModalTeclado aria-label={rotulo ?? (typeof titulo === 'string' ? titulo : undefined)} aoFechar={aoFechar}
      className="bm-modal gaveta-ag fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={fundoFecha ? aoFechar : undefined} />
      <div className={`gaveta-ag-caixa gaveta ${className}`}>
        <div className="gaveta-ag-topo">
          <div className="min-w-0"><h2>{titulo}</h2>{apoio && <p>{apoio}</p>}</div>
          {acoes && <div className="gaveta-acoes">{acoes}</div>}
          <button type="button" aria-label="Fechar" onClick={aoFechar} data-foco-inicial={focoNoFechar || undefined}><X size={18} /></button>
        </div>
        {children}
      </div>
    </ModalTeclado>
  );
}
