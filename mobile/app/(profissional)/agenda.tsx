/**
 * @file (profissional)/agenda.tsx
 * A agenda dela: os números do dia, a semana ou o mês e a grade por hora, com os mesmos cartões da
 * agenda da gestão. Aqui o papel é sempre profissional: só o próprio pedido de bloqueio pendente muda.
 */
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ban } from 'lucide-react-native';

import { BarraBusca } from '@/components/BarraBusca';
import { BloqueioModal } from '@/components/BloqueioModal';
import { BotaoCriar, CabecalhoTela, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { ConfirmarRemoverBloqueio } from '@/components/ConfirmarRemoverBloqueio';
import { Erro, F, Numeros } from '@/components/Pecas';
import { Toque } from '@/components/Toque';
import { AlternarVisao, type VisaoAgenda } from '@/components/agenda/AlternarVisao';
import { CartaoAgendamento, CartaoBloqueio, corDaSituacao, HorarioLivre, LinhaDaHora, nomesServicos } from '@/components/agenda/CartoesDaGrade';
import { ClientesAgendadasFaixa } from '@/components/agenda/ClientesAgendadasFaixa';
import { ContinuacaoAtendimento } from '@/components/agenda/ContinuacaoAtendimento';
import { FaixaSemana } from '@/components/agenda/FaixaSemana';
import { HoraAtual, useHoraDaAgenda } from '@/components/agenda/HoraAtual';
import { VisaoMes } from '@/components/agenda/VisaoMes';
import { useMarcasDoDia } from '@/components/observacoes/LeituraObservacao';
import { useEditarBloqueio, useRemoverBloqueio, type AgendamentoCompleto, type BloqueioAgenda } from '@/hooks/useAgenda';
import {
  useAgendaProfissional, useBloqueiosProfissionalDia, useContinuacoesVesperaProfissional, useCriarBloqueioProfissional,
  useDiasProfissional, useKpisDiaProfissional,
} from '@/hooks/useProfissional';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';
import { janelaDoDia } from '@shared/agenda';
import {
  agruparPorHora, bloqueiosPorHora, continuacoesPorHora, dataDoDia, horasDaJanela, intervalosDaVespera, itensDaJanela, juntarContagens, mesesDaSemana,
} from '@shared/agenda-grade';
import { podeEditarBloqueio } from '@shared/bloqueios';
import { filtrarPorBusca } from '@shared/busca';
import { formatarDuracao } from '@shared/dominio';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT } from '@shared/periodos';

