/** O que a cliente pagou em cada forma e, no cartão, quanto cai na conta (igual ao web). */
import { Text, View } from 'react-native';
import { SecretText } from '@/components/Secret';
import { METODOS_PAGAMENTO } from '@/components/comanda/PagamentosEditor';
import { F } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import type { FormaDoMes } from '@shared/demonstrativo-financeiro';
import { formatarMoeda } from '@shared/moeda';

/** Nome e ícone de uma forma de pagamento, inclusive as que a tela não oferece para escolher. */
export const infoMetodo = (metodo: string) => METODOS_PAGAMENTO.find(m => m.key === metodo) ?? { key: metodo, label: metodo, icone: METODOS_PAGAMENTO[1].icone };

export function FormasPagamento({ formas }: { formas: FormaDoMes[] }) {
  const { C } = useTema();
  if (formas.length === 0) {
    return <Text style={{ paddingHorizontal: 16, paddingBottom: 16, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>Os pagamentos das comandas e vendas deste período aparecem aqui.</Text>;
  }
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: 4, gap: 14 }}>
      {formas.map(f => {
        const { label, icone: Icone } = infoMetodo(f.metodo);
        return (
          <View key={f.metodo}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icone size={17} color={C.text2} strokeWidth={2} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{label}</Text>
                <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{f.quantidade} {f.quantidade === 1 ? 'transação' : 'transações'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text>
                  <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(f.valor)}</SecretText>
                  <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>  {f.percentual}%</Text>
                </Text>
                {f.valor - f.liquido > 0.009 && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>caem <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{formatarMoeda(f.liquido)}</SecretText></Text>}
              </View>
            </View>
            <View style={{ height: 7, borderRadius: 4, backgroundColor: C.trilho, marginTop: 7 }}>
              <View style={{ width: `${f.percentual}%`, height: 7, borderRadius: 4, backgroundColor: C.accent }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
