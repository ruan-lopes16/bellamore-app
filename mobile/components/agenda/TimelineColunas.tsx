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
      <Text style={{ marginHorizontal: 24, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text2 }}>
        Nenhuma profissional ativa.
      </Text>
    );
  }

  return (
    <ScrollView onLayout={agora.grade} horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingHorizontal: 24 }}>
      <View>
        {/* Nomes no topo */}
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          <View style={{ width: LARGURA_HORA }} />
          {colunas.map((c) => (
            <View key={c.profissional.id} style={{
              width: larguraColuna, marginLeft: 8, paddingVertical: 6, borderRadius: 10,
              backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center',
              flexDirection: 'row', gap: 8, paddingHorizontal: 10, justifyContent: 'center',
            }}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                style={{ backgroundColor: C.primarySoft, borderRadius: 14, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.primaryTexto }}>
                  {c.profissional.nome.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                </Text>
              </View>
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto }}>
                {c.profissional.nome}
              </Text>
            </View>
          ))}
        </View>

        {horas.map((hora) => (
          <View key={hora} onLayout={e => agora.linha(hora, e)} style={{ flexDirection: 'row', minHeight: 64 }}>
            <View style={{ width: LARGURA_HORA, alignItems: 'flex-end', paddingRight: 4 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: agora.hora === hora ? C.primaryTexto : C.text2, letterSpacing: -0.3, marginTop: -6 }}>
                {String(hora).padStart(2, '0')}:00
              </Text>
            </View>
            {colunas.map((c, i) => (
              <View key={c.profissional.id} style={{ width: larguraColuna, marginLeft: 8 }}>
                <View style={{ height: agora.hora === hora ? 2 : 1, backgroundColor: agora.hora === hora ? C.accent : C.linha, marginBottom: 6 }} />
                {renderCelula(c.profissional.id, porHora[i][hora] ?? [], hora, contsPorColuna[i][hora] ?? [])}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
