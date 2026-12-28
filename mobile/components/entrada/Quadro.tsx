/**
 * @file Quadro.tsx
 * Moldura das telas de entrada (entrar, criar conta, senha, confirmar e-mail, criar o estúdio): capa
 * roxa com a marca em cima e uma tarefa embaixo. Mesmo desenho do web no celular.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StatusBar, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { MotiView } from 'moti';
import { Brush, CalendarCheck, Droplets, Eye, Hand, Leaf, Scissors, Sparkles, type LucideIcon } from 'lucide-react-native';
import { corDoTom, F, type Tom } from '@/components/Pecas';
import { entrada } from '@/lib/movimento';
import { useTema } from '@/lib/tema';

type Pilula = [LucideIcon, string];
/** Serviços de um estúdio passando devagar, como um dia de agenda. Só enfeite: nada aqui é dado real. */
const FAIXAS: { tempo: number; volta?: boolean; itens: Pilula[] }[] = [
  { tempo: 58, itens: [[Scissors, 'Corte'], [Eye, 'Sobrancelha'], [Droplets, 'Hidratação'], [Hand, 'Manicure']] },
  { tempo: 74, volta: true, itens: [[Sparkles, 'Limpeza de pele'], [Brush, 'Maquiagem'], [Leaf, 'Massagem'], [CalendarCheck, 'Retorno']] },
];

/** Uma fila que anda sem emenda: três voltas iguais, e a animação percorre uma. */
function Faixa({ tempo, volta = false, itens, destaque }: { tempo: number; volta?: boolean; itens: Pilula[]; destaque: boolean }) {
  const [largura, setLargura] = useState(0);
  const x = useSharedValue(0);
  useEffect(() => {
    if (!largura) return;
    x.value = volta ? -largura : 0;
    // Segue "reduzir movimento" do aparelho (padrão do reanimated): aí a fila fica parada.
    x.value = withRepeat(withTiming(volta ? 0 : -largura, { duration: (tempo * 1000) / 2, easing: Easing.linear }), -1);
  }, [largura, tempo, volta, x]);
  const andar = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row' }, andar]}>
      {[0, 1, 2].map(v => (
        <View key={v} onLayout={v === 0 ? e => setLargura(e.nativeEvent.layout.width) : undefined} style={{ flexDirection: 'row', flexShrink: 0 }}>
          {itens.map(([Icone, nome], i) => {
            const claro = destaque && i === 0;
            return (
              <View key={nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 44, marginRight: 10, paddingLeft: 7, paddingRight: 20, borderRadius: 22, backgroundColor: claro ? '#CDB8FF' : '#FFFFFF14' }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: claro ? '#2C17501F' : '#FFFFFF17' }}>
                  <Icone size={16} color={claro ? '#2C1750' : '#E6DCF7'} strokeWidth={2} />
                </View>
                <Text style={{ fontFamily: F.semi, fontSize: 14, color: claro ? '#2C1750' : '#E6DCF7' }}>{nome}</Text>
              </View>
            );
          })}
        </View>
      ))}
    </Animated.View>
  );
}

export function Quadro({ children }: { children: ReactNode }) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  // Tela baixa (celular deitado ou pequeno): a tarefa vem antes do enfeite.
  const baixa = useWindowDimensions().height < 620;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: C.surface }}>
      <StatusBar barStyle="light-content" />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ backgroundColor: C.faixa, overflow: 'hidden', paddingTop: insets.top + 18, paddingBottom: 24, gap: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 }}>
            <Image source={require('../../assets/marca.png')} accessible={false} style={{ width: 40, height: 40, borderRadius: 11 }} />
            <Text style={{ fontFamily: F.forte, fontSize: 18, letterSpacing: -0.3, color: '#FFFFFF' }}>Bellamore</Text>
          </View>
          {!baixa && (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: 10, transform: [{ rotate: '-4deg' }, { scale: 1.06 }] }}>
              {FAIXAS.map((f, i) => <Faixa key={f.tempo} {...f} destaque={i === 0} />)}
            </View>
          )}
        </View>
        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}
          style={{ width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 28, paddingBottom: insets.bottom + 32, gap: 16 }}>
          {children}
        </MotiView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Título da tarefa e uma linha de apoio. */
export function TituloEntrada({ titulo, apoio }: { titulo: string; apoio?: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ gap: 6, marginBottom: 6 }}>
      <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 27, lineHeight: 32, letterSpacing: -0.8, color: C.text }}>{titulo}</Text>
      {!!apoio && <Text style={{ fontFamily: F.normal, fontSize: 15, lineHeight: 22, color: C.text3 }}>{apoio}</Text>}
    </View>
  );
}

/** Quadro do ícone acima do título, nas telas sem formulário (e-mail enviado, confirmar conta). */
export function IconeEntrada({ icone: Icone, tom = 'marca' }: { icone: LucideIcon; tom?: Tom }) {
  const { C } = useTema();
  const { fundo, texto } = corDoTom(C, tom);
  return (
    <View accessible={false} style={{ width: 68, height: 68, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: fundo }}>
      <Icone size={29} color={texto} strokeWidth={1.8} />
    </View>
  );
}

/** Pergunta curta e o caminho para a outra tela: "Já tem conta? Entrar". */
export function RodapeEntrada({ texto, acao, onPress }: { texto?: string; acao: ReactNode; onPress?: () => void }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 }}>
      {!!texto && <Text style={{ fontFamily: F.normal, fontSize: 14.5, color: C.text3 }}>{texto}</Text>}
      {typeof acao === 'string'
        ? <Text onPress={onPress} accessibilityRole="link" suppressHighlighting style={{ paddingVertical: 12, fontFamily: F.semi, fontSize: 14.5, color: C.primaryTexto }}>{acao}</Text>
        : acao}
    </View>
  );
}
