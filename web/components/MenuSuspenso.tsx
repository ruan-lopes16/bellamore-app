'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

export type ItemMenu = {
  chave: string;
  rotulo: ReactNode;
  /** Segunda linha, menor. */
  detalhe?: ReactNode;
  /** À direita (ex.: contagem do filtro). */
  valor?: ReactNode;
  icone?: ComponentType<{ size?: number }>;
  /** Definido: o item é uma escolha entre as outras (mostra o visto). */
  marcado?: boolean;
  perigo?: boolean;
  aoEscolher: () => void;
};

/**
 * Botão que abre um menu em camada própria, preso ao botão (nunca atrás de um card). Setas, Home e
 * End andam pelos itens; Enter escolhe; Esc e Tab fecham e devolvem o foco ao botão.
 */
export function MenuSuspenso({ rotulo, itens, children, className = '', ...botao }: {
  /** Nome do menu para leitores de tela. */
  rotulo: string;
  itens: ItemMenu[];
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  title?: string;
}) {
  const [aberto, abrir] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const peloFim = useRef(false);

  useLayoutEffect(() => {
    const caixa = menu.current;
    const botaoAtual = gatilho.current;
    if (!aberto || !caixa || !botaoAtual) return;
    const posicionar = () => {
      const r = botaoAtual.getBoundingClientRect();
      const maxY = window.innerHeight - caixa.offsetHeight - 8;
      const abaixo = r.bottom + 6;
      const y = abaixo <= maxY ? abaixo : r.top - caixa.offsetHeight - 6;
      caixa.style.top = `${Math.max(8, Math.min(y, maxY))}px`;
      caixa.style.left = `${Math.max(8, Math.min(r.right - caixa.offsetWidth, window.innerWidth - caixa.offsetWidth - 8))}px`;
      caixa.style.transformOrigin = `${y === abaixo ? 'top' : 'bottom'} right`;
    };
    posicionar();
    const opcoes = caixa.querySelectorAll<HTMLElement>('button');
    const marcada = caixa.querySelector<HTMLElement>('[aria-checked=true]');
    (peloFim.current ? opcoes[opcoes.length - 1] : marcada ?? opcoes[0])?.focus({ preventScroll: true });
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!gatilho.current?.contains(alvo) && !menu.current?.contains(alvo)) abrir(false);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberto]);

  function fechar() { gatilho.current?.focus({ preventScroll: true }); abrir(false); }

  function navegar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
      fechar();
      return;
    }
    if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const opcoes = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    const i = opcoes.findIndex(o => o === document.activeElement);
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    opcoes[e.key === 'Home' ? 0 : e.key === 'End' ? opcoes.length - 1 : (i + passo + opcoes.length) % opcoes.length]?.focus();
  }

  return (
    <>
      <button ref={gatilho} type="button" aria-haspopup="menu" aria-expanded={aberto} className={className} {...botao}
        onClick={() => { peloFim.current = false; abrir(!aberto); }}
        onKeyDown={e => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          e.stopPropagation();
          peloFim.current = e.key === 'ArrowUp';
          abrir(true);
        }}>
        {children}
      </button>
      {aberto && createPortal(
        <div ref={menu} role="menu" aria-label={rotulo} className="menu-susp" onKeyDown={navegar}>
          {itens.map(({ chave, rotulo: nome, detalhe, valor, icone: Icone, marcado, perigo, aoEscolher }) => (
            <button key={chave} type="button" tabIndex={-1} className={perigo ? 'perigo' : undefined}
              role={marcado === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={marcado}
              onClick={() => { fechar(); aoEscolher(); }}>
              {Icone && <Icone size={18} />}
              <span>{nome}{detalhe && <small>{detalhe}</small>}</span>
              {valor !== undefined && <em>{valor}</em>}
              {marcado !== undefined && <Check size={16} className={marcado ? undefined : 'invisible'} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
