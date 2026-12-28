import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Toque } from '@/components/Toque';
import { Ban } from 'lucide-react-native';
import {
  useAgendamentoDia, useContinuacoesVespera, useProfissionais, useDiasComAgendamento,
  CATEGORIA_CONFIG,
  useBloqueiosDia, useBloqueiosPendentes, useCriarBloqueio,
  useAprovarBloqueio, useRecusarBloqueio, useRemoverBloqueio, useEditarBloqueio,
  type AgendamentoCompleto, type BloqueioAgenda,
} from '@/hooks/useAgenda';
import { useAuthStore } from '@/stores/authStore';
import { usePreferenciaAgenda } from '@/hooks/usePreferenciaAgenda';
import { usePermissoes } from '@/lib/permissions';
import { agendarLembretesLocais } from '@/lib/notifications';
import { podeEditarBloqueio } from '@shared/bloqueios';
import { janelaDoDia } from '@shared/agenda';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { hojeBRT } from '@shared/periodos';
import { filtrarPorBusca } from '@shared/busca';
import { BarraBusca } from '@/components/BarraBusca';
import { F, Filtros, SITUACAO } from '@/components/Pecas';
import { CartaoAgendamento, CartaoBloqueio, corDaSituacao, HorarioLivre, LinhaDaHora, nomesServicos } from '@/components/agenda/CartoesDaGrade';
import { HoraAtual, useHoraDaAgenda } from '@/components/agenda/HoraAtual';
import { ClientesAgendadasFaixa } from '@/components/agenda/ClientesAgendadasFaixa';
import { FaixaSemana } from '@/components/agenda/FaixaSemana';
import { VisaoMes } from '@/components/agenda/VisaoMes';
import { AlternarVisao, type VisaoAgenda } from '@/components/agenda/AlternarVisao';
import { TimelineColunas } from '@/components/agenda/TimelineColunas';
import { ContinuacaoAtendimento } from '@/components/agenda/ContinuacaoAtendimento';
import {
  TODAS, filtroInicialAgenda, type FiltroProfissional, agruparPorHora, bloqueiosDaProfissional, bloqueiosPorHora, colunasComExtras,
  dataDoDia, horasDaJanela, itensDaJanela, juntarContagens, mesesDaSemana, continuacoesPorHora, intervalosDaVespera,
} from '@shared/agenda-grade';
import { BloqueioModal } from '@/components/BloqueioModal';
import { PendentesBloqueioSheet } from '@/components/PendentesBloqueioSheet';
import { BotaoExportar } from '@/components/BotaoExportar';
import { definicaoAgenda } from '@shared/exportacao/agenda';
import { ConfirmarRemoverBloqueio } from '@/components/ConfirmarRemoverBloqueio';
import { useMarcasDoDia } from '@/components/observacoes/LeituraObservacao';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';
import { Sk, SkTela, SkGradeDia } from '@/components/Esqueleto';

// ── Tela principal ───────────────────────────────────────────

