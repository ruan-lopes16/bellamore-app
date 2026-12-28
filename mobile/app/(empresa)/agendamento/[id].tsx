import { useState, type ReactNode } from 'react';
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
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import {
  ChevronLeft, Phone, MessageCircle, User,
  Clock, DollarSign, FileText, Check, X, AlertTriangle,
  Calendar, Scissors, Trash2,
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

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { ObservacoesDoHorario, servicosDoHorario } from '@/components/observacoes/LeituraObservacao';
import { supabase } from '@/lib/supabase';
import type { AgendamentoStatus } from '@/types';
import {
  descreverServicos, montarDetalheAtendimento,
  type DetalheAtendimento,
} from '@shared/atendimento-detalhe';
import { podeExcluirAgendamento, podeMexerNoAgendamento } from '@shared/agendamentos';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { escolherCobrancaCancelamento } from '@/lib/taxaCancelamento';
import { avisoTaxaPagaAoExcluir, confirmarAlerta } from '@/lib/statusAtendimento';
import { contatosCliente, precisaConfirmarStatus, rotuloAgendadoEm, rotuloComandaFechadaEm, type StatusAg } from '@shared/agenda';
import { invalidarAgenda } from '@shared/agenda-consultas';
import { BotoesStatus } from '@/components/atendimento/BotoesStatus';
import { AvaliacaoAtendimento } from '@/components/atendimento/AvaliacaoAtendimento';

// ── Constantes ───────────────────────────────────────────────

/** Botão das ações rápidas do topo (Ligar / WhatsApp / Perfil). */
type AcaoRapida = { icon: ReactNode; label: string; onPress: () => void };

import { comTemaDoUsuario, useTema, type Paleta } from '@/lib/tema';
import { SkDetalhe } from '@/components/Esqueleto';

const AVATAR_COLORS: [string, string][] = [
  ['#7C3AED', '#A855F7'], ['#D4608A', '#F472B6'],
  ['#0D7E5F', '#34D399'], ['#B45309', '#F59E0B'],
  ['#1D4ED8', '#60A5FA'], ['#7C2D12', '#EA580C'],
];

const statusConfig = (C: Paleta): Record<AgendamentoStatus, { label: string; bg: string; color: string; heroBg: [string, string] }> => ({
  agendado:   { label: 'Agendado',   bg: C.primarySoft, color: C.primaryTexto,  heroBg: ['#2C1654', '#3D1F72'] },
  confirmado: { label: 'Confirmado', bg: C.greenSoft,   color: C.greenTexto,    heroBg: ['#065F46', '#0D7E5F'] },
  concluido:  { label: 'Concluído',  bg: C.greenSoft,   color: C.greenTexto,    heroBg: ['#065F46', '#0D7E5F'] },
  cancelado:  { label: 'Cancelado',  bg: C.redSoft,     color: C.redTexto,      heroBg: ['#7F1D1D', '#991B1B'] },
  faltou:     { label: 'Faltou',     bg: C.amberSoft,   color: C.amberTexto,    heroBg: ['#78350F', '#92400E'] },
});

// ── Helpers ──────────────────────────────────────────────────

function avatarColors(nome: string): [string, string] {
  return AVATAR_COLORS[(nome?.charCodeAt(0) ?? 0) % AVATAR_COLORS.length];
}
function iniciaisNome(nome: string) {
  return (nome ?? '').split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}
// ── Hook de detalhe ──────────────────────────────────────────

function useAgendamentoDetalhe(id: string, modoComanda: boolean) {
  const { empresaAtiva } = useAuthStore();
  return useQuery({
    // No modo comanda o `id` da rota e de uma COMANDA, nao de um agendamento:
    // sem este enabled o .single() nao acharia linha e a tela quebraria.
    queryKey: ['agendamento', id],
    enabled: !!id && !!empresaAtiva?.id && !modoComanda,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agendamentos')
        .select(`
          *,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone, email),
          profissional:users!agendamentos_profissional_id_fkey(id, nome, foto_url),
          servico:servicos(id, nome, duracao_minutos, categoria, preco),
          agendamento_servicos(ordem, servico:servicos(id, nome))
        `)
        .eq('id', id)
        .single();
      if (error) throw error;
      return data as any;
    },
  });
}

