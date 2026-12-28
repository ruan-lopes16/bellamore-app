import { useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import type { InsumoItem, ProdutoInsumo } from './servicos-gravacao';
import { Grupo } from '@/components/Formulario';
import { BotaoIcone, BotaoTexto, Erro, F, ListaEmFolha } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import { parseValorBR } from '@shared/comanda-fechamento';
import { formatarMoeda } from '@shared/moeda';

/** Custo dos insumos de um atendimento, pelo preço de custo de cada produto. */
export function custoDosInsumos(insumos: InsumoItem[], produtos: ProdutoInsumo[]): number {
  return Math.round(insumos.reduce((t, i) => t + custoDe(i, produtos), 0) * 100) / 100;
}
const custoDe = (i: InsumoItem, produtos: ProdutoInsumo[]) =>
  parseValorBR(i.quantidade) * Number(produtos.find(p => p.id === i.produto_id)?.preco_custo ?? 0);

/**
 * Editor de insumos do serviço (mesmo do web): produto, quantidade e unidade. É a receita do
 * atendimento e serve para calcular o custo; o estoque não baixa sozinho.
 */
export function InsumosEditor({ produtos, insumos, onChange, erroProdutos }: {
  produtos: ProdutoInsumo[];
  insumos: InsumoItem[];
  onChange: (insumos: InsumoItem[]) => void;
  erroProdutos: string | null;
}) {
  const { C } = useTema();
  const [escolhendo, setEscolhendo] = useState(false);

  function adicionar(id: string) {
    const p = produtos.find(x => x.id === id);
    setEscolhendo(false);
    if (!p || insumos.some((i) => i.produto_id === p.id)) return;
    onChange([...insumos, { produto_id: p.id, nome: p.nome, unidade: p.unidade, quantidade: '1' }]);
  }

  return (
    <Grupo titulo="Insumos consumidos" apoio="Opcional. Serve de receita e para calcular o custo. O estoque não baixa sozinho: registre a saída no Estoque.">
      {insumos.length > 0 && (
        <View style={{ marginVertical: -4 }}>
          {insumos.map((ins, i) => {
            const custo = custoDe(ins, produtos);
            return (
              <View key={ins.produto_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{ins.nome}</Text>
                  {custo > 0 && <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{formatarMoeda(custo)}</Text>}
                </View>
                <TextInput value={ins.quantidade} keyboardType="decimal-pad" accessibilityLabel={`Quantidade de ${ins.nome}`}
                  onChangeText={(q) => onChange(insumos.map((x) => x.produto_id === ins.produto_id ? { ...x, quantidade: q } : x))}
                  style={{ width: 64, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, textAlign: 'center', fontFamily: F.semi, fontSize: 15, color: C.text }} />
                <Text style={{ minWidth: 26, fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{ins.unidade}</Text>
                <BotaoIcone icone={X} rotulo={`Remover ${ins.nome}`} onPress={() => onChange(insumos.filter((x) => x.produto_id !== ins.produto_id))} />
              </View>
            );
          })}
        </View>
      )}
      {erroProdutos ? <Erro texto={erroProdutos} /> : <BotaoTexto icone={Plus} texto="Adicionar insumo do estoque" onPress={() => setEscolhendo(true)} />}
      {escolhendo && (
        <ListaEmFolha titulo="Escolher insumo" busca="Buscar produto" aoFechar={() => setEscolhendo(false)} aoEscolher={adicionar}
          itens={produtos.filter(p => !insumos.some(i => i.produto_id === p.id)).map(p => ({ chave: p.id, rotulo: p.nome, valor: p.unidade }))} />
      )}
    </Grupo>
  );
}
