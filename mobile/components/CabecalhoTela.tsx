/**
 * @file CabecalhoTela.tsx
 * Cabeçalho padrão das telas do app (padrão 2026-12, igual ao web `components/CabecalhoTela.tsx`):
 * - linha 1: rótulo pequeno opcional + título + no máximo uma linha de apoio; à direita, ações do
 *   topo (opcional) e o olho, sempre no canto direito;
 * - linha 2 (children): seletor de período à esquerda, ações à direita, "+ Criar" por último.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { View, Text, TouchableOpacity, StatusBar, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BuscaGlobal } from '@/components/BuscaGlobal';
import { Plus } from 'lucide-react-native';
import { PrivacyToggle } from '@/components/Secret';
import { useTema } from '@/lib/tema';

/** Ameixa da faixa do topo (a mesma da lateral do web). */
export const COR_FAIXA = '#2C1750';
const NaFaixa = createContext(false);
/** true dentro da FaixaTopo: botões e textos do topo usam a versão clara. */
export function useNaFaixa() { return useContext(NaFaixa); }

/**
 * Faixa roxa do topo (redesign Fichário, 2026-12): ocupa a largura toda, desce até a barra de
 * status e leva o cabeçalho (e o que vier na linha 2) em branco sobre ameixa.
 */
export function FaixaTopo({ children, marginBottom = 12 }: { children: ReactNode; marginBottom?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <NaFaixa.Provider value>
      <StatusBar barStyle="light-content" backgroundColor={COR_FAIXA} />
      <View style={{ backgroundColor: COR_FAIXA, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 14, marginBottom }}>
        <BuscaGlobal />
        {children}
      </View>
    </NaFaixa.Provider>
  );
}

/**
 * Abas principais no pé da faixa roxa (protótipo `.mtop .tabs`): texto lilás, a ativa em branco
 * com traço branco embaixo. Rola na horizontal quando não cabe.
 */
export function AbasFaixa({ tabs, active, onChange }: {
  tabs: { key: string; label: string }[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
      style={{ marginTop: 14, marginBottom: -14, marginHorizontal: -16 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 18 }}>
      {tabs.map(t => {
        const on = t.key === active;
        return (
          <TouchableOpacity key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ paddingTop: 6, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: on ? '#fff' : 'transparent' }}>
            <Text style={{ fontFamily: on ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', fontSize: 13.5, color: on ? '#fff' : '#C9BBE2' }}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function CabecalhoTela({ titulo, rotulo, apoio, acoesTopo, semOlho = false, children, marginBottom = 18 }: {
  titulo: string;
  rotulo?: string;
  /** Uma linha de apoio, no máximo. */
  apoio?: ReactNode;
  /** Botões redondos ao lado do olho (ex.: Exportar quando a linha 2 não tem espaço). */
  acoesTopo?: ReactNode;
  semOlho?: boolean;
  /** Linha 2: período à esquerda, ações à direita. */
  children?: ReactNode;
  marginBottom?: number;
}) {
  const { C } = useTema();
  const faixa = useNaFaixa();
  return (
    <View style={{ gap: 12, marginBottom: faixa ? 0 : marginBottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {rotulo ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: faixa ? '#B9A9D6' : C.text3, marginBottom: 2 }}>
              {rotulo}
            </Text>
          ) : null}
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: faixa ? '#fff' : C.text, letterSpacing: -0.3, lineHeight: 28 }}>{titulo}</Text>
          {apoio ? (
            typeof apoio === 'string'
              ? <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: faixa ? '#C9BBE2' : C.text3, marginTop: 3 }}>{apoio}</Text>
              : apoio
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {acoesTopo}
          {!semOlho && <OlhoPadrao />}
        </View>
      </View>
      {children ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{children}</View>
      ) : null}
    </View>
  );
}

/** Olho de privacidade no formato do padrão (40px redondo, fundo de cartão). */
export function OlhoPadrao() {
  const { C } = useTema();
  const faixa = useNaFaixa();
  if (faixa) return <PrivacyToggle color="#fff" bg="rgba(255,255,255,0.1)" borderColor="transparent" size={40} redondo />;
  return <PrivacyToggle color={C.text2} bg={C.surface} borderColor={C.border} size={40} redondo />;
}

/** Botão "+ Criar" do padrão (pílula roxa). */
export function BotaoCriar({ rotulo, onPress, disabled = false }: { rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  // Na faixa roxa o botão fica branco com texto ameixa (roxo sobre roxo some).
  const faixa = useNaFaixa();
  const fundo = faixa ? '#fff' : C.primary;
  const frente = faixa ? COR_FAIXA : '#fff';
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: fundo, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: disabled ? 0.5 : 1 }}>
      <Plus size={15} color={frente} strokeWidth={2.5} />
      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: frente }}>{rotulo}</Text>
    </TouchableOpacity>
  );
}

/** Espaço flexível para empurrar as ações da linha 2 para a direita. */
export function Espacador() {
  return <View style={{ flex: 1 }} />;
}
