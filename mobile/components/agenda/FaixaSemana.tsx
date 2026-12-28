/**
 * Faixa da semana da agenda do app (domingo a sábado, em Brasília). As setas mudam a semana de
 * verdade (`semanaVizinha`) e levam o dia selecionado junto; o rótulo mostra o mês do dia.
 */
import { View, Text } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { diasDaSemana, semanaVizinha } from '@shared/agenda';
import { rotuloMesAno } from '@shared/periodos';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';


/** Atendimentos que enchem a barrinha do dia. */
const CHEIO = 12;
const NOMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function FaixaSemana({ dia, hoje, contagem, onSelecionar }: {
  /** Dia selecionado, "AAAA-MM-DD". */
  dia: string;
  /** Hoje em Brasília, para destacar. */
  hoje: string;
  /** Atendimentos por dia (enchem a barrinha do dia). Sem ela, a faixa mostra só os dias. */
  contagem?: Map<string, number>;
  onSelecionar: (dia: string) => void;
}) {
  const { C } = useTema();
  const semana = diasDaSemana(dia);
  const botao = {
    width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.surface, alignItems: 'center' as const, justifyContent: 'center' as const,
  };

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <Toque onPress={() => onSelecionar(semanaVizinha(dia, -1))} style={botao} accessibilityLabel="Semana anterior">
          <ChevronLeft size={18} color={C.text2} strokeWidth={2} />
        </Toque>
        <Text style={{ fontFamily: 'Schibsted_700Bold', fontSize: 15, color: C.text }}>
          {rotuloMesAno(dia)}
        </Text>
        <Toque onPress={() => onSelecionar(semanaVizinha(dia, 1))} style={botao} accessibilityLabel="Próxima semana">
          <ChevronRight size={18} color={C.text2} strokeWidth={2} />
        </Toque>
      </View>

      <View style={{ flexDirection: 'row', gap: 4 }}>
        {semana.map((d, i) => {
          const ativo = d === dia;
          const quantos = contagem?.get(d) ?? 0;
          const ehHoje = d === hoje;
          return (
            <Toque
              key={d}
              onPress={() => onSelecionar(d)}
              accessibilityRole="button" accessibilityState={{ selected: ativo }}
              accessibilityLabel={`${NOMES[i]}, dia ${Number(d.slice(8, 10))}${ehHoje ? ', hoje' : ''}${contagem ? `, ${quantos} ${quantos === 1 ? 'atendimento' : 'atendimentos'}` : ''}`}
              style={{
                flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 9, borderRadius: 13, gap: 2,
                backgroundColor: ativo ? C.primarySoft : C.surface,
                borderWidth: 1, borderColor: ativo ? C.accent : C.border,
              }}
            >
              <Text style={{
                fontFamily: 'Schibsted_500Medium', fontSize: 12,
                color: ativo ? C.primaryTexto : C.text3,
              }}>
                {NOMES[i]}
              </Text>
              <Text style={{ fontFamily: 'Schibsted_700Bold', fontSize: 17, lineHeight: 22, color: ehHoje ? C.rose : ativo ? C.primaryTexto : C.text }}>
                {Number(d.slice(8, 10))}
              </Text>
              {/* Quanto do dia já tem atendimento: a barra enche até 12 horários */}
              {contagem && (
                <View style={{ width: 22, height: 4, borderRadius: 2, marginTop: 2, backgroundColor: C.trilho, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, Math.round(quantos / CHEIO * 100))}%`, height: 4, borderRadius: 2, backgroundColor: C.accent }} />
                </View>
              )}
            </Toque>
          );
        })}
      </View>
    </View>
  );
}
