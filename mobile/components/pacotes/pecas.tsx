/** Peças comuns às abas de Pacotes: traços de sessão, selos e datas. */
import { View } from 'react-native';
import { format, parseISO } from 'date-fns';
import type { PacoteVendido } from '@/hooks/usePacotes';
import { Selo, type Tom } from '@/components/Pecas';
import { useTema } from '@/lib/tema';
import { ROTULO_STATUS_PACOTE, estaACobrar, type StatusPacoteCliente } from '@shared/pacotes';

const TOM_STATUS: Record<StatusPacoteCliente, Tom> = { ativo: 'verde', concluido: 'neutro', expirado: 'rosa', cancelado: 'neutro' };

export const fmtData = (d: string | null) => (d ? format(parseISO(d), 'dd/MM/yyyy') : 'Sem validade');

/** Um traço por sessão, preenchido quando já foi usada. Uso livre é um traço só. O número vem escrito ao lado. */
export function Sessoes({ total, usadas }: { total: number | null; usadas: number }) {
  const { C } = useTema();
  const n = Math.min(total ?? 0, 24);
  const feitas = total ? Math.ceil(usadas * Math.min(1, 24 / total)) : 0;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: n > 12 ? 2 : 4, height: 6 }}>
      {total === null
        ? <View style={{ width: 84, borderRadius: 3, backgroundColor: C.accent, opacity: 0.45 }} />
        : Array.from({ length: n }, (_, i) => <View key={i} style={{ flex: 1, maxWidth: 34, borderRadius: 3, backgroundColor: i < feitas ? C.accent : C.trilho }} />)}
    </View>
  );
}

export function SelosVendido({ v }: { v: PacoteVendido }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {estaACobrar(v) && <Selo texto="A cobrar" tom="ambar" />}
      <Selo texto={ROTULO_STATUS_PACOTE[v.statusExibido]} tom={TOM_STATUS[v.statusExibido]} />
    </View>
  );
}
