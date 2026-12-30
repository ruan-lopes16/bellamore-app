/**
 * Clientes agendadas no dia, na semana (domingo a sábado) e no mês do dia escolhido — a mesma
 * regra do web (`@shared/clientes-agendadas`: pessoas diferentes, sem cancelados, vale para
 * datas futuras). Usada na agenda da empresa e na da profissional. Erro mostra "—", nunca zero.
 */
import { Text } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useTema } from '@/lib/tema';
import { F } from '@/components/Pecas';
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
    { v: q.data?.semana.clientes, l: 'na semana', dias: `, de ${dataCurta(semana.startDate)} a ${dataCurta(semana.endDate)}` },
    { v: q.data?.mes.clientes, l: `em ${rotuloMesAno(dia.slice(0, 7)).split(' ')[0].toLowerCase()}` },
  ];
  // Uma linha só, como no web: o número em destaque e o período ao lado.
  return (
    <Text accessibilityLabel={`Clientes agendadas: ${itens.map((i) => `${i.v ?? 'sem dado'} ${i.l}${i.dias ?? ''}`).join(', ')}`}
      style={{ marginHorizontal: 16, marginBottom: 14, fontFamily: F.normal, fontSize: 13.5, lineHeight: 21, color: C.text3 }}>
      <Text style={{ fontFamily: F.semi, color: C.text2 }}>Clientes agendadas</Text>
      {itens.map((s) => (
        <Text key={s.l}>{'   '}<Text style={{ fontFamily: F.forte, color: C.text }}>{q.isError || s.v === undefined ? '—' : s.v}</Text> {s.l}</Text>
      ))}
    </Text>
  );
}
