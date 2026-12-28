/**
 * @file CamposProduto.tsx
 * Campos do cadastro de produto, os mesmos ao criar e ao editar. Quem grava é a tela, com a regra
 * única de shared (`montarProduto`), igual ao web.
 */
import { useMemo, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Percent } from 'lucide-react-native';
import type { QueryClient } from '@tanstack/react-query';
import { parseValorBR } from '@shared/comanda-fechamento';
import {
  CATEGORIAS_PRODUTO, margemVenda, parseQuantidadeBR, parseSaldoBR, rotuloCategoriaProduto, rotuloUnidade,
  unidadePedeQtdPorUnidade, unidadesParaSeletor, type TipoProduto,
} from '@shared/estoque';
import type { EscolhaIcone } from '@shared/icone-produto';
import { formatarMoeda } from '@shared/moeda';
import { Entrada, Grupo } from '@/components/Formulario';
import { SeletorIconeProduto } from '@/components/IconeProduto';
import { Campo, CampoEscolha, F, ListaEmFolha, Nota } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useEstoque } from '@/hooks/useEstoque';
import { useTema } from '@/lib/tema';

export type CamposDoProduto = {
  nome: string; tipo: TipoProduto; categoria: string; unidade: string;
  qtdPorUnidade: string; estoqueAtual: string; estoqueMinimo: string; precoCusto: string; precoVenda: string;
  icone: EscolhaIcone;
};

/** Unidade vazia = a primeira do seletor (a empresa pode ter ocultado 'un'). */
export const PRODUTO_VAZIO: CamposDoProduto = {
  nome: '', tipo: 'material', categoria: 'outros', unidade: '', qtdPorUnidade: '', estoqueAtual: '0', estoqueMinimo: '0',
  precoCusto: '', precoVenda: '', icone: { icone: null, icone_cor: null },
};

/**
 * Teclado numérico que deixa digitar o sinal de menos (o saldo pode ser negativo).
 * No iOS o "decimal-pad" não tem "-", então usa "numbers-and-punctuation"; no Android "numeric" é com sinal.
 */
const TECLADO_COM_SINAL = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

const TIPOS: { key: TipoProduto; titulo: string; apoio: string }[] = [
  { key: 'material', titulo: 'Material ou insumo', apoio: 'Usado em atendimentos' },
  { key: 'venda', titulo: 'Para venda', apoio: 'Aparece em Vendas' },
];

/** Refaz tudo que embute dados do produto: lista, movimentos (nome e unidade) e o alerta do Início. */
export function invalidarEstoque(qc: QueryClient, empresaId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ['estoque', empresaId] }),
    qc.invalidateQueries({ queryKey: ['estoque-movimentos'] }),
    qc.invalidateQueries({ queryKey: ['estoque-baixo'] }),
  ]);
}

