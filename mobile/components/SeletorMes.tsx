/**
 * @file SeletorMes.tsx
 * Pílula de período do padrão 2026-12 (igual ao web `components/SeletorMes.tsx`): setas de 34px e o
 * rótulo no meio. `onSeguinte` nulo = já no período atual (seta desligada).
 */
import { View, Text } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';

export function SeletorMes({ rotulo, onAnterior, onSeguinte, anteriorDesligado = false, ocupado = false, onRotulo }: {
  rotulo: string;
  onAnterior: () => void;
  onSeguinte: (() => void) | null;
  anteriorDesligado?: boolean;
  ocupado?: boolean;
  /** Toque no rótulo (ex.: abrir o calendário). */
  onRotulo?: () => void;
}) {
  const { C } = useTema();
  const seta = (desligada: boolean) => ({
    width: 36, height: 36, borderRadius: 18, alignItems: 'center' as const, justifyContent: 'center' as const, opacity: desligada ? 0.3 : 1,
  });
  const Rotulo = (
    <View style={{ minWidth: 128, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {/* Carregando: só esmaece o rótulo (um indicador ao lado mudaria a largura e as setas "dançariam"). */}
      <Text numberOfLines={1} style={{ fontFamily: 'Schibsted_700Bold', fontSize: 14, color: C.text, textAlign: 'center', textTransform: 'capitalize', opacity: ocupado ? 0.6 : 1 }}>{rotulo}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 2, paddingVertical: 2 }}>
      <Toque onPress={onAnterior} disabled={anteriorDesligado} accessibilityLabel="Período anterior" style={seta(anteriorDesligado)}>
        <ChevronLeft size={18} color={C.text2} />
      </Toque>
      {onRotulo
        ? <Toque onPress={onRotulo} accessibilityRole="button" accessibilityLabel={`${rotulo}, abrir calendário`}>{Rotulo}</Toque>
        : Rotulo}
      <Toque onPress={onSeguinte ?? undefined} disabled={!onSeguinte} accessibilityLabel="Próximo período" style={seta(!onSeguinte)}>
        <ChevronRight size={18} color={C.text2} />
      </Toque>
    </View>
  );
}
