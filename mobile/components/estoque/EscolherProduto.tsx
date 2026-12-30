/** Escolha de produto dentro de uma janela (busca + lista curta), sem abrir outra janela por cima. */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { BarraBusca } from '@/components/BarraBusca';
import { IconeProduto } from '@/components/IconeProduto';
import { Atalho, F, Linha, Painel } from '@/components/Pecas';
import { filtrarPorBusca } from '@shared/busca';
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 10, backgroundColor: C.bg }}>
        <IconeProduto produto={escolhido} largura={36} altura={36} />
        <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{escolhido.nome}</Text>
        {!desligado && <Atalho texto="Trocar" onPress={() => { setBusca(''); onEscolher(''); }} />}
      </View>
    );
  }
  const achados = filtrarPorBusca(produtos, busca, p => [p.nome]);
  return (
    <View style={{ gap: 8 }}>
      <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar produto" />
      {achados.length > 0 && (
        <Painel>
          {achados.slice(0, LIMITE).map((p, i) => (
            <Linha key={p.id} primeira={i === 0} onPress={() => { if (!desligado) onEscolher(p.id); }} antes={<IconeProduto produto={p} largura={34} altura={34} />} titulo={p.nome}
              depois={<Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{formatarQuantidadeBR(p.estoque_atual)} {p.unidade}</Text>} />
          ))}
        </Painel>
      )}
      {(achados.length === 0 || achados.length > LIMITE) && (
        <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
          {achados.length === 0 ? 'Nenhum produto encontrado.' : `E mais ${achados.length - LIMITE}. Digite para achar.`}
        </Text>
      )}
    </View>
  );
}
