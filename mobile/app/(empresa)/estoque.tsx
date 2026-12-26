/**
 * Estoque do app — mesma tela do web (`web/app/(app)/estoque/page.tsx`): abas
 * Hoje | Produtos | Dinheiro | Movimentações (Hoje e Dinheiro em `components/estoque`), filtros (os antigos cartões viraram filtros + valor em estoque), histórico por produto, movimentação manual pela função
 * de shared (erro real e saldo novo), movimentações do mês em Brasília com filtros, cartões e
 * exportação, e o ajuste de unidades de medida (`UnidadesEstoqueModal`, só com a migration 088).
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, StatusBar, Modal,
  TextInput, KeyboardAvoidingView, Platform,
  ActivityIndicator, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Package, AlertTriangle,
  ChevronRight, ChevronDown, X, ArrowDownCircle, ArrowUpCircle, ArrowUp, ArrowDown,
  Search, CalendarDays, Ruler, Pencil,
} from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useEstoque, useMovimentosMes, type Produto } from '@/hooks/useEstoque';
import SuccessCheck from '@/components/SuccessCheck';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { SmoothTabs } from '@/components/SmoothTabs';
import { SecretText } from '@/components/Secret';
import { UnidadesEstoqueModal } from '@/components/UnidadesEstoqueModal';
import { BarraBusca } from '@/components/BarraBusca';
import { HojeEstoque } from '@/components/estoque/HojeEstoque';
import { DinheiroEstoque } from '@/components/estoque/DinheiroEstoque';
import { CompraEstoqueModal } from '@/components/estoque/CompraEstoqueModal';
import { EscolherProduto } from '@/components/estoque/EscolherProduto';
import { GRUPOS_MOTIVO, MOTIVOS_SAIDA, erroMotivoSaida, type MotivoSaida } from '@shared/estoque-motivos';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { definicaoEstoqueProdutos, definicaoEstoqueMovimentacoes } from '@shared/exportacao/estoque';
import {
  rotuloCategoriaProduto, rotuloStatusEstoque, statusEstoque,
  resumoMovimentos, parseQuantidadeBR, formatarQuantidadeBR, unidadePedeQtdPorUnidade,
} from '@shared/estoque';
import type { MovimentoEstoque } from '@shared/estoque-consultas';
import { formatarMoeda } from '@shared/moeda';
import { chaveMesBRT, somarMeses, rotuloMesAno, rotuloDataHoraBRT } from '@shared/periodos';
import { type Paleta, useTema, BarraDeStatus, comTemaDoUsuario } from '@/lib/tema';
import { SkLista } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────


type Aba = 'hoje' | 'produtos' | 'dinheiro' | 'movimentacoes';
/** Janela de movimentação aberta: `produto` null = escolher na janela (veio da aba Hoje). */
type MovAberta = { produto: Produto | null; tipo: 'entrada' | 'saida'; grupo?: 'uso' | 'perda' };

/** Itens por "página" das listas (sem virtualização dentro do ScrollView). */
const PAGINA = 100;
/** Um filtro só: os 4 cartões de resumo viraram estes filtros (redesign Fichário, 2026-12). */
type FiltroProduto = 'todos' | 'alertas' | 'material' | 'venda';
type FiltroTipoMov = 'todos' | 'entrada' | 'saida';

const rotuloSecao = (C: Paleta) => ({
  fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text2, marginBottom: 6,
});

// ── Banner de erro ───────────────────────────────────────────

function BannerErro({ mensagem, onTentar }: { mensagem: string; onTentar: () => void }) {
  const { C } = useTema();
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: 10,
      marginHorizontal: 16, marginBottom: 16, padding: 14,
      backgroundColor: C.redSoft, borderRadius: 10,
    }}>
      <AlertTriangle size={16} color={C.redTexto} strokeWidth={2} />
      <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.redTexto }}>{mensagem}</Text>
      <TouchableOpacity onPress={onTentar} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.redTexto }}>Tentar de novo</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Modal de movimentação ────────────────────────────────────

interface ModalMovProps {
  /** null = escolher na janela. */
  produto: Produto | null;
  produtos: Produto[];
  /** Tipo escolhido na linha (Saída/Entrada). */
  tipoInicial?: 'entrada' | 'saida';
  /** "Usei" ou "Perdi ou venceu": já é saída e mostra só os motivos do grupo. */
  grupo?: 'uso' | 'perda';
  podeVender: boolean;
  onVender: () => void;
  /** Troca a entrada simples pela compra com valor (só com a migration 112). */
  onComprar?: (produto: Produto | null) => void;
  onClose: () => void;
  onConfirmar: (produto: Produto, tipo: 'entrada' | 'saida', quantidade: number, motivo: MotivoSaida | null, texto: string) => Promise<{ novoSaldo: number }>;
}

