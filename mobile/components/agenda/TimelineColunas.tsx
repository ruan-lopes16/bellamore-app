/**
 * Timeline em "Todas": uma coluna por profissional (de `colunasPorProfissional`), com o nome no
 * topo e rolagem horizontal. Cada linha é uma hora da janela do dia; a altura acompanha a célula
 * mais alta, então as colunas ficam alinhadas. O conteúdo de cada célula vem de `renderCelula`.
 */
import type { ReactNode } from 'react';
import type { useHoraDaAgenda } from './HoraAtual';
import { View, Text, ScrollView } from 'react-native';
import { agruparPorHora, continuacoesPorHora } from '@shared/agenda-grade';
import { useTema } from '@/lib/tema';
import { Retrato } from '@/components/Pecas';


const LARGURA_HORA = 48;

export function TimelineColunas<T extends { data_hora_inicio: string; data_hora_fim: string; status?: string | null }>({
  colunas, horas, dia, agora, vespera = [], renderCelula, larguraColuna = 210,
}: {
  colunas: { profissional: { id: string; nome: string }; itens: T[] }[];
  horas: number[];
  agora: Pick<ReturnType<typeof useHoraDaAgenda>, 'hora' | 'linha' | 'grade'>;
  /** Dia exibido (aaaa-mm-dd, Brasília): base para achar os atendimentos que continuam em cada hora. */
  dia: string;
  /** Atendimentos da véspera que passam da meia-noite: só viram continuação (nunca começam uma hora). */
  vespera?: (T & { profissional_id?: string | null })[];
  /**
   * Conteúdo da célula (profissional × hora): os atendimentos que começam nessa hora e, em
   * `continuacoes`, os que começaram antes e ainda estão em andamento nela.
   */
  renderCelula: (profissionalId: string, itensDaHora: T[], hora: number, continuacoes: T[]) => ReactNode;
  larguraColuna?: number;
}) {
  const { C } = useTema();
  const porHora = colunas.map((c) => agruparPorHora(c.itens));
  const contsPorColuna = colunas.map((c) => continuacoesPorHora(
    [...c.itens, ...vespera.filter((v) => v.profissional_id === c.profissional.id)], dia, horas,
  ));

  if (colunas.length === 0) {
    return (
      <Text style={{ marginHorizontal: 16, fontFamily: 'Schibsted_500Medium', fontSize: 13, color: C.text2 }}>
        Nenhuma profissional ativa.
      </Text>
    );
  }

  return (
    <ScrollView onLayout={agora.grade} horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingHorizontal: 16 }}>
      <View>
        {/* Nomes no topo */}
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          <View style={{ width: LARGURA_HORA }} />
          {colunas.map((c) => (
            <View key={c.profissional.id} style={{ width: larguraColuna, marginLeft: 8, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 4 }}>
              <Retrato nome={c.profissional.nome} tamanho={30} />
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: 'Schibsted_700Bold', fontSize: 14.5, color: C.text }}>{c.profissional.nome}</Text>
            </View>
          ))}
        </View>

        {horas.map((hora) => (
          <View key={hora} onLayout={e => agora.linha(hora, e)} style={{ flexDirection: 'row', minHeight: 64 }}>
            <View style={{ width: LARGURA_HORA, alignItems: 'flex-end', paddingRight: 4 }}>
              <Text style={{ fontFamily: agora.hora === hora ? 'Schibsted_700Bold' : 'Schibsted_500Medium', fontSize: 13, color: agora.hora === hora ? C.rose : C.text3, marginTop: -6 }}>
                {String(hora).padStart(2, '0')}:00
              </Text>
            </View>
            {colunas.map((c, i) => (
              <View key={c.profissional.id} style={{ width: larguraColuna, marginLeft: 8 }}>
                <View style={{ height: agora.hora === hora ? 2 : 1, backgroundColor: agora.hora === hora ? C.rose : C.border, marginBottom: 6 }} />
                {renderCelula(c.profissional.id, porHora[i][hora] ?? [], hora, contsPorColuna[i][hora] ?? [])}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
