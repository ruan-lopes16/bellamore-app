import { useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { horaBRT, hojeBRT } from '@shared/periodos';
import { useRelogio } from '@/hooks/useRelogio';
import { useTema } from '@/lib/tema';

/** A grade cresce conforme a quantidade de cartões. Medimos cada linha, inclusive em "Todas". */
export function useHoraDaAgenda(dia: string) {
  const relogio = useRelogio();
  const horaMinuto = horaBRT(relogio.toISOString());
  const hora = dia === hojeBRT(relogio) ? Number(horaMinuto.slice(0, 2)) : -1;
  const rolagem = useRef<ScrollView>(null);
  const topoGrade = useRef(0);
  const linhas = useRef<Record<number, number>>({});
  const [altura, definirAltura] = useState(0);
  const { height } = useWindowDimensions();
  const fixo = altura < height * 0.58;
  const reduzir = useReducedMotion();
  const cabecalho = (e: LayoutChangeEvent) => definirAltura(e.nativeEvent.layout.height);
  const grade = (e: LayoutChangeEvent) => { topoGrade.current = e.nativeEvent.layout.y; };
  const linha = (h: number, e: LayoutChangeEvent) => { linhas.current[h] = e.nativeEvent.layout.y; };

  function irParaAgora() {
    if (linhas.current[hora] == null) return;
    const y = topoGrade.current + linhas.current[hora] - (fixo ? altura : 0) - 16;
    rolagem.current?.scrollTo({ y: Math.max(y, 0), animated: !reduzir });
  }
  return { rolagem, cabecalho, grade, linha, hora, horaMinuto, irParaAgora, fixo };
}

/** A hora é um atalho de navegação, sem mudar a data escolhida pela pessoa. */
export function HoraAtual({ agora }: { agora: ReturnType<typeof useHoraDaAgenda> }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={agora.irParaAgora} accessibilityRole="button"
      accessibilityLabel={'Ir para a hora atual, ' + agora.horaMinuto + ', horário de Brasília'}
      style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, backgroundColor: C.primarySoft, borderRadius: 14 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.primaryTexto }}>Agora</Text>
      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.primaryTexto, fontVariant: ['tabular-nums'] }}>{agora.horaMinuto}</Text>
    </TouchableOpacity>
  );
}
