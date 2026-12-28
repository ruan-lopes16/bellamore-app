import type { KeyboardEvent as TeclaReact } from 'react';

const CAMADAS = 'dialog[open], .bm-modal, .bm-modal-mobile, [aria-modal=true], [role=menu], [role=combobox][aria-expanded=true], [role=listbox]';

/** Os atalhos da página cedem a seletores e diálogos visíveis, inclusive em portais. */
export function camadaAberta() {
  return Array.from(document.querySelectorAll<HTMLElement>(CAMADAS)).some(el =>
    !el.closest('[hidden], [inert], [aria-hidden=true]') && el.checkVisibility?.({ visibilityProperty: true }) !== false);
}

/** Option pode produzir um símbolo. Prefere a letra do layout e usa a tecla física como reserva. */
export function letraAtalho(e: KeyboardEvent) {
  const letra = e.key.toLowerCase();
  if (e.altKey && e.shiftKey && !/^[a-z]$/.test(letra) && /^Key[A-Z]$/.test(e.code)) {
    return e.code.slice(3).toLowerCase();
  }
  return letra;
}

const ITEM = '[data-item]:not(:disabled)';

/**
 * Setas numa lista ou grade de `[data-item]`, no `onKeyDown` do contêiner. Seta para baixo no campo
 * `[data-busca]` entra na lista; seta para cima no primeiro item volta para a busca. Com `grade`, as
 * setas seguem o desenho na tela: para os lados na linha, para cima e para baixo na coluna.
 */
export function percorrerItens(e: TeclaReact<HTMLElement>, grade = false) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return;
  if (!(e.target instanceof HTMLElement)) return;
  const area = e.currentTarget;
  const itens = [...area.querySelectorAll<HTMLElement>(ITEM)].filter(el => el.offsetParent !== null || el === e.target);
  if (e.target.matches('[data-busca]')) {
    if (e.key !== 'ArrowDown' || !itens.length) return;
    e.preventDefault();
    itens[0].focus();
    return;
  }
  const i = itens.indexOf(e.target);
  if (i < 0) return;
  let destino: HTMLElement | null | undefined;
  if (e.key === 'Home') destino = itens[0];
  else if (e.key === 'End') destino = itens[itens.length - 1];
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    destino = grade ? vizinho(itens, i, passo) : itens[i + passo];
    if (!destino && passo < 0) destino = area.querySelector<HTMLElement>('[data-busca]');
  } else if (grade && e.key === 'ArrowRight') destino = itens[i + 1];
  else if (grade && e.key === 'ArrowLeft') destino = itens[i - 1];
  else return;
  e.preventDefault();
  destino?.focus();
}

/** Item da linha de cima ou de baixo mais alinhado ao atual. */
function vizinho(itens: HTMLElement[], i: number, passo: 1 | -1): HTMLElement | null {
  const de = itens[i].getBoundingClientRect();
  let linha: number | null = null;
  let melhor: { el: HTMLElement; distancia: number } | null = null;
  for (let n = i + passo; n >= 0 && n < itens.length; n += passo) {
    const r = itens[n].getBoundingClientRect();
    if (Math.abs(r.top - de.top) < 4) continue;
    if (linha !== null && Math.abs(r.top - linha) >= 4) break;
    linha = r.top;
    const distancia = Math.abs(r.left - de.left);
    if (!melhor || distancia < melhor.distancia) melhor = { el: itens[n], distancia };
  }
  return melhor?.el ?? null;
}

/**
 * O botão usado sumiu da tela (a comissão foi paga): se o teclado ficou solto, continua em `id`.
 * Espera a janela de confirmação devolver o foco antes de decidir.
 */
export function continuarEm(id: string) {
  window.setTimeout(() => {
    const foco = document.activeElement;
    if (!foco || foco === document.body || foco.id === 'conteudo-principal') document.getElementById(id)?.focus({ preventScroll: true });
  }, 60);
}
