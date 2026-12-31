'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type KeyboardEvent } from 'react';

type Props = ComponentPropsWithoutRef<'div'> & {
  /** A mesma saída segura do botão de cancelar, nunca a ação de confirmar. */
  aoFechar?: () => void;
};

const camadas: HTMLElement[] = [];
const interativos = 'button, a[href], input:not([type=hidden]), select, textarea, [tabindex], [contenteditable=true]';

/** Considera controles que aparecem e desaparecem durante a edição, inclusive após mudar de largura. */
function controles(painel: HTMLElement) {
  return [...painel.querySelectorAll<HTMLElement>(interativos)].filter(el => {
    if (el.tabIndex < 0 || el.matches(':disabled') || el.closest('[inert],[hidden],[aria-hidden=true]')) return false;
    if (el.checkVisibility) return el.checkVisibility({ visibilityProperty: true });
    return getComputedStyle(el).visibility !== 'hidden' && !el.closest('[style*="display: none"]');
  });
}

function atual() {
  return camadas.findLast(el => el.isConnected && el.checkVisibility?.() !== false);
}

function iniciar(painel: HTMLElement) {
  const itens = controles(painel);
  const indicado = itens.find(el => el.closest('[data-foco-inicial]'));
  const campo = itens.find(el => el.matches('input:not([readonly]), select, textarea, [role=combobox]'));
  (indicado ?? campo ?? itens[0] ?? painel).focus({ preventScroll: true });
}

/**
 * Reaproveita a estrutura e os portais dos modais do app. A camada superior recebe Tab e Esc.
 * A busca nativa e os controles internos têm prioridade para consumir a tecla.
 */
export function ModalTeclado({ aoFechar, onKeyDown, ...props }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const painel = ref.current!;
    const origem = document.activeElement;
    camadas.push(painel);
    const manterFoco = (evento: FocusEvent) => {
      if (atual() !== painel || document.querySelector('dialog[open]')) return;
      // Menu aberto por um botão do painel (ex.: Exportar) vive em camada própria: não puxa o foco de volta.
      if (evento.target instanceof Element && evento.target.closest('[role=menu]')) return;
      if (evento.target instanceof Node && !painel.contains(evento.target)) iniciar(painel);
    };
    document.addEventListener('focusin', manterFoco);
    if (atual() === painel && !painel.contains(origem)) iniciar(painel);
    // Remover ou desativar o botão em foco pode devolver o teclado ao body sem um focusin.
    function recuperarFoco() {
      const foco = document.activeElement;
      if (foco !== document.body && !foco?.matches(':disabled')) return;
      if (atual() === painel && !document.querySelector('dialog[open]')) iniciar(painel);
    }
    // Deixe a janela filha restituir o foco ao acionador antes de escolher outro controle.
    const observer = new MutationObserver(() => queueMicrotask(recuperarFoco));
    observer.observe(painel, { childList: true, subtree: true, attributeFilter: ['disabled'] });

    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', manterFoco);
      camadas.splice(camadas.indexOf(painel), 1);
      // Aguarda a troca do DOM e respeita o foco dado a um novo diálogo ou recibo.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const anterior = atual();
        if (origem instanceof HTMLElement && origem.isConnected && (!anterior || anterior.contains(origem))) {
          origem.focus({ preventScroll: true });
        }
        if (document.activeElement === document.body) {
          if (anterior) iniciar(anterior);
          else document.getElementById('conteudo-principal')?.focus({ preventScroll: true });
        }
      });
    };
  }, []);

  function navegar(e: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e);
    const painel = ref.current!;
    if (e.defaultPrevented || e.nativeEvent.isComposing || atual() !== painel) return;
    if (e.key === 'Escape' && aoFechar) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) aoFechar();
    }
    if (e.key !== 'Tab') return;
    const itens = controles(painel);
    const pos = itens.indexOf(document.activeElement as HTMLElement);
    if (pos < 0 || (e.shiftKey ? pos === 0 : pos === itens.length - 1)) {
      e.preventDefault();
      (itens[e.shiftKey ? itens.length - 1 : 0] ?? painel).focus();
    }
  }

  return <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} {...props} onKeyDown={navegar} />;
}
