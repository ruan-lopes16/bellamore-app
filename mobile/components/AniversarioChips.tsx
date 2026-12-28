import { View, Text, ScrollView } from 'react-native';
import { diasNoMes } from '@shared/clientes';
import { Campo, F } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/**
 * Seletor de aniversário (só mês e dia, como no web): duas fileiras horizontais
 * de chips. Tocar no chip já selecionado limpa a escolha.
 * `mes` e `dia` são strings ("1".."12" / "1".."31"); vazio = não informado.
 */
export default function AniversarioChips({ mes, dia, onMes, onDia }: {
  mes: string; dia: string;
  onMes: (v: string) => void; onDia: (v: string) => void;
}) {
  const { C } = useTema();
  const chip = (ativo: boolean) => ({
    minWidth: 44, minHeight: 40, paddingHorizontal: 13, borderRadius: 20, marginRight: 8, alignItems: 'center' as const, justifyContent: 'center' as const,
    backgroundColor: ativo ? C.primarySoft : C.surface,
    borderWidth: 1, borderColor: ativo ? C.accent : C.border,
  });
  const txt = (ativo: boolean) => ({
    fontFamily: ativo ? F.forte : F.medio, fontSize: 14, color: ativo ? C.primaryTexto : C.text2,
  });

  return (
    <View style={{ gap: 16 }}>
      <Campo titulo="Aniversário (mês)">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginRight: -16 }}>
        {MESES.map((nome, i) => {
          const v = String(i + 1);
          const ativo = mes === v;
          return (
            <Toque key={v} onPress={() => { onMes(ativo ? '' : v); if (!ativo && dia && Number(dia) > diasNoMes(v)) onDia(''); }} accessibilityRole="button" accessibilityState={{ selected: ativo }} style={chip(ativo)}>
              <Text style={txt(ativo)}>{nome}</Text>
            </Toque>
          );
        })}
      </ScrollView>
      </Campo>
      <Campo titulo="Aniversário (dia)">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginRight: -16 }}>
        {Array.from({ length: diasNoMes(mes) }, (_, i) => String(i + 1)).map((v) => {
          const ativo = dia === v;
          return (
            <Toque key={v} onPress={() => onDia(ativo ? '' : v)} accessibilityRole="button" accessibilityState={{ selected: ativo }} style={chip(ativo)}>
              <Text style={txt(ativo)}>{v}</Text>
            </Toque>
          );
        })}
      </ScrollView>
      </Campo>
    </View>
  );
}
