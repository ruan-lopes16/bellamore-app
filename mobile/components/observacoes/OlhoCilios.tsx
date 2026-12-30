import { useId } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path } from 'react-native-svg';
import { useTema } from '@/lib/tema';
import { CAIXA_OLHO, desenhoDoOlho, ordemDoOlho } from '@shared/olho-cilios';
import type { MapaCilios } from '@shared/observacoes';
import { F } from '@/components/Pecas';

export const NOME_DO_OLHO = { d: 'Olho direito', e: 'Olho esquerdo' } as const;

/** Olho visto de frente, com um fio para cada ponto da pálpebra. É decorativo: os números dizem tudo. */
export function OlhoCilios({ mm, lado, curvatura }: { mm: number[]; lado: 'd' | 'e'; curvatura?: string }) {
  const { C, escuro } = useTema();
  const recorte = `olho${useId().replace(/\W/g, '')}`;
  const o = desenhoDoOlho(mm, lado, curvatura);
  return (
    <View style={{ width: '100%', aspectRatio: 240 / 128 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox={CAIXA_OLHO}>
        <Defs><ClipPath id={recorte}><Path d={o.contorno} /></ClipPath></Defs>
        <Path d={o.guias} fill="none" stroke={C.text4} strokeDasharray="2 4" opacity={0.55} />
        <Path d={o.contorno} fill={escuro ? '#DCD9E1' : C.bg} stroke={C.text4} strokeWidth={1.4} />
        <G clipPath={`url(#${recorte})`}>
          <Circle cx={o.iris} cy={66} r={29} fill={escuro ? '#73629A' : '#4D3E66'} />
          <Circle cx={o.iris} cy={66} r={13} fill="#17111F" />
          <Circle cx={o.iris + 9} cy={56} r={4.5} fill="#FFFFFF" fillOpacity={0.85} />
        </G>
        <Path d={o.palpebra} fill="none" stroke={C.text} strokeWidth={2.6} strokeLinecap="round" />
        <Path d={o.fios} fill={C.text} />
      </Svg>
    </View>
  );
}

/** Diz onde fica o canto de fora: muda de lado entre os olhos. */
export function CantosDoOlho({ lado }: { lado: 'd' | 'e' }) {
  const { C } = useTema();
  const texto = { fontFamily: F.normal, fontSize: 13, color: C.text3 } as const;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={texto}>{lado === 'd' ? 'fora' : 'dentro'}</Text><Text style={texto}>{lado === 'd' ? 'dentro' : 'fora'}</Text>
    </View>
  );
}

/** Mapping só para leitura: os dois olhos, com o que difere entre eles sublinhado. */
export function MapaDosCilios({ mapa, curvatura }: { mapa: MapaCilios; curvatura?: string }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
      {(['d', 'e'] as const).map(lado => {
        const mm = mapa.iguais ? mapa.d : mapa[lado];
        return (
          <View key={lado} style={{ flex: 1, minWidth: 0, gap: 2 }} accessible accessibilityRole="image"
            accessibilityLabel={`${NOME_DO_OLHO[lado]}, de dentro para fora: ${mm.join(', ')} milímetros`}>
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.text2, textAlign: 'center' }}>{NOME_DO_OLHO[lado]}</Text>
            <OlhoCilios mm={mm} lado={lado} curvatura={curvatura} />
            <View style={{ flexDirection: 'row' }}>
              {ordemDoOlho(lado).map(i => (
                <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                  <View style={{ borderBottomWidth: 2, borderBottomColor: !mapa.iguais && mapa.d[i] !== mapa.e[i] ? C.accent : 'transparent' }}>
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: F.forte, fontSize: 14, letterSpacing: -0.3, color: C.text }}>{mm[i]}</Text>
                  </View>
                </View>
              ))}
            </View>
            <CantosDoOlho lado={lado} />
          </View>
        );
      })}
    </View>
  );
}
