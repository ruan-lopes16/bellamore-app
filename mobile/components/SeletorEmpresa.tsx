import { useState } from 'react';
import { View, ActivityIndicator, Alert, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle, ChevronRight } from 'lucide-react-native';
import { Linha, Painel, Retrato, TituloPainel } from '@/components/Pecas';
import { useAuthStore } from '@/stores/authStore';
import { rotaInicial } from '@/lib/permissions';
import { useTema } from '@/lib/tema';

function rotuloPapel(role: string, owner: boolean) {
  if (owner) return 'Proprietário(a)';
  if (role === 'gestor') return 'Gestor(a)';
  if (role === 'profissional') return 'Profissional';
  return 'Sem acesso';
}

/**
 * Seletor de empresa do app (menu Mais e Início da profissional). Aparece só com 2 ou mais
 * vínculos. Ao trocar: salva a escolha no aparelho, recarrega a sessão (`trocarEmpresa`), invalida
 * todas as queries e vai para a tela inicial do papel nessa empresa. O _layout raiz registra o
 * aparelho de push na empresa nova.
 */
export function SeletorEmpresa({ style }: { style?: StyleProp<ViewStyle> }) {
  const { C } = useTema();
  const { empresasDisponiveis, empresaAtiva, trocarEmpresa } = useAuthStore();
  const qc = useQueryClient();
  const [trocando, setTrocando] = useState<string | null>(null);

  if (empresasDisponiveis.length < 2) return null;

  async function trocar(empresaId: string) {
    if (trocando || empresaId === empresaAtiva?.id) return;
    setTrocando(empresaId);
    try {
      await trocarEmpresa(empresaId);
      await qc.invalidateQueries();
      const s = useAuthStore.getState();
      if (s.roleAtivo) router.replace(rotaInicial(s.isOwner ? 'owner' : s.roleAtivo) as any);
    } catch {
      Alert.alert('Não foi possível trocar de empresa', 'Confira a conexão e tente de novo.');
    } finally {
      setTrocando(null);
    }
  }

  return (
    <View style={style}>
      <Painel>
        <TituloPainel titulo="Empresas" />
        {empresasDisponiveis.map(({ empresa, role, isOwner }) => {
          const ativa = empresa.id === empresaAtiva?.id;
          return (
            <Linha key={empresa.id} antes={<Retrato nome={empresa.nome} />} titulo={empresa.nome} apoio={`${rotuloPapel(role, isOwner)}${ativa ? ', aberta agora' : ''}`}
              onPress={ativa ? undefined : () => void trocar(empresa.id)}
              depois={trocando === empresa.id
                ? <ActivityIndicator color={C.accent} />
                : ativa
                  ? <CheckCircle size={19} color={C.accent} strokeWidth={2} />
                  : <ChevronRight size={17} color={C.text4} strokeWidth={2} />} />
          );
        })}
      </Painel>
    </View>
  );
}
