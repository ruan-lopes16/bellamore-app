/** Aba "Hoje" do Estoque no app (igual ao web): quatro botões, lista de compras e últimas movimentações. */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Hand, PackageCheck, PackageMinus, PackagePlus, ShoppingBag, type LucideIcon } from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';
import { Sk } from '@/components/Esqueleto';
import { IconeProduto } from '@/components/IconeProduto';
import { Atalho, Botao, F, Linha, Painel, QuadroIcone, TituloPainel, Vazio, type Tom } from '@/components/Pecas';
import { MedidorEstoque } from './MedidorEstoque';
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
  const acao = (Icone: LucideIcon, titulo: string, apoio: string, tom: Tom, onPress: () => void) => (
    <Toque key={titulo} onPress={onPress} disabled={carregando} accessibilityRole="button"
      style={{ width: '48%', flexGrow: 1, gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <QuadroIcone icone={Icone} tom={tom} tamanho={44} />
      <View>
        <Text style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text }}>{titulo}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3, marginTop: 1 }}>{apoio}</Text>
      </View>
    </Toque>
  );
  return (
    <View style={{ gap: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {acao(PackagePlus, 'Comprei', compras ? 'Quantidade e quanto pagou' : 'Chegou produto', 'verde', () => (compras ? onComprar([]) : onEntrada()))}
        {acao(Hand, 'Usei', 'Atendimento, limpeza, teste', 'marca', () => onSaida('uso'))}
        {podeVender && acao(ShoppingBag, 'Vendi', 'Abre a tela de Vendas', 'marca', onVender)}
        {acao(PackageMinus, 'Perdi ou venceu', 'Venceu, quebrou ou sumiu', 'rosa', () => onSaida('perda'))}
      </View>

      <Painel>
        <TituloPainel titulo="Precisa comprar" acao={compras && falta.length > 1 ? <Atalho texto="Comprei a lista toda" onPress={() => onComprar(falta)} /> : undefined} />
        {carregando ? <View style={{ padding: 16, gap: 10 }}><Sk h={16} /><Sk h={16} w="70%" /></View> : falta.length === 0 ? (
          <Vazio icone={PackageCheck} titulo={semProdutos ? 'Nenhum produto cadastrado ainda' : 'Nada abaixo do mínimo'}
            texto={semProdutos ? 'Toque em "Comprei" ou cadastre na aba Produtos.' : 'Está tudo em dia.'} />
        ) : falta.map((p, i) => (
          <Linha key={p.id} primeira={i === 0} antes={<IconeProduto produto={p} />} titulo={p.nome}
            depois={compras ? <Botao texto="Comprei" rotulo={`Comprei ${p.nome}`} onPress={() => onComprar([p])} /> : undefined}>
            <MedidorEstoque atual={p.estoque_atual} minimo={p.estoque_minimo} />
            <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
              <Text style={{ fontFamily: F.semi, color: p.estoque_atual <= 0 ? C.rose : C.amberTexto }}>
                {p.estoque_atual <= 0 ? 'Acabou' : `Restam ${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`}
              </Text>, compre {formatarQuantidadeBR(sugestaoCompra(p))} {p.unidade}
            </Text>
          </Linha>
        ))}
      </Painel>

      <Painel>
        <TituloPainel titulo="Últimas do mês" acao={<Atalho texto="Ver todas" onPress={onVerMovimentos} />} />
        {ultimas}
      </Painel>
    </View>
  );
}
