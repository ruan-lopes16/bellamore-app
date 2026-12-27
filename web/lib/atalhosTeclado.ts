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
