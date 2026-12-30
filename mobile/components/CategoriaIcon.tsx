import React from 'react';
import Svg, { Path, Rect, G } from 'react-native-svg';
import * as LucideRN from 'lucide-react-native';
import {
  type CategoriaServico,
  type SvgElement,
  CATEGORIA_COR,
  CATEGORIA_BG,
  CATEGORIA_SVG,
  ehDesenhoCategoria,
} from '@shared/categorias';
import { useTema } from '@/lib/tema';

export { type CategoriaServico, CATEGORIA_COR, CATEGORIA_BG } from '@shared/categorias';

type Props = {
  categoria: CategoriaServico;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

function renderElements(els: SvgElement[]): React.ReactNode {
  return els.map((el, i) => {
    if (el.type === 'path') return <Path key={i} d={el.d} />;
    if (el.type === 'rect')
      return <Rect key={i} x={el.x} y={el.y} width={el.width} height={el.height} rx={el.rx} />;
    return (
      <G key={i} transform={el.transform}>
        {renderElements(el.children)}
      </G>
    );
  });
}

export function CategoriaIcon({ categoria, size = 20, color, strokeWidth = 2 }: Props) {
  const stroke = color ?? CATEGORIA_COR[categoria] ?? CATEGORIA_COR.outros;
  return (
    <Svg
      width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke={stroke} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round"
    >
      {renderElements(CATEGORIA_SVG[categoria] ?? CATEGORIA_SVG.outros)}
    </Svg>
  );
}

/** Ícone da categoria da empresa: um dos desenhos próprios ou um nome lucide (ICONES_CATEGORIA no shared). */
export function CategoriaIconCustom({
  name, size = 20, color, strokeWidth = 2,
}: { name: string; size?: number; color?: string; strokeWidth?: number }) {
  const { C } = useTema();
  if (ehDesenhoCategoria(name)) return <CategoriaIcon categoria={name} size={size} color={color ?? C.text3} strokeWidth={strokeWidth} />;
  const Cmp = (LucideRN as unknown as Record<string, React.ComponentType<any>>)[name] ?? LucideRN.Tag;
  return <Cmp size={size} color={color ?? C.text3} strokeWidth={strokeWidth} />;
}

export default CategoriaIcon;
