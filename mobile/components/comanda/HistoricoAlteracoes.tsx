import { useState } from 'react';
import { Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { linhasMudanca, TITULO_HISTORICO, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';

/** Histórico de alterações da comanda fechada (110), recolhido. Sem alterações não aparece. Igual ao web. */
export function HistoricoAlteracoes({ alteracoes }: { alteracoes: AlteracaoComanda[] }) {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  if (alteracoes.length === 0) return null;
  const texto = { fontFamily: 'Schibsted_400Regular', fontSize: 13.5, color: C.text3 } as const;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.linha }}>
      <Toque onPress={() => setAberto(a => !a)} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 50, paddingHorizontal: 16 }}>
        <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 14.5, color: C.text }}>{TITULO_HISTORICO} ({alteracoes.length})</Text>
        <View style={{ transform: [{ rotate: aberto ? '90deg' : '0deg' }] }}><ChevronRight size={16} color={C.text3} /></View>
      </Toque>
      {aberto && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 12 }}>
          {alteracoes.map(a => (
            <View key={a.id} style={{ gap: 2 }}>
              <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 13.5, color: C.text2 }}>
                {rotuloDataHoraBRT(a.feitaEm)}, {a.autor}
              </Text>
              {a.mudancas.map(m => <Text key={`${m.tipo}-${m.id}`} style={texto}>{linhasMudanca(m)}</Text>)}
              {a.totalAntes !== a.totalDepois && (
                <Text style={texto}>Total de {formatarMoeda(a.totalAntes)} para {formatarMoeda(a.totalDepois)}</Text>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
