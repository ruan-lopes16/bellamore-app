import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';

/** Pergunta antes e sai da conta. Devolve a função para o botão "Sair". */
export function useSairDaConta() {
  const sair = useAuthStore(s => s.sair);
  return () => Alert.alert('Sair da conta', 'Você vai precisar entrar de novo neste aparelho.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Sair', style: 'destructive', onPress: async () => { await sair(); router.replace('/(auth)/login' as never); } },
  ]);
}
