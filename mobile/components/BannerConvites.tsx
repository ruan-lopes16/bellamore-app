import { useRef, useState } from 'react';
import { View, Text, Alert } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MailOpen } from 'lucide-react-native';

import { Botao, F, QuadroIcone } from '@/components/Pecas';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { rotaInicial } from '@/lib/permissions';
import { carregarMeusConvites, aceitarConvite, recusarConvite } from '@shared/convites-consultas';
import { rotuloPapelEquipe } from '@shared/equipe';
import { useTemaGlobal } from '@/lib/tema';

/**
 * Banner "Você foi convidada para entrar na equipe de {empresa} como {papel}" com Aceitar e Recusar
 * (migration 092). Flutua no topo das áreas logadas e da tela de criar empresa, sem deslocar o conteúdo.
 * Aceitar troca a empresa ativa para a nova e recarrega a sessão e os dados; sem a 092 a lista vem
 * vazia e o banner não aparece. Nunca grava em `empresa_membros`: tudo passa pelas funções do banco.
 */
export function BannerConvites() {
  // Fica no layout, fora de qualquer tela com tema: segue a escolha da pessoa direto.
  const { C } = useTemaGlobal();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const ocupadoRef = useRef(false);

  const { data: convites = [] } = useQuery({
    queryKey: ['meus-convites', user?.id],
    enabled: !!user?.id,
    staleTime: 1000 * 30,
    queryFn: () => carregarMeusConvites(supabase),
  });

  if (convites.length === 0) return null;

  async function responder(id: string, aceitar: boolean) {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupadoId(id);
    try {
      if (!aceitar) {
        await recusarConvite(supabase, id);
        await qc.invalidateQueries({ queryKey: ['meus-convites'] });
        return;
      }
      const empresaId = await aceitarConvite(supabase, id);
      // Troca a empresa ativa para a nova e recarrega sessão, permissões e todos os dados.
      await useAuthStore.getState().carregarSessao({ manterEmpresaId: empresaId });
      await qc.invalidateQueries();
      const { roleAtivo, isOwner } = useAuthStore.getState();
      const papel = isOwner ? 'owner' : roleAtivo;
      if (papel) router.replace(rotaInicial(papel) as any);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível responder ao convite.');
      qc.invalidateQueries({ queryKey: ['meus-convites'] });
    } finally {
      ocupadoRef.current = false;
      setOcupadoId(null);
    }
  }

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 12, right: 12, zIndex: 50, elevation: 12, gap: 8 }}>
      {convites.map((c) => {
        const ocupado = ocupadoId === c.id;
        return (
          <View key={c.id} style={{
            backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, gap: 13,
            shadowColor: '#160A2B', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 5 },
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <QuadroIcone icone={MailOpen} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text, lineHeight: 20 }}>
                  Você foi convidada para entrar na equipe de {c.empresa_nome} como {rotuloPapelEquipe(c.role).toLowerCase()}.
                </Text>
                {c.convidado_por_nome ? (
                  <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3, marginTop: 2 }}>
                    Convite de {c.convidado_por_nome}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Botao flex={1} texto="Recusar" onPress={() => void responder(c.id, false)} disabled={ocupadoId !== null} />
              <Botao flex={1} cheio texto={ocupado ? 'Um instante…' : 'Aceitar'} onPress={() => void responder(c.id, true)} disabled={ocupadoId !== null} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
