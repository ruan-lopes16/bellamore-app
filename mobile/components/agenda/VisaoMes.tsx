/**
 * Visão Mês da agenda do app: grade de 6 semanas (domingo primeiro, `gradeCalendarioMes`) com a
 * contagem de atendimentos de cada dia. Tocar num dia abre a visão Dia nele.
 */
import { View, Text } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { gradeCalendarioMes, rotuloMesAno, somarMeses } from '@shared/periodos';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';


const CABECALHO = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function VisaoMes({ mes, diaSelecionado, hoje, contagem, carregando, erro, onMudarMes, onAbrirDia }: {
  /** Mês exibido, "AAAA-MM". */
  mes: string;
  diaSelecionado: string;
  hoje: string;
  /** Atendimentos por dia (sem cancelados). */
  contagem?: Map<string, number>;
  carregando?: boolean;
  erro?: boolean;
  onMudarMes: (mes: string) => void;
  onAbrirDia: (dia: string) => void;
}) {
  const { C } = useTema();
  const grade = gradeCalendarioMes(mes, diaSelecionado);
  const semanas = Array.from({ length: 6 }, (_, i) => grade.slice(i * 7, i * 7 + 7));
  const botao = {
    width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.surface, alignItems: 'center' as const, justifyContent: 'center' as const,
  };

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <Toque onPress={() => onMudarMes(somarMeses(mes, -1))} style={botao} accessibilityLabel="Mês anterior">
          <ChevronLeft size={18} color={C.text2} strokeWidth={2} />
        </Toque>
        <Text style={{ fontFamily: 'Schibsted_700Bold', fontSize: 15, color: C.text }}>
          {rotuloMesAno(mes)}
        </Text>
        <Toque onPress={() => onMudarMes(somarMeses(mes, 1))} style={botao} accessibilityLabel="Próximo mês">
          <ChevronRight size={18} color={C.text2} strokeWidth={2} />
        </Toque>
      </View>

      <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 8 }}>
        <View style={{ flexDirection: 'row', marginBottom: 4 }}>
          {CABECALHO.map((d, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', fontFamily: 'Schibsted_600SemiBold', fontSize: 11.5, color: C.text3 }}>
              {d}
            </Text>
          ))}
        </View>
        {semanas.map((sem) => (
          <View key={sem[0].dia} style={{ flexDirection: 'row' }}>
            {sem.map((cel) => {
              const n = contagem?.get(cel.dia) ?? 0;
              const ehHoje = cel.dia === hoje;
              return (
                <Toque
                  key={cel.dia}
                  onPress={() => onAbrirDia(cel.dia)}
                  accessibilityRole="button" accessibilityLabel={`Dia ${cel.numero}, ${n} ${n === 1 ? 'atendimento' : 'atendimentos'}`}
                  style={{
                    flex: 1, alignItems: 'center', paddingVertical: 6, margin: 1, borderRadius: 11, minHeight: 50,
                    backgroundColor: cel.destacado ? C.primary : n > 0 && !cel.foraDoMes ? C.primarySoft : 'transparent',
                    borderWidth: ehHoje && !cel.destacado ? 1 : 0, borderColor: C.accent,
                  }}
                >
                  <Text style={{
                    fontFamily: 'Schibsted_700Bold', fontSize: 14,
                    color: cel.destacado ? C.sobre : cel.foraDoMes ? C.text4 : C.text,
                  }}>
                    {cel.numero}
                  </Text>
                  {erro ? (
                    <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 10.5, color: C.text4 }}>—</Text>
                  ) : n > 0 && !carregando ? (
                    <Text style={{
                      fontFamily: 'Schibsted_600SemiBold', fontSize: 12,
                      color: cel.destacado ? C.sobre : cel.foraDoMes ? C.text4 : C.primaryTexto,
                    }}>
                      {n}
                    </Text>
                  ) : null}
                </Toque>
              );
            })}
          </View>
        ))}
      </View>
      {erro && (
        <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 12.5, color: C.redTexto, marginTop: 8 }}>
          Não foi possível carregar a contagem do mês. Puxe para atualizar.
        </Text>
      )}
    </View>
  );
}
