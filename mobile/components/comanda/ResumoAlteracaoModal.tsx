import { Text, View } from 'react-native';
import {
  linhasResumoAlteracao, ROTULO_CONFIRMAR_ALTERACAO, TITULO_RESUMO_ALTERACAO, type ResumoAlteracao,
} from '@shared/comanda-alteracoes';
import { Gaveta } from '@/components/Gaveta';
import { Botao, F } from '@/components/Pecas';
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
    <Gaveta visivel={!!resumo} aoFechar={voltar} titulo={TITULO_RESUMO_ALTERACAO} corpo={{ gap: 8 }}
      pe={<View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Voltar" onPress={voltar} disabled={gravando} />
        <Botao flex={1} cheio texto={gravando ? 'Salvando...' : ROTULO_CONFIRMAR_ALTERACAO} onPress={onConfirmar} disabled={gravando} />
      </View>}>
      {linhas.map(l => (
        <Text key={l} style={{ fontFamily: F.medio, fontSize: 15, lineHeight: 21, color: C.text2 }}>{l}</Text>
      ))}
    </Gaveta>
  );
}
