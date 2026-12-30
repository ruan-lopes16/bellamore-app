import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MotiView } from 'moti';
import { Toque } from '@/components/Toque';
import { entrada } from '@/lib/movimento';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Banknote, Clock, Pencil, Percent, Phone, Scissors, X, type LucideIcon } from 'lucide-react-native';
import { IconeWhats } from '@/components/IconeWhats';
import { format, differenceInMinutes } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState } from 'react';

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
import { AvisoSituacao, DadoAtendimento, TopoAtendimento, type AcaoRapida } from '@/components/atendimento/TopoAtendimento';
import { F, Painel, Selo } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { AvaliacaoAtendimento } from '@/components/atendimento/AvaliacaoAtendimento';

import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { SkDetalhe } from '@/components/Esqueleto';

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

/** Comissão deste atendimento (soma das linhas, contando ajuste de comanda reaberta). `null` sem registro. */
function useMinhaComissao(id: string, concluido: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ['prof-agendamento', id, 'comissao', user?.id],
    enabled: concluido && !!id && !!user?.id,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const { data, error } = await supabase.from('comissoes').select('valor_comissao, status').eq('agendamento_id', id).eq('profissional_id', user!.id);
      if (error) throw error;
      const linhas = (data ?? []) as { valor_comissao: number | string | null; status: string }[];
      if (linhas.length === 0) return null;
      return { valor: linhas.reduce((s, l) => s + Number(l.valor_comissao ?? 0), 0), paga: linhas.every(l => l.status === 'pago') };
    },
  });
}

function AgendamentoProfissional() {
  const { C } = useTema();
  const { id }  = useLocalSearchParams<{ id: string }>();
  const qc      = useQueryClient();
  const { empresaAtiva, user } = useAuthStore();

  const [atualizando, setAtualizando] = useState(false);
  const { data: ag, isLoading }       = useAgendamento(id);
  const { data: fechadaAt }           = useComandaFechadaEm(ag?.comanda_id ?? null);
  const { data: comissao }            = useMinhaComissao(id, ag?.status === 'concluido');


  if (isLoading || !ag) {
    return (
      <SkDetalhe />
    );
  }

  const inicio     = new Date(ag.data_hora_inicio);
  const fim        = new Date(ag.data_hora_fim);
  const duracao    = differenceInMinutes(fim, inicio);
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
  const estaCancelado = ag.status === 'cancelado';
  const estaFaltou    = ag.status === 'faltou';
  // A consulta já filtra por profissional_id = eu; a checagem fica explícita por segurança.
  const podeAlterar   = podeMexerNoAgendamento(ag.profissional_id, user?.id ?? '', false);
  const podeEditar    = podeAlterar && !(ag.status === 'concluido' && ag.comanda_id);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 }}>

        <TopoAtendimento
          nome={ag.cliente?.nome ?? 'Cliente'} telefone={ag.cliente?.telefone} status={ag.status}
          dia={format(inicio, "EEEE',' d 'de' MMMM 'de' yyyy", { locale: ptBR }).replace(/^\w/, c => c.toUpperCase())}
          horario={`${format(inicio, 'HH:mm')} às ${format(fim, 'HH:mm')}`}
          duracao={`${duracao} min`}
          // Mesma regra do web (contatosCliente): somem sem telefone.
          acoes={([
            contatos ? { icone: Phone, label: 'Ligar', onPress: () => Linking.openURL(contatos.ligar) } : null,
            contatos ? { icone: IconeWhats as unknown as LucideIcon, label: 'WhatsApp', onPress: () => Linking.openURL(contatos.whatsapp) } : null,
          ] as (AcaoRapida | null)[]).filter((a): a is AcaoRapida => !!a)}
        />

        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}>
          <Painel style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <DadoAtendimento primeiro icone={Scissors} label="Serviço" value={ag.servico?.nome ?? '—'} />
            <DadoAtendimento icone={Banknote} label="Valor do serviço" value={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(ag.valor)}</SecretText>} />
            {comissao && (
              <DadoAtendimento icone={Percent} label="Minha comissão" value={
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.greenTexto }}>{formatarMoeda(comissao.valor)}</SecretText>
                  <Selo texto={comissao.paga ? 'Paga' : 'Aguardando repasse'} tom={comissao.paga ? 'verde' : 'ambar'} />
                </View>
              } />
            )}
            {/* Quando foi agendado e quando a comanda fechou (Brasília) */}
            {ag.created_at && (
              <DadoAtendimento icone={Clock} label="Registro"
                value={[rotuloAgendadoEm(ag.created_at), rotuloComandaFechadaEm(fechadaAt)].filter(Boolean).join('\n')} />
            )}
          </Painel>
        </MotiView>

        {/* ── Observações: o recado deste horário e o que está anotado por procedimento (115) ── */}
        {!!(ag.cliente?.id ?? ag.cliente_id) && (
          <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <ObservacoesDoHorario cliente={{ id: ag.cliente?.id ?? ag.cliente_id, nome: ag.cliente?.nome ?? 'Cliente' }} recado={ag.observacao}
              servicoIds={estaCancelado || estaFaltou ? [] : servicosDoHorario(ag)} />
          </View>
        )}

        {/* ── Editar: só quem pode mexer; atendimento concluído com comanda é editado pela comanda ── */}
        {podeEditar && (
          <Toque
            onPress={() => router.push(`/(profissional)/novo-agendamento?id=${id}` as any)}
            accessibilityRole="button"
            style={{
              marginHorizontal: 16, marginBottom: 14, minHeight: 48, borderRadius: 13, flexDirection: 'row', gap: 8,
              backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Pencil size={16} color={C.primaryTexto} strokeWidth={2} />
            <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.primaryTexto }}>
              Editar atendimento
            </Text>
          </Toque>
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
        {estaCancelado && <AvisoSituacao icone={X} tom="rosa" titulo="Agendamento cancelado" texto="Não gera comissão" />}
        {estaFaltou && <AvisoSituacao icone={AlertTriangle} tom="ambar" titulo="Cliente não compareceu" texto="Não gera comissão" />}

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
