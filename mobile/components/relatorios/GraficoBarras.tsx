/**
 * Faturamento ao longo do período, em barras, com a linha da média (igual ao web). Tocar ou arrastar o dedo
 * lê cada barra; no gráfico por dia, dá para abrir o dia na Agenda.
 */
import { useState } from 'react';
import { Text, View, type GestureResponderEvent } from 'react-native';
import { SecretText } from '@/components/Secret';
import { Atalho, F, Tracejado } from '@/components/Pecas';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTema } from '@/lib/tema';
import { formatarMoeda } from '@shared/moeda';
import { rotulosEixoVisiveis } from '@shared/relatorios';

const ALTURA = 140;

export type Barra = { chave: string; rotulo: string; valor: number; /** Por extenso, para a leitura: 'Sex, 12/12'. */ nome: string };

export function GraficoBarras({ barras, media, emCurso, onAbrir }: {
  barras: Barra[];
  media: number;
  /** Índice da barra que ainda não fechou (mais clara: não é queda). −1 = nenhuma. */
  emCurso: number;
  onAbrir?: (chave: string) => void;
}) {
  const { C } = useTema();
  const hidden = usePrivacyStore(e => e.hidden);
  const [apontada, setApontada] = useState<number | null>(null);
  const [largura, setLargura] = useState(0);
  const maior = Math.max(...barras.map(b => b.valor), 1);
  const melhor = barras.reduce((m, b, i) => (b.valor > barras[m].valor ? i : m), 0);
  const alvo = apontada ?? melhor;
  const lida = barras[alvo];
  // Com muitas barras (mês por dia), só uma parte dos rótulos aparece para não se sobrepor.
  const visiveis = new Set(rotulosEixoVisiveis(barras.length, 8));
  const ler = (e: GestureResponderEvent) => {
    if (largura > 0) setApontada(Math.max(0, Math.min(barras.length - 1, Math.floor((e.nativeEvent.locationX / largura) * barras.length))));
  };

  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
      <View onLayout={e => setLargura(e.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onResponderGrant={ler} onResponderMove={ler}
        accessible accessibilityRole="adjustable" accessibilityLabel="Faturamento, barra por barra"
        accessibilityValue={{ text: `${lida.nome}${hidden ? '' : `: ${formatarMoeda(lida.valor)}`}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => setApontada(Math.max(0, Math.min(barras.length - 1, alvo + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
        <View pointerEvents="none" style={{ height: ALTURA, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1, borderBottomColor: C.border }}>
          {barras.map((b, i) => (
            <View key={b.chave} style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
              <View style={{ width: '70%', maxWidth: 40, height: b.valor > 0 ? Math.max(3, (b.valor / maior) * (ALTURA - 4)) : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: C.accent, opacity: apontada === i ? 1 : i === emCurso ? 0.4 : apontada === null ? 0.85 : 0.6 }} />
            </View>
          ))}
          {media > 0 && barras.length > 1 && (
            <Tracejado cor={C.text3} style={{ position: 'absolute', left: 0, right: 0, bottom: (media / maior) * (ALTURA - 4) }} />
          )}
        </View>
        <View pointerEvents="none" style={{ height: 20 }}>
          {largura > 0 && barras.map((b, i) => visiveis.has(i) && (
            <Text key={b.chave} numberOfLines={1} style={{ position: 'absolute', top: 4, width: 56, left: Math.max(0, Math.min(largura - 56, ((i + 0.5) / barras.length) * largura - 28)), textAlign: i === 0 && barras.length > 8 ? 'left' : i === barras.length - 1 && barras.length > 8 ? 'right' : 'center', fontFamily: F.normal, fontSize: 12, color: C.text3 }}>{b.rotulo}</Text>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, marginTop: 6 }}>
        <Text accessibilityLiveRegion="polite" style={{ flex: 1, fontFamily: F.normal, fontSize: 14, color: C.text2 }}>
          {apontada === null && barras.length > 1 ? 'Melhor: ' : ''}{lida.nome}{'  '}
          <SecretText style={{ fontFamily: F.forte, fontSize: 14, color: C.text }}>{formatarMoeda(lida.valor)}</SecretText>
          {alvo === emCurso && <Text style={{ color: C.text3 }}>{'  '}ainda em andamento</Text>}
        </Text>
        {onAbrir && <Atalho texto="Ver na Agenda" onPress={() => onAbrir(lida.chave)} />}
      </View>
    </View>
  );
}
