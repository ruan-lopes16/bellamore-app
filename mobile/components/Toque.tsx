/**
 * @file Toque.tsx
 * Botão padrão do app, com a mesma interface do `TouchableOpacity`. Ao apertar, a peça encolhe
 * sempre os mesmos 8 px (um botão pequeno e uma linha inteira respondem com a mesma força) e volta
 * com a curva de chegada do app. Quem reduz movimento no aparelho vê só a mudança de opacidade.
 *
 * `activeOpacity={1}` desliga o efeito: é o caso do fundo que fecha uma janela.
 */
import { forwardRef } from 'react';
import { Pressable, StyleSheet, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { CURVA } from '@shared/movimento';
import { DURACAO, curva } from '@/lib/movimento';

const Base = Animated.createAnimatedComponent(Pressable);
const ENCOLHE_PX = 8;

export type ToqueProps = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; activeOpacity?: number };

export const Toque = forwardRef<View, ToqueProps>(function Toque({ style, activeOpacity = 0.82, onPressIn, onPressOut, onLayout, ...resto }, ref) {
  const reduzir = useReducedMotion();
  const t = useSharedValue(0);
  const largura = useSharedValue(0);
  const { opacity, transform } = StyleSheet.flatten(style) ?? {};
  const base = typeof opacity === 'number' ? opacity : 1;
  const parado = activeOpacity === 1;
  const encolher = !parado && !reduzir && !transform;

  const animado = useAnimatedStyle(() => {
    const visivel = { opacity: base * (1 - (1 - activeOpacity) * t.value) };
    if (!encolher || !largura.value) return visivel;
    const menor = Math.max(0.94, 1 - ENCOLHE_PX / largura.value);
    return { ...visivel, transform: [{ scale: 1 - (1 - menor) * t.value }] };
  }, [base, activeOpacity, encolher]);

  return (
    <Base ref={ref} {...resto}
      onLayout={(e: LayoutChangeEvent) => { largura.value = e.nativeEvent.layout.width; onLayout?.(e); }}
      onPressIn={(e: GestureResponderEvent) => { if (!parado) t.value = withTiming(1, { duration: DURACAO.resposta }); onPressIn?.(e); }}
      onPressOut={(e: GestureResponderEvent) => { if (!parado) t.value = withTiming(0, { duration: DURACAO.estado, easing: curva(CURVA.chegada) }); onPressOut?.(e); }}
      style={[style, animado]} />
  );
});