function AgendaProfissional() {
  const { C } = useTema();
  const { user, empresaAtiva } = useAuthStore();

  // Dia exibido ("AAAA-MM-DD", Brasília) e visão (Dia / Mês, na mesma tela).
  const hoje = hojeBRT();
  const [dia, setDia] = useState(hoje);
  const agora = useHoraDaAgenda(dia);
  const [visao, setVisao] = useState<VisaoAgenda>('dia');
  const [mesVisto, setMesVisto] = useState(hoje.slice(0, 7));
  const dataDia = dataDoDia(dia);

  const {
    data: agendamentos = [], isLoading, isError: erroAgendamentos, refetch,
  } = useAgendaProfissional(dataDia);
  // Véspera que passa da meia-noite: só continuação na grade (fora de KPIs e contagens); erro não derruba a agenda.
  const { data: vespera = [] } = useContinuacoesVesperaProfissional(dataDia);
  const { data: kpis, isError: erroKpis, error: errKpis, refetch: refetchKpis } = useKpisDiaProfissional(dataDia);
  // Contagem por mês: na visão Mês, o mês visto; na faixa da semana, os meses que a semana toca
  // (dois na virada do mês, senão os pontinhos dos dias do mês vizinho sumiriam).
  const mesesSemana = mesesDaSemana(dia);
  const ultimoMesSemana = mesesSemana[mesesSemana.length - 1];
  const {
    data: contagemMes, isLoading: carregandoMes, isError: erroMes, refetch: refetchMes,
  } = useDiasProfissional(visao === 'mes' ? mesVisto : mesesSemana[0]);
  const { data: contagemMes2, refetch: refetchMes2 } = useDiasProfissional(visao === 'mes' ? mesVisto : ultimoMesSemana);
  const contagemSemana = juntarContagens(mesesSemana.length > 1 ? [contagemMes, contagemMes2] : [contagemMes]);
  const {
    data: bloqueios = [], isError: erroBloqueios, refetch: refetchBloqueios,
  } = useBloqueiosProfissionalDia(dia);
  // Carga do dia com erro: aviso na tela, sem horário vazio nem zeros.
  const erroDia = erroAgendamentos || erroBloqueios;
  const criarBloqueio = useCriarBloqueioProfissional();
  const remover = useRemoverBloqueio();
  const editarBloqueio = useEditarBloqueio();
  const [bloqueioEditar, setBloqueioEditar] = useState<BloqueioAgenda | null>(null);
  const [modalBloqueio, setModalBloqueio] = useState(false);
  const [bloqueioParaRemover, setBloqueioParaRemover] = useState<typeof bloqueios[number] | null>(null);
  // Faixa de clientes agendadas recarrega quando a lista do dia muda; busca igual à do web.
  const [versaoRefresh, setVersaoRefresh] = useState(0);
  const marcaDe = useMarcasDoDia(agendamentos);
  const versaoAgenda = `${agendamentos.map((a) => `${a.id}:${a.status}`).join(',')}|${versaoRefresh}`;
  const [busca, setBusca] = useState('');
  const buscando = busca.trim().length > 0;
  const agsBusca = filtrarPorBusca(agendamentos, busca, (a) => [a.cliente?.nome, nomesServicos(a)]);

  const onRefresh = useCallback(() => {
    refetch(); refetchMes(); refetchMes2(); refetchBloqueios(); refetchKpis(); setVersaoRefresh((v) => v + 1);
  }, [refetch, refetchMes, refetchMes2, refetchBloqueios, refetchKpis]);

  // Janela do dia: 7–21, esticada para cobrir atendimentos e bloqueios (nada fica cortado).
  // O hook já traz só os bloqueios dela e os gerais.
  const horas = horasDaJanela(janelaDoDia(itensDaJanela(dia, agendamentos, [...bloqueios, ...intervalosDaVespera(vespera)])));
  const agPorHora: Record<number, AgendamentoCompleto[]> = agruparPorHora(agendamentos);
  // Atendimentos que começaram antes e ainda estão em andamento em cada hora.
  const contPorHora = continuacoesPorHora([...agendamentos, ...vespera], dia, horas);
  // Um bloqueio ocupa todas as horas que cruza no dia (em Brasília).
  const bloqPorHora = bloqueiosPorHora(bloqueios, dia, horas);

  const abrir = (ag: AgendamentoCompleto) => router.push(`/(profissional)/agendamento/${ag.id}` as never);
  const cartao = (ag: AgendamentoCompleto, i: number) => <CartaoAgendamento key={ag.id} ag={ag} index={i} marca={marcaDe(ag)} onPress={() => abrir(ag)} />;
  const minutos = agendamentos.reduce((s, a) => s + (a.servico?.duracao_minutos ?? 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
        ref={agora.rolagem}
        stickyHeaderIndices={agora.fixo ? [0] : []}
      >
        {/* ── Header sticky ── */}
        <View onLayout={agora.cabecalho} style={{ backgroundColor: C.bg }}>
          <FaixaTopo>
            <CabecalhoTela rotulo={empresaAtiva?.nome ?? 'Atendimento'} titulo="Minha agenda"
              apoio={isLoading || erroDia ? ' ' : `${agendamentos.length || 'Nenhum'} ${agendamentos.length > 1 ? 'horários marcados' : 'horário marcado'} ${dia === hoje ? 'hoje' : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`}`}>
              {/* Levemente vermelho (pedido do dono, 2026-12). */}
              <Toque onPress={() => setModalBloqueio(true)} accessibilityRole="button"
                style={{ minHeight: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.roseSoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ban size={16} color={C.rose} strokeWidth={2} />
                <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.rose }}>Bloquear horário</Text>
              </Toque>
              <Espacador />
              <BotaoCriar rotulo="Agendar" onPress={() => router.push(`/(profissional)/novo-agendamento?data=${dia}` as never)} />
            </CabecalhoTela>
          </FaixaTopo>

          {/* Dia / Mês + semana ou mês */}
          <AlternarVisao
            visao={visao}
            onMudar={(v) => { if (v === 'mes') setMesVisto(dia.slice(0, 7)); setVisao(v); }}
          />
          {visao === 'mes' ? (
            <VisaoMes
              mes={mesVisto}
              diaSelecionado={dia}
              hoje={hoje}
              contagem={contagemMes}
              carregando={carregandoMes}
              erro={erroMes}
              onMudarMes={setMesVisto}
              onAbrirDia={(d) => { setDia(d); setVisao('dia'); }}
            />
          ) : (
            <FaixaSemana dia={dia} hoje={hoje} contagem={contagemSemana} onSelecionar={setDia} />
          )}
          {/* Clientes agendadas (só as dela) */}
          <ClientesAgendadasFaixa empresaId={empresaAtiva?.id} dia={dia} profissionalId={user?.id ?? null} versao={versaoAgenda} />
        </View>

        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {/* Números do dia: a comissão real vem da tabela comissoes, nunca de valor × percentual. */}
          <Numeros itens={[
            { rotulo: 'Comissão do dia', valor: erroKpis || !kpis ? '—' : formatarMoeda(kpis.comissaoDia), sigiloso: true },
            { rotulo: 'A receber', valor: erroKpis || !kpis ? '—' : formatarMoeda(kpis.totalPendente), sigiloso: true, tom: kpis && kpis.totalPendente > 0 ? 'ambar' : undefined },
            { rotulo: 'Atendimentos', valor: erroKpis || !kpis ? '—' : String(kpis.total) },
            { rotulo: 'Tempo total', valor: erroDia ? '—' : minutos > 0 ? formatarDuracao(minutos) : '0 min' },
          ]} />
          {erroKpis && <Erro texto={`Não foi possível carregar os números do dia. ${errKpis?.message ?? ''}`.trim()} aoTentar={() => refetchKpis()} />}

          {visao === 'dia' && !erroDia && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 }}>
              <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar cliente ou serviço" style={{ flex: 1 }} />
              {!buscando && horas.includes(agora.hora) && <HoraAtual agora={agora} />}
            </View>
          )}
          {visao === 'dia' && erroDia && <Erro texto="Não foi possível carregar a agenda do dia." aoTentar={onRefresh} />}
        </View>

        {/* ── Timeline (visão Dia) — buscando, mostra só os atendimentos encontrados ── */}
        {visao === 'dia' && (erroDia ? null : buscando ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
            {agsBusca.length === 0 ? (
              <Text style={{ textAlign: 'center', marginTop: 16, fontFamily: F.medio, fontSize: 14, color: C.text3 }}>
                Nada encontrado para “{busca.trim()}” neste dia.
              </Text>
            ) : agsBusca.map(cartao)}
          </View>
        ) : (
          <View onLayout={agora.grade} style={{ paddingHorizontal: 16, paddingTop: 18 }}>
            {horas.map((hora) => {
              const ags = agPorHora[hora] ?? [];
              const conts = contPorHora[hora] ?? [];
              const bloqs = bloqPorHora[hora] ?? [];
              return (
                <View key={hora} onLayout={e => agora.linha(hora, e)} style={{ flexDirection: 'row', gap: 12, minHeight: 64 }}>
                  <LinhaDaHora hora={hora} atual={agora.hora === hora}>
                    {ags.map(cartao)}
                    {/* Horário vazio só sem bloqueio dela nem geral (aprovado ou pendente). */}
                    {!ags.length && !bloqs.length && !conts.length && (
                      <HorarioLivre hora={hora} onPress={() => router.push(`/(profissional)/novo-agendamento?data=${dia}&hora=${String(hora).padStart(2, '0')}:00&profissional=${user?.id ?? ''}` as never)} />
                    )}
                    {conts.map((ag) => (
                      <ContinuacaoAtendimento key={`cont-${ag.id}`} nome={ag.cliente?.nome} fim={ag.data_hora_fim} cor={corDaSituacao(C, ag.status)} onPress={() => abrir(ag)} />
                    ))}
                    {bloqs.map((b) => (
                      <CartaoBloqueio key={b.id} b={b} removendo={remover.isPending}
                        podeEditar={podeEditarBloqueio(b, false, user?.id ?? '')}
                        podeRemover={b.situacao === 'pendente' && b.criado_por === user?.id}
                        aoEditar={() => setBloqueioEditar(b)} aoRemover={() => setBloqueioParaRemover(b)} />
                    ))}
                  </LinhaDaHora>
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <BloqueioModal
        key={dia}
        visible={modalBloqueio}
        podeAprovarBloqueios={false}
        meuUserId={user?.id ?? ''}
        meuNome={user?.nome ?? 'Você'}
        membros={[]}
        dataInicial={dataDia}
        onClose={() => setModalBloqueio(false)}
        onSubmit={async (input) => {
          const r = await criarBloqueio.mutateAsync(input);
          return { situacao: r.situacao };
        }}
      />

      {bloqueioEditar && (
        <BloqueioModal
          key={bloqueioEditar.id}
          visible
          podeAprovarBloqueios={false}
          meuUserId={user?.id ?? ''}
          meuNome={user?.nome ?? 'Você'}
          membros={[]}
          dataInicial={dataDoDia(dia)}
          bloqueio={bloqueioEditar}
          onClose={() => setBloqueioEditar(null)}
          onEditar={(id, dados) => editarBloqueio.mutateAsync({ id, dados })}
        />
      )}
      <ConfirmarRemoverBloqueio
        visible={!!bloqueioParaRemover}
        bloqueio={bloqueioParaRemover}
        profNome={user?.nome ?? null}
        removendo={remover.isPending}
        onCancelar={() => setBloqueioParaRemover(null)}
        onConfirmar={() => {
          if (!bloqueioParaRemover) return;
          remover.mutate(bloqueioParaRemover.id, {
            onSuccess: () => setBloqueioParaRemover(null),
            onError: (e: any) => {
              setBloqueioParaRemover(null);
              Alert.alert('Erro', e?.message ?? 'Não foi possível remover o bloqueio.');
            },
          });
        }}
      />
    </View>
  );
}

export default comTemaDoUsuario(AgendaProfissional);
