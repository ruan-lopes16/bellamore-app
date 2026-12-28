import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { format } from 'date-fns';
import { motivoBloqueioLabel } from '@shared/bloqueios';
import { Gaveta } from '@/components/Gaveta';
import { Botao, F } from '@/components/Pecas';
import type { BloqueioAgenda } from '@/hooks/useAgenda';
import { useTema } from '@/lib/tema';

/**
 * Folha nativa com os bloqueios pendentes de aprovação da empresa ativa.
 * Cada item mostra quem pediu, quando e o motivo, com botões Aprovar /
 * Recusar. `onAprovar`/`onRecusar` recebem só o id — o disparo da mutação
 * (e o `Alert` de falha) fica com a tela que monta esta folha.
 *
 * Guarda de duplo-tap: enquanto uma linha está em `busyId`, seus dois
 * botões ficam `disabled` e esmaecidos, então um segundo toque não dispara
 * uma segunda mutação (que acertaria zero linhas e mostraria um "Sem
 * permissão" enganoso). `busyId` limpa quando `pendentes` muda de
 * identidade — o pai remove a linha / refaz a busca no sucesso — e tem um
 * fallback de 4s para o caso de erro (a linha continua e o `Alert` aparece).
 */
export function PendentesBloqueioSheet({
  visible, pendentes, onClose, onAprovar, onRecusar,
}: {
  visible: boolean;
  pendentes: (BloqueioAgenda & { autorNome: string })[];
  onClose: () => void;
  onAprovar: (id: string) => void;
  onRecusar: (id: string) => void;
}) {
  const { C } = useTema();
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => { setBusyId(null); }, [pendentes]);

  function disparar(id: string, fn: (id: string) => void) {
    if (busyId === id) return;
    setBusyId(id);
    fn(id);
    setTimeout(() => setBusyId((atual) => (atual === id ? null : atual)), 4000);
  }

  return (
    <Gaveta visivel={visible} aoFechar={onClose} titulo="Bloqueios pendentes" corpo={{ gap: 0 }}>
      {pendentes.length === 0 && (
        <Text style={{ fontFamily: F.normal, fontSize: 14.5, color: C.text3, textAlign: 'center', paddingVertical: 20 }}>
          Nada pendente.
        </Text>
      )}
      {pendentes.map((b, i) => {
        const ocupado = busyId === b.id;
        return (
          <View key={b.id} style={{ paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha }}>
            <Text style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{b.autorNome}</Text>
            <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3, marginTop: 2 }}>
              {motivoBloqueioLabel(b.motivo)}, {format(new Date(b.data_inicio), 'dd/MM')} das {format(new Date(b.data_inicio), 'HH:mm')} às {format(new Date(b.data_fim), 'HH:mm')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Botao flex={1} perigo texto="Recusar" onPress={() => disparar(b.id, onRecusar)} disabled={ocupado} />
              <Botao flex={1} cheio texto="Aprovar" onPress={() => disparar(b.id, onAprovar)} disabled={ocupado} />
            </View>
          </View>
        );
      })}
    </Gaveta>
  );
}
