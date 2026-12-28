/**
 * @file CabecalhoTela.tsx
 * Topo das telas do app, igual ao do web no celular:
 * - barra com a busca geral, o sino e o perfil, separada por um fio;
 * - linha 1: rótulo pequeno opcional + título + uma linha de apoio; à direita, as ações e o olho;
 * - linha 2 (children): período ou busca à esquerda, ações à direita, "+ Criar" por último;
 * - abas da tela (`AbasFaixa`) encostadas no pé da faixa.
 */
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { View, Text, StatusBar, ScrollView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Plus, type LucideIcon } from 'lucide-react-native';
import { CURVA } from '@shared/movimento';
import { BuscaGlobal } from '@/components/BuscaGlobal';
import { PrivacyToggle } from '@/components/Secret';
import { Toque } from '@/components/Toque';
import { DURACAO, curva } from '@/lib/movimento';
import { FONTE } from '@/lib/fontes';
import { useTema } from '@/lib/tema';

/** Ameixa da marca. Vale nos dois temas para o que é branco com texto ameixa em cima da faixa. */
export const COR_FAIXA = '#2C1750';
const NaFaixa = createContext(false);
/** true dentro da FaixaTopo: botões e textos do topo usam a versão clara. */
export function useNaFaixa() { return useContext(NaFaixa); }

/**
 * Faixa roxa do topo: ocupa a largura toda, desce até a barra de status e leva o cabeçalho (e o que
 * vier na linha 2) em branco sobre ameixa. `semBusca` deixa só o conteúdo (formulários e detalhes).
 */
export function FaixaTopo({ children, marginBottom = 16, semBusca = false }: { children: ReactNode; marginBottom?: number; semBusca?: boolean }) {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  return (
    <NaFaixa.Provider value>
      <StatusBar barStyle="light-content" backgroundColor={C.faixa} />
      <View style={{ backgroundColor: C.faixa, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 16, marginBottom }}>
        {!semBusca && <BuscaGlobal />}
        {children}
      </View>
    </NaFaixa.Provider>
  );
}

/**
 * Abas principais no pé da faixa: a ativa em branco, com um traço que desliza até ela. Rola na
 * horizontal quando não cabe. `n` mostra quantos itens esperam na aba.
 */
export function AbasFaixa({ tabs, active, onChange }: {
  tabs: { key: string; label: string; icone?: LucideIcon; n?: number }[];
  active: string;
  onChange: (key: string) => void;
}) {
  const { C } = useTema();
  const medidas = useRef<Record<string, { x: number; w: number }>>({});
  const rolagem = useRef<ScrollView>(null);
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const traco = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }] }));

  function levar(key: string, animar: boolean) {
    const m = medidas.current[key];
    if (!m) return;
    const t = { duration: animar ? DURACAO.tela : 0, easing: curva(CURVA.chegada) };
    x.value = withTiming(m.x, t);
    w.value = withTiming(m.w, t);
    rolagem.current?.scrollTo({ x: Math.max(0, m.x - 60), animated: animar });
  }
  useEffect(() => { levar(active, true); }, [active]);

  return (
    <ScrollView ref={rolagem} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
      style={{ marginTop: 14, marginBottom: -16, marginHorizontal: -16, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 20 }}>
      {tabs.map(t => {
        const on = t.key === active;
        const cor = on ? '#FFFFFF' : C.faixaTexto2;
        return (
          <Toque key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onLayout={e => {
              const { x: px, width } = e.nativeEvent.layout;
              const nova = !medidas.current[t.key];
              medidas.current[t.key] = { x: px, w: width };
              if (t.key === active) levar(t.key, !nova);
            }}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {t.icone && <t.icone size={15} color={cor} strokeWidth={2} />}
            <Text style={{ fontFamily: on ? FONTE.titulo : FONTE.forte, fontSize: 14, color: cor }}>{t.label}</Text>
            {!!t.n && (
              <View style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: C.roseSoft }}>
                <Text style={{ fontFamily: FONTE.titulo, fontSize: 12, color: C.rose }}>{t.n}</Text>
              </View>
            )}
          </Toque>
        );
      })}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: 0, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: '#FFFFFF' }, traco]} />
    </ScrollView>
  );
}

