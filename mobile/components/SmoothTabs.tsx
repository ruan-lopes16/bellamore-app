/**
 * @file SmoothTabs.tsx
 * Seletor de opções com a marcada em relevo, deslizando até a escolhida (o mesmo do web):
 * - `segmented`: trilho com opções de largura igual (Dia / Semana / Mês);
 * - `pill`: o mesmo trilho rolando na horizontal, para muitas opções (Hoje … Geral).
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { CURVA } from '@shared/movimento';
import { DURACAO, curva } from '@/lib/movimento';
import { FONTE } from '@/lib/fontes';
import { useTema } from '@/lib/tema';
import { Toque } from '@/components/Toque';

export type SmoothTabItem = { key: string; label: string };

export function SmoothTabs({ tabs, active, onChange, variant = 'pill', style }: {
  tabs: readonly SmoothTabItem[];
  active: string;
  onChange: (key: string) => void;
  variant?: 'pill' | 'segmented';
  style?: StyleProp<ViewStyle>;
}) {
  const { C, escuro } = useTema();
  const medidas = useRef<Record<string, { x: number; w: number }>>({});
  const rolagem = useRef<ScrollView>(null);
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const [pronta, setPronta] = useState(false);
  const marca = useAnimatedStyle(() => ({ left: x.value, width: w.value }));
  const igual = variant === 'segmented';

  function levar(key: string, animar: boolean) {
    const m = medidas.current[key];
    if (!m) return;
    const t = { duration: animar ? DURACAO.tela : 0, easing: curva(CURVA.chegada) };
    x.value = withTiming(m.x, t);
    w.value = withTiming(m.w, t);
    if (!igual) rolagem.current?.scrollTo({ x: Math.max(0, m.x - 70), animated: animar });
    if (!pronta) setPronta(true);
  }
  useEffect(() => { levar(active, true); }, [active]);

  const trilho = (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, borderRadius: 13, backgroundColor: C.trilho, borderWidth: escuro ? 1 : 0, borderColor: C.linha, flex: igual ? 1 : undefined, alignSelf: igual ? undefined : 'flex-start' }}>
      <View style={{ flexDirection: 'row', flex: igual ? 1 : undefined }}>
        {pronta && (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, borderRadius: 10, backgroundColor: C.relevo, shadowColor: '#251C38', shadowOpacity: escuro ? 0 : 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: escuro ? 0 : 1 }, marca]} />
        )}
        {tabs.map(t => {
          const on = t.key === active;
          return (
            <Toque key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              onLayout={e => {
                const { x: px, width } = e.nativeEvent.layout;
                const nova = !medidas.current[t.key];
                medidas.current[t.key] = { x: px, w: width };
                if (t.key === active) levar(t.key, !nova);
              }}
              style={{ flex: igual ? 1 : undefined, minHeight: 36, paddingHorizontal: igual ? 6 : 13, alignItems: 'center', justifyContent: 'center' }}>
              <Text numberOfLines={1} style={{ fontFamily: on ? FONTE.titulo : FONTE.forte, fontSize: 14, color: on ? C.text : C.text3 }}>{t.label}</Text>
            </Toque>
          );
        })}
      </View>
    </View>
  );

  return igual
    ? <View style={[{ flexDirection: 'row' }, style]}>{trilho}</View>
    : <ScrollView ref={rolagem} horizontal showsHorizontalScrollIndicator={false} style={[{ flexGrow: 0, borderRadius: 13, overflow: 'hidden' }, style]}>{trilho}</ScrollView>;
}
