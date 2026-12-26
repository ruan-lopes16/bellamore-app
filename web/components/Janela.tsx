'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useScrollLock } from '@/lib/useScrollLock';
import { orientarEntrada } from './Movimento';

type Props = {
  titulo: string;
  tipo: string;
  sair: () => void;
  children: ReactNode;
  instantanea?: boolean;
};

/** O diálogo nativo contém o foco e o devolve ao acionador inclusive ao usar Escape. */
export function Janela({ titulo, tipo, sair, children, instantanea = false }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  useScrollLock();

  useLayoutEffect(() => {
    const el = box.current!;
    el.showModal();
    if (!instantanea) orientarEntrada(el);
    el.querySelector('input')?.focus();
    return () => el.close();
  }, [instantanea]);

  function dispensar() {
    const el = box.current;
    if (!el || instantanea) return sair();
    if (el.classList.contains('saindo')) return;
    // Fechar durante a entrada retoma a posição intermediária da transição.
    el.classList.add('saindo');
    const transicao = el.getAnimations?.().find(a => 'transitionProperty' in a && a.transitionProperty === 'opacity');
    if (!transicao) return sair();
    const terminar = () => { if (el.open) sair(); };
    void transicao.finished.then(terminar, terminar);
  }

  return (
    <dialog ref={box} aria-label={titulo} className={`janela ${tipo}${instantanea ? ' direta' : ''}`}
      onClickCapture={e => {
        if ((e.target as Element).closest('[data-dispensar]')) {
          e.stopPropagation();
          dispensar();
        }
      }}
      onCancel={e => { e.preventDefault(); dispensar(); }}
      onClick={e => {
        if (e.target !== box.current) return;
        const b = box.current.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dispensar();
      }}>
      {children}
    </dialog>
  );
}
