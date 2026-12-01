/**
 * Clientes agendadas no dia, na semana (domingo a sábado) e no mês do dia escolhido — a mesma
 * regra do web (`@shared/clientes-agendadas`: pessoas diferentes, sem cancelados, vale para
 * datas futuras). Usada na agenda da empresa e na da profissional. Erro mostra "—", nunca zero.
 */
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { carregarResumoAgendadas, limitesSemanaDe } from '@shared/clientes-agendadas';
import { rotuloMesAno } from '@shared/periodos';

/** 'AAAA-MM-DD' → 'DD/MM'. */
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function ClientesAgendadasFaixa({ empresaId, dia, profissionalId, versao }: {
  empresaId: string | undefined;
  /** 'AAAA-MM-DD' (Brasília). */
  dia: string;
  /** null = todas as profissionais. */
  profissionalId: string | null;
  /** Muda quando a lista do dia muda (novo, status, exclusão) para recarregar a contagem. */
  versao?: number | string;
}) {
  const { C } = useTema();
  const q = useQuery({
    queryKey: ['clientes-agendadas', empresaId, dia, profissionalId, versao],
    enabled: !!empresaId,
    staleTime: 1000 * 60,
    queryFn: () => carregarResumoAgendadas(supabase, empresaId!, dia, profissionalId),
  });
  const semana = limitesSemanaDe(dia);
  const itens = [
    { v: q.data?.dia.clientes, l: 'no dia' },
    { v: q.data?.semana.clientes, l: `semana ${dataCurta(semana.startDate)}–${dataCurta(semana.endDate)}` },
    { v: q.data?.mes.clientes, l: `em ${rotuloMesAno(dia.slice(0, 7)).split(' ')[0].toLowerCase()}` },
  ];
  return (
    <View style={{
      marginHorizontal: 24, marginBottom: 14,
      backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
      borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16,
    }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 }}>
        Clientes agendadas
      </Text>
      <View style={{ flexDirection: 'row' }}>
        {itens.map((s) => (
          <View key={s.l} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: C.primaryTexto }}>
              {q.isError || s.v === undefined ? '—' : s.v}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 9, color: C.text3 }}>{s.l}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
