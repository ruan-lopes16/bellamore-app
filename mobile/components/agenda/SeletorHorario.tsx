/**
 * Escolha do horário: primeiro os livres (quando dá para saber), por parte do dia; em "Ver todos os
 * horários", o dia de 15 em 15 min; e "Outro horário" para digitar um horário exato (HH:MM).
 */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { BotaoTexto, CampoTexto, F, Nota } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { useTema } from '@/lib/tema';
import { maskHora } from '@shared/mascaras';

/** "HH:MM" de 00:00 a 23:59. */
export function horaValida(h: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
}

const PERIODOS = [['Manhã', '00:00', '12:00'], ['Tarde', '12:00', '18:00'], ['Noite', '18:00', '24:00']] as const;

type Props = {
  /** O dia inteiro, de 15 em 15 min. */
  horarios: string[];
  /** Onde o atendimento cabe. `null` quando não dá para saber (sem permissão de ver a agenda, sem resposta). */
  livres: string[] | null;
  /** Aviso para quando não há nenhum horário livre. */
  semVaga: string;
  hora: string | null;
  onChange: (hora: string | null) => void;
};

export default function SeletorHorario({ horarios, livres, semVaga, hora, onChange }: Props) {
  const { C } = useTema();
  const [todos, setTodos] = useState(false);
  const soLivres = !!livres && !todos;
  const lista = soLivres ? livres : horarios;
  const foraDaLista = !!hora && !horarios.includes(hora);
  const [outro, setOutro] = useState(foraDaLista ? hora! : '');

  // Hora que chega de fora (edição, ?hora=) e não está na grade aparece no campo livre.
  useEffect(() => {
    if (hora && !horarios.includes(hora)) setOutro(hora);
  }, [hora, horarios]);

  const outroInvalido = outro.length > 0 && !horaValida(outro);

  return (
    <View style={{ gap: 14 }}>
      {soLivres && lista.length === 0 && <Nota tom="ambar" texto={semVaga} />}
      {PERIODOS.map(([nome, de, ate]) => {
        const doPeriodo = lista.filter(h => h >= de && h < ate);
        if (doPeriodo.length === 0) return null;
        return (
          <View key={nome} style={{ gap: 7 }}>
            <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text3 }}>{nome}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {doPeriodo.map(h => {
                const ativo = hora === h;
                return (
                  <Toque key={h} onPress={() => { setOutro(''); onChange(h); }} accessibilityRole="button" accessibilityState={{ selected: ativo }}
                    style={{ flexBasis: '21%', flexGrow: 1, maxWidth: '24%', minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: ativo ? C.primary : C.border, backgroundColor: ativo ? C.primary : C.bg }}>
                    <Text style={{ fontFamily: ativo ? F.forte : F.semi, fontSize: 15, color: ativo ? C.sobre : C.text }}>{h}</Text>
                  </Toque>
                );
              })}
            </View>
          </View>
        );
      })}
      {livres && <BotaoTexto texto={todos ? 'Ver só os horários livres' : 'Ver todos os horários'} onPress={() => setTodos(t => !t)} />}
      <View style={{ gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: C.text2 }}>Outro horário</Text>
          <View style={{ width: 104 }}>
            <CampoTexto accessibilityLabel="Outro horário" value={outro} placeholder="HH:MM" keyboardType="number-pad" maxLength={5}
              onChangeText={v => {
                const m = maskHora(v);
                setOutro(m);
                if (horaValida(m)) onChange(m);
                else if (foraDaLista) onChange(null);
              }} />
          </View>
        </View>
        {outroInvalido && outro.length === 5 && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13, color: C.redTexto }}>Horário inválido</Text>}
      </View>
    </View>
  );
}
