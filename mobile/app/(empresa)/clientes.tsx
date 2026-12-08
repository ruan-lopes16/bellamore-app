import { useState, useCallback, useMemo } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Pressable, ScrollView,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, ChevronRight } from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { usePermissoes } from '@/lib/permissions';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador } from '@/components/CabecalhoTela';
import { definicaoClientes } from '@shared/exportacao/clientes';
import { SecretText } from '@/components/Secret';
import { useClientes } from '@/hooks/useClientes';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';
import {
  contarFiltros, filtrarClientes, tagsDaLinha, textoUltimaVisita, textoListaVazia,
  ROTULO_FILTRO, ROTULO_SEGMENTO, FILTROS_CLIENTES,
  type Agregado, type ClienteBase, type FiltroClientes,
} from '@shared/clientes-segmentos';
import { BarraDeStatus, comTemaDoUsuario, useTema, type Paleta } from '@/lib/tema';

// ── Constantes ───────────────────────────────────────────────

/** Cor de cada tag (pelo rótulo de `tagsDaLinha`; "Arquivada" usa a padrão). Mesmas cores do web. */
const corTag = (C: Paleta): Record<string, { bg: string; color: string }> => ({
  [ROTULO_SEGMENTO.vip]:        { bg: C.primarySoft, color: C.primaryTexto },
  [ROTULO_SEGMENTO.recorrente]: { bg: C.greenSoft,   color: C.greenTexto },
  [ROTULO_SEGMENTO.em_risco]:   { bg: C.amberSoft,   color: C.amberTexto },
  [ROTULO_SEGMENTO.sumida]:     { bg: C.roseSoft,    color: C.rose },
  [ROTULO_SEGMENTO.nova]:       { bg: C.bg,          color: C.text2 },
});
const corTagPadrao = (C: Paleta) => ({ bg: C.bg, color: C.text3 });

function iniciaisNome(nome: string) {
  return nome.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}

// ── Linha da lista ───────────────────────────────────────────

