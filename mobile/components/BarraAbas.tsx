/**
 * @file BarraAbas.tsx
 * Barra de baixo do app, igual à do web no celular: ícone, nome e um traço no alto da aba atual, que
 * desliza de uma para a outra. Um ponto rosa avisa que há algo esperando naquela aba.
 *
 * As telas que não são aba (Estoque, Ficha da cliente…) acendem a aba a que pertencem (`dona`).
 */
import { useEffect, type ComponentProps } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Tabs } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LucideIcon } from 'lucide-react-native';
import { CURVA } from '@shared/movimento';
import { DURACAO, curva } from '@/lib/movimento';
import { FONTE } from '@/lib/fontes';
import { useTemaGlobal } from '@/lib/tema';
import { Toque } from '@/components/Toque';

export type Aba = { rota: string; nome: string; icone: LucideIcon; ponto?: boolean };
type Navegacao = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TRACO = 32;

export function BarraAbas({ state, navigation, abas, dona }: Pick<Navegacao, 'state' | 'navigation'> & { abas: Aba[]; dona: (rota: string) => string }) {
  const { C } = useTemaGlobal();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const rota = state.routes[state.index]?.name ?? '';
  const atual = abas.findIndex(a => a.rota === rota) >= 0 ? rota : dona(rota);
  const indice = abas.findIndex(a => a.rota === atual);
  const vao = width / Math.max(1, abas.length);
  const alvo = Math.max(0, indice) * vao + (vao - TRACO) / 2;
  const x = useSharedValue(alvo);
  useEffect(() => { x.value = withTiming(alvo, { duration: DURACAO.tela, easing: curva(CURVA.chegada) }); }, [alvo, x]);
  const traco = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  function abrir(aba: Aba) {
    const alvoRota = state.routes.find(r => r.name === aba.rota);
    if (!alvoRota) return;
    const evento = navigation.emit({ type: 'tabPress', target: alvoRota.key, canPreventDefault: true });
    if (aba.rota !== rota && !evento.defaultPrevented) navigation.navigate(aba.rota);
  }

  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.border, paddingBottom: insets.bottom }}>
      {indice >= 0 && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -1, left: 0, width: TRACO, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: C.primary }, traco]} />}
      {abas.map(a => {
        const on = a.rota === atual;
        const cor = on ? C.primaryTexto : C.text3;
        return (
          <Toque key={a.rota} onPress={() => abrir(a)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={a.ponto ? `${a.nome}, tem pendência` : a.nome}
            style={{ flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <View>
              <a.icone size={21} color={cor} strokeWidth={on ? 2.2 : 1.8} />
              {a.ponto && <View style={{ position: 'absolute', top: -3, right: -5, width: 7, height: 7, borderRadius: 4, backgroundColor: C.rose }} />}
            </View>
            <Text numberOfLines={1} style={{ fontFamily: on ? FONTE.titulo : FONTE.media, fontSize: 11, color: cor }}>{a.nome}</Text>
          </Toque>
        );
      })}
    </View>
  );
}
