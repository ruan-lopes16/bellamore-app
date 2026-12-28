import {
  View, Text, ScrollView, TouchableOpacity,
  StatusBar, Alert, Linking,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft, Phone, MessageCircle,
  Clock, DollarSign, Scissors, Check, X, AlertTriangle,
} from 'lucide-react-native';
import {
  useFonts,
  Fraunces_600SemiBold,
  Fraunces_700Bold,
} from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { format, differenceInMinutes } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState, type ReactNode } from 'react';

import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import type { AgendamentoStatus } from '@/types';
import { formatarMoeda } from '@shared/moeda';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { escolherCobrancaCancelamento } from '@/lib/taxaCancelamento';
import { confirmarAlerta } from '@/lib/statusAtendimento';
import { contatosCliente, precisaConfirmarStatus, rotuloAgendadoEm, rotuloComandaFechadaEm, type StatusAg } from '@shared/agenda';
import { mensagemErroBanco } from '@shared/erros';
import { invalidarAgenda } from '@shared/agenda-consultas';
import { BotoesStatus } from '@/components/atendimento/BotoesStatus';
import { ObservacoesDoHorario, servicosDoHorario } from '@/components/observacoes/LeituraObservacao';
import { AvaliacaoAtendimento } from '@/components/atendimento/AvaliacaoAtendimento';

// ── Constantes ───────────────────────────────────────────────

/** Botão das ações rápidas do topo (Ligar / WhatsApp). */
type AcaoRapida = { icon: ReactNode; label: string; onPress: () => void };

import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { SkDetalhe } from '@/components/Esqueleto';

const AVATAR_COLORS: [string, string][] = [
  ['#7C3AED', '#A855F7'], ['#D4608A', '#F472B6'],
  ['#0D7E5F', '#34D399'], ['#B45309', '#F59E0B'],
  ['#1D4ED8', '#60A5FA'], ['#7C2D12', '#EA580C'],
];

const STATUS_CONFIG: Record<AgendamentoStatus, { label: string; heroBg: [string, string] }> = {
  agendado:   { label: 'Agendado',   heroBg: ['#2C1654', '#3D1F72'] },
  confirmado: { label: 'Confirmado', heroBg: ['#065F46', '#0D7E5F'] },
  concluido:  { label: 'Concluído',  heroBg: ['#065F46', '#0D7E5F'] },
  cancelado:  { label: 'Cancelado',  heroBg: ['#7F1D1D', '#991B1B'] },
  faltou:     { label: 'Faltou',     heroBg: ['#78350F', '#92400E'] },
};

// ── Helpers ──────────────────────────────────────────────────

function avatarColors(nome: string): [string, string] {
  return AVATAR_COLORS[(nome?.charCodeAt(0) ?? 0) % AVATAR_COLORS.length];
}
function iniciaisNome(nome: string) {
  return (nome ?? '').split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}
// ── Hook ─────────────────────────────────────────────────────

function useAgendamento(id: string) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ['prof-agendamento', id],
    enabled: !!id && !!user?.id,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agendamentos')
        .select(`
          *,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
          servico:servicos(id, nome, duracao_minutos, categoria, preco),
          agendamento_servicos(ordem, servico:servicos(id, nome)),
          empresa:empresas(nome)
        `)
        .eq('id', id)
        .eq('profissional_id', user!.id)
        .single();
      if (error) throw error;
      return data as any;
    },
  });
}

/** Quando a comanda do atendimento fechou (comandas.fechada_at); null sem comanda ou sem acesso. */
function useComandaFechadaEm(comandaId: string | null) {
  return useQuery({
    queryKey: ['comanda-fechada-em', comandaId],
    enabled: !!comandaId,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const { data } = await supabase.from('comandas').select('fechada_at').eq('id', comandaId!).maybeSingle();
      return (data as { fechada_at: string | null } | null)?.fechada_at ?? null;
    },
  });
}

// ── Tela ─────────────────────────────────────────────────────

