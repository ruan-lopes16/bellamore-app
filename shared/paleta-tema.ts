/**
 * @file paleta-tema.ts
 * Paletas clara e escura do app nativo: os mesmos tons do web (`web/app/globals.css`), para o
 * celular, o PWA e o computador parecerem um produto só. Ficam em shared/ (sem React Native) para
 * o teste de contraste poder lê-las; `mobile/lib/tema.tsx` reexporta e entrega pelo `useTema()`.
 *
 * `primary`, `green`, `amber`, `rose` e `red` são cores de FUNDO; o que vai por cima usa `sobre`,
 * que é branco no claro e ameixa no escuro (lá as cores cheias são claras). Nunca branco fixo.
 * `primaryTexto`, `greenTexto`, `amberTexto` e `redTexto` são para TEXTO e ÍCONE sobre `surface`/`bg`.
 */

export const PALETA_CLARA = {
  bg: '#F5F3F8', surface: '#FFFEFC', surface2: '#F9F7FB', border: '#E2DEEA', linha: '#ECE8F1',
  /** Trilho dos seletores e barras de progresso; `relevo` é a opção marcada em cima dele. */
  trilho: '#EBE8F1', relevo: '#FFFEFC',
  primary: '#2C1750', primaryTexto: '#2C1750', primarySoft: '#EEE8FA', sobre: '#FFFFFF',
  accent: '#7141B0', accentSoft: '#F1EBFE',
  green: '#157A5B', greenTexto: '#157A5B', greenSoft: '#E6F6EF',
  amber: '#A65A1B', amberTexto: '#A65A1B', amberSoft: '#FAEFE0',
  rose: '#B13867', roseSoft: '#FBECF2',
  red: '#B13867', redTexto: '#B13867', redSoft: '#FBECF2',
  text: '#251C38', text2: '#4C4260', text3: '#685E79', text4: '#80758E',
  /** Faixa do topo e o que vai por cima dela. */
  faixa: '#2C1750', faixaTexto2: '#BCABD6',
  /** Cartão de destaque (próxima cliente): texto branco por cima; o botão leva texto ameixa. */
  heroi: '#2C1750', heroiBotao: '#FFFFFF',
  /** Fundo que escurece a tela atrás de uma gaveta. */
  veu: 'rgba(24,16,38,0.46)',
};

export type Paleta = { [K in keyof typeof PALETA_CLARA]: string };

/** Paleta escura, com as mesmas chaves. Valores confirmados por `contraste.test.ts`. */
export const PALETA_ESCURA: Paleta = {
  bg: '#15101F', surface: '#201931', surface2: '#291F3D', border: '#3D3255', linha: '#302644',
  trilho: '#1A1428', relevo: '#3A2B58',
  primary: '#CDB8FF', primaryTexto: '#CDB8FF', primarySoft: '#3A2B58', sobre: '#24123F',
  accent: '#B497F5', accentSoft: '#33264F',
  green: '#8AE3BE', greenTexto: '#8AE3BE', greenSoft: '#1B3D3B',
  amber: '#F7C68B', amberTexto: '#F7C68B', amberSoft: '#453022',
  rose: '#FFA3C1', roseSoft: '#47213A',
  red: '#FFA3C1', redTexto: '#FFA3C1', redSoft: '#47213A',
  text: '#F5F1FB', text2: '#D6CDE4', text3: '#B1A6C6', text4: '#A296BA',
  faixa: '#26163F', faixaTexto2: '#B2A1CE',
  heroi: '#3D2A64', heroiBotao: '#CDB8FF',
  veu: 'rgba(8,5,14,0.62)',
};
