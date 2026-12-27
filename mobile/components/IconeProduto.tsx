import { Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import {
  CORES_ICONE, DESENHOS_PRODUTO, visualProduto, type EscolhaIcone, type Peca, type ProdutoComIcone,
} from '@shared/icone-produto';
import { useTema } from '@/lib/tema';

function Pecas({ pecas, cor }: { pecas: Peca[]; cor: string }) {
  return (
    <>
      {pecas.map((peca, i) => {
        if (peca.tag === 'g') return <G key={i} transform={peca.transform}><Pecas pecas={peca.pecas} cor={cor} /></G>;
        const fill = peca.preenchido ? cor : 'none';
        if (peca.tag === 'path') return <Path key={i} d={peca.d} fill={fill} />;
        if (peca.tag === 'circle') return <Circle key={i} cx={peca.cx} cy={peca.cy} r={peca.r} fill={fill} />;
        return <Rect key={i} x={peca.x} y={peca.y} width={peca.width} height={peca.height} rx={peca.rx} fill={fill} />;
      })}
    </>
  );
}

/** Miniatura do produto: a escolhida no cadastro ou a que combina com o nome. É decorativa. */
export function IconeProduto({ produto, largura = 40, altura = 44 }: { produto: ProdutoComIcone; largura?: number; altura?: number }) {
  const { C } = useTema();
  const { pecas, cores } = visualProduto(produto);
  const cor = cores?.cor ?? C.primaryTexto;
  const lado = Math.min(largura, altura);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: largura, height: altura, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: cores?.fundo ?? C.primarySoft }}>
      <Svg width={lado} height={lado} viewBox="0 0 56 56" fill="none" stroke={cor}
        strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <Pecas pecas={pecas} cor={cor} />
      </Svg>
    </View>
  );
}

/** Escolha do desenho e da cor no cadastro do produto. "Automático" desfaz as duas. */
export function SeletorIconeProduto({ nome, valor, onChange }: {
  nome: string; valor: EscolhaIcone; onChange: (v: EscolhaIcone) => void;
}) {
  const { C } = useTema();
  const { chaveCor } = visualProduto({ nome, ...valor });
  const automatico = !valor.icone && !valor.icone_cor;
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text3, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
        Ícone no PDV
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <IconeProduto produto={{ nome, ...valor }} largura={56} altura={56} />
        <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
          {automatico ? 'Escolhido sozinho pelo nome do produto.' : 'Escolhido por você.'}
        </Text>
        <TouchableOpacity onPress={() => onChange({ icone: null, icone_cor: null })}
          accessibilityRole="button" accessibilityState={{ selected: automatico }}
          style={{ paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, backgroundColor: automatico ? C.primary : C.surface, borderColor: automatico ? C.primaryTexto : C.border }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: automatico ? '#fff' : C.text3 }}>Automático</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {DESENHOS_PRODUTO.map((d) => (
          <TouchableOpacity key={d.chave} onPress={() => onChange({ ...valor, icone: d.chave })}
            accessibilityRole="button" accessibilityLabel={d.rotulo} accessibilityState={{ selected: valor.icone === d.chave }}
            style={{ padding: 2, borderRadius: 14, borderWidth: 2, borderColor: valor.icone === d.chave ? C.primaryTexto : 'transparent' }}>
            <IconeProduto produto={{ nome: '', icone: d.chave, icone_cor: valor.icone_cor }} largura={44} altura={44} />
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {CORES_ICONE.map((x) => (
          <TouchableOpacity key={x.chave} onPress={() => onChange({ ...valor, icone_cor: x.chave })}
            accessibilityRole="button" accessibilityLabel={`Cor ${x.rotulo.toLowerCase()}`} accessibilityState={{ selected: chaveCor === x.chave }}
            style={{ padding: 4, borderRadius: 22, borderWidth: 2, borderColor: chaveCor === x.chave ? C.primaryTexto : 'transparent' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: x.cor }} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