function Agenda() {
  const { C } = useTema();
  const { empresaAtiva, user } = useAuthStore();
  const { pode, permissoesCarregadas } = usePermissoes();
  const preferencia = usePreferenciaAgenda();
  const podeAprovarBloqueios = pode('agenda.aprovar_bloqueios');
  // Sem `agenda.ver_equipe` só a própria agenda (igual ao web): sem chips de equipe.
  const podeVerEquipe = pode('agenda.ver_equipe');

  // Dia exibido ("AAAA-MM-DD", Brasília) e visão (Dia / Mês, na mesma tela).
  const hoje = hojeBRT();
  const [dia, setDia] = useState(hoje);
  const agora = useHoraDaAgenda(dia);
  const [visao, setVisao] = useState<VisaoAgenda>('dia');
  // Vindo de Relatórios, abre no dia tocado no gráfico; vindo da Equipe, na agenda da pessoa.
  const { dia: diaPedido, profissional: profissionalPedida } = useLocalSearchParams<{ dia?: string; profissional?: string }>();
  useEffect(() => {
    if (!diaPedido && !profissionalPedida) return;
    if (diaPedido) setDia(diaPedido);
    if (profissionalPedida) setFiltroManual(profissionalPedida);
    setVisao('dia');
    router.setParams({ dia: '', profissional: '' });
  }, [diaPedido, profissionalPedida]);
  const [mesVisto, setMesVisto] = useState(hoje.slice(0, 7));
  // Escolha manual na tela (null = ainda não mexeu). Não altera a preferência salva.
  const [filtroManual, setFiltroManual] = useState<string | null>(null);
  // Só aplica o valor inicial depois de carregar permissões e preferência: antes disso o filtro
  // fica '' (nenhuma consulta dispara) e a tela mostra "Carregando", sem trocar de agenda depois.
  // Erro ao ler a preferência = própria agenda. "Todas" exige `agenda.ver_equipe` mesmo com a
  // preferência gravada (a gestora pode mudar a de outras pessoas pelo banco).
  const aguardandoFiltro = !permissoesCarregadas || preferencia.isPending;
  const filtroProfissional = filtroManual
    ?? filtroInicialAgenda(preferencia.data ?? 'propria', podeVerEquipe, user?.id ?? '');
  const setFiltroProfissional = setFiltroManual;
  // Sem `agenda.ver_equipe` só a própria agenda (igual ao web): nunca "Todas" nem outra pessoa.
  const filtro: FiltroProfissional = aguardandoFiltro ? '' : podeVerEquipe ? (filtroProfissional || user?.id || '') : (user?.id ?? '');
  const [modalBloqueio, setModalBloqueio] = useState(false);
  const [sheetPendentes, setSheetPendentes] = useState(false);
  const remover = useRemoverBloqueio();
  const editarBloqueio = useEditarBloqueio();
  const [bloqueioEditar, setBloqueioEditar] = useState<BloqueioAgenda | null>(null);
  const [bloqueioParaRemover, setBloqueioParaRemover] = useState<BloqueioAgenda | null>(null);

  const {
    data: agendamentos = [], isLoading, isError: erroAgendamentos, refetch,
  } = useAgendamentoDia(dia, filtro);
  // Atendimentos da véspera que passam da meia-noite: só continuação na grade (fora de resumo e
  // contagens). Erro nessa carga extra não derruba a agenda: a grade só fica sem as continuações.
  const { data: vespera = [] } = useContinuacoesVespera(dia, filtro);
  const {
    data: profissionais = [], isError: erroProfissionais, refetch: refetchProfissionais,
  } = useProfissionais();
  // Contagem por mês: na visão Mês, o mês visto; na faixa da semana, os meses que a semana toca
  // (dois na virada do mês, senão os pontinhos dos dias do mês vizinho sumiriam).
  const mesesSemana = mesesDaSemana(dia);
  const ultimoMesSemana = mesesSemana[mesesSemana.length - 1];
  const {
    data: contagemMes, isLoading: carregandoMes, isError: erroMes, refetch: refetchMes,
  } = useDiasComAgendamento(visao === 'mes' ? mesVisto : mesesSemana[0], filtro);
  const { data: contagemMes2, refetch: refetchMes2 } = useDiasComAgendamento(
    visao === 'mes' ? mesVisto : ultimoMesSemana, filtro,
  );
  const contagemSemana = juntarContagens(mesesSemana.length > 1 ? [contagemMes, contagemMes2] : [contagemMes]);
  const {
    data: bloqueios = [], isError: erroBloqueios, refetch: refetchBloqueios,
  } = useBloqueiosDia(dia, filtro);
  // Carga do dia com erro: aviso na tela, sem horário vazio nem zeros (em "Todas" as colunas
  // dependem também da lista de profissionais).
  const erroDia = erroAgendamentos || erroBloqueios || (filtro === TODAS && erroProfissionais);
  const { data: pendentes = [], isError: pendentesErro } = useBloqueiosPendentes();
  const criarBloqueio = useCriarBloqueio();
  const aprovar = useAprovarBloqueio();
  const recusar = useRecusarBloqueio();
  // Mesmos 4 números do web (sem cancelados; receita prevista sem faltas e sessões de pacote).
  // Recarrega a faixa de clientes agendadas quando a lista do dia muda (status, novo, exclusão).
  const [versaoRefresh, setVersaoRefresh] = useState(0);
  const marcaDe = useMarcasDoDia(agendamentos);
  const versaoAgenda = `${agendamentos.map((a) => `${a.id}:${a.status}`).join(',')}|${versaoRefresh}`;
  // Busca do dia: cliente, serviço ou profissional (mesma regra do web).
  const [busca, setBusca] = useState('');
  const buscando = busca.trim().length > 0;
  const agsBusca = filtrarPorBusca(agendamentos, busca, (a) => [a.cliente?.nome, nomesServicos(a), a.profissional?.nome]);

  // Categorias personalizadas presentes no dia (para a legenda, além das 8 fixas)
  const customsNoDia = Array.from(
    new Map(
      agendamentos
        .filter((a) => a.categoriaResolvida?.iconeCustom)
        .map((a) => [a.categoriaResolvida!.label, a.categoriaResolvida!]),
    ).values(),
  );


  const onRefresh = useCallback(() => {
    refetch(); refetchMes(); refetchMes2(); refetchBloqueios(); refetchProfissionais(); setVersaoRefresh((v) => v + 1);
  }, [refetch, refetchMes, refetchMes2, refetchBloqueios, refetchProfissionais]);

  // Reprograma os lembretes locais (30 min antes) sempre que a lista muda.
  useEffect(() => {
    const futuros = agendamentos
      .filter((a) => new Date(a.data_hora_inicio) > new Date() && (a.status === 'agendado' || a.status === 'confirmado'))
      .map((a) => ({
        id: a.id,
        dataHoraInicio: a.data_hora_inicio,
        clienteNome: a.cliente?.nome ?? null,
        servicoNome: nomesServicos(a),
      }));
    agendarLembretesLocais(futuros, user?.notif_lembrete_atendimento ?? true).catch(() => {});
  }, [agendamentos, user?.notif_lembrete_atendimento]);

  if (aguardandoFiltro) {
    return (
      <SkTela titulo="Agenda" linha2={<><Sk w="62%" h={40} r={10} /><Sk w={110} h={40} r={10} style={{ marginLeft: 'auto' }} /></>}>
        <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 16, marginBottom: 12 }}>
          {[1, 2, 3, 4, 5, 6, 7].map(i => <View key={i} style={{ flex: 1 }}><Sk h={52} r={8} /></View>)}
        </View>
        <SkGradeDia />
      </SkTela>
    );
  }

  // Bloqueios que valem para a profissional escolhida (os dela e os gerais; em "Todas", todos).
  const bloqueiosVisiveis = bloqueiosDaProfissional(bloqueios, filtro);
  // Janela do dia: 7–21, esticada para cobrir atendimentos e bloqueios (nada fica cortado).
  const horas = horasDaJanela(janelaDoDia(itensDaJanela(dia, agendamentos, [...bloqueiosVisiveis, ...intervalosDaVespera(vespera)])));
  const agPorHora = agruparPorHora(agendamentos);
  // Atendimentos que começaram antes e ainda estão em andamento em cada hora (visão em lista).
  const contPorHora = continuacoesPorHora([...agendamentos, ...vespera], dia, horas);
  // Um bloqueio ocupa todas as horas que cruza no dia (em Brasília); o horário vazio só some
  // com bloqueio da profissional escolhida ou geral.
  const bloqPorHora = bloqueiosPorHora(bloqueiosVisiveis, dia, horas);

  // "Todas": uma coluna por profissional ativa. Quem tem atendimento no dia e não está na lista
  // (ex.: desativada) ganha coluna também, para nenhum atendimento sumir da grade.
  const colunas = filtro === TODAS
    ? colunasComExtras(
        agendamentos,
        profissionais.map((p) => ({ id: p.id, nome: p.nome })),
        TODAS,
        (a) => (a.profissional_id ? { id: a.profissional_id, nome: a.profissional?.nome } : null),
      )
    : [];
  // Cada coluna considera os bloqueios daquela profissional mais os gerais.
  const bloqPorColuna = new Map(
    colunas.map((c) => [c.profissional.id, bloqueiosPorHora(bloqueiosDaProfissional(bloqueios, c.profissional.id), dia, horas)]),
  );

  const renderBloqueio = (b: BloqueioAgenda) => (
    <CartaoBloqueio key={b.id} b={b} removendo={remover.isPending}
      podeEditar={podeEditarBloqueio(b, podeAprovarBloqueios, user?.id ?? '')}
      podeRemover={podeAprovarBloqueios || (b.situacao === 'pendente' && b.criado_por === user?.id)}
      aoEditar={() => setBloqueioEditar(b)} aoRemover={() => setBloqueioParaRemover(b)} />
  );
  const abrir = (ag: AgendamentoCompleto) => router.push(`/(empresa)/agendamento/${ag.id}` as any);

  /** Conteúdo de uma hora para uma profissional: atendimentos, bloqueios ou o horário vazio. */
  const renderCelula = (
    profissionalId: string, ags: AgendamentoCompleto[], bloqs: BloqueioAgenda[], hora: number,
    conts: AgendamentoCompleto[],
  ) => (
    <>
      {ags.length > 0
        ? ags.map((ag, i) => <CartaoAgendamento key={ag.id} ag={ag} index={i} marca={marcaDe(ag)} onPress={() => abrir(ag)} />)
        : bloqs.length > 0 || conts.length > 0 ? null : (
          // Abre o novo agendamento já no dia, na hora e na profissional da coluna.
          <HorarioLivre hora={hora} onPress={() => router.push(`/(empresa)/novo-agendamento?data=${dia}&hora=${String(hora).padStart(2, '0')}:00&profissional=${profissionalId}` as any)} />
        )}
      {conts.map((ag) => (
        <ContinuacaoAtendimento
          key={`cont-${ag.id}`}
          nome={ag.cliente?.nome}
          fim={ag.data_hora_fim}
          cor={corDaSituacao(C, ag.status)}
          onPress={() => abrir(ag)}
        />
      ))}
      {bloqs.map(renderBloqueio)}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />
        }
        ref={agora.rolagem}
        stickyHeaderIndices={agora.fixo ? [0] : []}
      >
        {/* ── Header sticky ── */}
        <View onLayout={agora.cabecalho} style={{ backgroundColor: C.bg }}>
          {/* Cabeçalho padrão: Exportar no topo (a linha 2 não tem espaço no celular) */}
          <FaixaTopo>
            <CabecalhoTela rotulo="Atendimento" titulo="Agenda"
              apoio={isLoading || erroDia ? ' ' : `${agendamentos.length || 'Nenhum'} ${agendamentos.length > 1 ? 'horários marcados' : 'horário marcado'} ${dia === hoje ? 'hoje' : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`}`}
              acoesTopo={
                <BotaoExportar
                  redondo
                  disabled={isLoading || erroAgendamentos}
                  definicao={definicaoAgenda(dia)}
                  getLinhas={() => agendamentos.map((a) => ({ inicio: a.data_hora_inicio, cliente: a.cliente?.nome ?? null, servico: a.servico?.nome ?? null, profissional: a.profissional?.nome ?? null, valor: a.valor, status: SITUACAO[a.status]?.rotulo ?? a.status }))}
                  cor={C.text2}
                />
              }>
              {pendentes.length > 0 && (
                <Toque onPress={() => setSheetPendentes(true)} accessibilityRole="button"
                  style={{ minHeight: 42, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.amberSoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.amberTexto }}>Pendentes ({pendentes.length})</Text>
                </Toque>
              )}
              {/* Levemente vermelho (pedido do dono, 2026-12). */}
              <Toque onPress={() => setModalBloqueio(true)} accessibilityRole="button"
                style={{ minHeight: 42, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.roseSoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ban size={16} color={C.rose} strokeWidth={2} />
                <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.rose }}>Bloquear</Text>
              </Toque>
              <Espacador />
              <BotaoCriar rotulo="Agendar" onPress={() => router.push('/(empresa)/novo-agendamento' as any)} />
            </CabecalhoTela>
            {pendentesErro && (
              <Text style={{ fontFamily: F.semi, fontSize: 13, color: '#FFC2D4', marginTop: 10 }}>
                Erro ao carregar pendentes
              </Text>
            )}
          </FaixaTopo>

          {/* Dia / Mês */}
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

          {/* Clientes agendadas: dia / semana / mês do dia escolhido */}
          <ClientesAgendadasFaixa empresaId={empresaAtiva?.id} dia={dia}
            profissionalId={filtro === TODAS ? null : filtro} versao={versaoAgenda} />

          {visao === 'dia' && (<>
          {/* Legenda das categorias */}
          <ScrollView
            horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}
            style={{ marginBottom: 14, flexGrow: 0 }}
          >
            {[...Object.values(CATEGORIA_CONFIG).map((c) => ({ nome: c.label, cor: c.accent })), ...customsNoDia.map((c) => ({ nome: c.label, cor: c.cor }))].map((c) => (
              <View key={c.nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.cor }} />
                <Text style={{ fontFamily: F.medio, fontSize: 12.5, color: C.text3 }}>{c.nome}</Text>
              </View>
            ))}
          </ScrollView>
          </>)}

          {/* Filtro profissional: "Todas" e as colegas só com agenda.ver_equipe */}
          {podeVerEquipe && (
            <Filtros
              itens={[{ key: TODAS, label: 'Todas' }, ...profissionais.map((p) => ({ key: p.id, label: p.nome.split(' ')[0] }))]}
              ativo={filtro}
              onChange={(k) => (k === TODAS ? setFiltroProfissional(TODAS) : setFiltroProfissional(k))}
              style={{ marginBottom: 14 }}
            />
          )}
        </View>

        {visao === 'dia' && !erroDia && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 16 }}>
            <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar cliente, serviço ou profissional"
              style={{ flex: 1 }} />
            {!buscando && horas.includes(agora.hora) && (filtro !== TODAS || colunas.length > 0) && <HoraAtual agora={agora} />}
          </View>
        )}

        {/* ── Timeline (visão Dia) — buscando, mostra só os atendimentos encontrados ── */}
        {visao === 'dia' && (erroDia ? (
          <Text style={{ marginHorizontal: 16, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.redTexto }}>
            Não foi possível carregar a agenda do dia. Puxe para atualizar.
          </Text>
        ) : buscando ? (
          <View style={{ paddingHorizontal: 16 }}>
            {agsBusca.length === 0 ? (
              <Text style={{ textAlign: 'center', marginTop: 16, fontFamily: F.medio, fontSize: 14, color: C.text3 }}>
                Nada encontrado para “{busca.trim()}” neste dia.
              </Text>
            ) : agsBusca.map((ag, i) => <CartaoAgendamento key={ag.id} ag={ag} index={i} marca={marcaDe(ag)} comProfissional onPress={() => abrir(ag)} />)}
          </View>
        ) : filtro === TODAS ? (
          <TimelineColunas
            agora={agora}
            colunas={colunas}
            horas={horas}
            dia={dia}
            vespera={vespera}
            renderCelula={(profissionalId, ags, hora, conts) =>
              renderCelula(profissionalId, ags, bloqPorColuna.get(profissionalId)?.[hora] ?? [], hora, conts)}
          />
        ) : (
          <View onLayout={agora.grade} style={{ paddingHorizontal: 16 }}>
            {horas.map((hora) => (
              <View key={hora} onLayout={e => agora.linha(hora, e)} style={{ flexDirection: 'row', gap: 12, minHeight: 64 }}>
                <LinhaDaHora hora={hora} atual={agora.hora === hora}>
                  {renderCelula(filtro, agPorHora[hora] ?? [], bloqPorHora[hora] ?? [], hora, contPorHora[hora] ?? [])}
                </LinhaDaHora>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>

      <BloqueioModal
        key={dia}
        visible={modalBloqueio}
        podeAprovarBloqueios={podeAprovarBloqueios}
        meuUserId={user?.id ?? ''}
        meuNome={user?.nome ?? 'Você'}
        membros={profissionais.map((p) => ({ id: p.id, nome: p.nome }))}
        dataInicial={dataDoDia(dia)}
        onClose={() => setModalBloqueio(false)}
        onSubmit={async (input) => {
          const r = await criarBloqueio.mutateAsync(input);
          return { situacao: r.situacao };
        }}
      />
      <PendentesBloqueioSheet
        visible={sheetPendentes}
        pendentes={pendentes}
        onClose={() => setSheetPendentes(false)}
        onAprovar={(id) =>
          aprovar.mutate(id, { onError: (e: any) => Alert.alert('Erro', e?.message ?? 'Não foi possível aprovar.') })
        }
        onRecusar={(id) =>
          recusar.mutate(id, { onError: (e: any) => Alert.alert('Erro', e?.message ?? 'Não foi possível recusar.') })
        }
      />
      {bloqueioEditar && (
        <BloqueioModal
          key={bloqueioEditar.id}
          visible
          podeAprovarBloqueios={podeAprovarBloqueios}
          meuUserId={user?.id ?? ''}
          meuNome={user?.nome ?? 'Você'}
          membros={profissionais.map((p) => ({ id: p.id, nome: p.nome }))}
          dataInicial={dataDoDia(dia)}
          bloqueio={bloqueioEditar}
          onClose={() => setBloqueioEditar(null)}
          onEditar={(id, dados) => editarBloqueio.mutateAsync({ id, dados })}
        />
      )}
      <ConfirmarRemoverBloqueio
        visible={!!bloqueioParaRemover}
        bloqueio={bloqueioParaRemover}
        profNome={
          bloqueioParaRemover && bloqueioParaRemover.escopo === 'profissional'
            ? (profissionais.find((p) => p.id === bloqueioParaRemover.profissional_id)?.nome ?? null)
            : null
        }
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

export default comTemaDoUsuario(Agenda);
