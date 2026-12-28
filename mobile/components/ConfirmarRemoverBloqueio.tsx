import { Text, View } from 'react-native';
import { format } from 'date-fns';
import { motivoBloqueioLabel } from '@shared/bloqueios';
import { Gaveta } from '@/components/Gaveta';
import { Botao, F } from '@/components/Pecas';
import type { BloqueioAgenda } from '@/hooks/useAgenda';
import { useTema } from '@/lib/tema';

/**
 * Pergunta de confirmação para remover um bloqueio
 * de agenda — equivalente ao ConfirmDialog usado no web. Mostra escopo
 * ("Toda a agenda" ou o nome do profissional), motivo e intervalo, e um
 * aviso extra quando o bloqueio ainda está pendente de aprovação.
 */
export function ConfirmarRemoverBloqueio({
  visible, bloqueio, profNome, removendo = false, onCancelar, onConfirmar,
}: {
  visible: boolean;
  bloqueio: BloqueioAgenda | null;
  profNome: string | null;
  removendo?: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const { C } = useTema();
  if (!bloqueio) return null;

  const alvo = bloqueio.escopo === 'geral' ? 'Toda a agenda' : (profNome ?? 'Profissional');
  const intervalo =
    `${format(new Date(bloqueio.data_inicio), "dd/MM 'das' HH:mm")} às ${format(new Date(bloqueio.data_fim), 'HH:mm')}`;

  return (
    <Gaveta visivel={visible} aoFechar={onCancelar} titulo="Remover bloqueio?" corpo={{ gap: 6 }}
      pe={<View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Cancelar" onPress={onCancelar} disabled={removendo} />
        <Botao flex={1} cheio texto={removendo ? 'Removendo...' : 'Remover'} onPress={onConfirmar} disabled={removendo} />
      </View>}>
      <Text style={{ fontFamily: F.medio, fontSize: 15, lineHeight: 21, color: C.text2 }}>
        {alvo}, {motivoBloqueioLabel(bloqueio.motivo)}, {intervalo}.
      </Text>
      {bloqueio.situacao === 'pendente' && (
        <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>
          Este pedido ainda aguarda aprovação.
        </Text>
      )}
    </Gaveta>
  );
}