function AgendamentoProfissional() {
  const { C } = useTema();
  const { id }  = useLocalSearchParams<{ id: string }>();
  const insets  = useSafeAreaInsets();
  const qc      = useQueryClient();
  const { empresaAtiva, user } = useAuthStore();

  const [atualizando, setAtualizando] = useState(false);
  const { data: ag, isLoading }       = useAgendamento(id);
  const { data: fechadaAt }           = useComandaFechadaEm(ag?.comanda_id ?? null);

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded || isLoading || !ag) {
    return (
      <SkDetalhe />
    );
  }

  const statusCfg  = STATUS_CONFIG[ag.status as AgendamentoStatus] ?? STATUS_CONFIG.agendado;
  const inicio     = new Date(ag.data_hora_inicio);
  const fim        = new Date(ag.data_hora_fim);
  const duracao    = differenceInMinutes(fim, inicio);
  const [c1, c2]   = avatarColors(ag.cliente?.nome ?? '');

  // Percentual de comissão (virá do KPI hook, aqui estimamos do valor e taxa padrão)
  // Na ausência do dado, mostramos só o valor bruto
  const comissao = ag.valor; // simplificado — o cálculo real está em useProfissional

  /**
   * Troca de status pela regra única (`statusPermitidos`, nos botões). Cancelar/faltar com taxa
   * mostra só a pergunta da taxa (091); sem ela, a troca passa por `precisaConfirmarStatus`.
   */
  async function trocarStatus(novoStatus: StatusAg) {
    if (atualizando) return;
    setAtualizando(true);
    try {
      const { continuar, extra, perguntou } = await escolherCobrancaCancelamento({
        empresaId: empresaAtiva?.id, novoStatus,
        clienteId: ag.cliente_id ?? ag.cliente?.id, valorAtendimento: Number(ag.valor),
      });
      if (!continuar) return;
      const pergunta = perguntou ? null : precisaConfirmarStatus(ag.status as StatusAg, novoStatus);
      if (pergunta && !(await confirmarAlerta('Atualizar status', pergunta))) return;
      await atualizarStatus(novoStatus, extra);
    } finally {
      setAtualizando(false);
    }
  }

  async function atualizarStatus(novoStatus: AgendamentoStatus, extra: { cobrar_taxa_cancelamento?: boolean }) {
    // .select('id'): RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const { data: atualizados, error } = await supabase
      .from('agendamentos')
      .update({ status: novoStatus, ...extra })
      .eq('id', id)
      .select('id');
    if (error) { Alert.alert('Erro', mensagemErroBanco(error, 'mudar o status deste atendimento')); return; }
    if (!atualizados || atualizados.length === 0) {
      Alert.alert('Sem permissão', 'Você não tem permissão para alterar este atendimento.');
      return;
    }
    qc.invalidateQueries({ queryKey: ['prof-agendamento', id] });
    invalidarAgenda(qc);
  }

  // Ligar / WhatsApp pela regra de shared (não duplica o DDI 55); null sem telefone.
  const contatos = contatosCliente(ag.cliente?.telefone);
  const estaConcluido = ag.status === 'concluido';
  const estaCancelado = ag.status === 'cancelado';
  const estaFaltou    = ag.status === 'faltou';
  // A consulta já filtra por profissional_id = eu; a checagem fica explícita por segurança.
  const podeAlterar   = podeMexerNoAgendamento(ag.profissional_id, user?.id ?? '', false);
  const podeEditar    = podeAlterar && !(ag.status === 'concluido' && ag.comanda_id);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar barStyle="light-content" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 }}>

        {/* ── Hero ── */}
        <LinearGradient
          colors={statusCfg.heroBg}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ paddingTop: insets.top + 12, paddingHorizontal: 24, paddingBottom: 28 }}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={{
              width: 34, height: 34,
              backgroundColor: 'rgba(255,255,255,0.1)',
              borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
              borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 20,
            }}
          >
            <ChevronLeft size={16} color="#fff" strokeWidth={2.5} />
          </TouchableOpacity>

          {/* Avatar cliente */}
          <MotiView
            from={{ opacity: 0, translateY: -8 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={entrada()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 }}
          >
            <LinearGradient
              colors={[c1, c2]}
              style={{ width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)' }}
            >
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: '#fff' }}>
                {iniciaisNome(ag.cliente?.nome ?? '')}
              </Text>
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'Fraunces_700Bold', fontSize: 22, color: '#fff', lineHeight: 26, marginBottom: 3 }}>
                {ag.cliente?.nome}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: 'rgba(255,255,255,0.45)', marginBottom: 6 }}>
                {ag.cliente?.telefone ?? 'Sem telefone'}
              </Text>
              <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: '#fff', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {statusCfg.label}
                </Text>
              </View>
            </View>
          </MotiView>

          {/* Ações rápidas */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {/* Mesma regra do web (contatosCliente): somem sem telefone. */}
            {([
              contatos ? { icon: <Phone size={15} color="rgba(255,255,255,0.7)" strokeWidth={2} />, label: 'Ligar', onPress: () => Linking.openURL(contatos.ligar) } : null,
              contatos ? { icon: <MessageCircle size={15} color="rgba(255,255,255,0.7)" strokeWidth={2} />, label: 'WhatsApp', onPress: () => Linking.openURL(contatos.whatsapp) } : null,
            ] as (AcaoRapida | null)[]).filter((a): a is AcaoRapida => !!a).map((a) => (
              <TouchableOpacity
                key={a.label}
                onPress={a.onPress}
                style={{
                  flex: 1, backgroundColor: 'rgba(255,255,255,0.08)',
                  borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
                  borderRadius: 12, paddingVertical: 10, alignItems: 'center', gap: 4,
                }}
              >
                {a.icon}
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 9, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {a.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </LinearGradient>

        {/* ── KPIs ── */}
        <MotiView
          from={{ opacity: 0, translateY: -8 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={entrada()}
          style={{ marginHorizontal: 24, marginTop: -16, flexDirection: 'row', gap: 8 }}
        >
          {[
            { value: format(inicio, 'HH:mm'), label: 'Início',   color: C.primaryTexto },
            { value: format(fim,    'HH:mm'), label: 'Término',  color: C.primaryTexto },
            { value: `${duracao}min`,          label: 'Duração',  color: C.text },
          ].map((k) => (
            <View key={k.label} style={{
              flex: 1, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
              borderRadius: 14, padding: 12, alignItems: 'center',
              shadowColor: C.primary, shadowOpacity: 0.08, shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 }, elevation: 3,
            }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: k.color, letterSpacing: -0.5, marginBottom: 2 }}>
                {k.value}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                {k.label}
              </Text>
            </View>
          ))}
        </MotiView>

        {/* ── Serviço + data ── */}
        <MotiView
          from={{ opacity: 0, translateY: 8 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={entrada(80)}
          style={{ marginHorizontal: 24, marginTop: 16 }}
        >
          <View style={{
            backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
            borderRadius: 18, overflow: 'hidden',
            shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
          }}>
            {[
              {
                icon: <Scissors size={13} color={C.primaryTexto} strokeWidth={2} />,
                label: 'Serviço',
                value: ag.servico?.nome ?? '—',
              },
              {
                icon: <Clock size={13} color={C.primaryTexto} strokeWidth={2} />,
                label: 'Data e horário',
                value: format(inicio, "EEEE',' d MMM · HH:mm", { locale: ptBR }).replace(/^\w/, c => c.toUpperCase()),
              },
              {
                icon: <DollarSign size={13} color={C.primaryTexto} strokeWidth={2} />,
                label: 'Valor do serviço',
                value: formatarMoeda(ag.valor),
              },
              // Quando foi agendado e quando a comanda fechou (Brasília)
              ...(ag.created_at ? [{
                icon: <Clock size={13} color={C.primaryTexto} strokeWidth={2} />,
                label: 'Registro',
                value: [rotuloAgendadoEm(ag.created_at), rotuloComandaFechadaEm(fechadaAt)].filter(Boolean).join('\n'),
              }] : []),
            ].map((row, i, arr) => (
              <View
                key={row.label}
                style={{
                  paddingVertical: 11, paddingHorizontal: 16,
                  flexDirection: 'row', alignItems: 'center', gap: 12,
                  borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: C.border,
                }}
              >
                <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  {row.icon}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: C.text3, marginBottom: 1 }}>{row.label}</Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{row.value}</Text>
                </View>
              </View>
            ))}
          </View>
        </MotiView>

        {/* ── Observações: o recado deste horário e o que está anotado por procedimento (115) ── */}
        {!!(ag.cliente?.id ?? ag.cliente_id) && (
          <View style={{ marginHorizontal: 24, marginTop: 14, marginBottom: 14 }}>
            <ObservacoesDoHorario cliente={{ id: ag.cliente?.id ?? ag.cliente_id, nome: ag.cliente?.nome ?? 'Cliente' }} recado={ag.observacao}
              servicoIds={estaCancelado || estaFaltou ? [] : servicosDoHorario(ag)} />
          </View>
        )}

        {/* ── Minha comissão ── */}
        {estaConcluido && (
          <MotiView
            from={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={entrada(100)}
            style={{ marginHorizontal: 24, marginTop: 14 }}
          >
            <LinearGradient
              colors={['#065F46', '#0D7E5F']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={{ borderRadius: 18, padding: 18, shadowColor: '#065F46', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 5 }}
            >
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: 'rgba(255,255,255,0.5)', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 6 }}>
                Minha comissão
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 30, color: '#fff', letterSpacing: -1, lineHeight: 34, marginBottom: 8 }}>
                {formatarMoeda(ag.valor)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderRadius: 20, alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10 }}>
                <Check size={10} color="#6EE7B7" strokeWidth={2.5} />
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: '#6EE7B7' }}>
                  Aguardando repasse
                </Text>
              </View>
            </LinearGradient>
          </MotiView>
        )}

        {/* ── Editar: só quem pode mexer; atendimento concluído com comanda é editado pela comanda ── */}
        {podeEditar && (
          <TouchableOpacity
            onPress={() => router.push(`/(profissional)/novo-agendamento?id=${id}` as any)}
            style={{
              marginHorizontal: 24, marginBottom: 14, paddingVertical: 14, borderRadius: 14,
              backgroundColor: C.primarySoft, alignItems: 'center',
            }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.primaryTexto }}>
              Editar atendimento
            </Text>
          </TouchableOpacity>
        )}

        {/* ── Ações de status: regra única de shared/agenda (concluído com comanda mostra o aviso) ── */}
        {podeAlterar && (
          <BotoesStatus
            status={ag.status as StatusAg}
            comandaFechada={!!ag.comanda_id}
            atualizando={atualizando}
            onEscolher={trocarStatus}
          />
        )}

        {/* ── Estado cancelado / faltou ── */}
        {(estaCancelado || estaFaltou) && (
          <MotiView
            from={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={entrada(100)}
            style={{ marginHorizontal: 24, marginTop: 16 }}
          >
            <View style={{
              backgroundColor: estaCancelado ? C.redSoft : C.amberSoft,
              borderWidth: 1, borderColor: C.border,
              borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
            }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
                {estaCancelado ? <X size={18} color={C.redTexto} strokeWidth={2.5} /> : <AlertTriangle size={18} color={C.amberTexto} strokeWidth={2} />}
              </View>
              <View>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: estaCancelado ? C.redTexto : C.amberTexto }}>
                  {estaCancelado ? 'Agendamento cancelado' : 'Cliente não compareceu'}
                </Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                  Não gera comissão
                </Text>
              </View>
            </View>
          </MotiView>
        )}

        {/* ── Avaliação: só concluído e só para quem pode mexer no atendimento ── */}
        {podeAlterar && ag.status === 'concluido' && !!(ag.cliente_id ?? ag.cliente?.id) && !!empresaAtiva?.id && (
          <AvaliacaoAtendimento
            empresaId={empresaAtiva.id}
            agendamentoId={id}
            clienteId={(ag.cliente_id ?? ag.cliente?.id) as string}
          />
        )}

      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(AgendamentoProfissional);
