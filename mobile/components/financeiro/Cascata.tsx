/**
 * "De onde veio e para onde foi" (a mesma conta do web, `@shared/demonstrativo-financeiro`): cada linha com a
 * barra partindo de onde a anterior parou. Linha com destino abre a tela ou a aba correspondente.
 */
import { Text, View } from 'react-native';
import { MotiView } from 'moti';
import { ChevronRight } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { SecretText } from '@/components/Secret';
import { F } from '@/components/Pecas';
import { entrada } from '@/lib/movimento';
import { useTema } from '@/lib/tema';
import { posicoesCascata, type Destino, type LinhaCascata } from '@shared/demonstrativo-financeiro';
import { formatarMoeda } from '@shared/moeda';

export function Cascata({ linhas, destinos = {} }: { linhas: LinhaCascata[]; destinos?: Partial<Record<Destino, () => void>> }) {
  const { C } = useTema();
  const barras = posicoesCascata(linhas);
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
      {linhas.map((l, i) => {
        const valor = l.papel === 'saida' ? -l.valor : l.valor;
        const soma = l.papel === 'total' || l.papel === 'subtotal' || l.papel === 'resultado';
        const fim = l.papel === 'resultado';
        const negativo = valor < 0 && l.papel !== 'saida';
        const destino = l.destino && destinos[l.destino];
        const miolo = (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: fim ? F.forte : soma ? F.semi : F.normal, fontSize: fim ? 16 : 14.5, color: soma ? C.text : C.text2 }}>{l.rotulo}</Text>
                {!!l.apoio && <Text style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{l.apoio}</Text>}
              </View>
              <SecretText style={{ fontFamily: fim ? F.forte : F.semi, fontSize: fim ? 17 : 14.5, color: negativo ? C.rose : C.text }}>
                {valor < 0 ? `− ${formatarMoeda(-valor)}` : formatarMoeda(valor)}
              </SecretText>
              {!!destino && <ChevronRight size={16} color={C.text3} />}
            </View>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 8, marginTop: 6 }}>
              <MotiView from={{ opacity: 0 }} animate={{ opacity: l.papel === 'origem' ? 0.55 : l.papel === 'saida' ? 0.78 : 1 }} transition={entrada(40 + i * 30)}
                style={{ position: 'absolute', left: `${barras[i].inicio}%`, width: `${barras[i].largura}%`, minWidth: 2, height: 8, borderRadius: 4, backgroundColor: l.papel === 'saida' || negativo ? C.rose : C.accent }} />
            </View>
          </>
        );
        const estilo = { paddingVertical: soma ? 11 : 8, borderTopWidth: soma && i > 0 ? 1 : 0, borderTopColor: C.linha };
        return destino
          ? <Toque key={l.chave} onPress={destino} accessibilityRole="button" style={estilo}>{miolo}</Toque>
          : <View key={l.chave} style={estilo}>{miolo}</View>;
      })}
    </View>
  );
}
