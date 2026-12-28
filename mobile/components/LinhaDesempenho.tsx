import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { formatarMoeda } from '@shared/moeda';
import { rotulosEixoVisiveis } from '@shared/relatorios';
import { usePrivacyStore } from '@/stores/privacyStore';
import { FONTE } from '@/lib/fontes';
import { useTema } from '@/lib/tema';

interface Props {
  atual: number[];
  anterior: number[];
  totalDias: number;
  rotuloAtual: string;
  rotuloAnterior: string;
  altura?: number;
}

/** Receita acumulada em escala comum. Um toque revela o dia e as ações de
 * acessibilidade permitem percorrer a mesma série sem depender da posição. */
export function LinhaDesempenho({ atual, anterior, totalDias, rotuloAtual, rotuloAnterior, altura = 108 }: Props) {
  const { C } = useTema();
  const [W, setW] = useState(0);
  const [selecao, selecionar] = useState<{ mes: string; indice: number }>();
  const privado = usePrivacyStore(s => s.hidden);
  const dias = Math.max(totalDias, anterior.length, atual.length, 2);
  const max = Math.max(1, ...atual, ...anterior) * 1.06;
  const x = (i: number) => 5 + (i / (dias - 1)) * (W - 10);
  const y = (v: number) => altura - 5 - (v / max) * (altura - 10);
  const caminho = (serie: number[]) => serie.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const ultimo = atual.length - 1;
  const limitar = (i: number) => Math.max(0, Math.min(dias - 1, i));
  const selecionado = selecao?.mes === rotuloAtual;
  const dia = limitar(selecionado ? selecao.indice : ultimo);
  const valor = atual[dia] ?? anterior[dia];
  const dado = (v?: number) => v == null ? '—' : formatarMoeda(v);
  const legenda = (rotulo: string, v?: number) => selecionado ? rotulo.slice(0, 3) + ' ' + dado(v) : rotulo;
  const apontar = (i: number) => selecionar({ mes: rotuloAtual, indice: limitar(i) });

  if (privado) return (
    <View style={{ minHeight: altura + 48, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={{ fontFamily: FONTE.media, fontSize: 14, color: C.text3 }}>Gráfico oculto</Text>
    </View>
  );
  return (
    <View style={{ marginTop: 14 }}>
      <Pressable style={{ height: altura + 22 }} onLayout={e => setW(e.nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel="Receita acumulada por dia"
        accessibilityValue={{ min: 1, max: dias, now: dia + 1, text: 'Dia ' + (dia + 1) + ', ' + rotuloAtual + ' ' + dado(atual[dia]) + ', ' + rotuloAnterior + ' ' + dado(anterior[dia]) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => apontar(dia + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
        onPress={e => {
          const i = limitar(Math.round((e.nativeEvent.locationX - 5) / Math.max(1, W - 10) * (dias - 1)));
          if (selecionado && dia === i) selecionar(undefined);
          else apontar(i);
        }}>
        {W > 10 && <View pointerEvents="none">
          <Svg width={W} height={altura}>
            {[5, altura / 2, altura - 5].map(v => <Line key={v} x1={0} y1={v} x2={W} y2={v} stroke={C.border} strokeDasharray="3 4" />)}
            {anterior.length > 1 && <Path d={caminho(anterior)} fill="none" stroke={C.text4} strokeWidth={1.7} strokeDasharray="5 4" />}
            {atual.length > 1 && <>
              <Path d={caminho(atual) + ' L' + x(ultimo) + ' ' + altura + ' L5 ' + altura + ' Z'} fill={C.accent} fillOpacity={0.14} />
              <Path d={caminho(atual)} fill="none" stroke={C.accent} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            </>}
            {selecionado && <Line x1={x(dia)} x2={x(dia)} y1={0} y2={altura} stroke={C.text3} strokeWidth={1} />}
            {valor != null && <Circle cx={x(dia)} cy={y(valor)} r={4} stroke={C.surface} strokeWidth={2} fill={C.accent} />}
          </Svg>
          {rotulosEixoVisiveis(dias, 10).map(i => <Text key={i} style={{ position: 'absolute', top: altura + 4,
            left: Math.max(0, Math.min(W - 18, x(i) - 9)), width: 18, textAlign: 'center', fontFamily: FONTE.media, color: C.text3, fontSize: 12 }}>
            {String(i + 1).padStart(2, '0')}
          </Text>)}
        </View>}
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
        {selecionado && <Text style={{ color: C.text, fontSize: 13, fontFamily: FONTE.titulo }}>Dia {dia + 1}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 15, height: 3, borderRadius: 2, backgroundColor: C.accent }} />
          <Text style={{ fontFamily: FONTE.media, fontSize: 13, color: C.text2, textTransform: 'capitalize' }}>{legenda(rotuloAtual, atual[dia])}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Svg width={16} height={3}><Line x1={0} x2={16} y1={1.5} y2={1.5} strokeWidth={2} strokeDasharray="4 3" stroke={C.text4} /></Svg>
          <Text style={{ fontFamily: FONTE.media, fontSize: 13, color: C.text2, textTransform: 'capitalize' }}>{legenda(rotuloAnterior, anterior[dia])}</Text>
        </View>
      </View>
    </View>
  );
}
