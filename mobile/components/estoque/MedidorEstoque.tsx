import { View } from 'react-native';
import { useTema } from '@/lib/tema';

/** Barra do saldo com um traço no mínimo: âmbar quando está no mínimo ou abaixo dele (igual ao web). */
export function MedidorEstoque({ atual, minimo }: { atual: number; minimo: number }) {
  const { C } = useTema();
  const escala = minimo > 0 ? minimo * 3 : Math.max(atual, 1);
  const pct = Math.max(0, Math.min(100, (atual / escala) * 100));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 7, borderRadius: 4, backgroundColor: C.trilho, marginVertical: 4 }}>
      <View style={{ width: `${pct}%`, height: 7, borderRadius: 4, backgroundColor: minimo > 0 && atual <= minimo ? C.amber : C.green }} />
      {minimo > 0 && <View style={{ position: 'absolute', left: '33.33%', top: -3, bottom: -3, width: 2, borderRadius: 1, backgroundColor: C.text2 }} />}
    </View>
  );
}