// ── Linha de info ────────────────────────────────────────────

function InfoRow({ icon, label, value, last = false }: {
  icon: React.ReactNode; label: string; value: string; last?: boolean;
}) {
  const { C } = useTema();
  return (
    <View style={{
      paddingVertical: 11, paddingHorizontal: 16,
      flexDirection: 'row', alignItems: 'center', gap: 12,
      borderBottomWidth: last ? 0 : 1, borderBottomColor: C.border,
    }}>
      <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        {icon}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: C.text3, marginBottom: 1 }}>{label}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{value}</Text>
      </View>
    </View>
  );
}

// ── Detalhe da comanda ───────────────────────────────────────

/**
 * Busca a comanda do atendimento sob demanda. `comandaId` vem do agendamento
 * (agendamentos.comanda_id) ou direto da rota, no modo comanda.
 */
function useComandaDetalhe(comandaId: string | null, agendamentoId: string | null) {
  return useQuery({
    queryKey: ['comanda-detalhe', comandaId, agendamentoId],
    enabled: !!comandaId,
    staleTime: 1000 * 30,
    queryFn: async (): Promise<DetalheAtendimento> => {
      const [rComanda, rItens, rPagamentos, rAgs] = await Promise.all([
        supabase.from('comandas')
          .select('id, valor_total, desconto, desconto_reserva, fechada_at, observacao')
          .eq('id', comandaId!).maybeSingle(),
        supabase.from('comanda_itens')
          .select('id, tipo, descricao, quantidade, valor_unit, profissional:users(nome)')
          .eq('comanda_id', comandaId!),
        supabase.from('pagamentos')
          .select('id, metodo, valor, bandeira, parcelas, taxa_perc, valor_liquido')
          .eq('comanda_id', comandaId!),
        supabase.from('agendamentos')
          .select(`id, data_hora_inicio, valor,
            servico:servicos(nome),
            agendamento_servicos(ordem, servico:servicos(id, nome)),
            profissional:users!agendamentos_profissional_id_fkey(nome)`)
          .eq('comanda_id', comandaId!)
          .order('data_hora_inicio'),
      ]);

      return montarDetalheAtendimento({
        agendamentoId,
        comandaIdEsperado: comandaId,
        comanda: (rComanda.data ?? null) as any,
        itens: (rItens.data ?? []) as any,
        pagamentos: (rPagamentos.data ?? []) as any,
        agendamentosDaComanda: (rAgs.data ?? []) as any,
      });
    },
  });
}

/** Cartao de secao do detalhe, no mesmo formato visual do bloco "Detalhes". */
function SecaoDetalhe({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ paddingHorizontal: 24, marginBottom: 14 }}>
      <Text style={{
        fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11,
        color: C.text3, textTransform: 'uppercase', letterSpacing: 0.8,
        marginBottom: 7, marginLeft: 2,
      }}>
        {titulo}
      </Text>
      <View style={{
        backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
        borderRadius: 16, overflow: 'hidden',
        shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
      }}>
        {children}
      </View>
    </View>
  );
}

/** Linha rotulo/valor do bloco de fechamento. */
function LinhaValor({ rotulo, valor, destaque = false, last = false }: {
  rotulo: string; valor: string; destaque?: boolean; last?: boolean;
}) {
  const { C } = useTema();
  return (
    <View style={{
      paddingVertical: 10, paddingHorizontal: 16,
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      borderBottomWidth: last ? 0 : 1, borderBottomColor: C.border,
    }}>
      <Text style={{
        fontFamily: destaque ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_400Regular',
        fontSize: 13, color: destaque ? C.text : C.text2,
      }}>
        {rotulo}
      </Text>
      <Text style={{
        fontFamily: destaque ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium',
        fontSize: 13, color: destaque ? C.text : C.text2,
      }}>
        {valor}
      </Text>
    </View>
  );
}

