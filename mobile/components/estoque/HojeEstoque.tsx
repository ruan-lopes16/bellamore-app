/** Aba "Hoje" do Estoque no app (igual ao web): quatro botões, lista de compras e últimas movimentações. */
import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { PackageMinus, PackagePlus, ShoppingBag, Trash2 } from 'lucide-react-native';
import { useTema } from '@/lib/tema';
import { SkLista } from '@/components/Esqueleto';
import { formatarQuantidadeBR, statusEstoque } from '@shared/estoque';
import { sugestaoCompra } from '@shared/estoque-compra';
import type { ProdutoEstoque } from '@shared/estoque-consultas';

export function HojeEstoque({ carregando, alertas, semProdutos, compras, podeVender, ultimas, onComprar, onEntrada, onSaida, onVender, onVerMovimentos }: {
  carregando: boolean;
  alertas: ProdutoEstoque[];
  semProdutos: boolean;
  /** Migration 112 aplicada: sem ela, "Comprei" vira a entrada simples. */
  compras: boolean;
  podeVender: boolean;
  /** Lista pronta (ou esqueleto/erro) das últimas movimentações. */
  ultimas: ReactNode;
  onComprar: (iniciais: ProdutoEstoque[]) => void;
  onEntrada: () => void;
  onSaida: (grupo: 'uso' | 'perda') => void;
  onVender: () => void;
  onVerMovimentos: () => void;
}) {
  const { C } = useTema();
  const critico = (p: ProdutoEstoque) => Number(statusEstoque(p.estoque_atual, p.estoque_minimo) === 'critico');
  const falta = [...alertas].sort((a, b) => critico(b) - critico(a) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const painel = { marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };
  const acao = (Icone: typeof ShoppingBag, titulo: string, apoio: string, cor: string, onPress: () => void) => (
    <TouchableOpacity key={titulo} onPress={onPress} disabled={carregando} accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icone size={18} color={cor} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text }}>{titulo}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>{apoio}</Text>
      </View>
    </TouchableOpacity>
  );
  const titulo = (texto: string, link?: { rotulo: string; onPress: () => void }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 22, marginBottom: 10 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text }}>{texto}</Text>
      {link && (
        <TouchableOpacity onPress={link.onPress} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>{link.rotulo}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
  return (
    <View>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text }}>O que aconteceu?</Text>
        {acao(PackagePlus, 'Comprei', compras ? 'Chegou produto: quantidade e quanto pagou' : 'Chegou produto', C.greenTexto, () => (compras ? onComprar([]) : onEntrada()))}
        {acao(PackageMinus, 'Usei', 'Atendimento, limpeza, teste, uso pessoal', C.primaryTexto, () => onSaida('uso'))}
        {podeVender && acao(ShoppingBag, 'Vendi', 'Abre Vendas: recebe e baixa o estoque', C.primaryTexto, onVender)}
        {acao(Trash2, 'Perdi ou venceu', 'Venceu, quebrou, estragou ou sumiu', C.rose, () => onSaida('perda'))}
      </View>

      {titulo('Precisa comprar', compras && falta.length > 1 ? { rotulo: 'Comprei a lista toda', onPress: () => onComprar(falta) } : undefined)}
      {carregando ? <SkLista linhas={3} /> : falta.length === 0 ? (
        <Text style={{ marginHorizontal: 16, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: C.text3 }}>
          {semProdutos ? 'Nenhum produto cadastrado ainda. Toque em "Comprei" ou cadastre na aba Produtos.' : 'Nada abaixo do mínimo. Está tudo em dia.'}
        </Text>
      ) : (
        <View style={painel}>
          {falta.map((p, i) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.bg }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{p.nome}</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.rose, marginTop: 2 }}>
                  {p.estoque_atual <= 0 ? 'Acabou' : `Restam ${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`}
                  <Text style={{ color: C.text3 }}> · compre {formatarQuantidadeBR(sugestaoCompra(p))} {p.unidade}</Text>
                </Text>
              </View>
              {compras && (
                <TouchableOpacity onPress={() => onComprar([p])} accessibilityLabel={`Comprei ${p.nome}`}
                  style={{ height: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.border }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Comprei</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}

      {titulo('Últimas do mês', { rotulo: 'Ver todas', onPress: onVerMovimentos })}
      {ultimas}
    </View>
  );
}
