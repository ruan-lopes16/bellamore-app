import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Erro, F, Linha, Painel, Retrato, TituloPainel } from '@/components/Pecas';
import { Sk } from '@/components/Esqueleto';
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

  return (
    <Painel>
      <TituloPainel titulo={TITULO_ULTIMOS_ACESSOS} />
      <Text style={{ paddingHorizontal: 16, paddingBottom: 14, fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>
        {data?.length === 0 ? VAZIO_ULTIMOS_ACESSOS : APOIO_ULTIMOS_ACESSOS}
      </Text>
      {isError ? (
        <View style={{ padding: 16, backgroundColor: C.redSoft }}>
          <Erro texto={error instanceof Error ? error.message : 'Não foi possível carregar os últimos acessos.'} aoTentar={() => refetch()} />
        </View>
      ) : isLoading || !data ? (
        <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 16 }}>{[1, 2, 3].map((i) => <Sk key={i} h={36} r={10} />)}</View>
      ) : data.map((a) => <Linha key={a.id} antes={<Retrato nome={a.nome} tamanho={36} />} titulo={a.nome} apoio={descreverAcesso(a)} />)}
    </Painel>
  );
}
