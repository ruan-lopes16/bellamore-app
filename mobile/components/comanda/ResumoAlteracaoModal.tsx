import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  linhasResumoAlteracao, ROTULO_CONFIRMAR_ALTERACAO, TITULO_RESUMO_ALTERACAO, type ResumoAlteracao,
} from '@shared/comanda-alteracoes';
import { useTema } from '@/lib/tema';

/**
 * Resumo do que a edição da comanda fechada vai mudar (110): datas, valores, a comissão de cada
 * profissional no mês atual e o total. Os números vêm da simulação no banco. Igual ao web.
 */
export function ResumoAlteracaoModal({ resumo, gravando, onConfirmar, onVoltar }: {
  resumo: ResumoAlteracao | null; gravando: boolean; onConfirmar: () => void; onVoltar: () => void;
}) {
  const { C } = useTema();
  const linhas = resumo ? linhasResumoAlteracao(resumo, new Date().toISOString()) : [];
  const voltar = () => { if (!gravando) onVoltar(); };
  return (
    <Modal visible={!!resumo} transparent animationType="fade" onRequestClose={voltar}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: C.surface, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: C.border, maxHeight: '80%' }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: C.text }}>{TITULO_RESUMO_ALTERACAO}</Text>
          <ScrollView style={{ marginTop: 10 }} contentContainerStyle={{ gap: 6 }}>
            {linhas.map(l => (
              <Text key={l} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>{l}</Text>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
            <TouchableOpacity onPress={voltar} disabled={gravando} activeOpacity={0.7}
              style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg,
                alignItems: 'center', justifyContent: 'center', opacity: gravando ? 0.5 : 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text2 }}>Voltar</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onConfirmar} disabled={gravando} activeOpacity={0.8}
              style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: C.primary,
                alignItems: 'center', justifyContent: 'center', opacity: gravando ? 0.5 : 1 }}>
              {gravando ? <ActivityIndicator color="#fff" /> : (
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>{ROTULO_CONFIRMAR_ALTERACAO}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
