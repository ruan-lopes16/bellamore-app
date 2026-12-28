import React, { useEffect } from 'react';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  useSharedValue, useAnimatedProps, useAnimatedStyle,
  useReducedMotion, withDelay, withSequence, withTiming,
} from 'react-native-reanimated';
import { useTema } from '@/lib/tema';
import { CURVA, DURACAO } from '@shared/movimento';
import { curva } from '@/lib/movimento';

const APath = Animated.createAnimatedComponent(Path);
const CHECK_LEN = 30;

type Props = { size?: number; color?: string; bg?: string };

/** A confirmação ganha um breve pulso de volume constante. O traço é desenhado uma única vez. */
export default function SuccessCheck({ size = 84, color, bg }: Props) {
  const { C } = useTema();
  const reduzir = useReducedMotion();
  const scale = useSharedValue(reduzir ? 1 : 0.96);
  const opacity = useSharedValue(reduzir ? 1 : 0);
  const dash = useSharedValue(reduzir ? 0 : CHECK_LEN);

  useEffect(() => {
    if (reduzir) return;
    const easing = curva(CURVA.chegada);
    opacity.value = withTiming(1, { duration: DURACAO.estado, easing });
    scale.value = withSequence(
      withTiming(1.045, { duration: 105, easing }),
      withTiming(0.986, { duration: 122, easing }),
      withTiming(1, { duration: 112, easing }),
    );
    dash.value = withDelay(60, withTiming(0, { duration: DURACAO.check, easing }));
  }, [reduzir, opacity, scale, dash]);

  const circleStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scale.value }, { scaleY: 1 / scale.value }],
    opacity: opacity.value,
  }));

  const pathProps = useAnimatedProps(() => ({
    strokeDashoffset: dash.value,
  }));

  return (
    <Animated.View
      style={[{
        width: size, height: size, borderRadius: 999, backgroundColor: bg ?? C.greenSoft,
        alignItems: 'center', justifyContent: 'center',
        shadowColor: '#2C1750', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
        elevation: 5,
      }, circleStyle]}
    >
      <Svg width={size * 0.52} height={size * 0.52} viewBox="0 0 24 24" fill="none">
        <APath
          d="M20 6L9 17l-5-5"
          stroke={color ?? C.greenTexto} strokeWidth={2.5}
          strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={CHECK_LEN}
          animatedProps={pathProps}
        />
      </Svg>
    </Animated.View>
  );
}
