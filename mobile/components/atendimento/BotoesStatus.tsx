import { ActivityIndicator, Text } from 'react-native';
import { MotiView } from 'moti';
import { Toque } from '@/components/Toque';
import { entrada } from '@/lib/movimento';
import { AlertTriangle, Check, CheckCheck, RotateCcw, X, type LucideIcon } from 'lucide-react-native';
import { statusPermitidos, MSG_CONCLUIDO_COM_COMANDA, type StatusAg } from '@shared/agenda';

import { useTema } from '@/lib/tema';
import { F, Painel, QuadroIcone, TituloPainel, type Tom } from '@/components/Pecas';

/** Aparência de cada destino. O rótulo de "agendado"/"confirmado" muda quando é reabertura. */
function aparencia(novo: StatusAg, atual: StatusAg): { label: string; tom: Tom; icone: LucideIcon } {
  const reabrindo = atual === 'cancelado' || atual === 'faltou' || atual === 'concluido';
  switch (novo) {
    case 'agendado': return { label: reabrindo ? 'Voltar para agendado' : 'Marcar como agendado', tom: 'marca', icone: RotateCcw };
    case 'confirmado': return { label: reabrindo ? 'Reabrir como confirmado' : 'Confirmar agendamento', tom: 'marca', icone: Check };
    case 'concluido': return { label: 'Marcar como concluído', tom: 'verde', icone: CheckCheck };
    case 'faltou': return { label: 'Cliente faltou', tom: 'ambar', icone: AlertTriangle };
    case 'cancelado': return { label: 'Cancelar agendamento', tom: 'rosa', icone: X };
  }
}

/**
 * Botões de troca de status do detalhe do atendimento (app), pela regra única
 * `statusPermitidos` de `shared/agenda` — a mesma do web. Concluído com comanda fechada não tem
 * botões: mostra `MSG_CONCLUIDO_COM_COMANDA` (muda-se pela comanda). As confirmações ficam com a
 * tela, em `onEscolher`.
 */
export function BotoesStatus({ status, comandaFechada, atualizando, onEscolher }: {
  status: StatusAg;
  comandaFechada: boolean;
  atualizando: boolean;
  onEscolher: (novo: StatusAg) => void;
}) {
  const { C } = useTema();
  const destinos = statusPermitidos(status, comandaFechada);

  return (
    <MotiView
      from={{ opacity: 0, translateY: 8 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={entrada(120)}
      style={{ marginHorizontal: 16, marginBottom: 14 }}
    >
      <Painel>
        <TituloPainel titulo="Mudar a situação" acao={atualizando ? <ActivityIndicator color={C.primaryTexto} size="small" /> : undefined} />
        {destinos.length === 0 ? (
          <Text style={{ paddingHorizontal: 16, paddingBottom: 16, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>
            {status === 'concluido' && comandaFechada ? MSG_CONCLUIDO_COM_COMANDA : 'Nenhuma mudança de status disponível.'}
          </Text>
        ) : destinos.map((novo, i) => {
          const a = aparencia(novo, status);
          return (
            <Toque key={novo} onPress={() => onEscolher(novo)} disabled={atualizando} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: C.linha, opacity: atualizando ? 0.6 : 1 }}>
              <QuadroIcone icone={a.icone} tom={a.tom} tamanho={38} />
              <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.text }}>{a.label}</Text>
            </Toque>
          );
        })}
      </Painel>
    </MotiView>
  );
}
