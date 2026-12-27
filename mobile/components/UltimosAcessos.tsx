import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import {
  carregarUltimosAcessos, descreverAcesso, APOIO_ULTIMOS_ACESSOS, TITULO_ULTIMOS_ACESSOS, VAZIO_ULTIMOS_ACESSOS,
} from '@shared/ultimos-acessos';

/** Cartão "Últimos acessos" da Equipe (113). Quem chama confere `equipe.ver_acessos`; o banco também. */
export function UltimosAcessos({ empresaId }: { empresaId: string }) {
  const { C } = useTema();
  const { data, isError, error, isLoading, refetch } = useQuery({
    queryKey: ['ultimos-acessos', empresaId],
    staleTime: 0,
    queryFn: () => carregarUltimosAcessos(supabase, empresaId),
  });
  // `null` = banco sem a 113.
  if (data === null) return null;
  const texto = { fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 } as const;

  return (
    <View style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 }}>
        <Text accessibilityRole="header" style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14.5, color: C.text }}>{TITULO_ULTIMOS_ACESSOS}</Text>
        <Text style={texto}>{APOIO_ULTIMOS_ACESSOS}</Text>
      </View>
      {isError ? (
        <View style={{ backgroundColor: C.roseSoft, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.rose }}>
            {error instanceof Error ? error.message : 'Não foi possível carregar os últimos acessos.'}
          </Text>
          <TouchableOpacity onPress={() => refetch()}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.rose, textDecorationLine: 'underline' }}>Tentar de novo</Text>
          </TouchableOpacity>
        </View>
      ) : isLoading || !data ? (
        <ActivityIndicator color={C.primaryTexto} style={{ paddingBottom: 14 }} />
      ) : data.length === 0 ? (
        <Text style={{ ...texto, paddingHorizontal: 14, paddingBottom: 14 }}>{VAZIO_ULTIMOS_ACESSOS}</Text>
      ) : data.map((a) => (
        <View key={a.id} style={{ paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>{a.nome}</Text>
          <Text style={texto}>{descreverAcesso(a)}</Text>
        </View>
      ))}
    </View>
  );
}
