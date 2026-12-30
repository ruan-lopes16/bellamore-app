import Svg, { Path } from 'react-native-svg';

/**
 * Símbolo do PIX em linha, o mesmo do web: grade de 24 e traço 2, como os ícones do lucide que ficam
 * ao lado dele nos botões de pagamento.
 */
export function IconePix({ size = 24, color = '#000000', strokeWidth = 2 }: { size?: number | string; color?: string; strokeWidth?: number | string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9.9 2.9a3 3 0 0 1 4.2 0l7 7a3 3 0 0 1 0 4.2l-7 7a3 3 0 0 1-4.2 0l-7-7a3 3 0 0 1 0-4.2z" />
      <Path d="M5.5 7.3h1.3a2 2 0 0 1 1.4.6l1.9 1.9a2.7 2.7 0 0 0 3.8 0l1.9-1.9a2 2 0 0 1 1.4-.6h1.3" />
      <Path d="M5.5 16.7h1.3a2 2 0 0 0 1.4-.6l1.9-1.9a2.7 2.7 0 0 1 3.8 0l1.9 1.9a2 2 0 0 0 1.4.6h1.3" />
    </Svg>
  );
}
