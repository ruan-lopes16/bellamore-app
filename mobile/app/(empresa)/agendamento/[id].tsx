import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MotiView } from 'moti';
import { Toque } from '@/components/Toque';
import { entrada } from '@/lib/movimento';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { Banknote, Check, Clock, Pencil, Phone, Receipt, Scissors, Trash2, User, X, type LucideIcon } from 'lucide-react-native';
import { IconeWhats } from '@/components/IconeWhats';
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
import { AvisoSituacao, DadoAtendimento, TopoAtendimento, type AcaoRapida } from '@/components/atendimento/TopoAtendimento';
import { CabecalhoTela, COR_FAIXA, FaixaTopo } from '@/components/CabecalhoTela';
import { F, Painel, TituloPainel } from '@/components/Pecas';
import { infoMetodo } from '@/components/financeiro/FormasPagamento';
import { SecretText } from '@/components/Secret';
import { AvaliacaoAtendimento } from '@/components/atendimento/AvaliacaoAtendimento';

import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { SkDetalhe } from '@/components/Esqueleto';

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
  return (
    <Painel style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <TituloPainel titulo={titulo} />
      {children}
    </Painel>
  );
}

/** Linha rotulo/valor do bloco de fechamento. */
function LinhaValor({ rotulo, valor, destaque = false, last = false }: {
  rotulo: string; valor: string; destaque?: boolean; last?: boolean;
}) {
  const { C } = useTema();
  return (
    <View style={{
      paddingVertical: 11, paddingHorizontal: 16,
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
      borderBottomWidth: last ? 0 : 1, borderBottomColor: C.linha,
    }}>
      <Text style={{
        fontFamily: destaque ? 'Schibsted_700Bold' : 'Schibsted_400Regular',
        fontSize: 14, color: destaque ? C.text : C.text2,
      }}>
        {rotulo}
      </Text>
      <Text style={{
        fontFamily: destaque ? 'Schibsted_700Bold' : 'Schibsted_500Medium',
        fontSize: 14, color: destaque ? C.text : C.text2,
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
        fontFamily: 'Schibsted_400Regular', fontSize: 13,
        color: C.text3, paddingHorizontal: 16, marginBottom: 14,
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
            borderBottomColor: C.linha,
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{
                fontFamily: item.esteAtendimento
                  ? 'Schibsted_700Bold'
                  : 'Schibsted_500Medium',
                fontSize: 14, color: C.text,
              }}>
                {item.quantidade > 1 ? `${item.quantidade}× ` : ''}{item.descricao}
              </Text>
              {!!item.profissional && (
                <Text style={{ fontFamily: 'Schibsted_400Regular', fontSize: 12.5, color: C.text3, marginTop: 2 }}>
                  com {item.profissional.split(' ')[0]}
                </Text>
              )}
            </View>
            <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 14, color: C.text2 }}>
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
            fontFamily: 'Schibsted_400Regular', fontSize: 13,
            color: C.text4, paddingVertical: 10, paddingHorizontal: 16,
          }}>
            Nenhum pagamento registrado.
          </Text>
        ) : detalhe.pagamentos.map((p, i) => (
          <View key={p.id} style={{
            paddingVertical: 10, paddingHorizontal: 16,
            flexDirection: 'row', alignItems: 'flex-start', gap: 12,
            borderBottomWidth: i === detalhe.pagamentos.length - 1 ? 0 : 1,
            borderBottomColor: C.linha,
          }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'Schibsted_500Medium', fontSize: 14, color: C.text }}>
                {infoMetodo(p.metodo).label}
                {p.bandeira ? `, ${p.bandeira}` : ''}
                {p.parcelas > 1 ? ` em ${p.parcelas}×` : ''}
              </Text>
              {p.taxaPerc != null && (
                <Text style={{ fontFamily: 'Schibsted_400Regular', fontSize: 12.5, color: C.text3, marginTop: 2 }}>
                  Taxa de {String(p.taxaPerc).replace('.', ',')}%, ficam {formatarMoeda(p.valorLiquido ?? 0)}
                </Text>
              )}
            </View>
            <Text style={{ fontFamily: 'Schibsted_600SemiBold', fontSize: 14, color: C.text2 }}>
              {formatarMoeda(p.valor)}
            </Text>
          </View>
        ))}
      </SecaoDetalhe>

      {detalhe.outrosAtendimentos.length > 0 && (
        <View style={{ paddingHorizontal: 16, marginBottom: 14 }}>
          <Text style={{ fontFamily: 'Schibsted_400Regular', fontSize: 12.5, color: C.text3 }}>
            Esta comanda fechou {detalhe.outrosAtendimentos.length + 1} atendimentos do mesmo
            dia — os valores acima são do total da visita:
          </Text>
          {detalhe.outrosAtendimentos.map((o) => (
            <Text key={o.id} style={{
              fontFamily: 'Schibsted_400Regular', fontSize: 12.5,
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
  const { C } = useTema();
  const { id, tipo } = useLocalSearchParams<{ id: string; tipo?: string }>();
  const modoComanda = tipo === 'comanda';
  const qc      = useQueryClient();
  const { empresaAtiva, user } = useAuthStore();
  const { pode } = usePermissoes();

  const [atualizando, setAtualizando] = useState(false);

  const { data: ag, isLoading } = useAgendamentoDetalhe(id, modoComanda);
  const comandaId = modoComanda ? id : ((ag as any)?.comanda_id ?? null);
  const { data: detalhe } = useComandaDetalhe(comandaId, modoComanda ? null : id);


  if ((!modoComanda && (isLoading || !ag))) {
    return (
      <SkDetalhe />
    );
  }

  // Servico lancado direto na comanda: nao existe agendamento, entao a tela
  // mostra so o cabecalho e as secoes da comanda.
  if (modoComanda) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <FaixaTopo semBusca marginBottom={14}>
            <CabecalhoTela titulo="Atendimento avulso" apoio="Lançado direto na comanda, sem horário marcado" voltar={() => router.back()} semOlho />
          </FaixaTopo>
          <SecoesComanda detalhe={detalhe} />
        </ScrollView>
      </View>
    );
  }

  const inicio    = new Date(ag.data_hora_inicio);
  const fim       = new Date(ag.data_hora_fim);
  const duracao   = differenceInMinutes(fim, inicio);

  // Ligar / WhatsApp pela regra de shared (não duplica o DDI 55); null sem telefone.
  const contatos = contatosCliente(ag.cliente?.telefone);
  const clienteIdPerfil = ag.cliente_id ?? ag.cliente?.id ?? null;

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
  /** Abrir a comanda direto daqui: o próximo passo de quem está atendendo. */
  const podeCobrar = podeAlterar && pode('comanda.fechar') && !ag.comanda_id && !estaCancelado && ag.status !== 'faltou';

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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>

        <TopoAtendimento
          nome={ag.cliente?.nome ?? 'Cliente'} telefone={ag.cliente?.telefone} status={ag.status}
          dia={format(inicio, "EEEE',' d 'de' MMMM 'de' yyyy", { locale: ptBR }).replace(/^\w/, c => c.toUpperCase())}
          horario={`${format(inicio, 'HH:mm')} às ${format(fim, 'HH:mm')}`}
          duracao={`${duracao} min`}
          // Mesma regra do web (contatosCliente): somem sem telefone; "Perfil" some sem cliente.
          acoes={([
            contatos ? { icone: Phone, label: 'Ligar', onPress: () => Linking.openURL(contatos.ligar) } : null,
            contatos ? { icone: IconeWhats as unknown as LucideIcon, label: 'WhatsApp', onPress: () => Linking.openURL(contatos.whatsapp) } : null,
            clienteIdPerfil ? { icone: User, label: 'Perfil', onPress: () => router.push(`/(empresa)/cliente/${clienteIdPerfil}` as any) } : null,
          ] as (AcaoRapida | null)[]).filter((a): a is AcaoRapida => !!a)}>
          {podeCobrar && (
            <Toque onPress={() => router.push(`/(empresa)/nova-comanda?atendimento=${id}` as any)} accessibilityRole="button"
              style={{ minHeight: 48, marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, backgroundColor: C.heroiBotao }}>
              <Receipt size={18} color={COR_FAIXA} strokeWidth={2} />
              <Text style={{ fontFamily: F.forte, fontSize: 15, color: COR_FAIXA }}>Abrir comanda</Text>
            </Toque>
          )}
        </TopoAtendimento>

        {/* ── Detalhes ── */}
        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}>
          <Painel style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <DadoAtendimento primeiro icone={Scissors} label="Serviço" value={descreverServicos(ag) ?? '—'} />
            <DadoAtendimento icone={User} label="Profissional" value={ag.profissional?.nome ?? '—'} />
            <DadoAtendimento icone={Banknote} label="Valor" value={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(ag.valor)}</SecretText>} />
            {/* Quando foi agendado e quando a comanda fechou (Brasília) */}
            {ag.created_at && (
              <DadoAtendimento icone={Clock} label="Registro"
                value={[rotuloAgendadoEm(ag.created_at), rotuloComandaFechadaEm(detalhe?.fechadaAt)].filter(Boolean).join('\n')} />
            )}
          </Painel>
        </MotiView>

        {/* ── Observações: o recado deste horário e o que está anotado por procedimento (115) ── */}
        {!!(ag.cliente?.id ?? ag.cliente_id) && (
          <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <ObservacoesDoHorario cliente={{ id: ag.cliente?.id ?? ag.cliente_id, nome: ag.cliente?.nome ?? 'Cliente' }} recado={ag.observacao}
              servicoIds={estaCancelado || ag.status === 'faltou' ? [] : servicosDoHorario(ag)} />
          </View>
        )}

        {/* ── Comanda: o que foi feito, fechamento e pagamento ── */}
        <SecoesComanda detalhe={detalhe} />

        {/* ── Editar: só quem pode mexer; atendimento concluído com comanda é editado pela comanda ── */}
        {podeEditar && (
          <Toque
            onPress={() => router.push(`/(empresa)/novo-agendamento?id=${id}` as any)}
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

        {/* ── Status final ── */}
        {estaConcluido && <AvisoSituacao icone={Check} tom="verde" titulo="Atendimento concluído" texto={<>Valor: <SecretText>{formatarMoeda(ag.valor)}</SecretText></>} />}
        {estaCancelado && <AvisoSituacao icone={X} tom="rosa" titulo="Agendamento cancelado" texto="Não gera comissão" />}

        {/* ── Avaliação: só concluído e só para quem pode mexer no atendimento ── */}
        {podeAlterar && ag.status === 'concluido' && !!(ag.cliente_id ?? ag.cliente?.id) && !!empresaAtiva?.id && (
          <AvaliacaoAtendimento
            empresaId={empresaAtiva.id}
            agendamentoId={id}
            clienteId={(ag.cliente_id ?? ag.cliente?.id) as string}
          />
        )}

        {podeExcluir && (
          <View style={{ marginHorizontal: 16, marginBottom: 28 }}>
            <Toque
              onPress={confirmarExclusao}
              disabled={atualizando}
              accessibilityRole="button"
              style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: atualizando ? 0.5 : 1 }}
            >
              <Trash2 size={15} color={C.redTexto} strokeWidth={2} />
              <Text style={{ fontFamily: 'Schibsted_700Bold', fontSize: 14, color: C.redTexto }}>
                Excluir agendamento
              </Text>
            </Toque>
          </View>
        )}

      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(AgendamentoDetalhe);
