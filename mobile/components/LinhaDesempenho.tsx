/**
 * @file LinhaDesempenho.tsx
 * Linha de desempenho do card roxo (Dashboard da dona e Início da profissional), igual ao web
 * `components/LinhaDesempenho.tsx`: receita acumulada dia a dia do mês exibido (linha cheia + área)
 * contra o mês anterior (tracejada), no mesmo eixo de dias. Ocupa toda a largura do card.
 */
import { useState } from 'react';
import { View, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export function LinhaDesempenho({ atual, anterior, totalDias, rotuloAtual, rotuloAnterior, altura = 70 }: {
  atual: number[];
  anterior: number[];
  totalDias: number;
  rotuloAtual: string;
  rotuloAnterior: string;
  altura?: number;
}) {
  const [W, setW] = useState(0);
  const H = altura, PAD = 4;
  const dias = Math.max(totalDias, anterior.length, atual.length, 2);
  const max = Math.max(1, ...atual, ...anterior);
  const x = (i: number) => (i / (dias - 1)) * W;
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2);
  const caminho = (serie: number[]) => serie.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const ultimo = atual.length - 1;

  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ height: H }} onLayout={e => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`Linha de desempenho: receita acumulada em ${rotuloAtual} comparada a ${rotuloAnterior}`}>
        {W > 0 && (
          <Svg width={W} height={H}>
            {anterior.length > 1 && (
              <Path d={caminho(anterior)} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={1.5} strokeDasharray="4 4" />
            )}
            {atual.length > 1 && (
              <>
                <Path d={`${caminho(atual)} L${x(ultimo).toFixed(1)} ${H} L0 ${H} Z`} fill="rgba(139,92,240,0.35)" />
                <Path d={caminho(atual)} fill="none" stroke="#C9B3FF" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: '#C9B3FF' }} />
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10.5, color: 'rgba(255,255,255,0.65)', textTransform: 'capitalize' }}>{rotuloAtual}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.5)' }} />
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10.5, color: 'rgba(255,255,255,0.65)', textTransform: 'capitalize' }}>{rotuloAnterior}</Text>
        </View>
      </View>
    </View>
  );
}
