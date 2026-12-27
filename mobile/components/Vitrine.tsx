import { useEffect, useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { G, Path, Circle, Rect } from 'react-native-svg';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Package } from 'lucide-react-native';
import { normalizarBusca } from '@shared/busca';
import { useTema } from '@/lib/tema';

// Miniaturas do mesmo catálogo da vitrine web.
const tipos = [
  {
    nome: /\b(balm|batom|labial|labios)\b/,
    fundo: '#fae4ec', cor: '#b24063',
    desenho: <><Path d="M22 29V17q0-2 2-3l8-3q2-1 2 2v16" fill="currentColor"/><Rect x="20" y="25" width="16" height="20" rx="3"/><Path d="M20 31h16M25 35v6"/></>,
  },
  {
    nome: /\b(espuma|mousse|shampoo|sabonete|higienizador)\b/,
    fundo: '#ebe5fe', cor: '#6544b0',
    desenho: <><Rect x="18" y="22" width="20" height="24" rx="5"/><Rect x="23" y="15" width="10" height="7" rx="1"/><Path d="M28 15v-5h12l1 2M21 28h14v11H21z"/><Circle cx="15" cy="13" r="3"/><Circle cx="9" cy="20" r="1.5"/></>,
  },
  {
    nome: /\b(oleo|esmalte|cuticulas?|verniz)\b/,
    fundo: '#fff0d5', cor: '#99521f',
    desenho: <><Rect x="17" y="23" width="22" height="22" rx="4"/><Path d="M23 23V11h10v12" fill="currentColor"/><Path d="M22 27h12M28 30q-8 10 0 10t0-10"/></>,
  },
  {
    nome: /\b(serum|tonico|essencia|perfume)\b/,
    fundo: '#f8e4f7', cor: '#963c91',
    desenho: <><Rect x="17" y="23" width="22" height="23" rx="6"/><Path d="M24 17v-4a4 4 0 0 1 8 0v4"/><Rect x="21" y="17" width="14" height="6" rx="1.5" fill="currentColor"/><Path d="M21 30h14v10H21zM25 35h6"/></>,
  },
  {
    nome: /\b(sobrancelhas?|cilios|rimel|brow|lash)\b/,
    fundo: '#f2e6df', cor: '#9c604a',
    desenho: <><Rect x="15" y="22" width="11" height="24" rx="3"/><Path d="M17 22v-5h7v5M15 29h11M15 40h11"/><G transform="rotate(14 37 26)"><Rect x="33" y="8" width="9" height="15" rx="2" fill="currentColor"/><Path d="M37.5 23v21M35 35h5m-5 3h5m-5 3h5"/></G></>,
  },
  {
    nome: /\b(gel|limpeza|creme|hidratante|protetor|locao|esfoliante)\b/,
    fundo: '#dbf2ee', cor: '#227e77',
    desenho: <><Path d="M16 11h24l-4 29H20z"/><Rect x="20" y="40" width="16" height="5" rx="1.5"/><Path d="M17 15h22M23 32h10M24 35h8"/><Path d="M28 19q-7 9 0 9t0-9" fill="currentColor"/></>,
  },
];

/** As ilustrações são decorativas. Produtos sem categoria reconhecível usam uma caixa. */
export function Embalagem({ nome }: { nome: string }) {
  const { C } = useTema();
  const texto = normalizarBusca(nome);
  const tipo = tipos.find(t => t.nome.test(texto));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: 40, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: tipo?.fundo ?? C.primarySoft }}>
      {tipo ? (
        <Svg width={40} height={40} viewBox="0 0 56 56" color={tipo.cor} fill="none" stroke={tipo.cor}
          strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
          {tipo.desenho}
        </Svg>
      ) : <Package size={20} color={C.primaryTexto} strokeWidth={1.5} />}
    </View>
  );
}

type Trajeto = { id: number; nome: string; x: number; y: number; dx: number; dy: number };

/** Usa a posição real do toque e do total, mesmo quando o teclado muda a altura disponível. */
export function useVitrine() {
  const reduzir = useReducedMotion();
  const tela = useRef<View>(null);
  const destino = useRef<View>(null);
  const sequencia = useRef(0);
  const [trajeto, animar] = useState<Trajeto>();

  function enviar(e: GestureResponderEvent, nome: string) {
    if (reduzir) return;
    const id = ++sequencia.current;
    const { pageX, pageY } = e.nativeEvent;
    tela.current?.measure((_, __, w, h, x, y) => {
      if (!w || !h) return;
      destino.current?.measure((_, __, largura, altura, fimX, fimY) => {
        if (sequencia.current !== id || !largura || !altura || !tela.current) return;
        animar({ id, nome, x: pageX - x, y: pageY - y, dx: fimX + largura / 2 - pageX, dy: fimY + altura / 2 - pageY });
      });
    });
  }
  return { tela, destino, enviar, reduzir, trajeto };
}

/** A troca de chave interrompe o arco anterior. O carrinho é atualizado sem esperar pelo efeito. */
export function ArcoCarrinho({ trajeto }: { trajeto: Trajeto }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withTiming(1, { duration: 320 }); }, [t]);
  const { x, y, dx, dy, nome } = trajeto;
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
      <Embalagem nome={nome} />
    </Animated.View>
  );
}
