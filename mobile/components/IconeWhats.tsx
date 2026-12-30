import Svg, { Path } from 'react-native-svg';

/** Balão do WhatsApp em linha, o mesmo do web (o lucide não tem a marca). Aceita as propriedades dos ícones do lucide. */
export function IconeWhats({ size = 24, color = '#000000', strokeWidth = 2 }: { size?: number | string; color?: string; strokeWidth?: number | string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
      <Path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
    </Svg>
  );
}
