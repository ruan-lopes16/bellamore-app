/** Escolha de produto dentro de uma janela (busca + lista curta), sem abrir outra janela por cima. */
import { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTema } from '@/lib/tema';
import { formatarQuantidadeBR } from '@shared/estoque';
import type { ProdutoEstoque } from '@shared/estoque-consultas';

const LIMITE = 6;

export function EscolherProduto({ produtos, valor, onEscolher, desligado = false }: {
  produtos: ProdutoEstoque[]; valor: string; onEscolher: (id: string) => void; desligado?: boolean;
}) {
  const { C } = useTema();
  const [busca, setBusca] = useState('');
  const escolhido = produtos.find(p => p.id === valor);
  if (escolhido) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, backgroundColor: C.bg }}>
        <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{escolhido.nome}</Text>
        <TouchableOpacity disabled={desligado} onPress={() => { setBusca(''); onEscolher(''); }} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Trocar</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const q = busca.trim().toLowerCase();
  const achados = q ? produtos.filter(p => p.nome.toLowerCase().includes(q)) : produtos;
  return (
    <View>
      <TextInput value={busca} onChangeText={setBusca} placeholder="Buscar produto" placeholderTextColor={C.text4} accessibilityLabel="Buscar produto"
        style={{ backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text }} />
      {achados.slice(0, LIMITE).map(p => (
        <TouchableOpacity key={p.id} disabled={desligado} onPress={() => onEscolher(p.id)}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, minHeight: 44, alignItems: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: C.bg }}>
          <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>{p.nome}</Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{formatarQuantidadeBR(p.estoque_atual)} {p.unidade}</Text>
        </TouchableOpacity>
      ))}
      {(achados.length === 0 || achados.length > LIMITE) && (
        <Text style={{ paddingHorizontal: 14, paddingTop: 10, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
          {achados.length === 0 ? 'Nenhum produto encontrado.' : `E mais ${achados.length - LIMITE}. Digite para achar.`}
        </Text>
      )}
    </View>
  );
}
