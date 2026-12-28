import { Camera, CircleDot, Eye, ListChecks, Palette, Ruler, Timer, Type, type LucideIcon } from 'lucide-react-native';
import type { TipoCampo } from '@shared/observacoes';

/** Os mesmos ícones de `TIPOS_CAMPO`, importados um a um para não levar a biblioteca inteira. */
export const ICONE_DO_TIPO: Readonly<Record<TipoCampo, LucideIcon>> = {
  opcao: CircleDot, varias: ListChecks, tempo: Timer, formula: Palette, mapa: Eye, medida: Ruler, texto: Type, foto: Camera,
};