/**
 * O que foi feito, fechamento e formas de pagamento. Usado tanto pelo detalhe
 * de um agendamento quanto pelo modo comanda (servico avulso, sem agendamento).
 */
function SecoesComanda({ detalhe }: { detalhe?: DetalheAtendimento }) {
  const { C } = useTema();
  if (!detalhe) return null;

  const aviso = detalhe.situacao === 'bloqueado_por_rls'
    ? 'Detalhes financeiros disponíveis apenas para quem atendeu ou para a gestão.'
    : detalhe.situacao === 'sem_comanda'
      ? 'Este atendimento ainda não foi fechado em comanda.'
      : null;

  if (aviso) {
    return (
      <Text style={{
        fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12,
        color: C.text3, paddingHorizontal: 24, marginBottom: 14,
      }}>
        {aviso}
      </Text>
    );
  }

  return (
    <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={entrada()}>

      <SecaoDetalhe titulo="O que foi feito">
        {detalhe.itens.map((item, i) => (
          <View key={`${item.origem}-${item.id}`} style={{
            paddingVertical: 10, paddingHorizontal: 16,
            flexDirection: 'row', alignItems: 'flex-start', gap: 12,
            borderBottomWidth: i === detalhe.itens.length - 1 ? 0 : 1,
            borderBottomColor: C.border,
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{
                fontFamily: item.esteAtendimento
                  ? 'PlusJakartaSans_700Bold'
                  : 'PlusJakartaSans_500Medium',
                fontSize: 13, color: C.text,
              }}>
                {item.quantidade > 1 ? `${item.quantidade}× ` : ''}{item.descricao}
              </Text>
              {!!item.profissional && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                  com {item.profissional.split(' ')[0]}
                </Text>
              )}
            </View>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text2 }}>
              {formatarMoeda(item.valorLinha)}
            </Text>
          </View>
        ))}
      </SecaoDetalhe>

      <SecaoDetalhe titulo="Fechamento">
        <LinhaValor rotulo="Subtotal" valor={formatarMoeda(detalhe.subtotal)} />
        {detalhe.descontoManual > 0 && (
          <LinhaValor rotulo="Desconto" valor={`− ${formatarMoeda(detalhe.descontoManual)}`} />
        )}
        {detalhe.descontoReserva > 0 && (
          <LinhaValor rotulo="Taxa de reserva já paga" valor={`− ${formatarMoeda(detalhe.descontoReserva)}`} />
        )}
        <LinhaValor rotulo="Total" valor={formatarMoeda(detalhe.total)} destaque last />
      </SecaoDetalhe>

      <SecaoDetalhe titulo="Como foi pago">
        {detalhe.pagamentos.length === 0 ? (
          <Text style={{
            fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12,
            color: C.text4, paddingVertical: 10, paddingHorizontal: 16,
          }}>
            Nenhum pagamento registrado.
          </Text>
        ) : detalhe.pagamentos.map((p, i) => (
          <View key={p.id} style={{
            paddingVertical: 10, paddingHorizontal: 16,
            flexDirection: 'row', alignItems: 'flex-start', gap: 12,
            borderBottomWidth: i === detalhe.pagamentos.length - 1 ? 0 : 1,
            borderBottomColor: C.border,
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text, textTransform: 'capitalize' }}>
                {p.metodo}
                {p.bandeira ? ` · ${p.bandeira}` : ''}
                {p.parcelas > 1 ? ` · ${p.parcelas}×` : ''}
              </Text>
              {p.taxaPerc != null && (
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                  taxa {p.taxaPerc}% · líquido {formatarMoeda(p.valorLiquido ?? 0)}
                </Text>
              )}
            </View>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text2 }}>
              {formatarMoeda(p.valor)}
            </Text>
          </View>
        ))}
      </SecaoDetalhe>

      {detalhe.outrosAtendimentos.length > 0 && (
        <View style={{ paddingHorizontal: 24, marginBottom: 14 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>
            Esta comanda fechou {detalhe.outrosAtendimentos.length + 1} atendimentos do mesmo
            dia — os valores acima são do total da visita:
          </Text>
          {detalhe.outrosAtendimentos.map((o) => (
            <Text key={o.id} style={{
              fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11,
              color: C.text4, marginTop: 3,
            }}>
              {format(new Date(o.dataHoraInicio), 'HH:mm')} — {o.servicos ?? 'Serviço'}
            </Text>
          ))}
        </View>
      )}
    </MotiView>
  );
}

