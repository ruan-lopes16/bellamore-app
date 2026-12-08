/**
 * @file CabecalhoTela.tsx
 * Cabeçalho padrão das telas do app (padrão 2026-12, igual ao web `components/CabecalhoTela.tsx`):
 * - linha 1: rótulo pequeno opcional + título + no máximo uma linha de apoio; à direita, ações do
 *   topo (opcional) e o olho, sempre no canto direito;
 * - linha 2 (children): seletor de período à esquerda, ações à direita, "+ Criar" por último.
 */
import type { ReactNode } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Plus } from 'lucide-react-native';
import { PrivacyToggle } from '@/components/Secret';
import { useTema } from '@/lib/tema';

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
  return (
    <View style={{ gap: 12, marginBottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {rotulo ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10.5, color: C.text3, textTransform: 'uppercase', letterSpacing: 1.3, marginBottom: 2 }}>
              {rotulo}
            </Text>
          ) : null}
          <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 28, color: C.text, letterSpacing: -0.3, lineHeight: 32 }}>{titulo}</Text>
          {apoio ? (
            typeof apoio === 'string'
              ? <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3, marginTop: 3 }}>{apoio}</Text>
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
  return <PrivacyToggle color={C.text2} bg={C.surface} borderColor={C.border} size={40} redondo />;
}

/** Botão "+ Criar" do padrão (pílula roxa). */
export function BotaoCriar({ rotulo, onPress, disabled = false }: { rotulo: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ height: 40, paddingHorizontal: 16, borderRadius: 999, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: disabled ? 0.5 : 1 }}>
      <Plus size={15} color="#fff" strokeWidth={2.5} />
      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: '#fff' }}>{rotulo}</Text>
    </TouchableOpacity>
  );
}

/** Espaço flexível para empurrar as ações da linha 2 para a direita. */
export function Espacador() {
  return <View style={{ flex: 1 }} />;
}
