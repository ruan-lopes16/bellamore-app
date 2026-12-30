import { ROTULO_SEGMENTO } from '@shared/clientes-segmentos';
import type { Tom } from '@/components/Pecas';

/** Tom de cada situação da cliente (rótulos de `tagsDaLinha`), igual na lista e no perfil — e ao web. */
const TOM: Record<string, Tom> = {
  [ROTULO_SEGMENTO.vip]: 'marca',
  [ROTULO_SEGMENTO.recorrente]: 'verde',
  [ROTULO_SEGMENTO.em_risco]: 'ambar',
  [ROTULO_SEGMENTO.sumida]: 'rosa',
  [ROTULO_SEGMENTO.nova]: 'neutro',
  Arquivada: 'ambar',
};
export const tomTagCliente = (tag: string): Tom => TOM[tag] ?? 'neutro';