function ModalMovimentacao({ produto: produtoInicial, produtos, tipoInicial = 'entrada', grupo, podeVender, onVender, onComprar, onClose, onConfirmar }: ModalMovProps) {
  const { C } = useTema();
  const [produtoId, setProdutoId] = useState(produtoInicial?.id ?? '');
  const produto = produtoInicial ?? produtos.find(p => p.id === produtoId) ?? null;
  const [motivoTipo, setMotivoTipo] = useState<MotivoSaida | null>(null);
  const [todosMotivos, setTodosMotivos] = useState(!grupo);
  const [tipo, setTipo] = useState<'entrada' | 'saida'>(tipoInicial);
  const [quantidade, setQuantidade] = useState('');
  const [motivo, setMotivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [sucesso, setSucesso] = useState<{ tipo: 'entrada' | 'saida'; qtd: number; novoSaldo: number } | null>(null);
  const gravandoRef = useRef(false);

  const qtdNum = parseQuantidadeBR(quantidade);
  const saldo = produto?.estoque_atual ?? 0;
  const novoEstoque = tipo === 'entrada' ? saldo + qtdNum : saldo - qtdNum;
  const eVenda = tipo === 'saida' && motivoTipo === 'venda';
  const bloqueado = loading || !produto || qtdNum <= 0 || eVenda || (tipo === 'saida' && !motivoTipo);

  function fechar() {
    if (gravandoRef.current) return;
    onClose();
  }

  async function handleConfirmar() {
    if (gravandoRef.current) return;
    if (!produto || qtdNum <= 0) return; // o botão já fica desabilitado
    const erroMotivo = tipo === 'saida' ? erroMotivoSaida(motivoTipo, motivo) : null;
    if (erroMotivo) { Alert.alert('Falta o motivo', erroMotivo); return; }
    if (tipo === 'saida' && qtdNum > produto.estoque_atual) {
      Alert.alert('Não foi possível movimentar',
        `Estoque insuficiente. Disponível: ${formatarQuantidadeBR(produto.estoque_atual)} ${produto.unidade}`);
      return;
    }
    gravandoRef.current = true;
    setLoading(true);
    try {
      const r = await onConfirmar(produto, tipo, qtdNum, tipo === 'saida' ? motivoTipo : null, motivo);
      setSucesso({ tipo, qtd: qtdNum, novoSaldo: r.novoSaldo });
      setTimeout(onClose, 1300);
    } catch (e) {
      // O modal continua aberto: a pessoa corrige e tenta de novo.
      gravandoRef.current = false;
      Alert.alert('Não foi possível movimentar', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  if (sucesso && produto) {
    const isEntrada = sucesso.tipo === 'entrada';
    const cor = isEntrada ? C.green : C.red;
    const bgCor = isEntrada ? C.greenSoft : C.redSoft;
    return (
      <Modal visible transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <View
            style={{ backgroundColor: C.surface, borderRadius: 14, padding: 32, alignItems: 'center', gap: 10, width: '100%', maxWidth: 320 }}>
            <SuccessCheck size={64} color={cor} bg={bgCor} />
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 17, color: C.text, marginTop: 6 }}>
              {isEntrada ? 'Entrada registrada' : 'Saída registrada'}
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>
              {produto.nome}
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, textAlign: 'center' }}>
              {isEntrada ? '+' : '−'}{formatarQuantidadeBR(sucesso.qtd)} {produto.unidade} · Novo estoque: {formatarQuantidadeBR(sucesso.novoSaldo)} {produto.unidade}
            </Text>
          </View>
        </View>
      </Modal>
    );
  }

  const corBotao = tipo === 'entrada' ? C.green : C.red;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={fechar}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={fechar}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}
        />
        <View style={{
          backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '90%',
        }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingBottom: 36 }}>
          {/* Header */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: C.text }}>
                {grupo === 'uso' ? 'O que você usou?' : grupo === 'perda' ? 'O que perdeu ou venceu?' : 'Movimentar estoque'}
              </Text>
              {produto && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
                  {produto.nome}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={fechar} disabled={loading} style={{ padding: 4 }}>
              <X size={20} color={C.text3} />
            </TouchableOpacity>
          </View>

          {!produtoInicial && (
            <View style={{ marginBottom: 20 }}>
              <Text style={rotuloSecao(C)}>Produto *</Text>
              <EscolherProduto produtos={produtos} valor={produtoId} onEscolher={setProdutoId} desligado={loading} />
            </View>
          )}

          {/* Tipo ("Usei" e "Perdi" já são saída) */}
          {!grupo && <>
          <Text style={rotuloSecao(C)}>Tipo</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
            {(['entrada', 'saida'] as const).map((t) => {
              const ativo = tipo === t;
              const isEntrada = t === 'entrada';
              const cor = isEntrada ? C.green : C.red;
              const bgCor = isEntrada ? C.greenSoft : C.redSoft;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => setTipo(t)}
                  disabled={loading}
                  style={{
                    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                    gap: 8, paddingVertical: 12, borderRadius: 14,
                    backgroundColor: ativo ? bgCor : C.bg,
                    borderWidth: 1.5,
                    borderColor: ativo ? cor : C.border,
                  }}
                >
                  {isEntrada
                    ? <ArrowUpCircle size={16} color={ativo ? cor : C.text3} strokeWidth={2} />
                    : <ArrowDownCircle size={16} color={ativo ? cor : C.text3} strokeWidth={2} />
                  }
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: ativo ? cor : C.text3 }}>
                    {isEntrada ? 'Entrada' : 'Saída'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          </>}

          {tipo === 'entrada' && onComprar && (
            <TouchableOpacity onPress={() => onComprar(produto)} disabled={loading} style={{ marginBottom: 20 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Foi uma compra? Registre com o valor pago</Text>
            </TouchableOpacity>
          )}

          {/* Motivo da saída: obrigatório */}
          {tipo === 'saida' && (
            <View style={{ gap: 14, marginBottom: 20 }}>
              {GRUPOS_MOTIVO.filter(g => (eVenda ? g.key === 'venda' : todosMotivos || g.key === grupo)).map(g => (
                <View key={g.key}>
                  <Text style={rotuloSecao(C)}>{todosMotivos ? g.rotulo : 'Motivo *'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {MOTIVOS_SAIDA.filter(m => m.grupo === g.key).map(m => {
                      const on = motivoTipo === m.key;
                      return (
                        <TouchableOpacity key={m.key} onPress={() => setMotivoTipo(m.key)} disabled={loading}
                          accessibilityRole="button" accessibilityState={{ selected: on }}
                          style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primary : C.surface }}>
                          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{m.rotulo}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
              {(!todosMotivos || eVenda) && (
                <TouchableOpacity onPress={() => { setTodosMotivos(true); if (eVenda) setMotivoTipo(null); }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Foi outro motivo</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {eVenda ? (
            <View style={{ borderRadius: 14, padding: 16, backgroundColor: C.primarySoft, gap: 12 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: C.text2 }}>
                Venda se registra em Vendas ou na comanda da cliente: assim o dinheiro entra no faturamento e o estoque baixa sozinho.
              </Text>
              {podeVender && (
                <TouchableOpacity onPress={onVender} style={{ height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>Ir para Vendas</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : <>
          {/* Item à vista: categoria, saldo, mínimo e barra até o mínimo (igual ao web) */}
          {produto && (() => {
            const minimo = Number(produto.estoque_minimo) || 0;
            const atual = Number(produto.estoque_atual) || 0;
            const escala = minimo > 0 ? minimo * 3 : Math.max(atual, 1);
            const pct = Math.max(0, Math.min(100, (atual / escala) * 100));
            const dentro = unidadePedeQtdPorUnidade(produto.unidade) && produto.qtd_por_unidade > 1
              ? ` (${Math.round(atual * produto.qtd_por_unidade)} un)` : '';
            return (
              <View style={{ backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, marginBottom: 20, flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Package size={19} color={C.primaryTexto} strokeWidth={1.8} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.text }}>{produto.nome}</Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>
                    {rotuloCategoriaProduto(produto.categoria)}{produto.tipo === 'venda' ? ' · vendido no PDV' : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>
                      Atual <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', color: C.text }}>{formatarQuantidadeBR(atual)} {produto.unidade}</Text>{dentro}
                    </Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>
                      mín. {minimo > 0 ? `${formatarQuantidadeBR(minimo)} ${produto.unidade}` : '—'}
                    </Text>
                  </View>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: C.border, marginTop: 6 }}>
                    <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: minimo > 0 && atual <= minimo ? C.amber : C.green }} />
                    {minimo > 0 && <View style={{ position: 'absolute', left: '33.33%', top: -2, bottom: -2, width: 2, backgroundColor: C.amber }} />}
                  </View>
                </View>
              </View>
            );
          })()}

          {/* Quantidade */}
          <Text style={rotuloSecao(C)}>Quantidade *</Text>
          <TextInput
            value={quantidade}
            onChangeText={setQuantidade}
            keyboardType="decimal-pad"
            placeholder={`Ex: 5 ${produto?.unidade ?? ''}`.trim()}
            placeholderTextColor={C.text4}
            editable={!loading}
            style={{
              backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
              borderRadius: 12, padding: 14, marginBottom: 8,
              fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text,
            }}
          />
          {/* Atalhos: somam à quantidade digitada */}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {[1, 5, 10].map((n) => (
              <TouchableOpacity key={n} disabled={loading}
                onPress={() => setQuantidade(formatarQuantidadeBR(Math.max(0, qtdNum) + n))}
                style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto }}>+{n}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Como fica o estoque depois */}
          {produto && qtdNum > 0 && (() => {
            const abaixo = produto.estoque_minimo > 0 && novoEstoque <= produto.estoque_minimo;
            const cor = novoEstoque < 0 ? C.redTexto : abaixo ? C.amberTexto : tipo === 'entrada' ? C.greenTexto : C.text;
            const fundo = novoEstoque < 0 ? C.redSoft : abaixo ? C.amberSoft : tipo === 'entrada' ? C.greenSoft : C.bg;
            return (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderRadius: 12, padding: 12, marginBottom: 16, backgroundColor: fundo }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>Fica com</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: cor }}>
                  {formatarQuantidadeBR(produto.estoque_atual)} → {formatarQuantidadeBR(novoEstoque)} {produto.unidade}
                </Text>
              </View>
            );
          })()}

          {/* Motivo */}
          <Text style={rotuloSecao(C)}>
            {tipo === 'saida' ? (motivoTipo === 'outro' ? 'Qual foi o motivo? *' : 'Detalhe (opcional)') : 'Motivo (opcional)'}
          </Text>
          <TextInput
            value={motivo}
            onChangeText={setMotivo}
            placeholder={tipo === 'saida' ? 'Ex: sala 2, frasco vazou' : 'Ex: veio de outra unidade'}
            maxLength={200}
            placeholderTextColor={C.text4}
            editable={!loading}
            style={{
              backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
              borderRadius: 12, padding: 14, marginBottom: 24,
              fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text,
            }}
          />

          {/* Confirmar */}
          <TouchableOpacity
            onPress={handleConfirmar}
            disabled={bloqueado}
            style={{
              backgroundColor: corBotao, borderRadius: 14,
              padding: 16, alignItems: 'center', opacity: bloqueado ? 0.5 : 1,
            }}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>
                  {tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
                </Text>
            }
          </TouchableOpacity>
          </>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Escolher produto (filtro das movimentações) ──────────────

function ModalEscolherProduto({ produtos, valor, onEscolher, onClose }: {
  produtos: Produto[]; valor: string; onEscolher: (id: string) => void; onClose: () => void;
}) {
  const { C } = useTema();
  const [busca, setBusca] = useState('');
  const q = busca.trim().toLowerCase();
  const lista = q ? produtos.filter(p => p.nome.toLowerCase().includes(q)) : produtos;
  const opcoes = [{ id: '', nome: 'Todos os produtos', unidade: '' }, ...lista];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 24, paddingBottom: 36, maxHeight: '75%' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: C.text }}>Filtrar por produto</Text>
            <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
              <X size={20} color={C.text3} />
            </TouchableOpacity>
          </View>
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10,
            backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.border,
            paddingHorizontal: 12, paddingVertical: 10,
          }}>
            <Search size={15} color={C.text3} strokeWidth={2} />
            <TextInput
              value={busca}
              onChangeText={setBusca}
              placeholder="Filtrar por produto..."
              placeholderTextColor={C.text4}
              style={{ flex: 1, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text }}
            />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {opcoes.map(p => {
              const ativo = p.id === valor;
              return (
                <TouchableOpacity
                  key={p.id || '__todos__'}
                  onPress={() => onEscolher(p.id)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                    paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10,
                    backgroundColor: ativo ? C.primarySoft : 'transparent',
                  }}
                >
                  <Text style={{ flex: 1, fontFamily: ativo ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', fontSize: 13, color: ativo ? C.primaryTexto : C.text }}>
                    {p.nome}
                  </Text>
                  {!!p.unidade && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4, marginLeft: 8 }}>{p.unidade}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Linha de produto (redesign Fichário, 2026-12) ────────────
// Nome, categoria e mínimo; quantidade à direita (rosa quando abaixo do mínimo).
// Tocar abre Entrada, Saída, Histórico e Editar logo abaixo.

function LinhaProduto({ produto, primeira, aberto, onAbrir, onMovimentar, onHistorico, onEdit }: {
  produto: Produto; primeira: boolean; aberto: boolean; onAbrir: () => void;
  onMovimentar: (tipo: 'entrada' | 'saida') => void; onHistorico: () => void; onEdit: () => void;
}) {
  const { C } = useTema();
  const baixo = produto.status !== 'ok';
  const mostraDentro = unidadePedeQtdPorUnidade(produto.unidade) && produto.qtd_por_unidade > 1;
  const acao = (rotulo: string, Icon: typeof Package, cor: string, onPress: () => void, a11y: string) => (
    <TouchableOpacity onPress={onPress} accessibilityLabel={a11y}
      style={{ width: '48.5%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
      <Icon size={14} color={cor} strokeWidth={2.2} />
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: cor }}>{rotulo}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={{ borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg }}>
      <TouchableOpacity onPress={onAbrir} activeOpacity={0.7} accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{produto.nome}</Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
            {rotuloCategoriaProduto(produto.categoria)}{produto.tipo === 'venda' ? ' · PDV' : ''} · mínimo {produto.estoque_minimo > 0 ? formatarQuantidadeBR(produto.estoque_minimo) : '—'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: baixo ? C.rose : C.text }}>
            {formatarQuantidadeBR(produto.estoque_atual)}
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4 }}> {produto.unidade}</Text>
          </Text>
          {mostraDentro && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
              {Math.round(produto.estoque_atual * produto.qtd_por_unidade)} un
            </Text>
          )}
        </View>
        <ChevronDown size={15} color={C.text4} strokeWidth={2} style={{ transform: [{ rotate: aberto ? '180deg' : '0deg' }] }} />
      </TouchableOpacity>
      {aberto && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, paddingHorizontal: 14, paddingBottom: 12 }}>
          {acao('Entrada', ArrowUp, C.greenTexto, () => onMovimentar('entrada'), `Registrar entrada de ${produto.nome}`)}
          {acao('Saída', ArrowDown, C.rose, () => onMovimentar('saida'), `Registrar saída de ${produto.nome}`)}
          {acao('Histórico', CalendarDays, C.text2, onHistorico, `Histórico de ${produto.nome}`)}
          {acao('Editar', Pencil, C.text2, onEdit, `Editar ${produto.nome}`)}
        </View>
      )}
    </View>
  );
}

// ── Mostrar mais (paginação local) ───────────────────────────

function BotaoMostrarMais({ restantes, onPress }: { restantes: number; onPress: () => void }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} style={{ paddingVertical: 14, alignItems: 'center', borderTopWidth: 1, borderTopColor: C.bg }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>
        Mostrar mais ({restantes} restantes)
      </Text>
    </TouchableOpacity>
  );
}

// ── Linha de movimentação ────────────────────────────────────

function MovimentoRow({ m, primeira }: { m: MovimentoEstoque; primeira: boolean }) {
  const { C } = useTema();
  const isEntrada = m.tipo === 'entrada';
  const isAjuste = m.tipo === 'ajuste';
  const cor = isEntrada ? C.greenTexto : isAjuste ? C.primaryTexto : C.rose;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
          {m.produto?.nome ?? '—'}
        </Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
          {rotuloDataHoraBRT(m.created_at)} · {m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}
        </Text>
      </View>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: cor }}>
        {isEntrada ? '+' : isAjuste ? '=' : '−'}{formatarQuantidadeBR(m.quantidade)}
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4 }}> {m.produto?.unidade ?? ''}</Text>
      </Text>
    </View>
  );
}

// ── Tela principal ───────────────────────────────────────────

function EstoqueScreen() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { pode } = usePermissoes();

  const [aba, setAba] = useState<Aba>('hoje');
  const empresaId = useAuthStore(s => s.empresaAtiva?.id);
  const podeDinheiro = pode('financeiro.ver');
  const podeVender = pode('vendas.acessar');

  // Produtos
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroProduto>('todos');
  // Linha aberta com Entrada, Saída, Histórico e Editar.
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [movAberta, setMovAberta] = useState<MovAberta | null>(null);
  // Compra aberta: os produtos que já entram na lista.
  const [compraAberta, setCompraAberta] = useState<Produto[] | null>(null);
  const [modalUnidades, setModalUnidades] = useState(false);

  // Movimentações
  const [mes, setMes] = useState(() => chaveMesBRT(new Date()));
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipoMov>('todos');
  const [filtroProdId, setFiltroProdId] = useState('');
  const [escolhendoProduto, setEscolhendoProduto] = useState(false);

  const {
    produtos, resumo, isLoading, isError, erro, refetch,
    unidadesVisiveis, unidadesDisponivel, comprasDisponiveis, movimentar, comprar, salvarUnidades,
  } = useEstoque();

  // A aba Hoje mostra sempre o mês atual; Movimentações, o mês escolhido.
  const movQuery = useMovimentosMes(aba === 'hoje' ? chaveMesBRT(new Date()) : mes, aba === 'movimentacoes' || aba === 'hoje');
  // keepPreviousData: enquanto o mês novo carrega, nunca mostrar os números do mês anterior.
  const carregandoMov = movQuery.isLoading || movQuery.isPlaceholderData || (movQuery.isFetching && !movQuery.data);
  const erroMov = movQuery.isError
    ? (movQuery.error instanceof Error ? movQuery.error.message : 'Não foi possível carregar as movimentações.')
    : null;
  const movimentos: MovimentoEstoque[] = useMemo(
    () => (movQuery.isPlaceholderData ? [] : movQuery.data ?? []),
    [movQuery.data, movQuery.isPlaceholderData],
  );

  const mesAtual = chaveMesBRT(new Date());
  const podeAvancar = mes < mesAtual;

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const [refreshing, setRefreshing] = useState(false);
  const qc = useQueryClient();
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refetch(),
      aba === 'movimentacoes' || aba === 'hoje' ? movQuery.refetch() : Promise.resolve(),
      aba === 'dinheiro' ? qc.invalidateQueries({ queryKey: ['estoque-dinheiro'] }) : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [refetch, aba, movQuery, qc]);

  // ── Produtos filtrados ────────────────────────────────────
  const alertas = useMemo(() => produtos.filter(p => p.status !== 'ok'), [produtos]);

  const listaFiltrada = useMemo(() => {
    let r = produtos;
    const q = busca.trim().toLowerCase();
    if (q) {
      r = r.filter(p =>
        p.nome.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        rotuloCategoriaProduto(p.categoria).toLowerCase().includes(q));
    }
    if (filtro === 'alertas') r = r.filter(p => p.status !== 'ok');
    if (filtro === 'material' || filtro === 'venda') r = r.filter(p => p.tipo === filtro);
    return r;
  }, [produtos, busca, filtro]);

  // ── Movimentos filtrados ──────────────────────────────────
  const movFiltrados = useMemo(() => {
    let r = movimentos;
    if (filtroTipo !== 'todos') r = r.filter(m => m.tipo === filtroTipo);
    if (filtroProdId) r = r.filter(m => m.produto_id === filtroProdId);
    return r;
  }, [movimentos, filtroTipo, filtroProdId]);

  const produtoFiltradoNome = useMemo(
    () => produtos.find(p => p.id === filtroProdId)?.nome ?? '',
    [produtos, filtroProdId],
  );

  // Cartões do mês recortados só pelo produto (independem do filtro de tipo), como no web.
  const movDoProduto = useMemo(
    () => (filtroProdId ? movimentos.filter(m => m.produto_id === filtroProdId) : movimentos),
    [movimentos, filtroProdId],
  );
  const resumoMov = useMemo(() => resumoMovimentos(movDoProduto), [movDoProduto]);

  // Paginação local (lista dentro de ScrollView, sem virtualização): volta a PAGINA ao trocar mês/filtro.
  const [limiteMov, setLimiteMov] = useState(PAGINA);
  const [limiteProd, setLimiteProd] = useState(PAGINA);
  useEffect(() => { setLimiteMov(PAGINA); }, [mes, filtroTipo, filtroProdId]);
  useEffect(() => { setLimiteProd(PAGINA); }, [busca, filtro]);

  if (!fontsLoaded) return null;

  function abrirHistoricoProduto(p: Produto) {
    setFiltroProdId(p.id);
    setFiltroTipo('todos');
    setAba('movimentacoes');
  }

  function navMes(dir: 1 | -1) {
    const novo = somarMeses(mes, dir);
    if (novo > mesAtual) return;
    setMes(novo);
  }

  const semValor = isLoading || isError;
  // Os cartões de resumo viraram estes filtros (e a linha do valor em estoque) no redesign Fichário.
  const FILTROS: { key: FiltroProduto; label: string; n: number }[] = [
    { key: 'todos', label: 'Todos', n: produtos.length },
    { key: 'alertas', label: 'Precisam de reposição', n: resumo.alertas },
    { key: 'material', label: 'Materiais / Insumos', n: resumo.materiais },
    { key: 'venda', label: 'Para venda (PDV)', n: resumo.venda },
  ];

  const definicaoExport = aba !== 'movimentacoes'
    ? null
    : (carregandoMov || erroMov ? null : definicaoEstoqueMovimentacoes(mes));

  const TIPOS_MOV: { key: FiltroTipoMov; label: string }[] = [
    { key: 'todos', label: 'Todas' },
    { key: 'entrada', label: 'Entradas' },
    { key: 'saida', label: 'Saídas' },
  ];

  const chip = (key: string, label: string, on: boolean, onPress: () => void, n?: number, alerta = false) => (
    <TouchableOpacity key={key} onPress={onPress} accessibilityState={{ selected: on }}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16,
        backgroundColor: on ? (alerta ? C.rose : C.primary) : C.surface, borderWidth: 1, borderColor: on ? (alerta ? C.rose : C.primary) : C.border,
      }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : alerta ? C.rose : C.text2 }}>{label}</Text>
      {n !== undefined && (
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: on ? 'rgba(255,255,255,0.75)' : C.text4 }}>{n}</Text>
      )}
    </TouchableOpacity>
  );

  const painel = { marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus />

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header padrão */}
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Estoque"
            apoio={semValor ? undefined : `${produtos.length} ${produtos.length === 1 ? 'produto' : 'produtos'}${alertas.length > 0 ? ` · ${alertas.length} abaixo do mínimo` : ''}`}
            marginBottom={12}>
            <Espacador />
            {aba === 'produtos' ? (
              <BotaoExportar
                redondo
                definicao={isLoading || isError ? null : definicaoEstoqueProdutos()}
                getLinhas={() => listaFiltrada.map((p) => ({ nome: p.nome, categoria: rotuloCategoriaProduto(p.categoria), unidade: p.unidade, estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo, precoCusto: p.preco_custo, status: rotuloStatusEstoque(statusEstoque(p.estoque_atual, p.estoque_minimo)) }))}
                cor={C.text2}
              />
            ) : aba === 'movimentacoes' && (
              <BotaoExportar
                redondo
                definicao={definicaoExport}
                getLinhas={() => movFiltrados.map((m) => ({ criadoEm: m.created_at, produto: m.produto?.nome ?? '—', tipo: m.tipo, quantidade: m.quantidade, unidade: m.produto?.unidade ?? '', motivo: m.motivo }))}
                cor={C.text2}
              />
            )}
            {aba === 'produtos' && pode('estoque.acessar') && unidadesDisponivel && (
              <TouchableOpacity
                onPress={() => setModalUnidades(true)}
                accessibilityLabel="Unidades de medida"
                style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ruler size={16} color={C.text2} strokeWidth={2} />
              </TouchableOpacity>
            )}
            {aba === 'produtos' && (
              <BotaoCriar rotulo="Produto" onPress={() => router.push('/(empresa)/novo-produto')} />
            )}
          </CabecalhoTela>
        </FaixaTopo>

        {/* Abas */}
        <View style={{ marginHorizontal: 16, marginBottom: 12 }}>
          <SmoothTabs
            tabs={[
              { key: 'hoje', label: 'Hoje' },
              { key: 'produtos', label: 'Produtos' },
              ...(podeDinheiro ? [{ key: 'dinheiro', label: 'Dinheiro' }] : []),
              { key: 'movimentacoes', label: 'Movimentações' },
            ]}
            active={aba}
            onChange={(k) => setAba(k as Aba)}
          />
        </View>

        {/* ══ HOJE ══ */}
        {aba === 'hoje' && (
          isError ? (
            <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
          ) : (
            <HojeEstoque
              carregando={isLoading} alertas={alertas} semProdutos={produtos.length === 0}
              compras={comprasDisponiveis} podeVender={podeVender}
              onComprar={lista => setCompraAberta(lista as Produto[])}
              onEntrada={() => setMovAberta({ produto: null, tipo: 'entrada' })}
              onSaida={grupo => setMovAberta({ produto: null, tipo: 'saida', grupo })}
              onVender={() => router.push('/(empresa)/vendas')}
              onVerMovimentos={() => { setMes(mesAtual); setFiltroProdId(''); setFiltroTipo('todos'); setAba('movimentacoes'); }}
              ultimas={erroMov ? (
                <BannerErro mensagem={erroMov} onTentar={() => { movQuery.refetch(); }} />
              ) : carregandoMov ? (
                <SkLista linhas={3} />
              ) : movimentos.length === 0 ? (
                <Text style={{ marginHorizontal: 16, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: C.text3 }}>Nenhuma movimentação neste mês.</Text>
              ) : (
                <View style={painel}>{movimentos.slice(0, 5).map((m, i) => <MovimentoRow key={m.id} m={m} primeira={i === 0} />)}</View>
              )}
            />
          )
        )}

        {/* ══ DINHEIRO ══ */}
        {aba === 'dinheiro' && podeDinheiro && (
          <DinheiroEstoque valorParado={semValor ? null : resumo.valorTotal} onFinanceiro={() => router.push('/(empresa)/financeiro')} />
        )}

        {/* ══ PRODUTOS ══ */}
        {aba === 'produtos' && (
          isError ? (
            <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
          ) : (
            <>
              <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar produto ou categoria"
                style={{ marginHorizontal: 16, marginBottom: 10 }} />

              {!isLoading && produtos.length > 0 && (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, paddingHorizontal: 16, marginBottom: 10 }}>
                    {FILTROS.filter(f => f.key !== 'alertas' || f.n > 0 || filtro === 'alertas')
                      .map(f => chip(f.key, f.label, filtro === f.key, () => setFiltro(f.key), f.n, f.key === 'alertas'))}
                  </ScrollView>
                  <Text style={{ marginHorizontal: 16, marginBottom: 12, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                    Valor total em estoque:{' '}
                    <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text }}>
                      {formatarMoeda(resumo.valorTotal)}
                    </SecretText>
                  </Text>
                </>
              )}

              {/* Lista */}
              {isLoading ? (
                <SkLista linhas={7} />
              ) : listaFiltrada.length === 0 ? (
                <View style={{ alignItems: 'center', marginTop: 32, paddingHorizontal: 24 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3, textAlign: 'center' }}>
                    {busca || filtro !== 'todos'
                      ? 'Nenhum produto encontrado com esses filtros.'
                      : 'Nenhum produto cadastrado ainda.'}
                  </Text>
                  {busca || filtro !== 'todos' ? (
                    <TouchableOpacity onPress={() => { setBusca(''); setFiltro('todos'); }} style={{ marginTop: 10 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Limpar filtros</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity onPress={() => router.push('/(empresa)/novo-produto')} style={{ marginTop: 10 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>+ Cadastrar primeiro produto</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <View style={painel}>
                  {listaFiltrada.slice(0, limiteProd).map((produto, i) => (
                    <LinhaProduto
                      key={produto.id}
                      produto={produto}
                      primeira={i === 0}
                      aberto={abertoId === produto.id}
                      onAbrir={() => setAbertoId(abertoId === produto.id ? null : produto.id)}
                      onMovimentar={(tipo) => setMovAberta({ produto, tipo })}
                      onHistorico={() => abrirHistoricoProduto(produto)}
                      onEdit={() => router.push(`/(empresa)/editar-produto/${produto.id}` as any)}
                    />
                  ))}
                  {listaFiltrada.length > limiteProd && (
                    <BotaoMostrarMais restantes={listaFiltrada.length - limiteProd} onPress={() => setLimiteProd(l => l + PAGINA)} />
                  )}
                </View>
              )}
            </>
          )
        )}

        {/* ══ MOVIMENTAÇÕES ══ */}
        {aba === 'movimentacoes' && (
          <>
            {/* Erro dos produtos: o filtro de produto e os nomes dependem deles */}
            {isError && (
              <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
            )}

            {/* Navegação de mês */}
            <View style={{ marginHorizontal: 16, marginBottom: 12, flexDirection: 'row' }}>
              <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => navMes(-1)} onSeguinte={podeAvancar ? () => navMes(1) : null} />
            </View>

            {erroMov ? (
              <BannerErro mensagem={erroMov} onTentar={() => { movQuery.refetch(); }} />
            ) : (
              <>
                {/* Filtros: tipo + produto */}
                <View style={{ flexDirection: 'row', gap: 6, marginHorizontal: 16, marginBottom: 10 }}>
                  {TIPOS_MOV.map(t => chip(t.key, t.label, filtroTipo === t.key, () => setFiltroTipo(t.key)))}
                </View>
                <TouchableOpacity
                  onPress={() => setEscolhendoProduto(true)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    marginHorizontal: 16, marginBottom: 10,
                    backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border,
                    paddingHorizontal: 12, height: 42,
                  }}
                >
                  <Search size={15} color={C.text3} strokeWidth={2} />
                  <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: filtroProdId ? C.text : C.text4 }}>
                    {produtoFiltradoNome || 'Filtrar por produto...'}
                  </Text>
                  {filtroProdId ? (
                    <TouchableOpacity onPress={() => setFiltroProdId('')} accessibilityLabel="Limpar filtro de produto" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <X size={15} color={C.text3} strokeWidth={2} />
                    </TouchableOpacity>
                  ) : (
                    <ChevronRight size={14} color={C.text4} />
                  )}
                </TouchableOpacity>

                {/* Resumo do mês numa linha (recortado só pelo produto, como no web) */}
                {!carregandoMov && (
                  <Text style={{ marginHorizontal: 16, marginBottom: 12, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                    {resumoMov.entradas} {resumoMov.entradas === 1 ? 'entrada' : 'entradas'} ({formatarQuantidadeBR(resumoMov.qtdEntradas)} unid.)
                    {' · '}{resumoMov.saidas} {resumoMov.saidas === 1 ? 'saída' : 'saídas'} ({formatarQuantidadeBR(resumoMov.qtdSaidas)} unid.)
                  </Text>
                )}

                {/* Lista */}
                {carregandoMov ? (
                  <SkLista linhas={6} />
                ) : movFiltrados.length === 0 ? (
                  <View style={{ alignItems: 'center', marginTop: 24, paddingHorizontal: 24 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3, textAlign: 'center' }}>
                      {movimentos.length === 0
                        ? 'Nenhuma movimentação registrada neste mês.'
                        : 'Nenhuma movimentação encontrada com esses filtros.'}
                    </Text>
                    {movimentos.length > 0 && (
                      <TouchableOpacity onPress={() => { setFiltroTipo('todos'); setFiltroProdId(''); }} style={{ marginTop: 10 }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Limpar filtros</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : (
                  <View style={painel}>
                    {movFiltrados.slice(0, limiteMov).map((m, i) => <MovimentoRow key={m.id} m={m} primeira={i === 0} />)}
                    {movFiltrados.length > limiteMov && (
                      <BotaoMostrarMais restantes={movFiltrados.length - limiteMov} onPress={() => setLimiteMov(l => l + PAGINA)} />
                    )}
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Modal de movimentação */}
      {movAberta && (
        <ModalMovimentacao
          produto={movAberta.produto}
          produtos={produtos}
          tipoInicial={movAberta.tipo}
          grupo={movAberta.grupo}
          podeVender={podeVender}
          onVender={() => { setMovAberta(null); router.push('/(empresa)/vendas'); }}
          // O iOS não abre uma janela enquanto a outra ainda está fechando: espera a animação.
          onComprar={comprasDisponiveis ? p => { setMovAberta(null); setTimeout(() => setCompraAberta(p ? [p] : []), 350); } : undefined}
          onClose={() => setMovAberta(null)}
          onConfirmar={movimentar}
        />
      )}

      {/* Compra com valor e despesa */}
      {compraAberta && empresaId && (
        <CompraEstoqueModal
          empresaId={empresaId}
          produtos={produtos}
          visiveis={unidadesVisiveis}
          iniciais={compraAberta}
          podeLancarDespesa={pode('despesas.gerenciar')}
          onClose={() => setCompraAberta(null)}
          onGravar={comprar}
          onSalvo={mensagem => { setCompraAberta(null); Alert.alert('Tudo certo', mensagem); }}
        />
      )}

      {/* Filtro de produto das movimentações */}
      {escolhendoProduto && (
        <ModalEscolherProduto
          produtos={produtos}
          valor={filtroProdId}
          onEscolher={(id) => { setFiltroProdId(id); setEscolhendoProduto(false); }}
          onClose={() => setEscolhendoProduto(false)}
        />
      )}

      {/* Ajuste de unidades */}
      {modalUnidades && (
        <UnidadesEstoqueModal
          visiveis={unidadesVisiveis}
          onClose={() => setModalUnidades(false)}
          onSalvar={salvarUnidades}
          onSalvo={() => { setModalUnidades(false); Alert.alert('Unidades atualizadas'); }}
        />
      )}
    </View>
  );
}

export default comTemaDoUsuario(EstoqueScreen);
