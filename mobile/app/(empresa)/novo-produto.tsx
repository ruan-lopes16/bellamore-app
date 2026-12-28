import { useState, useMemo, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  View, Text, ScrollView, TouchableOpacity,
  TextInput, KeyboardAvoidingView, Platform,
  StatusBar, ActivityIndicator, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { ChevronLeft, Package } from 'lucide-react-native';
import {
  useFonts,
  Fraunces_600SemiBold,
  Fraunces_700Bold,
} from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useEstoque } from '@/hooks/useEstoque';
import { mensagemErroBanco } from '@shared/erros';
import { parseValorBR } from '@shared/comanda-fechamento';
import {
  CATEGORIAS_PRODUTO, rotuloCategoriaProduto, rotuloUnidade, unidadesParaSeletor,
  unidadePedeQtdPorUnidade, montarProduto, margemVenda, formatarQuantidadeBR,
  type TipoProduto, type OriginalProduto,
} from '@shared/estoque';
import { camposIcone, erroIconeSemColuna, type EscolhaIcone } from '@shared/icone-produto';
import { SeletorIconeProduto } from '@/components/IconeProduto';
import { useTema, BarraDeStatus, comTemaDoUsuario } from '@/lib/tema';

// ── Constantes ───────────────────────────────────────────────


// ── Componentes auxiliares ───────────────────────────────────

function Label({ children }: { children: string }) {
  const { C } = useTema();
  return (
    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text3, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
      {children}
    </Text>
  );
}

function Field({
  label, value, onChange, placeholder, keyboardType = 'default', opcional = false, dica,
}: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; keyboardType?: 'default' | 'decimal-pad' | 'numeric' | 'numbers-and-punctuation';
  opcional?: boolean; dica?: string;
}) {
  const { C } = useTema();
  return (
    <View style={{ marginBottom: 20 }}>
      <View style={{ flexDirection: 'row', gap: 4, marginBottom: 8 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text3, letterSpacing: 1, textTransform: 'uppercase' }}>
          {label}
        </Text>
        {opcional && (
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
            (opcional)
          </Text>
        )}
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.text4}
        keyboardType={keyboardType}
        style={{
          backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
          borderRadius: 12, padding: 14,
          fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text,
        }}
      />
      {!!dica && (
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4, marginTop: 6 }}>{dica}</Text>
      )}
    </View>
  );
}

/**
 * Teclado numérico que deixa digitar o sinal de menos (o saldo pode ser negativo).
 * No iOS o "decimal-pad" não tem "-", então usa "numbers-and-punctuation"; no Android "numeric" é com sinal.
 */
const TECLADO_COM_SINAL = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

