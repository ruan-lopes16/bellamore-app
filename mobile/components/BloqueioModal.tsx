import { useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { format } from 'date-fns';
import { X } from 'lucide-react-native';
import {
  MOTIVOS_BLOQUEIO, podeSelecionarEscopoGeral, formDoBloqueio, montarUpdateBloqueio, periodoDoFormBloqueio,
  type BloqueioUpdate, type FormBloqueio, type MontarInsertBloqueioInput, type EscopoBloqueio, type MotivoBloqueio,
} from '@shared/bloqueios';
import { carregarAtendimentosNoPeriodo, type AtendimentoNoPeriodo } from '@shared/agenda-consultas';
import { horaBRT } from '@shared/periodos';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import type { BloqueioAgenda } from '@/hooks/useAgenda';
import { useTema } from '@/lib/tema';

type SubmitInput = Omit<MontarInsertBloqueioInput, 'podeAprovarBloqueios' | 'meuUserId' | 'empresaId'>;

/**
 * Modal nativo de bloqueio de agenda: cria ou, com `bloqueio` + `onEditar`, edita um existente
 * (quem abre usa `key` com o id, para o formulário começar preenchido).
 *
 * Quem tem a permissão `agenda.aprovar_bloqueios` (`podeSelecionarEscopoGeral(podeAprovarBloqueios) === true`) vê o alternador
 * "Um profissional" / "Toda a agenda" e a lista de membros; quem não tem vê
 * apenas o aviso de que o pedido vai para aprovação. `onSubmit` recebe o
 * input já sem `podeAprovarBloqueios`/`meuUserId`/`empresaId` (o hook os injeta) e resolve
 * com a `situacao` final — "pendente" dispara o alerta de aguardo.
 */
export function BloqueioModal({
  visible, podeAprovarBloqueios, meuUserId, membros, dataInicial, bloqueio, onClose, onSubmit, onEditar,
}: {
  visible: boolean;
  podeAprovarBloqueios: boolean;
  meuUserId: string;
  meuNome: string;
  membros: { id: string; nome: string }[];
  dataInicial: Date;
  /** Preenchido = editar este bloqueio. */
  bloqueio?: BloqueioAgenda | null;
  onClose: () => void;
  onSubmit?: (input: SubmitInput) => Promise<{ situacao: 'aprovado' | 'pendente' }>;
  onEditar?: (id: string, dados: BloqueioUpdate) => Promise<unknown>;
}) {
  const { C } = useTema();
  const ehGestao = podeSelecionarEscopoGeral(podeAprovarBloqueios);
  const empresaId = useAuthStore((st) => st.empresaAtiva?.id);
  const inicial = bloqueio ? formDoBloqueio(bloqueio) : null;
  const variosDias = !!inicial && inicial.dataFim !== inicial.dataInicio;
  const [escopo, setEscopo] = useState<EscopoBloqueio>(inicial?.escopo ?? 'profissional');
  const [profId, setProfId] = useState(inicial?.profissionalId ?? '');
  const [motivo, setMotivo] = useState<MotivoBloqueio>(inicial?.motivo ?? 'folga');
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [dataBl, setDataBl] = useState(inicial?.dataInicio ?? format(dataInicial, 'yyyy-MM-dd'));
  const [dataFimBl, setDataFimBl] = useState(inicial?.dataFim ?? '');
  const [horaIni, setHoraIni] = useState(inicial?.horaInicio ?? '08:00');
  const [horaFim, setHoraFim] = useState(inicial?.horaFim ?? '09:00');
  const [salvando, setSalvando] = useState(false);

  /** Atendimentos já marcados no horário: só pergunta (o bloqueio impede novos, não desmarca ninguém). */
  function confirmarComAtendimentos(ags: AtendimentoNoPeriodo[]): Promise<boolean> {
    const linhas = ags.slice(0, 4).map((a) => `${horaBRT(a.data_hora_inicio)}–${horaBRT(a.data_hora_fim)} · ${a.cliente?.nome ?? 'Sem cliente'}`);
    if (ags.length > 4) linhas.push(`e mais ${ags.length - 4}`);
    return new Promise((ok) => Alert.alert(
      'Já há atendimento nesse horário',
      `${linhas.join('\n')}\n\n${ags.length === 1 ? 'Ele continua marcado.' : 'Eles continuam marcados.'} O bloqueio só impede novos.`,
      [{ text: 'Voltar', style: 'cancel', onPress: () => ok(false) }, { text: 'Salvar mesmo assim', onPress: () => ok(true) }],
      { cancelable: true, onDismiss: () => ok(false) },
    ));
  }

  async function salvar() {
    const form: FormBloqueio = {
      escopo, profissionalId: profId, motivo, titulo,
      dataInicio: dataBl, dataFim: variosDias ? dataFimBl : dataBl, horaInicio: horaIni, horaFim,
    };
    // Horários sempre em Brasília, nunca no fuso do aparelho.
    const periodo = periodoDoFormBloqueio(form, ehGestao);
    if ('erro' in periodo) { Alert.alert('Confira o bloqueio', periodo.erro); return; }
    setSalvando(true);
    try {
      if (empresaId) {
        // Falha só na conferência não impede salvar.
        const ags = await carregarAtendimentosNoPeriodo(supabase, {
          empresaId, inicioIso: periodo.inicio, fimIso: periodo.fim,
          profissionalId: !ehGestao ? meuUserId : escopo === 'geral' ? null : profId,
        }).catch(() => [] as AtendimentoNoPeriodo[]);
        if (ags.length > 0 && !(await confirmarComAtendimentos(ags))) { setSalvando(false); return; }
      }
      if (bloqueio) {
        await onEditar?.(bloqueio.id, montarUpdateBloqueio(form, periodo, ehGestao));
        setSalvando(false);
        onClose();
        return;
      }
      if (!onSubmit) return;
      const { situacao } = await onSubmit({
        escopo, profissionalId: profId || null, motivo, titulo,
        dataInicio: periodo.inicio, dataFim: periodo.fim,
      });
      setSalvando(false);
      onClose();
      if (situacao === 'pendente') Alert.alert('Pedido enviado', 'Aguardando aprovação de quem pode aprovar bloqueios.');
    } catch (e: any) {
      setSalvando(false);
      Alert.alert('Erro', e?.message ?? 'Não foi possível salvar.');
    }
  }

  const rotulo = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text2, textTransform: 'uppercase' as const, letterSpacing: 0.8 };

  const inputStyle = {
    borderWidth: 1, borderColor: C.border, borderRadius: 12,
    paddingHorizontal: 12, height: 44, fontFamily: 'PlusJakartaSans_500Medium',
    fontSize: 14, color: C.text, backgroundColor: C.bg,
  } as const;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderColor: C.border }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 18, color: C.text }}>
                {!bloqueio ? 'Bloquear horário' : ehGestao ? 'Editar bloqueio' : 'Editar pedido de bloqueio'}
              </Text>
              {/* Profissional (padrão 2026-12): o bloqueio é sempre dela; o aviso fica sob o título. */}
              {bloqueio?.situacao === 'pendente' && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 3 }}>
                  Continua aguardando aprovação.
                </Text>
              )}
              {!ehGestao && !bloqueio && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 3 }}>
                  Vai para aprovação da dona ou gestora.
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar"><X size={20} color={C.text3} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            {ehGestao ? (
              <>
                <Text style={rotulo}>Tipo de bloqueio</Text>
                <View style={{ flexDirection: 'row', marginTop: -8, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
                  {(['profissional', 'geral'] as EscopoBloqueio[]).map((op) => (
                    <TouchableOpacity key={op} onPress={() => setEscopo(op)}
                      style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: escopo === op ? C.primary : C.surface }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: escopo === op ? '#fff' : C.text3 }}>
                        {op === 'profissional' ? 'Um profissional' : 'Toda a agenda'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {escopo === 'profissional' && <Text style={rotulo}>Profissional</Text>}
                {escopo === 'profissional' && (
                  <View style={{ gap: 6, marginTop: -8 }}>
                    {membros.map((m) => (
                      <TouchableOpacity key={m.id} onPress={() => setProfId(m.id)}
                        style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: profId === m.id ? C.primary : C.border, backgroundColor: profId === m.id ? C.primarySoft : C.surface }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{m.nome}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </>
            ) : null}

            <Text style={rotulo}>Motivo</Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -8 }}>
              {MOTIVOS_BLOQUEIO.map((m) => (
                <TouchableOpacity key={m.key} onPress={() => setMotivo(m.key)}
                  style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: motivo === m.key ? C.primary : C.surface, borderWidth: 1, borderColor: motivo === m.key ? C.primary : C.border }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: motivo === m.key ? '#fff' : C.text3 }}>{m.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ gap: 6 }}>
              <Text style={rotulo}>Detalhe <Text style={{ textTransform: 'none', fontFamily: 'PlusJakartaSans_400Regular', color: C.text4 }}>(opcional)</Text></Text>
              <TextInput value={titulo} onChangeText={setTitulo} placeholder="Ex: Dentista, Viagem..." style={inputStyle} placeholderTextColor={C.text4} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={rotulo}>{variosDias ? 'Primeiro dia' : 'Data'}</Text>
              <TextInput value={dataBl} onChangeText={setDataBl} placeholder="AAAA-MM-DD" style={inputStyle} placeholderTextColor={C.text4} />
            </View>
            {variosDias && (
              <View style={{ gap: 6 }}>
                <Text style={rotulo}>Último dia</Text>
                <TextInput value={dataFimBl} onChangeText={setDataFimBl} placeholder="AAAA-MM-DD" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={rotulo}>Início</Text>
                <TextInput value={horaIni} onChangeText={setHoraIni} placeholder="09:00" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={rotulo}>Fim</Text>
                <TextInput value={horaFim} onChangeText={setHoraFim} placeholder="10:00" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <TouchableOpacity onPress={onClose}
                style={{ flex: 1, height: 48, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text2 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={salvar} disabled={salvando}
                style={{ flex: 1, height: 48, borderRadius: 14, backgroundColor: bloqueio ? C.primary : C.rose, alignItems: 'center', justifyContent: 'center', opacity: salvando ? 0.6 : 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>
                  {salvando ? 'Salvando...' : bloqueio ? 'Salvar' : ehGestao ? 'Bloquear' : 'Pedir bloqueio'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
