/** Quando o estúdio enche (igual ao web): dia da semana por hora; quanto mais cheia a cor, mais atendimentos. */
import { useState } from 'react';
import { Text, View, type GestureResponderEvent } from 'react-native';
import { F } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import { DIAS_SEMANA_ABREV } from '@shared/periodos';
import type { MapaHorarios as Mapa } from '@shared/relatorios';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const LINHA = 26;
const COLUNA_DIA = 36;

export function MapaHorarios({ mapa }: { mapa: Mapa }) {
  const { C } = useTema();
  const [lida, setLida] = useState<{ dia: number; hora: number } | null>(null);
  const [largura, setLargura] = useState(0);
  const alvo = lida ?? mapa.pico;
  const n = alvo ? mapa.celulas[`${alvo.dia}-${alvo.hora}`] ?? 0 : 0;
  const texto = alvo ? `${lida ? '' : 'Pico: '}${DIAS[alvo.dia]}, ${alvo.hora}h` : '';
  const ler = (e: GestureResponderEvent) => {
    if (largura <= 0) return;
    const coluna = Math.floor((e.nativeEvent.locationX / largura) * mapa.horas.length);
    const linha = Math.floor(e.nativeEvent.locationY / LINHA);
    const hora = mapa.horas[Math.max(0, Math.min(mapa.horas.length - 1, coluna))];
    const dia = mapa.dias[Math.max(0, Math.min(mapa.dias.length - 1, linha))];
    setLida({ dia, hora });
  };
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
      <View style={{ flexDirection: 'row', paddingLeft: COLUNA_DIA, marginBottom: 4 }}>
        {mapa.horas.map(h => <Text key={h} style={{ flex: 1, textAlign: 'center', fontFamily: F.normal, fontSize: 12, color: C.text3 }}>{h}</Text>)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: COLUNA_DIA }}>
          {mapa.dias.map(d => <Text key={d} style={{ height: LINHA, lineHeight: LINHA - 2, fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{DIAS_SEMANA_ABREV[d]}</Text>)}
        </View>
        <View style={{ flex: 1 }} onLayout={e => setLargura(e.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onResponderGrant={ler} onResponderMove={ler}
          accessible accessibilityRole="image" accessibilityLabel={`Atendimentos por dia da semana e hora. ${texto}: ${n}`}>
          {mapa.dias.map(d => (
            <View key={d} pointerEvents="none" style={{ flexDirection: 'row', height: LINHA }}>
              {mapa.horas.map(h => {
                const v = mapa.maior > 0 ? (mapa.celulas[`${d}-${h}`] ?? 0) / mapa.maior : 0;
                const on = alvo?.dia === d && alvo.hora === h;
                return (
                  <View key={h} style={{ flex: 1, padding: 1.5 }}>
                    <View style={{ flex: 1, borderRadius: 5, backgroundColor: C.trilho, borderWidth: on ? 1.5 : 0, borderColor: C.text, overflow: 'hidden' }}>
                      <View style={{ flex: 1, backgroundColor: C.accent, opacity: v }} />
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
        {alvo && (
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.normal, fontSize: 14, color: C.text2 }}>
            {texto}{'  '}<Text style={{ fontFamily: F.forte, color: C.text }}>{n} {n === 1 ? 'atendimento' : 'atendimentos'}</Text>
          </Text>
        )}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>Vazio</Text>
          <View style={{ flexDirection: 'row', borderRadius: 4, overflow: 'hidden', backgroundColor: C.trilho }}>
            {[0, 0.25, 0.5, 0.75, 1].map(o => <View key={o} style={{ width: 11, height: 9, backgroundColor: C.accent, opacity: o }} />)}
          </View>
          <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>Cheio</Text>
        </View>
      </View>
    </View>
  );
}
