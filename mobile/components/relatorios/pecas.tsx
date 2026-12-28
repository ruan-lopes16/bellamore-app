/** Peças comuns às abas de Relatórios (iguais ao web): ranking com barra, estrelas, variação e erro da aba. */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { SecretText } from '@/components/Secret';
import { Erro, F, Painel } from '@/components/Pecas';
import { useTema } from '@/lib/tema';

/** 4.5 vira '4,5'. */
export const nota1 = (n: number) => n.toFixed(1).replace('.', ',');

/** Barra proporcional. É decorativa: o número está sempre escrito ao lado. */
export function Trilho({ parte, cor }: { /** 0 a 100. */ parte: number; cor?: string }) {
  const { C } = useTema();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 7, borderRadius: 4, backgroundColor: C.trilho }}>
      <View style={{ width: `${Math.max(0, Math.min(100, parte))}%`, height: 7, borderRadius: 4, backgroundColor: cor ?? C.accent }} />
    </View>
  );
}

export type ItemRank = {
  chave: string; nome: string; apoio?: string; valor: string;
  /** 0 a 100, relativo ao maior da lista. */
  parte: number;
  /** Cor da barra, quando ela identifica algo (categoria). */
  cor?: string;
  desenho?: ReactNode;
};

/** Do maior para o menor, com a barra proporcional. */
export function Ranking({ itens, numerado = false }: { itens: ItemRank[]; numerado?: boolean }) {
  const { C } = useTema();
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: 4, gap: 14 }}>
      {itens.map((i, n) => (
        <View key={i.chave} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {i.desenho}
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{numerado && <Text style={{ fontFamily: F.normal, color: C.text3 }}>{n + 1}  </Text>}{i.nome}</Text>
                {!!i.apoio && <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{i.apoio}</SecretText>}
              </View>
              <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{i.valor}</SecretText>
            </View>
            <Trilho parte={i.parte} cor={i.cor} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Estrelas({ nota, tamanho = 15 }: { nota: number; tamanho?: number }) {
  const { C } = useTema();
  return (
    <View accessible accessibilityLabel={`${nota} de 5 estrelas`} style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map(s => <Star key={s} size={tamanho} strokeWidth={1.6} color={s <= nota ? C.amberTexto : C.text4} fill={s <= nota ? C.amberTexto : 'none'} />)}
    </View>
  );
}

/** '+12%' ou '−8%', dentro de um texto. */
export function Delta({ valor, tamanho = 12.5 }: { valor: number; tamanho?: number }) {
  const { C } = useTema();
  return <SecretText style={{ fontFamily: F.semi, fontSize: tamanho, color: valor >= 0 ? C.greenTexto : C.rose }}>{`${valor >= 0 ? '+' : '−'}${Math.abs(valor)}%`}</SecretText>;
}

/** Falha de uma parte da tela: diz o quê e deixa tentar de novo, sem mostrar zero no lugar. */
export function ErroDaAba({ oQue, repetir }: { oQue: string; repetir: () => void }) {
  return <Painel style={{ padding: 16 }}><Erro texto={`Não foi possível carregar ${oQue}.`} aoTentar={repetir} /></Painel>;
}

/** Frase no lugar de um gráfico sem dados. */
export function Nada({ children }: { children: string }) {
  const { C } = useTema();
  return <Text style={{ paddingHorizontal: 16, paddingBottom: 18, paddingTop: 4, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>{children}</Text>;
}
