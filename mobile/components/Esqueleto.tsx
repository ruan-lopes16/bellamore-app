/**
 * @file Esqueleto.tsx
 * Skeletons do app (redesign Fichário, 2026-12) — o equivalente ao `Sk`/`SkCabecalho` do web:
 * blocos cinza que pulsam no lugar do conteúdo enquanto ele carrega, em vez de rodinha ou
 * "Carregando…". Dentro da `FaixaTopo` os blocos ficam claros sobre o roxo.
 *
 * Um só valor animado para o app inteiro (todos os blocos pulsam juntos, sem um loop por bloco);
 * com "Reduzir movimento" ligado no aparelho os blocos ficam parados.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Text, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useTema } from '@/lib/tema';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNaFaixa, FaixaTopo, CabecalhoTela } from '@/components/CabecalhoTela';

const pulso = new Animated.Value(0);
let loop: Animated.CompositeAnimation | null = null;
let usuarios = 0;

function usePulso(): Animated.AnimatedInterpolation<number> | number {
  const [parado, setParado] = useState(false);
  useEffect(() => {
    let vivo = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (vivo) setParado(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', v => setParado(v));
    return () => { vivo = false; sub.remove(); };
  }, []);
  useEffect(() => {
    if (parado) return;
    usuarios += 1;
    if (!loop) {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulso, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      loop.start();
    }
    return () => {
      usuarios -= 1;
      if (usuarios === 0 && loop) { loop.stop(); loop = null; pulso.setValue(0); }
    };
  }, [parado]);
  return parado ? 1 : pulso.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
}

/** Um bloco do skeleton. Largura/altura/raio como no `Sk` do web (`h-3 w-24`, `rounded-lg`…). */
export function Sk({ w = '100%', h = 12, r = 6, style }: {
  w?: DimensionValue; h?: DimensionValue; r?: number; style?: StyleProp<ViewStyle>;
}) {
  const { C, escuro } = useTema();
  const naFaixa = useNaFaixa();
  const opacity = usePulso();
  const cor = naFaixa ? 'rgba(255,255,255,0.16)' : escuro ? C.border : '#E6E0D9';
  return <Animated.View accessible={false} style={[{ width: w, height: h, borderRadius: r, backgroundColor: cor, opacity }, style]} />;
}

/** Painel com borda (cartão Fichário: raio 10, sem sombra). */
export function SkPainel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <View style={[{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

/** Lista em painel: linhas divididas com avatar redondo (opcional), duas linhas de texto e um valor à direita. */
export function SkLista({ linhas = 6, avatar = true, valor = true, style }: {
  linhas?: number; avatar?: boolean; valor?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { C } = useTema();
  const larguras: DimensionValue[] = ['62%', '48%', '70%', '55%', '66%', '44%'];
  return (
    <SkPainel style={[{ marginHorizontal: 16 }, style]}>
      {Array.from({ length: linhas }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13,
          borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border }}>
          {avatar && <Sk w={36} h={36} r={18} />}
          <View style={{ flex: 1, gap: 7 }}>
            <Sk w={larguras[i % larguras.length]} h={12} />
            <Sk w="34%" h={10} />
          </View>
          {valor && <Sk w={56} h={14} />}
        </View>
      ))}
    </SkPainel>
  );
}

/** Faixa de números (KPIs) em painel: `n` colunas, quebrando em 2 por linha a partir de 3. */
export function SkNumeros({ n = 4, style }: { n?: number; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  const porLinha = n <= 2 ? n : 2;
  return (
    <SkPainel style={[{ marginHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap' }, style]}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: `${100 / porLinha}%`, padding: 14, gap: 8,
          borderLeftWidth: i % porLinha === 0 ? 0 : 1, borderTopWidth: i < porLinha ? 0 : 1, borderColor: C.border }}>
          <Sk w="60%" h={10} />
          <Sk w="75%" h={18} />
        </View>
      ))}
    </SkPainel>
  );
}

