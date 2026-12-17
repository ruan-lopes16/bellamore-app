import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { linhasMudanca, TITULO_HISTORICO, type AlteracaoComanda } from '@shared/comanda-alteracoes';
import { rotuloDataHoraBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { useTema } from '@/lib/tema';

/** Histórico de alterações da comanda fechada (110), recolhido. Sem alterações não aparece. Igual ao web. */
export function HistoricoAlteracoes({ alteracoes }: { alteracoes: AlteracaoComanda[] }) {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  if (alteracoes.length === 0) return null;
  const texto = { fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 } as const;
  return (
    <View style={{ marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <TouchableOpacity onPress={() => setAberto(a => !a)} activeOpacity={0.7}
        accessibilityRole="button" accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{TITULO_HISTORICO} · {alteracoes.length}</Text>
        <ChevronRight size={16} color={C.text3} style={{ transform: [{ rotate: aberto ? '90deg' : '0deg' }] }} />
      </TouchableOpacity>
      {aberto && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 12 }}>
          {alteracoes.map(a => (
            <View key={a.id} style={{ gap: 2 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text2 }}>
                {rotuloDataHoraBRT(a.feitaEm)} · {a.autor}
              </Text>
              {a.mudancas.map(m => <Text key={`${m.tipo}-${m.id}`} style={texto}>{linhasMudanca(m)}</Text>)}
              {a.totalAntes !== a.totalDepois && (
                <Text style={texto}>Total: {formatarMoeda(a.totalAntes)} → {formatarMoeda(a.totalDepois)}</Text>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
