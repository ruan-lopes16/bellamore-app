import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Bell, Search, X } from 'lucide-react-native';
import { casaBusca } from '@shared/busca';
import { buscarNoCatalogo, carregarBuscaGlobal } from '@shared/busca-global';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { useTema } from '@/lib/tema';
import { supabase } from '@/lib/supabase';
import { destinosDoEstudio, type Destino } from '@/lib/navegacaoEstudio';

const forte = 'PlusJakartaSans_600SemiBold';

/** A busca só monta o catálogo durante a consulta. O banco filtra os dados pela sessão. */
function Resultados({ profissional, empresa, fechar }: { profissional: boolean; empresa: string; fechar: () => void }) {
  const { C } = useTema();
  const { pode, chaves } = usePermissoes();
  const user = useAuthStore(s => s.user?.id);
  const insets = useSafeAreaInsets();
  const reduzir = useReducedMotion();
  const [termo, definir] = useState('');
  const texto = termo.trim();
  const consulta = useQuery({
    queryKey: ['busca-estudio', empresa, user, profissional, chaves],
    enabled: !!texto && !!empresa && !!user,
    gcTime: 0,
    retry: false,
    queryFn: () => carregarBuscaGlobal(supabase, empresa, !profissional),
  });

  const destinos = useMemo(() => {
    const itens = destinosDoEstudio(profissional, pode);
    if (!texto) return itens.slice(0, 6);
    const telas = itens.filter(item => casaBusca(texto, item.nome));
    if (!consulta.data) return telas;
    const { clientes, servicos } = buscarNoCatalogo(consulta.data, texto);
    const area = profissional ? '/(profissional)' : '/(empresa)';
    for (const c of clientes) telas.push({ tipo: 'Cliente', nome: c.nome, rota: '/(empresa)/cliente/' + c.id });
    for (const s of servicos) telas.push({ tipo: 'Serviço', nome: s.nome, rota: area + '/servicos?servico=' + encodeURIComponent(s.id) });
    return telas;
  }, [texto, consulta.data, profissional, pode]);

  function abrir(item: Destino) {
    fechar();
    router.push(item.rota as never);
  }

  return (
    <Modal transparent visible onRequestClose={fechar} animationType={reduzir ? 'none' : 'fade'}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: '#18102675', paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: insets.bottom + 10 }}>
        <Pressable accessible={false} onPress={fechar} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
        <View accessibilityViewIsModal style={{ backgroundColor: C.surface, borderRadius: 16, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 14, paddingRight: 6, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Search size={19} color={C.text3} />
            <TextInput accessibilityLabel="Busca geral" autoFocus autoCapitalize="none" autoCorrect={false} value={termo} onChangeText={definir}
              placeholder={profissional ? 'Serviço ou tela' : 'Cliente, serviço ou tela'} placeholderTextColor={C.text3}
              returnKeyType="search" onSubmitEditing={() => destinos[0] && abrir(destinos[0])}
              style={{ flex: 1, minHeight: 54, fontSize: 16, color: C.text }} />
            <TouchableOpacity onPress={fechar} accessibilityRole="button" accessibilityLabel="Fechar busca"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><X size={19} color={C.text2} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 8 }}>
            {destinos.map(item => (
              <TouchableOpacity key={item.rota} onPress={() => abrir(item)} accessibilityRole="button"
                style={{ flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 8, alignItems: 'center' }}>
                <Text numberOfLines={2} style={{ flex: 1, color: C.text, fontFamily: forte, fontSize: 14 }}>{item.nome}</Text>
                <Text style={{ fontSize: 12, color: C.text3 }}>{item.tipo}</Text>
                <ArrowUpRight size={16} color={C.text3} />
              </TouchableOpacity>
            ))}
            {!!texto && (consulta.isLoading ? <ActivityIndicator color={C.accent} style={{ margin: 16 }} /> :
              consulta.isError ? <TouchableOpacity onPress={() => consulta.refetch()} accessibilityRole="button" style={{ padding: 16 }}>
                <Text style={{ color: C.redTexto }}>Falha na busca. Toque para tentar de novo.</Text>
              </TouchableOpacity> : !destinos.length ? <Text accessibilityLiveRegion="polite" style={{ color: C.text3, padding: 16 }}>Nenhum resultado. Tente uma parte do nome.</Text> : null)}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Controle comum aos módulos de gestão e ao início dos dois perfis. */
export function BuscaGlobal({ clara = false, soBusca = false }: { clara?: boolean; soBusca?: boolean }) {
  const { C } = useTema();
  const { permissoesCarregadas, permissoesErro } = usePermissoes();
  const { user, empresaAtiva, isOwner, roleAtivo } = useAuthStore();
  const [aberta, mostrar] = useState(false);
  if (!user || !empresaAtiva || !permissoesCarregadas || permissoesErro) return null;
  const profissional = !isOwner && roleAtivo === 'profissional';
  const grupo = profissional ? '/(profissional)' : '/(empresa)';
  const cor = clara ? C.text2 : '#fff';
  const rotulo = profissional ? 'Buscar serviço ou tela' : 'Buscar cliente, serviço ou tela';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={rotulo} onPress={() => mostrar(true)}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8, minHeight: 44, borderRadius: 11,
          backgroundColor: clara ? C.surface : '#ffffff1a', borderColor: clara ? C.border : '#ffffff18', borderWidth: 1 }}>
        <Search size={17} color={cor} />
        <Text numberOfLines={1} style={{ flex: 1, color: cor, fontSize: 13, fontFamily: 'PlusJakartaSans_500Medium' }}>{rotulo}</Text>
      </TouchableOpacity>
      {!soBusca && <>
        <TouchableOpacity onPress={() => router.push((grupo + '/notificacoes') as never)} accessibilityLabel="Notificações" accessibilityRole="button"
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Bell size={19} color={cor} /></TouchableOpacity>
        <TouchableOpacity onPress={() => router.push((grupo + '/configuracoes') as never)} accessibilityLabel="Configurações" accessibilityRole="button"
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, width: 35, height: 35, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: forte, color: C.primaryTexto }}>{(user.nome || '?').trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}</Text>
          </View>
        </TouchableOpacity>
      </>}
      {aberta && <Resultados key={empresaAtiva.id + user.id} empresa={empresaAtiva.id} profissional={profissional} fechar={() => mostrar(false)} />}
    </View>
  );
}
