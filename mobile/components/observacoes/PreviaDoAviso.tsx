import { Text, View } from 'react-native';
import { useTema } from '@/lib/tema';
import type { LinhaResumo } from '@shared/observacoes';
import { F } from '@/components/Pecas';

/** Como o aviso chega no celular. `titulo` e `apoio` seguem `shared/lembretes.ts`. */
export function PreviaDoAviso({ titulo, apoio, linhas }: { titulo: string; apoio: string; linhas: LinhaResumo[] }) {
  const { C } = useTema();
  const linha = { fontFamily: F.normal, fontSize: 14, lineHeight: 19, color: C.text2 } as const;
  return (
    <View accessible style={{ gap: 2, padding: 13, borderRadius: 15, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 4 }}>
        <View style={{ width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary }}>
          <Text style={{ fontFamily: F.forte, fontSize: 12.5, lineHeight: 14, color: C.sobre }}>B</Text>
        </View>
        <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 13, color: C.text3 }}>Bellamore</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>agora</Text>
      </View>
      <Text style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{titulo}</Text>
      <Text style={linha}>{apoio}</Text>
      {linhas.map((l, i) => <Text key={i} style={l.tipo === 'andamento' ? { ...linha, fontFamily: F.semi, color: C.text } : linha}>{l.texto}</Text>)}
    </View>
  );
}
