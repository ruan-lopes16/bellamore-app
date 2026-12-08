import { ROTULO_SEGMENTO } from '@shared/clientes-segmentos';

/** Cor de cada situação da cliente (rótulos de `tagsDaLinha`), igual na lista e no perfil. */
export const COR_TAG_CLIENTE: Record<string, { cor: string; bg: string }> = {
  [ROTULO_SEGMENTO.vip]:        { cor: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
  [ROTULO_SEGMENTO.recorrente]: { cor: 'var(--color-green)',   bg: 'var(--color-green-soft)' },
  [ROTULO_SEGMENTO.em_risco]:   { cor: 'var(--color-amber)',   bg: 'var(--color-amber-soft)' },
  [ROTULO_SEGMENTO.sumida]:     { cor: 'var(--color-rose)',    bg: 'var(--color-rose-soft)' },
  [ROTULO_SEGMENTO.nova]:       { cor: 'var(--color-ink2)',    bg: 'var(--color-bg2)' },
  Arquivada:                    { cor: 'var(--color-amber)',   bg: 'var(--color-amber-soft)' },
};
export const COR_TAG_CLIENTE_PADRAO = { cor: 'var(--color-ink3)', bg: 'var(--color-bg2)' };
