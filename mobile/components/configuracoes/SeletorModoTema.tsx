/** Modo escuro (Configurações → Aparência): Claro / Escuro / Sistema, salvo no aparelho na hora. */
import { Text, View } from 'react-native';
import { MODOS_TEMA } from '@shared/tema';
import { Toque } from '@/components/Toque';
import { F } from '@/components/Pecas';
import { PALETA_CLARA, PALETA_ESCURA, usePreferenciaTema, useTema, type Paleta } from '@/lib/tema';

/** Tela em miniatura com as cores do tema, para escolher pelo que se vê. */
function Miniatura({ P }: { P: Paleta }) {
  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <View style={{ height: 15, backgroundColor: P.faixa }} />
      <View style={{ padding: 7, gap: 5 }}>
        <View style={{ height: 14, borderRadius: 4, backgroundColor: P.surface, borderWidth: 1, borderColor: P.border }} />
        <View style={{ height: 6, width: '70%', borderRadius: 3, backgroundColor: P.text4 }} />
        <View style={{ height: 9, width: '50%', borderRadius: 4, backgroundColor: P.primary }} />
      </View>
    </View>
  );
}

export function SeletorModoTema() {
  const { C } = useTema();
  const { modo, definirModo } = usePreferenciaTema();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {MODOS_TEMA.map(m => {
          const ativo = modo === m.valor;
          return (
            <Toque key={m.valor} onPress={() => void definirModo(m.valor)} accessibilityRole="button" accessibilityLabel={`Tema ${m.rotulo.toLowerCase()}`} accessibilityState={{ selected: ativo }}
              style={{ flex: 1, borderRadius: 14, borderWidth: 2, borderColor: ativo ? C.accent : C.border, backgroundColor: ativo ? C.primarySoft : C.surface, padding: 6, gap: 6 }}>
              <View accessible={false} style={{ height: 66, borderRadius: 9, overflow: 'hidden', flexDirection: 'row' }}>
                {m.valor !== 'escuro' && <Miniatura P={PALETA_CLARA} />}
                {m.valor !== 'claro' && <Miniatura P={PALETA_ESCURA} />}
              </View>
              <Text style={{ textAlign: 'center', paddingBottom: 3, fontFamily: ativo ? F.forte : F.medio, fontSize: 14, color: ativo ? C.primaryTexto : C.text2 }}>{m.rotulo}</Text>
            </Toque>
          );
        })}
      </View>
      <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>
        Sistema acompanha o ajuste do aparelho. A escolha vale só neste celular.
      </Text>
    </View>
  );
}
