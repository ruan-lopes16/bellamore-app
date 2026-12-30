/**
 * @file Gaveta.tsx
 * Folha que sobe pelo pé da tela, usada por todas as janelas do app. O fundo escurece parado
 * enquanto a folha sobe (320 ms) e desce mais rápido (180 ms). Fecha pelo X, pelo fundo, pelo
 * voltar do Android ou puxando para baixo pela alça.
 *
 * Quem chama decide se fecha: `aoFechar` pode abrir uma pergunta ("descartar?") e manter a gaveta.
 * Com `visivel`, a saída é animada; se a tela só desmonta o componente, ele some na hora.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { CURVA } from '@shared/movimento';
import { DURACAO, curva } from '@/lib/movimento';
import { FONTE } from '@/lib/fontes';
import { useTema } from '@/lib/tema';
import { Toque } from '@/components/Toque';

export function Gaveta({ visivel = true, titulo, apoio, aoFechar, children, pe, rolar = true, corpo }: {
  visivel?: boolean;
  /** Sem título, a gaveta fica só com a alça e o conteúdo desenha o próprio cabeçalho. */
  titulo?: string;
  apoio?: ReactNode;
  aoFechar: () => void;
  children: ReactNode;
  /** Ações fixas no pé (não rolam com o conteúdo). */
  pe?: ReactNode;
  /** `false` quando o conteúdo já tem a própria lista que rola. */
  rolar?: boolean;
  corpo?: { padding?: number; gap?: number };
}) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const reduzir = useReducedMotion();
  const { height } = useWindowDimensions();
  const [montada, montar] = useState(visivel);
  const aberta = useSharedValue(0);
  const puxada = useSharedValue(0);
  // O conteúdo costuma depender do item escolhido, que já é nulo durante a saída: guarda o último.
  const ultimo = useRef({ titulo, apoio, children, pe });
  if (visivel) ultimo.current = { titulo, apoio, children, pe };
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    if (visivel) {
      montar(true);
      puxada.value = 0;
      aberta.value = withTiming(1, { duration: DURACAO.gaveta, easing: curva(CURVA.gaveta) });
      return;
    }
    aberta.value = withTiming(0, { duration: DURACAO.saida, easing: curva(CURVA.saida) }, fim => { if (fim) runOnJS(montar)(false); });
  }, [visivel, aberta, puxada]);

  const gesto = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { puxada.value = g.dy > 0 ? g.dy : g.dy / 6; },
    onPanResponderRelease: (_, g) => {
      // Só pede para fechar; se a tela mantiver a gaveta (pergunta de descarte), ela volta ao lugar.
      puxada.value = withTiming(0, { duration: DURACAO.tela, easing: curva(CURVA.chegada) });
      if (g.dy > 110 || g.vy > 0.6) fechar.current();
    },
    onPanResponderTerminate: () => { puxada.value = withTiming(0, { duration: DURACAO.estado }); },
  })).current;

  const veu = useAnimatedStyle(() => ({ opacity: aberta.value }));
  const folha = useAnimatedStyle(() => ({
    opacity: reduzir ? aberta.value : 1,
    transform: [{ translateY: (reduzir ? 0 : (1 - aberta.value) * height) + puxada.value }],
  }), [height, reduzir]);

  if (!montada && !visivel) return null;
  const c = ultimo.current;
  const conteudo = { padding: corpo?.padding ?? 20, gap: corpo?.gap ?? 16 };
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={aoFechar}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: C.veu }, veu]} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 12 }}>
        <Pressable onPress={aoFechar} accessible={false} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
        <Animated.View accessibilityViewIsModal style={[{ maxHeight: '100%', flexShrink: 1, backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden', paddingBottom: c.pe ? 0 : insets.bottom }, folha]}>
          <View {...gesto.panHandlers}>
            <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.border, marginTop: 9, marginBottom: c.titulo ? 0 : 4 }} />
            {!!c.titulo && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 10, paddingTop: 4, paddingBottom: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text accessibilityRole="header" style={{ fontFamily: FONTE.titulo, fontSize: 18, letterSpacing: -0.2, color: C.text }}>{c.titulo}</Text>
                  {typeof c.apoio === 'string' ? <Text style={{ fontFamily: FONTE.normal, fontSize: 13.5, color: C.text3, marginTop: 1 }}>{c.apoio}</Text> : c.apoio}
                </View>
                <Toque onPress={aoFechar} accessibilityRole="button" accessibilityLabel="Fechar" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <X size={20} color={C.text3} strokeWidth={2} />
                </Toque>
              </View>
            )}
          </View>
          {rolar
            ? <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ ...conteudo, paddingTop: c.titulo ? 6 : 8 }}>{c.children}</ScrollView>
            : c.children}
          {!!c.pe && <View style={{ padding: 14, paddingHorizontal: 20, paddingBottom: insets.bottom + 14, gap: 10, borderTopWidth: 1, borderTopColor: C.linha }}>{c.pe}</View>}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
