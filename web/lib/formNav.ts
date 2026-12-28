import type React from 'react';

/** Desconsidera inclusive os campos de etapas ocultas ou bloqueadas pelo contêiner. */
function disponivel(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.matches(':disabled, input[type="hidden"]')) return false;
  if (el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) return false;
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  if (getComputedStyle(el).visibility === 'hidden') return false;
  for (let pai: HTMLElement | null = el; pai; pai = pai.parentElement) {
    if (getComputedStyle(pai).display === 'none') return false;
  }
  return true;
}

/**
 * Enter avança pelos campos do formulário até o botão de envio, sem salvar
 * implicitamente. O SearchSelect recebe o foco fechado e trata seu próprio Enter.
 * Tab, botões, atalhos e quebras de linha em textarea mantêm o comportamento nativo.
 */
export function avancarComEnter(e: React.KeyboardEvent<HTMLFormElement>): void {
  if (e.defaultPrevented || e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;

  const alvo = e.target as HTMLElement;
  if (!alvo.matches('input, select') || alvo.matches('[role="combobox"], input:is([type="submit"], [type="button"], [type="reset"])')) return;
  e.preventDefault();
  if (e.repeat) return;

  const campos = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
    'input:not([type="button"], [type="submit"], [type="reset"]), select, textarea',
  ));
  const i = campos.indexOf(alvo);
  if (i < 0) return;
  const prox = campos.slice(i + 1).find(disponivel);
  if (prox) {
    prox.focus();
    if (prox.getAttribute('role') !== 'combobox') (prox as HTMLInputElement).select?.();
  } else {
    Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
      'button[type="submit"], input[type="submit"]',
    )).find(disponivel)?.focus();
  }
}
