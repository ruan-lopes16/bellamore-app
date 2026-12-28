/** Últimos seis meses (igual ao web): faturamento de cada mês com o lucro dentro da mesma barra. Tocar abre o mês. */
import { Text, View } from 'react-native';
import { Toque } from '@/components/Toque';
import { SecretText } from '@/components/Secret';
import { usePrivacyStore } from '@/stores/privacyStore';
import { F } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import type { PontoEvolucao } from '@shared/kpis-financeiros';
import { formatarMoeda } from '@shared/moeda';
import { rotuloMesAno } from '@shared/periodos';
import { valorCurto } from '@shared/valor-curto';

const ALTURA = 130;

export function SeisMeses({ pontos, atual, onMes }: { pontos: PontoEvolucao[]; atual: string; onMes: (chave: string) => void }) {
  const { C } = useTema();
  const hidden = usePrivacyStore(e => e.hidden);
  const maior = Math.max(...pontos.map(p => p.bruto), 1);
  const lido = pontos.find(p => p.chave === atual);
  const leitura = lido ? [
    ['Bruto', lido.bruto], ['Comissões', lido.comissoes], ['Despesas', lido.despesas], ['Lucro', lido.lucro],
  ] as const : [];
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {pontos.map(p => {
          const on = p.chave === atual;
          const altura = Math.max(2, (Math.max(0, p.bruto) / maior) * ALTURA);
          const parte = p.bruto > 0 ? Math.max(0, Math.min(1, p.lucro / p.bruto)) : 0;
          return (
            <Toque key={p.chave} onPress={() => onMes(p.chave)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${rotuloMesAno(p.chave)}${hidden ? '' : `: faturamento ${formatarMoeda(p.bruto)}, lucro ${formatarMoeda(p.lucro)}`}`}
              style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: on ? F.forte : F.semi, fontSize: 12, color: on ? C.text : C.text2 }}>{valorCurto(p.bruto)}</SecretText>
              <View style={{ width: '100%', height: ALTURA, alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomColor: C.border }}>
                <View style={{ width: '78%', height: altura, borderTopLeftRadius: 7, borderTopRightRadius: 7, overflow: 'hidden', justifyContent: 'flex-end' }}>
                  <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: C.accent, opacity: 0.24 }} />
                  <View style={{ height: altura * parte, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: C.accent, opacity: on ? 1 : 0.6 }} />
                </View>
              </View>
              <Text style={{ fontFamily: on ? F.forte : F.normal, fontSize: 13, color: on ? C.text : C.text3, textTransform: 'capitalize' }}>{p.rotulo}</Text>
            </Toque>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 18, marginTop: 14 }}>
        {([['Faturamento', 0.24], ['Lucro', 1]] as const).map(([rotulo, opacity]) => (
          <View key={rotulo} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: C.accent, opacity }} />
            <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{rotulo}</Text>
          </View>
        ))}
      </View>
      {lido && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.linha }}>
          {leitura.map(([rotulo, valor]) => (
            <View key={rotulo} style={{ width: '50%' }}>
              <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{rotulo}</Text>
              <SecretText style={{ fontFamily: F.forte, fontSize: 14.5, color: valor < 0 ? C.rose : C.text }}>{formatarMoeda(valor)}</SecretText>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