/** Fileira de chips de filtro (pílulas). */
export function SkChips({ larguras = [58, 72, 90, 64, 80], style }: { larguras?: number[]; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', gap: 6, paddingHorizontal: 16, overflow: 'hidden' }, style]}>
      {larguras.map((w, i) => <Sk key={i} w={w} h={30} r={15} />)}
    </View>
  );
}

/** Cartões soltos empilhados (avisos, comandas, pacotes). */
export function SkCartoes({ n = 3, altura = 72, style }: { n?: number; altura?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: 16, gap: 8 }, style]}>
      {Array.from({ length: n }, (_, i) => <Sk key={i} h={altura} r={10} />)}
    </View>
  );
}

/** Formulário: rótulo + campo, `n` vezes (telas de editar enquanto os dados chegam). */
export function SkFormulario({ campos = 5, style }: { campos?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: 16, gap: 16 }, style]}>
      {Array.from({ length: campos }, (_, i) => (
        <View key={i} style={{ gap: 8 }}>
          <Sk w={i % 2 ? 90 : 120} h={10} />
          <Sk h={46} r={10} />
        </View>
      ))}
      <Sk h={50} r={10} style={{ marginTop: 8 }} />
    </View>
  );
}

/** Grade do dia (agenda): horário à esquerda e blocos de atendimento. */
export function SkGradeDia({ linhas = 7, style }: { linhas?: number; style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  return (
    <SkPainel style={[{ marginHorizontal: 16 }, style]}>
      {Array.from({ length: linhas }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, height: 64, alignItems: 'center',
          borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.border }}>
          <Sk w={34} h={10} />
          {i % 3 !== 2 && <Sk w={i % 2 ? '68%' : '52%'} h={44} r={8} />}
        </View>
      ))}
    </SkPainel>
  );
}

/**
 * Tela inteira carregando: a faixa roxa com o título real (e o rótulo), uma linha 2 de blocos
 * opcional, as abas reais (a primeira marcada) e o corpo. Usada quando a tela ainda não pode
 * desenhar o próprio cabeçalho (ex.: esperando a permissão ou o filtro inicial).
 */
export function SkTela({ titulo, rotulo, linha2, abas, children }: {
  titulo: string; rotulo?: string; linha2?: ReactNode; abas?: string[]; children?: ReactNode;
}) {
  const { C } = useTema();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <FaixaTopo>
        <CabecalhoTela titulo={titulo} rotulo={rotulo} marginBottom={12}>{linha2}</CabecalhoTela>
        {abas ? (
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 14, marginBottom: -14 }}>
            {abas.map((a, i) => (
              <View key={a} style={{ paddingTop: 6, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: i === 0 ? '#fff' : 'transparent' }}>
                <Text style={{ fontFamily: i === 0 ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', fontSize: 13.5, color: i === 0 ? '#fff' : '#C9BBE2' }}>{a}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </FaixaTopo>
      {children}
    </View>
  );
}

/**
 * Tela de detalhe/formulário carregando (sem faixa): voltar + título em blocos, e o corpo.
 * O corpo padrão é um cartão de cabeçalho e um painel de linhas.
 */
export function SkDetalhe({ children }: { children?: ReactNode }) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginBottom: 18 }}>
        <Sk w={36} h={36} r={18} />
        <View style={{ flex: 1, gap: 7 }}>
          <Sk w={90} h={10} />
          <Sk w="55%" h={18} />
        </View>
      </View>
      {children ?? (
        <View style={{ gap: 12 }}>
          <SkPainel style={{ marginHorizontal: 16, padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Sk w={44} h={44} r={22} />
              <View style={{ flex: 1, gap: 8 }}><Sk w="60%" h={14} /><Sk w="40%" h={10} /></View>
            </View>
            <Sk h={10} w="80%" style={{ marginTop: 6 }} />
            <Sk h={10} w="65%" />
          </SkPainel>
          <SkLista linhas={4} avatar={false} />
          <SkCartoes n={1} altura={50} />
        </View>
      )}
    </View>
  );
}
