'use client';

import { useEffect } from 'react';

let toque: { x: number; y: number; hora: number } | undefined;

/** Projeta a origem do toque dentro do painel. O teclado mantém o centro como origem. */
export function orientarEntrada(el: HTMLElement) {
  if (!toque || performance.now() - toque.hora > 600 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = el.getBoundingClientRect();
  const x = toque.x - b.left;
  const y = toque.y - b.top;
  el.style.transformOrigin = Math.max(0, Math.min(b.width, x)) + 'px ' + Math.max(0, Math.min(b.height, y)) + 'px';
  el.style.setProperty('--dx', Math.round((x - b.width / 2) * .065) + 'px');
  el.style.setProperty('--dy', Math.round((y - b.height / 2) * .065) + 'px');
}

/** Uma assinatura para o app todo, inclusive os formulários e portais da agenda. */
export function Movimento() {
  useEffect(() => {
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)');
    const eventos = new AbortController();
    const opcoes = { capture: true, signal: eventos.signal };
    let ativo: HTMLElement | null = null;

    function soltar() {
      ativo?.classList.remove('resposta');
      ativo = null;
    }
    function cancelar() { soltar(); toque = undefined; }

    document.addEventListener('pointerdown', e => {
      cancelar();
      if (reduzir.matches || e.button !== 0 || !e.isPrimary || !(e.target instanceof Element)) return;
      toque = { x: e.clientX, y: e.clientY, hora: performance.now() };
      const botao = e.target.closest<HTMLElement>('button:not(:disabled), a.press, .bm-criar, [role=tab]');
      if (!botao || botao.closest('[role=listbox]') || botao.ariaDisabled === 'true') return;
      const b = botao.getBoundingClientRect();
      if (b.width > 300 || b.height > 80) return;
      botao.style.setProperty('--toque', (e.clientX - b.left) + 'px ' + (e.clientY - b.top) + 'px');
      ativo = botao;
      botao.classList.add('resposta');
    }, opcoes);
    document.addEventListener('animationstart', e => {
      if (e.animationName === 'bm-pop' && e.target instanceof HTMLElement &&
        e.target.matches('.bm-modal > .relative, .bm-modal-mobile > .relative, .bm-entra-modal')) {
        orientarEntrada(e.target);
      }
    }, opcoes);
    window.addEventListener('pointerup', soltar, opcoes);
    window.addEventListener('pointercancel', cancelar, opcoes);
    window.addEventListener('keydown', cancelar, opcoes);
    window.addEventListener('blur', cancelar, { signal: eventos.signal });
    return () => { eventos.abort(); cancelar(); };
  }, []);
  return null;
}
