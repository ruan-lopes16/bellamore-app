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

/**
 * Altura do relógio no iPhone com o app instalado. O iOS 26 pode abrir a página por baixo dele e ainda
 * informar safe area 0; aí a tela inteira é nossa (innerHeight igual a screen.height) e a altura sai do
 * modelo. Nesse modo o iOS ainda desenha uma névoa clara que passa uns 30px do relógio (medido num
 * iPhone 390x844 em 2026-12-30) e nada na página a desliga: a faixa do topo cobre as duas alturas, e o
 * conteúdo começa abaixo da névoa. Quando o iOS já desconta o relógio, valem os 12px de globals.css.
 */
const NEVOA_PX = 30;
export const TOPO_NOFLASH_SCRIPT =
  `try{if(navigator.standalone){var f=function(){var h=screen.height,w=screen.width,e=document.documentElement.style;` +
  `if(innerWidth<innerHeight&&h-innerHeight<20)e.setProperty('--bm-topo-minimo',${NEVOA_PX}+(h/w<2?20:({812:44,844:47,852:59,874:62,896:44,912:68,926:47,932:59,956:62})[h]||47)+'px');` +
  `else e.removeProperty('--bm-topo-minimo')};f();addEventListener('resize',f);addEventListener('pageshow',f)}}catch{}`;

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
