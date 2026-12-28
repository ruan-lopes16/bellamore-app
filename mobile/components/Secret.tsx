import { Text, TouchableOpacity, type TextStyle, type StyleProp, type TextProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTema } from '@/lib/tema';

/**
 * Envolve um valor sensível. Modo privado desligado → mostra o filho normal.
 * Ligado → texto transparente com sombra borrada (rabisco ilegível), mantendo
 * a largura. Substitui um `<Text style={x}>{valor}</Text>` já existente.
 *
 * Troca direta, sem animação: vários valores ficam dentro de outro `<Text>` (texto
 * aninhado não aceita opacidade animada no React Native). No web o valor se dissolve.
 */
export function SecretText({
  children, style, ...rest
}: { children: React.ReactNode; style?: StyleProp<TextStyle> } & Pick<TextProps, 'numberOfLines' | 'adjustsFontSizeToFit' | 'minimumFontScale'>) {
  const hidden = usePrivacyStore((s) => s.hidden);
  const { escuro } = useTema();
  return (
    <Text
      {...rest}
      selectable={!hidden}
      accessibilityLabel={hidden ? 'Valor oculto' : undefined}
      style={[
        style,
        hidden && {
          color: 'transparent',
          textShadowColor: escuro ? 'rgba(242,238,248,0.55)' : 'rgba(0,0,0,0.62)',
          textShadowRadius: 10,
          textShadowOffset: { width: 0, height: 0 },
        },
      ]}
    >
      {children}
    </Text>
  );
}

/** Botão de olho para o cabeçalho de cada tela. */
export function PrivacyToggle({
  color = '#fff',
  bg = 'rgba(255,255,255,0.1)',
  borderColor = 'rgba(255,255,255,0.1)',
  size = 38,
  redondo = false,
}: { color?: string; bg?: string; borderColor?: string; size?: number; /** Padrão 2026-12: círculo. */ redondo?: boolean }) {
  const { hidden, toggle } = usePrivacyStore();
  return (
    <TouchableOpacity
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
      style={{
        width: size, height: size, borderRadius: redondo ? size / 2 : 12,
        backgroundColor: bg,
        borderWidth: 1, borderColor,
        alignItems: 'center', justifyContent: 'center',
      }}
    >
      {hidden ? <EyeOff size={redondo ? 18 : 16} color={color} strokeWidth={2} /> : <Eye size={redondo ? 18 : 16} color={color} strokeWidth={2} />}
    </TouchableOpacity>
  );
}
