import { Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import {
  CORES_ICONE, DESENHOS_PRODUTO, visualProduto, type EscolhaIcone, type Peca, type ProdutoComIcone,
} from '@shared/icone-produto';
import { Toque } from '@/components/Toque';
import { Botao, F } from '@/components/Pecas';
import { pontoNoTema } from '@/lib/cores';
import { useTema } from '@/lib/tema';
import { misturarHex } from '@shared/tema';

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
  const { C, escuro } = useTema();
  const { pecas, cores } = visualProduto(produto);
  // No escuro o fundo pastel brilharia: a cor entra misturada ao painel e o traço clareia (igual ao web).
  const cor = !cores ? C.primaryTexto : escuro ? misturarHex(cores.cor, '#FFFFFF', 0.45) : cores.cor;
  const fundo = !cores ? C.primarySoft : escuro ? misturarHex(C.surface, cores.cor, 0.3) : cores.fundo;
  const lado = Math.min(largura, altura);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: largura, height: altura, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: fundo }}>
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
  const { C, escuro } = useTema();
  const { chaveCor } = visualProduto({ nome, ...valor });
  const automatico = !valor.icone && !valor.icone_cor;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconeProduto produto={{ nome, ...valor }} largura={56} altura={56} />
        <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>
          {automatico ? 'Escolhido sozinho pelo nome do produto.' : 'Escolhido por você.'}
        </Text>
        {!automatico && <Botao texto="Automático" rotulo="Voltar ao ícone automático" onPress={() => onChange({ icone: null, icone_cor: null })} />}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {DESENHOS_PRODUTO.map((d) => (
          <Toque key={d.chave} onPress={() => onChange({ ...valor, icone: d.chave })}
            accessibilityRole="button" accessibilityLabel={d.rotulo} accessibilityState={{ selected: valor.icone === d.chave }}
            style={{ padding: 2, borderRadius: 14, borderWidth: 2, borderColor: valor.icone === d.chave ? C.accent : 'transparent' }}>
            <IconeProduto produto={{ nome: '', icone: d.chave, icone_cor: valor.icone_cor }} largura={44} altura={44} />
          </Toque>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {CORES_ICONE.map((x) => (
          <Toque key={x.chave} onPress={() => onChange({ ...valor, icone_cor: x.chave })}
            accessibilityRole="button" accessibilityLabel={`Cor ${x.rotulo.toLowerCase()}`} accessibilityState={{ selected: chaveCor === x.chave }}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 2, borderColor: chaveCor === x.chave ? C.accent : 'transparent' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: pontoNoTema(x.cor, escuro) }} />
          </Toque>
        ))}
      </View>
    </View>
  );
}