// ── Tela principal ───────────────────────────────────────────

function AgendamentoDetalhe() {
  const { C, escuro } = useTema();
  const { id, tipo } = useLocalSearchParams<{ id: string; tipo?: string }>();
  const modoComanda = tipo === 'comanda';
  const insets  = useSafeAreaInsets();
  const qc      = useQueryClient();
  const { empresaAtiva, user } = useAuthStore();
  const { pode } = usePermissoes();

  const [atualizando, setAtualizando] = useState(false);

  const { data: ag, isLoading } = useAgendamentoDetalhe(id, modoComanda);
  const comandaId = modoComanda ? id : ((ag as any)?.comanda_id ?? null);
  const { data: detalhe } = useComandaDetalhe(comandaId, modoComanda ? null : id);

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded || (!modoComanda && (isLoading || !ag))) {
    return (
      <SkDetalhe />
    );
  }

  // Servico lancado direto na comanda: nao existe agendamento, entao a tela
  // mostra so o cabecalho e as secoes da comanda.
  if (modoComanda) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar barStyle={escuro ? 'light-content' : 'dark-content'} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 24, paddingBottom: 18 }}>
            <TouchableOpacity onPress={() => router.back()} style={{
              width: 36, height: 36, borderRadius: 12, marginBottom: 12,
              alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface,
              borderWidth: 1, borderColor: C.border,
            }}>
              <ChevronLeft size={18} color={C.text2} strokeWidth={2} />
            </TouchableOpacity>
            <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 22, color: C.text }}>
              Atendimento avulso
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
              Lançado direto na comanda, sem horário marcado
            </Text>
          </View>
          <SecoesComanda detalhe={detalhe} />
        </ScrollView>
      </View>
    );
  }

  const statusCfg = statusConfig(C)[ag.status as AgendamentoStatus] ?? statusConfig(C).agendado;
  const inicio    = new Date(ag.data_hora_inicio);
  const fim       = new Date(ag.data_hora_fim);
  const duracao   = differenceInMinutes(fim, inicio);

  const [c1Cliente, c2Cliente]   = avatarColors(ag.cliente?.nome ?? '');
  // Ligar / WhatsApp pela regra de shared (não duplica o DDI 55); null sem telefone.
  const contatos = contatosCliente(ag.cliente?.telefone);
  const clienteIdPerfil = ag.cliente_id ?? ag.cliente?.id ?? null;
  const [c1Prof,    c2Prof]      = avatarColors(ag.profissional?.nome ?? '');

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
    // .select('id') + guarda de 0 linhas: RLS recusando UPDATE devolve sucesso sem linha.
    const { data: rows, error } = await supabase
      .from('agendamentos')
      .update({ status: novoStatus, ...extra })
      .eq('id', id)
      .select('id');

    if (error || !rows || rows.length === 0) {
      Alert.alert('Erro', mensagemErroBanco(error ?? { code: '42501' }, 'mudar o status deste agendamento'));
      return;
    }

    // Invalida caches relevantes
    qc.invalidateQueries({ queryKey: ['agendamento', id] });
    invalidarAgenda(qc);
    qc.invalidateQueries({ queryKey: ['cliente-detalhe'] });
    invalidarFinanceiro(qc);   // concluir/cancelar/faltou muda receita, comissão e alertas
  }

  // Agendamento de outra profissional sem 'agenda.gerenciar_outras': o banco recusaria o UPDATE
  // (policy "agendamentos: equipe atualiza"), então as ações de status nem aparecem.
  const podeAlterar = podeMexerNoAgendamento(
    ag.profissional_id ?? ag.profissional?.id, user?.id ?? '', pode('agenda.gerenciar_outras'),
  );
  const podeEditar = podeAlterar && !(ag.status === 'concluido' && ag.comanda_id);
  const estaConcluido  = ag.status === 'concluido';
  const estaCancelado  = ag.status === 'cancelado';

  const podeExcluir = podeExcluirAgendamento(ag.status, pode('agenda.excluir'));

  async function excluirAgendamento() {
    setAtualizando(true);
    const { data: apagados, error } = await supabase
      .from('agendamentos')
      .delete()
      .eq('id', id)
      .select('id');
    setAtualizando(false);
    if (error) { Alert.alert('Erro', mensagemErroBanco(error, 'excluir este agendamento')); return; }
    if (!apagados || apagados.length === 0) {
      Alert.alert('Sem permissão', 'Você não tem permissão para excluir agendamentos.');
      return;
    }
    invalidarAgenda(qc);
    qc.invalidateQueries({ queryKey: ['cliente-detalhe'] });
    invalidarFinanceiro(qc);
    router.back();
  }

  async function confirmarExclusao() {
    // Mesmo aviso do web: taxa paga do atendimento some junto e sai do faturamento.
    let aviso = '';
    setAtualizando(true);
    try {
      aviso = await avisoTaxaPagaAoExcluir(id);
    } catch (e) {
      Alert.alert('Erro', (e as Error).message);
      return;
    } finally {
      setAtualizando(false);
    }
    Alert.alert(
      'Excluir agendamento',
      `Excluir o agendamento de ${ag.cliente?.nome ?? 'cliente'}? Esta ação não pode ser desfeita.${aviso}`,
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Excluir', style: 'destructive', onPress: excluirAgendamento },
      ],
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar barStyle="light-content" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>

        {/* ── Hero ── */}
        <LinearGradient
          colors={statusCfg.heroBg}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ paddingTop: insets.top + 12, paddingHorizontal: 24, paddingBottom: 24 }}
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

          {/* Cliente */}
          <MotiView
            from={{ opacity: 0, translateY: -8 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={entrada()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 }}
          >
            <LinearGradient
              colors={[c1Cliente, c2Cliente]}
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
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                {ag.cliente?.telefone ?? 'Sem telefone'}
              </Text>
              {/* Badge status */}
              <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: '#fff', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {statusCfg.label}
                </Text>
              </View>
            </View>
          </MotiView>

          {/* Ações rápidas */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {/* Mesma regra do web (contatosCliente): somem sem telefone; "Perfil" some sem cliente. */}
            {([
              contatos ? { icon: <Phone size={15} color="rgba(255,255,255,0.7)" strokeWidth={2} />, label: 'Ligar', onPress: () => Linking.openURL(contatos.ligar) } : null,
              contatos ? { icon: <MessageCircle size={15} color="rgba(255,255,255,0.7)" strokeWidth={2} />, label: 'WhatsApp', onPress: () => Linking.openURL(contatos.whatsapp) } : null,
              clienteIdPerfil ? { icon: <User size={15} color="rgba(255,255,255,0.7)" strokeWidth={2} />, label: 'Perfil', onPress: () => router.push(`/(empresa)/cliente/${clienteIdPerfil}` as any) } : null,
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
            { value: format(inicio, 'HH:mm'), label: 'Início', color: C.primaryTexto },
            { value: format(fim,    'HH:mm'), label: 'Término', color: C.primaryTexto },
            { value: `${duracao} min`,        label: 'Duração', color: C.text },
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

        {/* ── Detalhes ── */}
        <MotiView
          from={{ opacity: 0, translateY: 8 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={entrada(80)}
          style={{ marginHorizontal: 24, marginTop: 16, marginBottom: 14 }}
        >
          <View style={{
            backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
            borderRadius: 18, overflow: 'hidden',
            shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
          }}>
            <InfoRow icon={<Calendar size={13} color={C.primaryTexto} strokeWidth={2} />} label="Data" value={format(inicio, "EEEE',' d 'de' MMMM 'de' yyyy", { locale: ptBR }).replace(/^\w/, c => c.toUpperCase())} />
            <InfoRow icon={<Scissors size={13} color={C.primaryTexto} strokeWidth={2} />} label="Serviço" value={descreverServicos(ag) ?? '—'} />
            <InfoRow
              icon={<User size={13} color={C.primaryTexto} strokeWidth={2} />}
              label="Profissional"
              value={ag.profissional?.nome ?? '—'}
            />
            <InfoRow icon={<DollarSign size={13} color={C.primaryTexto} strokeWidth={2} />} label="Valor" value={formatarMoeda(ag.valor)} />
            {/* Quando foi agendado e quando a comanda fechou (Brasília) */}
            {ag.created_at && (
              <InfoRow icon={<Clock size={13} color={C.primaryTexto} strokeWidth={2} />} label="Registro"
                value={[rotuloAgendadoEm(ag.created_at), rotuloComandaFechadaEm(detalhe?.fechadaAt)].filter(Boolean).join('\n')} last />
            )}
          </View>
        </MotiView>

        {/* ── Observações: o recado deste horário e o que está anotado por procedimento (115) ── */}
        {!!(ag.cliente?.id ?? ag.cliente_id) && (
          <View style={{ marginHorizontal: 24, marginBottom: 14 }}>
            <ObservacoesDoHorario cliente={{ id: ag.cliente?.id ?? ag.cliente_id, nome: ag.cliente?.nome ?? 'Cliente' }} recado={ag.observacao}
              servicoIds={estaCancelado || ag.status === 'faltou' ? [] : servicosDoHorario(ag)} />
          </View>
        )}

        {/* ── Comanda: o que foi feito, fechamento e pagamento ── */}
        <SecoesComanda detalhe={detalhe} />

        {/* ── Editar: só quem pode mexer; atendimento concluído com comanda é editado pela comanda ── */}
        {podeEditar && (
          <TouchableOpacity
            onPress={() => router.push(`/(empresa)/novo-agendamento?id=${id}` as any)}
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

        {/* ── Status final ── */}
        {(estaConcluido || estaCancelado) && (
          <MotiView
            from={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={entrada(100)}
            style={{ marginHorizontal: 24, marginBottom: 14 }}
          >
            <View style={{
              backgroundColor: estaConcluido ? C.greenSoft : C.redSoft,
              borderWidth: 1, borderColor: C.border,
              borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
            }}>
              <View style={{
                width: 36, height: 36, borderRadius: 10,
                backgroundColor: C.surface,
                alignItems: 'center', justifyContent: 'center',
              }}>
                {estaConcluido
                  ? <Check size={18} color={C.greenTexto} strokeWidth={2.5} />
                  : <X     size={18} color={C.redTexto}   strokeWidth={2.5} />
                }
              </View>
              <View>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: estaConcluido ? C.greenTexto : C.redTexto }}>
                  {estaConcluido ? 'Atendimento concluído' : 'Agendamento cancelado'}
                </Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                  {estaConcluido ? `Valor: ${formatarMoeda(ag.valor)}` : 'Não gera comissão'}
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

        {podeExcluir && (
          <View style={{ marginHorizontal: 24, marginBottom: 28 }}>
            <TouchableOpacity
              onPress={confirmarExclusao}
              disabled={atualizando}
              style={{
                borderWidth: 1, borderColor: C.redTexto,
                borderRadius: 14, padding: 14, flexDirection: 'row',
                alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <Trash2 size={15} color={C.redTexto} strokeWidth={2} />
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.redTexto }}>
                Excluir agendamento
              </Text>
            </TouchableOpacity>
          </View>
        )}

      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(AgendamentoDetalhe);
