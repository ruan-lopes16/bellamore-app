/**
 * @file paleta-tema.ts
 * Paletas clara e escura do app nativo. Ficam em shared/ (sem React Native) para o teste de
 * contraste poder lê-las; `mobile/lib/tema.tsx` reexporta e entrega pelo `useTema()`.
 *
 * `primary`, `green`, `amber` e `red` são cores de FUNDO (texto branco por cima).
 * `primaryTexto`, `greenTexto`, `amberTexto` e `redTexto` são para TEXTO e ÍCONE sobre `surface`/`bg`.
 */

/** Tons da interface web e do PWA, mantendo funções distintas para texto e fundo. */
export const PALETA_CLARA = {
  bg: '#F5F3F8', surface: '#FFFEFC', border: '#E2DEEA',
  primary: '#2C1750', primaryTexto: '#2C1750', primarySoft: '#EEE8FA',
  accent: '#7141B0', accentSoft: '#F1EBFE',
  green: '#157A5B', greenTexto: '#157A5B', greenSoft: '#E6F6EF',
  amber: '#A65A1B', amberTexto: '#A65A1B', amberSoft: '#FAEFE0',
  rose: '#B13867', roseSoft: '#FBECF2',
  red: '#C0392B', redTexto: '#C0392B', redSoft: '#FEF2F2',
  text: '#251C38', text2: '#4C4260', text3: '#685E79', text4: '#80758E',
  linha: '#D9D2E3',
};

export type Paleta = { [K in keyof typeof PALETA_CLARA]: string };

/** Paleta escura, com as mesmas chaves. Valores confirmados por `contraste.test.ts`. */
export const PALETA_ESCURA: Paleta = {
  bg: '#0E0D10', surface: '#1A191D', border: '#2C2A31',
  primary: '#6A45C8', primaryTexto: '#B497F5', primarySoft: '#2A2140',
  accent: '#B497F5', accentSoft: 'rgba(180,151,245,0.10)',
  green: '#17795A', greenTexto: '#3CC995', greenSoft: '#12302A',
  amber: '#A8570F', amberTexto: '#E9A23B', amberSoft: '#33260F',
  rose: '#E07AA0', roseSoft: '#3A1E2C',
  red: '#C23B30', redTexto: '#F07A70', redSoft: '#3A1A1A',
  text: '#EDEAF2', text2: '#C4BECE', text3: '#9C96A8', text4: '#6A6573',
  linha: '#34323A',
};
