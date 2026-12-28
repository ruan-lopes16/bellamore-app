import { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import {
  MOTIVOS_BLOQUEIO, podeSelecionarEscopoGeral, formDoBloqueio, montarUpdateBloqueio, periodoDoFormBloqueio,
  type BloqueioUpdate, type FormBloqueio, type MontarInsertBloqueioInput, type EscopoBloqueio, type MotivoBloqueio,
} from '@shared/bloqueios';
import { carregarAtendimentosNoPeriodo, type AtendimentoNoPeriodo } from '@shared/agenda-consultas';
import { diaDeDataBR, mascararDataBR, mascararHora } from '@shared/comanda-alteracoes';
import { chaveDiaExibido, horaBRT, rotuloDataBR } from '@shared/periodos';
import { Gaveta } from '@/components/Gaveta';
import { Botao, Opcoes } from '@/components/Pecas';
import { SmoothTabs } from '@/components/SmoothTabs';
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
  const [dataBl, setDataBl] = useState(rotuloDataBR(inicial?.dataInicio ?? chaveDiaExibido(dataInicial)));
  const [dataFimBl, setDataFimBl] = useState(variosDias ? rotuloDataBR(inicial!.dataFim) : '');
  const [horaIni, setHoraIni] = useState(inicial?.horaInicio ?? '08:00');
  const [horaFim, setHoraFim] = useState(inicial?.horaFim ?? '09:00');
  const [salvando, setSalvando] = useState(false);

  /** Atendimentos já marcados no horário: só pergunta (o bloqueio impede novos, não desmarca ninguém). */
  function confirmarComAtendimentos(ags: AtendimentoNoPeriodo[]): Promise<boolean> {
    const linhas = ags.slice(0, 4).map((a) => `${horaBRT(a.data_hora_inicio)} às ${horaBRT(a.data_hora_fim)}, ${a.cliente?.nome ?? 'Sem cliente'}`);
    if (ags.length > 4) linhas.push(`e mais ${ags.length - 4}`);
    return new Promise((ok) => Alert.alert(
      'Já há atendimento nesse horário',
      `${linhas.join('\n')}\n\n${ags.length === 1 ? 'Ele continua marcado.' : 'Eles continuam marcados.'} O bloqueio só impede novos.`,
      [{ text: 'Voltar', style: 'cancel', onPress: () => ok(false) }, { text: 'Salvar mesmo assim', onPress: () => ok(true) }],
      { cancelable: true, onDismiss: () => ok(false) },
    ));
  }

  async function salvar() {
    const dia = diaDeDataBR(dataBl), ultimoDia = variosDias ? diaDeDataBR(dataFimBl) : dia;
    if (!dia || !ultimoDia) { Alert.alert('Confira o bloqueio', 'Data inválida. Use DD/MM/AAAA.'); return; }
    const form: FormBloqueio = {
      escopo, profissionalId: profId, motivo, titulo,
      dataInicio: dia, dataFim: ultimoDia, horaInicio: horaIni, horaFim,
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

  const rotulo = { fontFamily: 'Schibsted_600SemiBold', fontSize: 14, color: C.text2 };

  const inputStyle = {
    borderWidth: 1, borderColor: C.border, borderRadius: 12,
    paddingHorizontal: 12, height: 46, fontFamily: 'Schibsted_500Medium',
    fontSize: 15, color: C.text, backgroundColor: C.bg,
  } as const;

  return (
    <Gaveta visivel={visible} aoFechar={onClose} corpo={{ gap: 14 }}
      titulo={!bloqueio ? 'Bloquear horário' : ehGestao ? 'Editar bloqueio' : 'Editar pedido de bloqueio'}
      // Profissional (padrão 2026-12): o bloqueio é sempre dela; o aviso fica sob o título.
      apoio={bloqueio?.situacao === 'pendente' ? 'Continua aguardando aprovação.' : !ehGestao && !bloqueio ? 'Vai para aprovação da dona ou gestora.' : undefined}
      pe={<View style={{ flexDirection: 'row', gap: 10 }}>
        <Botao flex={1} texto="Cancelar" onPress={onClose} />
        <Botao flex={1} cheio disabled={salvando} onPress={salvar}
          texto={salvando ? 'Salvando...' : bloqueio ? 'Salvar' : ehGestao ? 'Bloquear' : 'Pedir bloqueio'} />
      </View>}>
            {ehGestao ? (
              <>
                <Text style={rotulo}>Tipo de bloqueio</Text>
                <SmoothTabs variant="segmented" active={escopo} onChange={(op) => setEscopo(op as EscopoBloqueio)} style={{ marginTop: -8 }}
                  tabs={[{ key: 'profissional', label: 'Um profissional' }, { key: 'geral', label: 'Toda a agenda' }]} />
                {escopo === 'profissional' && <Text style={rotulo}>Profissional</Text>}
                {escopo === 'profissional' && (
                  <View style={{ marginTop: -8 }}>
                    <Opcoes rotulo="Profissional" opcoes={membros.map((m) => ({ valor: m.id, rotulo: m.nome }))} marcada={(id) => profId === id} aoEscolher={setProfId} />
                  </View>
                )}
              </>
            ) : null}

            <Text style={rotulo}>Motivo</Text>

            <View style={{ marginTop: -8 }}>
              <Opcoes rotulo="Motivo" opcoes={MOTIVOS_BLOQUEIO.map((m) => ({ valor: m.key, rotulo: m.label }))} marcada={(k) => motivo === k} aoEscolher={(k) => setMotivo(k as MotivoBloqueio)} />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={rotulo}>Detalhe <Text style={{ fontFamily: 'Schibsted_400Regular', color: C.text4 }}>(opcional)</Text></Text>
              <TextInput value={titulo} onChangeText={setTitulo} placeholder="Ex: Dentista, Viagem..." style={inputStyle} placeholderTextColor={C.text4} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={rotulo}>{variosDias ? 'Primeiro dia' : 'Data'}</Text>
              <TextInput value={dataBl} onChangeText={(v) => setDataBl(mascararDataBR(v))} accessibilityLabel={variosDias ? 'Primeiro dia' : 'Data'} placeholder="DD/MM/AAAA" keyboardType="number-pad" style={inputStyle} placeholderTextColor={C.text4} />
            </View>
            {variosDias && (
              <View style={{ gap: 6 }}>
                <Text style={rotulo}>Último dia</Text>
                <TextInput value={dataFimBl} onChangeText={(v) => setDataFimBl(mascararDataBR(v))} accessibilityLabel="Último dia" placeholder="DD/MM/AAAA" keyboardType="number-pad" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={rotulo}>Início</Text>
                <TextInput value={horaIni} onChangeText={(v) => setHoraIni(mascararHora(v))} keyboardType="number-pad" accessibilityLabel="Início" placeholder="09:00" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={rotulo}>Fim</Text>
                <TextInput value={horaFim} onChangeText={(v) => setHoraFim(mascararHora(v))} keyboardType="number-pad" accessibilityLabel="Fim" placeholder="10:00" style={inputStyle} placeholderTextColor={C.text4} />
              </View>
            </View>

    </Gaveta>
  );
}
