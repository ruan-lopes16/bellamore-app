import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Receipt, X } from 'lucide-react-native';
import { MotiView } from 'moti';
import { router } from 'expo-router';
import { horaBRT } from '@shared/periodos';
import { formatarMoeda } from '@shared/moeda';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { useTema } from '@/lib/tema';
import { entrada } from '@/lib/movimento';
import { LinhasDaObservacao, ObservacoesDoHorario, resumoDoHorario, servicosDoHorario } from './observacoes/LeituraObservacao';
import { useObservacoes } from './observacoes/useObservacoes';
import { SecretText } from './Secret';
import type { Agendamento } from '@/types';

type Horario = Omit<Agendamento, 'profissional' | 'cliente' | 'servico'> & {
  cliente?: { nome: string } | null;
  profissional?: { nome: string } | null;
  servico?: { id: string; nome: string } | null;
  agendamento_servicos?: { ordem: number; servico: { id: string; nome: string } | null }[];
};

const forte = 'PlusJakartaSans_700Bold';
const medio = 'PlusJakartaSans_500Medium';

/** Atalho para a visita pelo ID. A comanda ainda valida a profissional de cada item. */
export function ProximoHorario({ ag }: { ag: Horario }) {
  const { C } = useTema();
  const [aberto, abrir] = useState(false);
  const reduzir = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { pode } = usePermissoes();
  const { isOwner, roleAtivo, user } = useAuthStore();
  const empresa = isOwner || roleAtivo === 'gestor';
  const area = empresa ? '/(empresa)' : '/(profissional)';
  const podeCobrar = empresa && pode('comanda.fechar') && !ag.comanda_id &&
    podeMexerNoAgendamento(ag.profissional_id, user?.id ?? '', pode('agenda.gerenciar_outras'));
  const nome = ag.cliente?.nome || 'Cliente';
  const servico = ag.agendamento_servicos?.slice().sort((a,b) => a.ordem - b.ordem)
    .map(s => s.servico?.nome).filter(Boolean).join(' + ') || ag.servico?.nome || 'Atendimento';
  const obs = useObservacoes([ag.cliente_id]);
  const servicoIds = servicosDoHorario(ag);
  const lembrar = obs.disponivel ? resumoDoHorario(obs.de(ag.cliente_id, servicoIds), ag.observacao) : [];
  const detalhes = [
    ['Horário', horaBRT(ag.data_hora_inicio) + ' – ' + horaBRT(ag.data_hora_fim)],
    ['Profissional', ag.profissional?.nome || '—'],
    ['Situação', ag.status === 'confirmado' ? 'Confirmado' : 'Agendado'],
    ['Valor do serviço', formatarMoeda(Number(ag.valor))],
  ];
  function ir(destino: string) {
    abrir(false);
    router.push((area + destino) as never);
  }
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <Pressable onPress={() => abrir(true)} accessibilityRole="button" accessibilityHint="Ver detalhes do próximo atendimento"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: lembrar.length ? 'flex-start' : 'center', gap: 12, backgroundColor: C.primarySoft,
          padding: 14, borderRadius: 14, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed && !reduzir ? 0.98 : 1 }] })}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: forte, color: C.primaryTexto }}>{nome.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: medio, fontSize: 12, color: C.text2 }}>Próximo horário · {horaBRT(ag.data_hora_inicio)}</Text>
          <Text numberOfLines={1} style={{ fontFamily: forte, fontSize: 16, color: C.text }}>{nome}</Text>
          <Text numberOfLines={1} style={{ fontFamily: medio, fontSize: 13, color: C.text2 }}>{servico}</Text>
          {lembrar.length > 0 && <View style={{ marginTop: 6, gap: 4 }}><LinhasDaObservacao linhas={lembrar} /></View>}
        </View>
        <View style={{ alignSelf: 'center' }}><ChevronRight size={18} color={C.primaryTexto} /></View>
      </Pressable>
      {aberto && <Modal visible transparent animationType={reduzir ? 'none' : 'fade'} onRequestClose={() => abrir(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#18102675', paddingTop: insets.top + 12 }}>
          <Pressable onPress={() => abrir(false)} accessible={false} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
          <MotiView from={{ translateY: reduzir ? 0 : 12 }} animate={{ translateY: 0 }} transition={entrada()}
            style={{ maxHeight: '95%', backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
            <ScrollView accessibilityViewIsModal contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 18, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text accessibilityRole="header" style={{ flex: 1, color: C.text, fontFamily: forte, fontSize: 19 }}>Atendimento de hoje</Text>
                <TouchableOpacity onPress={() => abrir(false)} accessibilityRole="button" accessibilityLabel="Fechar detalhes"
                  style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}><X color={C.text3} size={20} /></TouchableOpacity>
              </View>
              <View>
                <Text style={{ fontFamily: forte, fontSize: 17, color: C.text }}>{nome}</Text>
                <Text style={{ fontFamily: medio, color: C.text2 }}>{servico}</Text>
              </View>
              {detalhes.map(([rotulo, valor], i) => (
                <MotiView key={rotulo} from={{ opacity: reduzir ? 1 : 0 }} animate={{ opacity: 1 }} transition={entrada(i * 25)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingTop: 12, borderTopColor: C.border, borderTopWidth: 1 }}>
                  <Text style={{ color: C.text3, fontFamily: medio }}>{rotulo}</Text>
                  <Text style={{ color: C.text, fontFamily: forte, flexShrink: 1, textAlign: 'right' }}>
                    {rotulo === 'Valor do serviço' ? <SecretText>{valor}</SecretText> : valor}
                  </Text>
                </MotiView>
              ))}
              {!!ag.cliente_id && <ObservacoesDoHorario sobre="cartao" cliente={{ id: ag.cliente_id, nome }} servicoIds={servicoIds} recado={ag.observacao} />}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {empresa && !!ag.cliente && <TouchableOpacity accessibilityRole="button" onPress={() => ir('/cliente/' + ag.cliente_id)}
                  style={{ minHeight: 48, minWidth: 90, backgroundColor: C.primarySoft, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: forte, color: C.primaryTexto }}>Ver ficha</Text>
                </TouchableOpacity>}
                <TouchableOpacity accessibilityRole="button"
                  onPress={() => ir(podeCobrar ? '/nova-comanda?atendimento=' + ag.id : '/agendamento/' + ag.id)}
                  style={{ flexGrow: 1, minHeight: 48, gap: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, borderRadius: 12 }}>
                  {podeCobrar && <Receipt size={17} color="#fff" />}
                  <Text style={{ fontFamily: forte, color: '#fff' }}>{podeCobrar ? 'Abrir comanda' : 'Ver atendimento'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </MotiView>
        </View>
      </Modal>}
    </View>
  );
}