function ChipSelector({ label, options, value, onChange }: {
  label: string; options: { key: string; label: string }[]; value: string; onChange: (v: string) => void;
}) {
  const { C } = useTema();
  return (
    <View style={{ marginBottom: 20 }}>
      <Label>{label}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
        {options.map((opt) => {
          const ativo = value === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => onChange(opt.key)}
              style={{
                paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20,
                backgroundColor: ativo ? C.primary : C.surface,
                borderWidth: 1, borderColor: ativo ? C.primaryTexto : C.border,
              }}
            >
              <Text style={{
                fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13,
                color: ativo ? '#fff' : C.text3,
              }}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

function TipoSelector({ value, onChange }: { value: TipoProduto; onChange: (v: TipoProduto) => void }) {
  const { C } = useTema();
  const opcoes: { key: TipoProduto; titulo: string; sub: string; cor: string }[] = [
    { key: 'material', titulo: 'Material / Insumo', sub: 'Usado em atendimentos', cor: C.primary },
    { key: 'venda', titulo: 'Para venda (PDV)', sub: 'Revenda para clientes', cor: C.green },
  ];
  return (
    <View style={{ marginBottom: 20 }}>
      <Label>Tipo de produto</Label>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {opcoes.map((o) => {
          const ativo = value === o.key;
          return (
            <TouchableOpacity
              key={o.key}
              onPress={() => onChange(o.key)}
              style={{
                flex: 1, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 14, alignItems: 'center', gap: 4,
                backgroundColor: ativo ? C.surface : C.bg,
                borderWidth: 2, borderColor: ativo ? o.cor : C.border,
              }}
            >
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: ativo ? o.cor : C.text3, textAlign: 'center' }}>
                {o.titulo}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4, textAlign: 'center' }}>
                {o.sub}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** Invalida tudo que embute dados do produto: lista, movimentos (nome/unidade) e o alerta do Dashboard. */
function invalidarEstoque(qc: QueryClient, empresaId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ['estoque', empresaId] }),
    qc.invalidateQueries({ queryKey: ['estoque-movimentos'] }),
    qc.invalidateQueries({ queryKey: ['estoque-baixo'] }),
  ]);
}

// ── Tela ─────────────────────────────────────────────────────

function NovoProdutoScreen() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva } = useAuthStore();
  const qc = useQueryClient();
  const { unidadesVisiveis, erroUnidades } = useEstoque();
  const salvandoRef = useRef(false);

  const opcoesUnidade = useMemo(
    () => unidadesParaSeletor(unidadesVisiveis).map((u) => ({ key: u, label: rotuloUnidade(u) === u ? u : `${rotuloUnidade(u)} (${u})` })),
    [unidadesVisiveis],
  );
  const opcoesCategoria = useMemo(() => CATEGORIAS_PRODUTO.map((c) => ({ key: c.key, label: c.label })), []);

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoProduto>('material');
  const [categoria, setCategoria] = useState('outros');
  // Vazia = a primeira do seletor (a empresa pode ter ocultado 'un').
  const [unidadeEscolhida, setUnidade] = useState('');
  const unidade = unidadeEscolhida || (opcoesUnidade[0]?.key ?? 'un');
  const [qtdPorUn, setQtdPorUn] = useState('');
  const [estAtual, setEstAtual] = useState('0');
  const [estMin, setEstMin] = useState('0');
  const [custo, setCusto] = useState('');
  const [precoVenda, setPrecoVenda] = useState('');
  const [icone, setIcone] = useState<EscolhaIcone>({ icone: null, icone_cor: null });
  const [loading, setLoading] = useState(false);
  const margem = margemVenda(parseValorBR(custo), parseValorBR(precoVenda));

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) return null;

  async function handleSalvar() {
    if (!empresaAtiva || salvandoRef.current) return;
    const r = montarProduto(
      { nome, tipo, categoria, unidade, qtdPorUnidade: qtdPorUn, estoqueAtual: estAtual, estoqueMinimo: estMin, precoCusto: custo, precoVenda },
      { empresaId: empresaAtiva.id, editando: false },
    );
    if ('erro' in r) {
      Alert.alert('Confira os dados', r.erro);
      return;
    }

    salvandoRef.current = true;
    setLoading(true);
    try {
      const { error } = await supabase.from('produtos').insert({ ...r.payload, ...(tipo === 'venda' ? camposIcone(icone) : {}) });
      if (error) {
        Alert.alert('Não foi possível cadastrar', erroIconeSemColuna(error) ?? mensagemErroBanco(error, 'cadastrar produto'));
        return;
      }
      await invalidarEstoque(qc, empresaAtiva.id);
      router.back();
    } finally {
      salvandoRef.current = false;
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: C.bg }}
    >
      <BarraDeStatus />

      {/* Header */}
      <View style={{
        paddingTop: insets.top + 12, paddingHorizontal: 24, paddingBottom: 16,
        flexDirection: 'row', alignItems: 'center', gap: 12,
      }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 4 }}>
          <ChevronLeft size={22} color={C.text} strokeWidth={2} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3, letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 2 }}>
            Estoque
          </Text>
          <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 22, color: C.text }}>
            Novo Produto
          </Text>
        </View>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Package size={18} color={C.primaryTexto} strokeWidth={2} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: insets.bottom + 100 }}>
        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}>

          <TipoSelector value={tipo} onChange={setTipo} />

          <Field
            label="Nome do produto"
            value={nome}
            onChange={setNome}
            placeholder={tipo === 'venda' ? 'Ex: Água de Coco 350ml' : 'Ex: Cola para cílios 5ml'}
          />

          <ChipSelector label="Categoria" options={opcoesCategoria} value={categoria} onChange={setCategoria} />

          {!!erroUnidades && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4, marginBottom: 12 }}>
              Não foi possível carregar as unidades da empresa; mostrando a lista padrão.
            </Text>
          )}
          <ChipSelector label="Unidade de medida" options={opcoesUnidade} value={unidade} onChange={setUnidade} />

          {unidadePedeQtdPorUnidade(unidade) && (
            <Field
              label={`Quantas unidades vêm dentro ${unidade === 'cx' ? 'da caixa' : 'do pacote'}?`}
              value={qtdPorUn}
              onChange={setQtdPorUn}
              placeholder="Ex: 12"
              keyboardType="decimal-pad"
              opcional
            />
          )}

          <Field
            label="Quantidade atual"
            value={estAtual}
            onChange={setEstAtual}
            placeholder={`Quantidade em ${unidade}`}
            keyboardType={TECLADO_COM_SINAL}
          />

          <Field
            label="Quantidade mínima"
            value={estMin}
            onChange={setEstMin}
            placeholder="Qtd. mínima antes do alerta"
            keyboardType="decimal-pad"
            dica="Abaixo disso → alerta de reposição"
          />

          <Field
            label="Custo unitário (R$)"
            value={custo}
            onChange={setCusto}
            placeholder="0,00"
            keyboardType="decimal-pad"
            opcional
          />

          {tipo === 'venda' && (
            <Field
              label="Preço de venda (R$)"
              value={precoVenda}
              onChange={setPrecoVenda}
              placeholder="0,00"
              keyboardType="decimal-pad"
              dica={margem !== null ? `Margem: ${margem}%` : 'Aparece no PDV'}
            />
          )}

          {tipo === 'venda' && <SeletorIconeProduto nome={nome} valor={icone} onChange={setIcone} />}

        </MotiView>
      </ScrollView>

      {/* Botão salvar fixo */}
      <View style={{
        position: 'absolute', bottom: insets.bottom + 16, left: 24, right: 24,
      }}>
        <TouchableOpacity
          onPress={handleSalvar}
          disabled={loading}
          style={{ backgroundColor: C.primary, borderRadius: 16, padding: 17, alignItems: 'center' }}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>
                Salvar Produto
              </Text>
          }
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

export default comTemaDoUsuario(NovoProdutoScreen);
