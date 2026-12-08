import { ROTULO_SEGMENTO } from '@shared/clientes-segmentos';
import type { Paleta } from '@/lib/tema';

/** Cor de cada situação da cliente (rótulos de `tagsDaLinha`), igual na lista e no perfil — e ao web. */
export const corTagCliente = (C: Paleta): Record<string, { bg: string; color: string }> => ({
  [ROTULO_SEGMENTO.vip]:        { bg: C.primarySoft, color: C.primaryTexto },
  [ROTULO_SEGMENTO.recorrente]: { bg: C.greenSoft,   color: C.greenTexto },
  [ROTULO_SEGMENTO.em_risco]:   { bg: C.amberSoft,   color: C.amberTexto },
  [ROTULO_SEGMENTO.sumida]:     { bg: C.roseSoft,    color: C.rose },
  [ROTULO_SEGMENTO.nova]:       { bg: C.bg,          color: C.text2 },
  Arquivada:                    { bg: C.amberSoft,   color: C.amberTexto },
});
export const corTagClientePadrao = (C: Paleta) => ({ bg: C.bg, color: C.text3 });
