import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
import { FONTE } from '@/lib/fontes';
import { useSino } from '@/hooks/useNotificacoes';
import { Toque } from '@/components/Toque';
import { iniciais } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { destinosDoEstudio, type Destino } from '@/lib/navegacaoEstudio';

const forte = FONTE.titulo;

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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.veu, paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: insets.bottom + 10 }}>
        <Pressable accessible={false} onPress={fechar} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
        <View accessibilityViewIsModal style={{ backgroundColor: C.surface, borderRadius: 16, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 14, paddingRight: 6, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Search size={19} color={C.text3} />
            <TextInput accessibilityLabel="Busca geral" autoFocus autoCapitalize="none" autoCorrect={false} value={termo} onChangeText={definir}
              placeholder={profissional ? 'Serviço ou tela' : 'Cliente, serviço ou tela'} placeholderTextColor={C.text3}
              returnKeyType="search" onSubmitEditing={() => destinos[0] && abrir(destinos[0])}
              style={{ flex: 1, minHeight: 54, fontFamily: FONTE.media, fontSize: 16, color: C.text }} />
            <Toque onPress={fechar} accessibilityRole="button" accessibilityLabel="Fechar busca"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><X size={19} color={C.text2} /></Toque>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 8 }}>
            {destinos.map(item => (
              <Toque key={item.rota} onPress={() => abrir(item)} accessibilityRole="button"
                style={{ flexDirection: 'row', gap: 10, minHeight: 48, paddingHorizontal: 8, alignItems: 'center' }}>
                <Text numberOfLines={2} style={{ flex: 1, color: C.text, fontFamily: FONTE.forte, fontSize: 15 }}>{item.nome}</Text>
                <Text style={{ fontFamily: FONTE.normal, fontSize: 13, color: C.text3 }}>{item.tipo}</Text>
                <ArrowUpRight size={16} color={C.text3} />
              </Toque>
            ))}
            {!!texto && (consulta.isLoading ? <ActivityIndicator color={C.accent} style={{ margin: 16 }} /> :
              consulta.isError ? <Toque onPress={() => consulta.refetch()} accessibilityRole="button" style={{ padding: 16 }}>
                <Text style={{ fontFamily: FONTE.forte, fontSize: 14, color: C.redTexto }}>Falha na busca. Toque para tentar de novo.</Text>
              </Toque> : !destinos.length ? <Text accessibilityLiveRegion="polite" style={{ fontFamily: FONTE.normal, fontSize: 14, color: C.text3, padding: 16 }}>Nenhum resultado. Tente uma parte do nome.</Text> : null)}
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
  const sino = useSino();
  if (!user || !empresaAtiva || !permissoesCarregadas || permissoesErro) return null;
  const profissional = !isOwner && roleAtivo === 'profissional';
  const grupo = profissional ? '/(profissional)' : '/(empresa)';
  const cor = clara ? C.text2 : '#FFFFFF';
  const rotulo = profissional ? 'Buscar serviço ou tela' : 'Buscar cliente, serviço ou tela';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 14,
      ...(clara ? null : { marginHorizontal: -16, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.12)' }) }}>
      <Toque accessibilityRole="button" accessibilityLabel={rotulo} onPress={() => mostrar(true)}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 9, minHeight: 42, borderRadius: 12,
          backgroundColor: clara ? C.surface : 'rgba(255,255,255,0.11)', borderColor: C.border, borderWidth: clara ? 1 : 0 }}>
        <Search size={18} color={cor} strokeWidth={2} />
        <Text numberOfLines={1} style={{ flex: 1, color: clara ? C.text3 : '#E2D7F3', fontSize: 14, fontFamily: FONTE.media }}>{rotulo}</Text>
      </Toque>
      {!soBusca && <>
        <Toque onPress={() => router.push((grupo + '/notificacoes') as never)} accessibilityLabel={sino ? `Notificações, ${sino} para ver` : 'Notificações'} accessibilityRole="button"
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Bell size={20} color={cor} strokeWidth={1.9} />
          {!!sino && <View style={{ position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF8FB3', borderWidth: clara ? 0 : 1, borderColor: C.faixa }} />}
        </Toque>
        <Toque onPress={() => router.push((grupo + '/configuracoes') as never)} accessibilityLabel="Meu perfil e configurações" accessibilityRole="button"
          style={{ width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
          <View style={{ backgroundColor: '#EEE8FA', borderRadius: 18, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: forte, fontSize: 13, color: '#2C1750' }}>{iniciais(user.nome)}</Text>
          </View>
        </Toque>
      </>}
      {aberta && <Resultados key={empresaAtiva.id + user.id} empresa={empresaAtiva.id} profissional={profissional} fechar={() => mostrar(false)} />}
    </View>
  );
}
