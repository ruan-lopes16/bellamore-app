import { useEffect, useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { ProdutoComIcone } from '@shared/icone-produto';
import { IconeProduto } from '@/components/IconeProduto';

type Trajeto = { id: number; produto: ProdutoComIcone; x: number; y: number; dx: number; dy: number };

/** Usa a posição real do toque e do total, mesmo quando o teclado muda a altura disponível. */
export function useVitrine() {
  const reduzir = useReducedMotion();
  const tela = useRef<View>(null);
  const destino = useRef<View>(null);
  const sequencia = useRef(0);
  const [trajeto, animar] = useState<Trajeto>();

  function enviar(e: GestureResponderEvent, produto: ProdutoComIcone) {
    if (reduzir) return;
    const id = ++sequencia.current;
    const { pageX, pageY } = e.nativeEvent;
    tela.current?.measure((_, __, w, h, x, y) => {
      if (!w || !h) return;
      destino.current?.measure((_, __, largura, altura, fimX, fimY) => {
        if (sequencia.current !== id || !largura || !altura || !tela.current) return;
        animar({ id, produto, x: pageX - x, y: pageY - y, dx: fimX + largura / 2 - pageX, dy: fimY + altura / 2 - pageY });
      });
    });
  }
  return { tela, destino, enviar, reduzir, trajeto };
}

/** A troca de chave interrompe o arco anterior. O carrinho é atualizado sem esperar pelo efeito. */
export function ArcoCarrinho({ trajeto }: { trajeto: Trajeto }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withTiming(1, { duration: 320 }); }, [t]);
  const { x, y, dx, dy, produto } = trajeto;
  const estilo = useAnimatedStyle(() => ({
    opacity: Math.min(1, (1 - t.value) * 4),
    transform: [
      { translateX: dx * t.value },
      { translateY: dy * t.value - 160 * t.value * (1 - t.value) },
      { scale: 1 - 0.65 * t.value },
    ],
  }));

  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - 20, top: y - 22, zIndex: 10 }, estilo]}>
      <IconeProduto produto={produto} />
    </Animated.View>
  );
}