export function CamposProduto({ campos, mudar, original }: {
  campos: CamposDoProduto; mudar: (parte: Partial<CamposDoProduto>) => void;
  /** Unidade e categoria gravadas: continuam nas listas mesmo ocultas pela empresa ou fora do catálogo. */
  original?: { unidade: string; categoria: string };
}) {
  const { C } = useTema();
  const { unidadesVisiveis, erroUnidades } = useEstoque();
  const [lista, setLista] = useState<'categoria' | 'unidade' | null>(null);

  const unidades = useMemo(() => unidadesParaSeletor(unidadesVisiveis, original?.unidade), [unidadesVisiveis, original?.unidade]);
  const categorias = useMemo(() => {
    const todas: { key: string; label: string }[] = CATEGORIAS_PRODUTO.map(c => ({ key: c.key, label: c.label }));
    const antiga = original?.categoria;
    return antiga && !todas.some(c => c.key === antiga) ? [...todas, { key: antiga, label: rotuloCategoriaProduto(antiga) }] : todas;
  }, [original?.categoria]);

  const { tipo } = campos;
  const unidade = campos.unidade || (unidades[0] ?? 'un');
  const nomeUnidade = (u: string) => (rotuloUnidade(u) === u ? u : `${rotuloUnidade(u)} (${u})`);
  const custo = parseValorBR(campos.precoCusto), preco = parseValorBR(campos.precoVenda);
  const margem = margemVenda(custo, preco);
  const dentro = parseSaldoBR(campos.estoqueAtual) * parseQuantidadeBR(campos.qtdPorUnidade);

  return (
    <>
      <Grupo titulo="Produto">
        <Campo titulo="Para que serve">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {TIPOS.map(o => {
              const ativo = tipo === o.key;
              return (
                <Toque key={o.key} onPress={() => mudar({ tipo: o.key })} accessibilityRole="button" accessibilityLabel={`${o.titulo}. ${o.apoio}`} accessibilityState={{ selected: ativo }}
                  style={{ flex: 1, paddingVertical: 12, paddingHorizontal: 13, borderRadius: 13, gap: 1, borderWidth: 1.5, borderColor: ativo ? C.accent : C.border, backgroundColor: ativo ? C.primarySoft : 'transparent' }}>
                  <Text style={{ fontFamily: ativo ? F.forte : F.semi, fontSize: 14.5, color: ativo ? C.primaryTexto : C.text }}>{o.titulo}</Text>
                  <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{o.apoio}</Text>
                </Toque>
              );
            })}
          </View>
        </Campo>
        <Entrada titulo="Nome do produto" obrigatorio value={campos.nome} onChangeText={nome => mudar({ nome })}
          placeholder={tipo === 'venda' ? 'Ex.: Água de coco 350 ml' : 'Ex.: Cola para cílios 5 ml'} />
        <Campo titulo="Categoria">
          <CampoEscolha rotulo="Categoria" valor={categorias.find(c => c.key === campos.categoria)?.label ?? rotuloCategoriaProduto(campos.categoria)} vazio="Escolher" onPress={() => setLista('categoria')} />
        </Campo>
        <View>
          <Campo titulo="Unidade de medida">
            <CampoEscolha rotulo="Unidade de medida" valor={nomeUnidade(unidade)} vazio="Escolher" onPress={() => setLista('unidade')} />
          </Campo>
          {!!erroUnidades && (
            <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, marginTop: 5 }}>
              Não foi possível carregar as unidades da empresa; mostrando a lista padrão.
            </Text>
          )}
        </View>
        {unidadePedeQtdPorUnidade(unidade) && (
          <Entrada titulo={`Quantas unidades em cada ${unidade === 'cx' ? 'caixa' : 'pacote'} (opcional)`} value={campos.qtdPorUnidade} onChangeText={v => mudar({ qtdPorUnidade: v })}
            placeholder="Ex.: 12" keyboardType="decimal-pad" selectTextOnFocus apoio={dentro > 0 ? `No total, ${Math.round(dentro)} unidades.` : undefined} />
        )}
      </Grupo>

      <Grupo titulo="Quantidade e preço">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Entrada flex={1} titulo="Quantidade atual" value={campos.estoqueAtual} onChangeText={v => mudar({ estoqueAtual: v })} placeholder="0" keyboardType={TECLADO_COM_SINAL} selectTextOnFocus apoio={`Em ${unidade}`} />
          <Entrada flex={1} titulo="Quantidade mínima" value={campos.estoqueMinimo} onChangeText={v => mudar({ estoqueMinimo: v })} placeholder="0" keyboardType="decimal-pad" selectTextOnFocus apoio="Avisa ao chegar nela" />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Entrada flex={1} titulo="Custo de cada (R$)" value={campos.precoCusto} onChangeText={v => mudar({ precoCusto: v })} placeholder="0,00" keyboardType="decimal-pad" selectTextOnFocus apoio="Opcional" />
          {tipo === 'venda' && <Entrada flex={1} titulo="Preço de venda (R$)" value={campos.precoVenda} onChangeText={v => mudar({ precoVenda: v })} placeholder="0,00" keyboardType="decimal-pad" selectTextOnFocus />}
        </View>
        {tipo === 'venda' && margem !== null && (
          <Nota icone={Percent} tom={margem < 0 ? 'rosa' : 'marca'} texto={`Margem de ${margem}%: ${formatarMoeda(preco - custo)} por ${unidade}.`} />
        )}
      </Grupo>

      {tipo === 'venda' && (
        <Grupo titulo="Ícone em Vendas">
          <SeletorIconeProduto nome={campos.nome} valor={campos.icone} onChange={icone => mudar({ icone })} />
        </Grupo>
      )}

      {lista === 'categoria' && (
        <ListaEmFolha titulo="Categoria" itens={categorias.map(c => ({ chave: c.key, rotulo: c.label, marcado: c.key === campos.categoria }))}
          aoEscolher={categoria => { mudar({ categoria }); setLista(null); }} aoFechar={() => setLista(null)} />
      )}
      {lista === 'unidade' && (
        <ListaEmFolha titulo="Unidade de medida" itens={unidades.map(u => ({ chave: u, rotulo: nomeUnidade(u), marcado: u === unidade }))}
          aoEscolher={u => { mudar({ unidade: u }); setLista(null); }} aoFechar={() => setLista(null)} />
      )}
    </>
  );
}

/** A primeira unidade do seletor: a que vale quando a pessoa não escolheu nenhuma. */
export function useUnidadeInicial(): string {
  const { unidadesVisiveis } = useEstoque();
  return unidadesParaSeletor(unidadesVisiveis)[0] ?? 'un';
}