function ClienteItem({ item, agregado, hoje, primeira, ultima }: {
  item: ClienteBase; agregado: Agregado | undefined; hoje: string; primeira: boolean; ultima: boolean;
}) {
  const { C } = useTema();
  // No celular só cabe a situação principal (igual ao web).
  const tag = tagsDaLinha(item, agregado, hoje)[0];
  const cfg = tag ? (corTag(C)[tag] ?? corTagPadrao(C)) : null;

  return (
    <TouchableOpacity
      onPress={() => router.push(`/(empresa)/cliente/${item.id}` as any)}
      activeOpacity={0.7}
      style={{
        backgroundColor: C.surface,
        borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.border,
        borderTopWidth: primeira ? 1 : 0,
        borderBottomWidth: 1, borderBottomColor: ultima ? C.border : C.bg,
        borderTopLeftRadius: primeira ? 12 : 0, borderTopRightRadius: primeira ? 12 : 0,
        borderBottomLeftRadius: ultima ? 12 : 0, borderBottomRightRadius: ultima ? 12 : 0,
        paddingHorizontal: 14, paddingVertical: 11,
        flexDirection: 'row', alignItems: 'center', gap: 12,
      }}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.primaryTexto }}>
          {iniciaisNome(item.nome)}
        </Text>
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
          {item.nome}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 1 }}>
          {textoUltimaVisita(agregado?.ultimaVisita)}
        </Text>
      </View>

      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>
          {formatarMoeda(agregado?.totalGasto ?? 0)}
        </SecretText>
        {tag && cfg && (
          <View style={{ backgroundColor: cfg.bg, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: cfg.color }}>{tag}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Clientes() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { pode } = usePermissoes();

  const [filtro, setFiltro] = useState<FiltroClientes>('todas');
  const [busca, setBusca] = useState('');

  const { data: base, isLoading, isError, refetch } = useClientes();
  const hoje = hojeBRT();
  const todas = base?.clientes;
  const agregados = base?.agregados;
  const contagem = useMemo(
    () => (todas && agregados ? contarFiltros(todas, agregados, hoje) : null),
    [todas, agregados, hoje],
  );
  const clientes = useMemo(
    () => (todas && agregados ? filtrarClientes(todas, agregados, filtro, busca, hoje) : []),
    [todas, agregados, filtro, busca, hoje],
  );
  // Linha de filtros com contagem (os 6 cartões de segmento viraram estes filtros no redesign).
  const filtros = FILTROS_CLIENTES.map((f) => ({ key: f, label: ROTULO_FILTRO[f], n: contagem && !isError ? contagem[f] : null }));

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  if (!fontsLoaded) return null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <FlashList
        data={clientes}
        keyExtractor={(item) => item.id}
        estimatedItemSize={60}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />
        }
        contentContainerStyle={{ paddingBottom: 100 }}
        // Elemento (não função inline): uma função nova a cada render remontaria o cabeçalho a cada
        // tecla da busca, fechando o teclado.
        ListHeaderComponent={(
          <>
            <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20 }}>
              <CabecalhoTela rotulo="Atendimento" titulo="Clientes" marginBottom={12}>
                <Espacador />
                <BotaoExportar
                  redondo
                  disabled={isLoading || isError || !base}
                  definicao={definicaoClientes()}
                  getLinhas={() => clientes.map((c) => ({ nome: c.nome, telefone: c.telefone ?? null, email: c.email ?? null, dataNascimento: c.data_nascimento ?? null, criadoEm: c.created_at }))}
                  cor={C.text2}
                />
                {pode('clientes.cadastrar') && (
                  <BotaoCriar rotulo="Nova cliente" onPress={() => router.push('/(empresa)/novo-cliente' as any)} />
                )}
              </CabecalhoTela>

              {/* Busca */}
              <View style={{ position: 'relative', marginBottom: 12 }}>
                <View style={{ position: 'absolute', left: 12, top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 }}>
                  <Search size={15} color={C.text4} strokeWidth={2} />
                </View>
                <TextInput
                  value={busca}
                  onChangeText={setBusca}
                  placeholder="Buscar por nome, telefone ou e-mail"
                  placeholderTextColor={C.text4}
                  style={{
                    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
                    borderRadius: 10, height: 42, paddingLeft: 36, paddingRight: 12,
                    fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text,
                  }}
                />
              </View>
            </View>

            {/* Filtros com contagem */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 20, gap: 6, paddingBottom: 14 }}>
              {filtros.map(({ key, label, n }) => {
                const on = filtro === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setFiltro(key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: 6,
                      height: 32, paddingHorizontal: 12, borderRadius: 16,
                      backgroundColor: on ? C.primary : C.surface,
                      borderWidth: 1, borderColor: on ? C.primary : C.border,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: on ? '#fff' : C.text2 }}>{label}</Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: on ? 'rgba(255,255,255,0.75)' : C.text4 }}>{n ?? '—'}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Aviso de erro de carga */}
            {isError && (
              <View
                accessibilityRole="alert"
                style={{ marginHorizontal: 20, marginBottom: 14, padding: 12, borderRadius: 10, backgroundColor: C.roseSoft, borderWidth: 1, borderColor: C.border }}
              >
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.rose }}>
                  Não foi possível carregar os clientes. Puxe para atualizar.
                </Text>
              </View>
            )}
          </>
        )}
        renderItem={({ item, index }) => (
          <View style={{ paddingHorizontal: 20 }}>
            <ClienteItem item={item} agregado={agregados?.get(item.id)} hoje={hoje}
              primeira={index === 0} ultima={index === clientes.length - 1} />
          </View>
        )}
        ListFooterComponent={clientes.length > 0 ? (
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, textAlign: 'center', marginTop: 12 }}>
            {clientes.length} {clientes.length === 1 ? 'cliente' : 'clientes'}
          </Text>
        ) : null}
        ListEmptyComponent={() => (isError || isLoading) ? null : (
          <View style={{
            marginHorizontal: 20, backgroundColor: C.surface,
            borderWidth: 1, borderColor: C.border,
            borderRadius: 12, padding: 32, alignItems: 'center',
          }}>
            <Search size={26} color={C.text4} strokeWidth={1.5} />
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text3, marginTop: 10, textAlign: 'center' }}>
              {textoListaVazia(filtro, busca)}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

export default comTemaDoUsuario(Clientes);