export function CabecalhoTela({ titulo, rotulo, apoio, acoesTopo, semOlho = false, voltar, children, marginBottom = 18 }: {
  titulo: string;
  rotulo?: string;
  /** Uma linha de apoio, no máximo. */
  apoio?: ReactNode;
  /** Botões ao lado do olho (Exportar, Medidas…). */
  acoesTopo?: ReactNode;
  semOlho?: boolean;
  /** Mostra a seta de voltar antes do título. */
  voltar?: () => void;
  /** Linha 2: período à esquerda, ações à direita. */
  children?: ReactNode;
  marginBottom?: number;
}) {
  const { C } = useTema();
  const faixa = useNaFaixa();
  return (
    <View style={{ gap: 14, marginBottom: faixa ? 0 : marginBottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        {voltar && <BotaoVoltar onPress={voltar} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          {rotulo ? <Text style={{ fontFamily: FONTE.media, fontSize: 13, color: faixa ? C.faixaTexto2 : C.text3, marginBottom: 1 }}>{rotulo}</Text> : null}
          <Text accessibilityRole="header" style={{ fontFamily: FONTE.titulo, fontSize: 24, color: faixa ? '#FFFFFF' : C.text, letterSpacing: -0.5, lineHeight: 30 }}>{titulo}</Text>
          {apoio ? (
            typeof apoio === 'string'
              ? <Text style={{ fontFamily: FONTE.normal, fontSize: 14, color: faixa ? '#CFC1E6' : C.text3, marginTop: 2 }}>{apoio}</Text>
              : apoio
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {acoesTopo}
          {!semOlho && <OlhoPadrao />}
        </View>
      </View>
      {children ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{children}</View> : null}
    </View>
  );
}

/** Olho de privacidade: quadrado arredondado, claro sobre a faixa e de cartão fora dela. */
export function OlhoPadrao() {
  const { C } = useTema();
  const faixa = useNaFaixa();
  if (faixa) return <PrivacyToggle color="#FFFFFF" bg="rgba(255,255,255,0.13)" borderColor="transparent" size={42} />;
  return <PrivacyToggle color={C.text2} bg={C.surface} borderColor={C.border} size={42} />;
}

/** Botão de ícone do topo, no mesmo formato do olho. */
export function BotaoTopo({ icone: Icone, rotulo, onPress, disabled = false }: { icone: LucideIcon; rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  const faixa = useNaFaixa();
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1,
        backgroundColor: faixa ? 'rgba(255,255,255,0.13)' : C.surface, borderWidth: faixa ? 0 : 1, borderColor: C.border }}>
      <Icone size={19} color={faixa ? '#FFFFFF' : C.text2} strokeWidth={2} />
    </Toque>
  );
}

/** Seta de voltar de detalhes e formulários. */
export function BotaoVoltar({ onPress }: { onPress: () => void }) {
  return <BotaoTopo icone={ChevronLeft} rotulo="Voltar" onPress={onPress} />;
}

/** Botão "+ Criar" do padrão. Na faixa fica branco com texto ameixa (roxo sobre roxo some). */
export function BotaoCriar({ rotulo, onPress, disabled = false, icone: Icone = Plus }: { rotulo: string; onPress: () => void; disabled?: boolean; icone?: LucideIcon }) {
  const { C } = useTema();
  const faixa = useNaFaixa();
  const frente = faixa ? COR_FAIXA : C.sobre;
  return (
    <Toque onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ minHeight: 42, paddingHorizontal: 15, borderRadius: 12, backgroundColor: faixa ? '#FFFFFF' : C.primary, flexDirection: 'row', alignItems: 'center', gap: 7, opacity: disabled ? 0.5 : 1 }}>
      <Icone size={17} color={frente} strokeWidth={2.3} />
      <Text style={{ fontFamily: FONTE.titulo, fontSize: 14, color: frente }}>{rotulo}</Text>
    </Toque>
  );
}

/** Espaço flexível para empurrar as ações da linha 2 para a direita. */
export function Espacador() {
  return <View style={{ flex: 1 }} />;
}

/**
 * Topo de detalhe ou formulário: a mesma faixa, sem a barra de busca, com voltar à esquerda. Serve às
 * telas que se abrem a partir de outra (Novo agendamento, Editar serviço, Nova despesa…).
 */
export function TopoFormulario({ titulo, rotulo, apoio, voltar, acoes, children }: {
  titulo: string; rotulo?: string; apoio?: ReactNode; voltar: () => void; acoes?: ReactNode; children?: ReactNode;
}) {
  return (
    <FaixaTopo semBusca marginBottom={0}>
      <CabecalhoTela titulo={titulo} rotulo={rotulo} apoio={apoio} voltar={voltar} semOlho acoesTopo={acoes}>{children}</CabecalhoTela>
    </FaixaTopo>
  );
}
