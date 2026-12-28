/**
 * @file aparelho.ts
 * Preferências deste aparelho (não da conta): tema, menos movimento e atalhos de uma tecla.
 * Ficam no localStorage; sem acesso a ele, vale o padrão.
 */
const TEMA = 'bellamore_dark_mode';
const CALMO = 'bellamore_menos_movimento';
const SEM_ATALHOS = 'bellamore_sem_atalhos';

function ler(chave: string): boolean {
  try { return localStorage.getItem(chave) === 'true'; } catch { return false; }
}
function gravar(chave: string, ligado: boolean) {
  try { localStorage.setItem(chave, String(ligado)); } catch { /* navegação privada: vale só nesta visita */ }
}

/** Roda antes da primeira pintura (layout raiz), para a tela já abrir no tema e no movimento escolhidos. */
export const APARELHO_NOFLASH_SCRIPT =
  `try{var c=document.documentElement.classList;if(localStorage.getItem('${TEMA}')==='true')c.add('dark');if(localStorage.getItem('${CALMO}')==='true')c.add('calmo')}catch{}`;

export const temaEscuro = () => ler(TEMA);
export function definirTemaEscuro(ligado: boolean) {
  gravar(TEMA, ligado);
  document.documentElement.classList.toggle('dark', ligado);
}

export const menosMovimento = () => ler(CALMO);
export function definirMenosMovimento(ligado: boolean) {
  gravar(CALMO, ligado);
  document.documentElement.classList.toggle('calmo', ligado);
}
/** A pessoa pediu menos movimento, no sistema ou em Configurações. */
export function movimentoReduzido(): boolean {
  return document.documentElement.classList.contains('calmo') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const atalhosLigados = () => !ler(SEM_ATALHOS);
export const definirAtalhos = (ligados: boolean) => gravar(SEM_ATALHOS, !ligados);
