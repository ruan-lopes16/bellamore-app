/**
 * Menu lateral do computador: inteiro ou recolhido (só os ícones).
 * A escolha fica no navegador e o estado da tela em <html data-menu="icones">: a largura, os
 * rótulos e a animação saem do CSS (estudio.css), sem esperar o React.
 */
export const MENU_KEY = 'bm-menu-recolhido';

const EVENTO = 'bm:menu-lateral';

/** Script inline do <head>: recolhe antes da primeira pintura, sem o menu inteiro piscar. */
export const MENU_NOFLASH_SCRIPT =
  `try{if(localStorage.getItem('${MENU_KEY}')==='1')document.documentElement.dataset.menu='icones'}catch(e){}`;

/** O menu está recolhido agora? */
export function menuRecolhido(): boolean {
  return document.documentElement.dataset.menu === 'icones';
}

/** Recolhe ou expande e guarda a escolha. Com o armazenamento bloqueado, vale só nesta aba. */
export function alternarMenu(): void {
  const recolher = !menuRecolhido();
  if (recolher) document.documentElement.dataset.menu = 'icones';
  else delete document.documentElement.dataset.menu;
  try {
    localStorage.setItem(MENU_KEY, recolher ? '1' : '0');
  } catch {
    /* sem armazenamento */
  }
  window.dispatchEvent(new Event(EVENTO));
}

/** Assinatura para `useSyncExternalStore`. */
export function assinarMenu(atualizar: () => void): () => void {
  window.addEventListener(EVENTO, atualizar);
  return () => window.removeEventListener(EVENTO, atualizar);
}
