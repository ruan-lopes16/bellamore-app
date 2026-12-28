/**
 * @file (profissional)/inicio.tsx
 * Início da profissional: o próximo horário, o dia dela, o faturamento e a meta do mês e com quem
 * falar. Mesmos números do web (@shared/inicio-profissional), no desenho do Início da gestão.
 */
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MotiView } from 'moti';
import { Calendar, CalendarPlus, ChevronRight, TrendingDown, TrendingUp, UserMinus, UserX } from 'lucide-react-native';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import { dataDoDia } from '@shared/agenda-grade';
import { formatarMoeda } from '@shared/moeda';
import { hojeBRT, horaBRT, rotuloMesAno } from '@shared/periodos';
import { primeiroNome, saudacao } from '@shared/saudacao';
import { BotaoCriar, CabecalhoTela, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { Sk } from '@/components/Esqueleto';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import { Atalho, F, Linha, Numeros, Painel, QuadroIcone, Retrato, SeloSituacao, TituloPainel, Vazio } from '@/components/Pecas';
import { ProximoHorario } from '@/components/ProximoHorario';
import { MetaPessoal } from '@/components/profissional/MetaPessoal';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { Toque } from '@/components/Toque';
import {
  useAgendaProfissional, useClientesReconquistaProfissional, useInicioProfissional, useKpisDiaProfissional, useMetaPessoal,
} from '@/hooks/useProfissional';
import { useRelogio } from '@/hooks/useRelogio';
import { entrada } from '@/lib/movimento';
import { filaDoDia } from '@/lib/navegacaoEstudio';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';
import { useAuthStore } from '@/stores/authStore';

/** Quantos horários em aberto a lista do dia mostra antes de "Ver todos". */
const NA_LISTA = 4;

function Inicio() {
  const { C } = useTema();
  const { empresaAtiva, user } = useAuthStore();
  const agora = useRelogio();
  const hoje = dataDoDia(hojeBRT(agora));
  const dia = format(hoje, "EEEE',' d 'de' MMMM", { locale: ptBR });
  const [mostrarTudo, mostrar] = useState(false);
  // Mês exibido (padrão do dono, 2026-12): null = mês atual; mesma navegação do Dashboard.
  const [mesSolicitado, setMesSolicitado] = useState<string | null>(null);

  const { data: agendaHoje, isLoading: loadingAgenda, refetch: refetchAgenda, isError: erroAgenda, error: errAgenda } = useAgendaProfissional(hoje);
  const { data: kpisDia, isLoading: carregandoKpis, refetch: refetchKpis, isError: erroKpis, error: errKpis } = useKpisDiaProfissional(hoje);
  // carregarInicioProfissional (@shared, mesma função do web): faturamento, agendadas, atendimentos, ticket.
  const { data: inicioMes, isLoading: carregandoResumo, refetch: refetchResumo, isError: erroResumo, error: errResumo, isPlaceholderData: trocandoMes } = useInicioProfissional(mesSolicitado);
  // Nunca mostrar zeros no lugar dos números quando a consulta falha.
  const semResumo = erroResumo || carregandoResumo || !inicioMes;
  const isError = erroKpis || erroResumo || erroAgenda;
  const erro = errKpis ?? errResumo ?? errAgenda;
  const { data: meta, refetch: refetchMeta } = useMetaPessoal();
  const { data: reconquista, refetch: refetchReconquista } = useClientesReconquistaProfissional();

  async function onRefresh() {
    await Promise.all([refetchAgenda(), refetchKpis(), refetchResumo(), refetchMeta(), refetchReconquista()]);
  }

  const ags = agendaHoje ?? [];
  const fila = filaDoDia(ags, agora.getTime(), mostrarTudo);
  const lista = mostrarTudo ? fila.visiveis : fila.visiveis.slice(0, NA_LISTA);
  const concluidos = ags.filter((a) => a.status === 'concluido').length;
  const abrir = (rota: string) => router.push(`/(profissional)/${rota}` as never);
  const nomeMes = (chave: string) => rotuloMesAno(chave).split(' ')[0].toLowerCase();
  const seta = <ChevronRight size={18} color={C.text4} strokeWidth={2} />;
  const falar = reconquista ? [
    ...reconquista.naoRetornou.slice(0, 6).map(c => ({ ...c, icone: UserX, tom: 'neutro' as const, texto: `Veio uma vez há ${c.diasSemVisita} dias e não voltou` })),
    ...reconquista.emRisco.slice(0, 6).map(c => ({ ...c, icone: UserMinus, tom: 'rosa' as const, texto: `${c.totalVisitas} atendimentos, sem vir há ${c.diasSemVisita} dias` })),
  ] : [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loadingAgenda} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        <FaixaTopo marginBottom={0}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <LogoEmpresa nome={empresaAtiva?.nome ?? 'Meu Estúdio'} logoUrl={empresaAtiva?.logo_url} tamanho={46} claro soLogo />
            <View style={{ flex: 1 }}>
              <CabecalhoTela rotulo={empresaAtiva?.nome ?? 'Meu Estúdio'} titulo={saudacao(primeiroNome(user?.nome), agora)} apoio={dia.charAt(0).toUpperCase() + dia.slice(1)} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 }}>
            {inicioMes && (
              <SeletorMes rotulo={rotuloMesAno(inicioMes.mes)}
                onAnterior={() => setMesSolicitado(inicioMes.anterior)}
                onSeguinte={inicioMes.seguinte ? () => setMesSolicitado(inicioMes.seguinte) : null}
                ocupado={trocandoMes} />
            )}
            <Espacador />
            <BotaoCriar rotulo="Agendar" icone={CalendarPlus} onPress={() => abrir('novo-agendamento')} />
          </View>
          {inicioMes && (!inicioMes.isMesAtual || trocandoMes) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
              {!inicioMes.isMesAtual && (
                <Toque onPress={() => setMesSolicitado(null)} accessibilityRole="button"
                  style={{ minHeight: 36, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.13)', borderRadius: 18, paddingHorizontal: 14 }}>
                  <Text style={{ fontFamily: F.forte, fontSize: 13.5, color: '#FFFFFF' }}>Voltar para hoje</Text>
                </Toque>
              )}
              {trocandoMes && <ActivityIndicator size="small" color={C.faixaTexto2} />}
            </View>
          )}
        </FaixaTopo>

        {fila.proximo && <ProximoHorario key={fila.proximo.id} ag={fila.proximo} />}

        <View style={{ padding: 16, gap: 14 }}>
          {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
          {isError && (
            <Toque onPress={onRefresh} accessibilityRole="button"
              style={{ backgroundColor: C.redSoft, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.redTexto, marginBottom: 2 }}>Não foi possível carregar seus números</Text>
              <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{erro?.message ?? 'Falha ao buscar os dados'}. Toque para tentar de novo.</Text>
            </Toque>
          )}

          {/* ── O seu dia ── */}
          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada()}>
            <Painel>
              <TituloPainel titulo="O seu dia" acao={<Atalho texto="Abrir agenda" icone={ChevronRight} onPress={() => abrir('agenda')} />} />
              {!loadingAgenda && !erroAgenda && ags.length > 0 && (
                <Text style={{ paddingHorizontal: 16, paddingBottom: 12, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text3 }}>
                  {`${ags.length} ${ags.length === 1 ? 'horário' : 'horários'}, ${concluidos} ${concluidos === 1 ? 'concluído' : 'concluídos'}. Previsto hoje: `}
                  <SecretText style={{ fontFamily: F.forte, color: C.text }}>{erroKpis || carregandoKpis || !kpisDia ? '—' : formatarMoeda(kpisDia.receitaDia)}</SecretText>
                </Text>
              )}
              {loadingAgenda ? (
                <View style={{ padding: 16, gap: 10 }}>{[1, 2, 3].map(i => <Sk key={i} h={46} r={10} />)}</View>
              ) : erroAgenda ? null : ags.length === 0 ? (
                <Vazio icone={Calendar} titulo="Nenhum horário hoje" texto="O que for marcado para você hoje aparece aqui." />
              ) : lista.length === 0 ? (
                <Text style={{ paddingHorizontal: 16, paddingBottom: 14, fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Tudo atendido por hoje.</Text>
              ) : lista.map(ag => (
                <Linha key={ag.id} onPress={() => abrir(`agendamento/${ag.id}`)}
                  antes={<><Text style={{ width: 44, fontFamily: F.semi, fontSize: 14.5, color: C.text2 }}>{horaBRT(ag.data_hora_inicio)}</Text><Retrato nome={ag.cliente?.nome} tamanho={36} /></>}
                  titulo={ag.cliente?.nome ?? 'Cliente'} apoio={ag.servico?.nome ?? 'Atendimento'}
                  depois={<View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <SecretText style={{ fontFamily: F.forte, fontSize: 14.5, color: C.text }}>{formatarMoeda(Number(ag.valor))}</SecretText>
                    <SeloSituacao status={ag.status} />
                  </View>} />
              ))}
              {(mostrarTudo ? ags.length > NA_LISTA || fila.alternavel : ags.length > lista.length) && (
                <Toque onPress={() => mostrar(!mostrarTudo)} accessibilityRole="button"
                  style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: C.linha }}>
                  <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>{mostrarTudo ? 'Mostrar menos' : `Ver os ${ags.length} horários`}</Text>
                </Toque>
              )}
            </Painel>
          </MotiView>

          {/* ── Meu faturamento e minha meta ── */}
          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: trocandoMes ? 0.45 : 1, translateY: 0 }} transition={entrada(60)} pointerEvents={trocandoMes ? 'none' : 'auto'} style={{ gap: 14 }}>
            <Painel style={{ padding: 16 }}>
              <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text3 }}>
                {inicioMes?.previsto != null ? 'Meu faturamento previsto' : 'Meu faturamento bruto'}{inicioMes ? ` em ${nomeMes(inicioMes.mes)}` : ''}
              </Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.forte, fontSize: 34, lineHeight: 42, letterSpacing: -1, color: C.text }}>
                {semResumo ? '—' : formatarMoeda(inicioMes.previsto ?? inicioMes.bruto)}
              </SecretText>
              {!semResumo && (inicioMes.previsto != null ? (
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 19, color: C.text3 }}>Soma do que já está agendado em {rotuloMesAno(inicioMes.mes)}.</Text>
              ) : (
                <>
                  {inicioMes.deltaBruto !== null && Math.abs(inicioMes.deltaBruto) >= 0.5 && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
                      {inicioMes.deltaBruto >= 0 ? <TrendingUp size={15} color={C.greenTexto} strokeWidth={2.4} /> : <TrendingDown size={15} color={C.rose} strokeWidth={2.4} />}
                      <Text style={{ flexShrink: 1, fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                        <SecretText style={{ fontFamily: F.forte, color: inicioMes.deltaBruto >= 0 ? C.greenTexto : C.rose }}>{`${Math.abs(inicioMes.deltaBruto)}%`}</SecretText>
                        {` sobre ${nomeMes(inicioMes.anterior)}`}
                      </Text>
                    </View>
                  )}
                  <View style={{ marginTop: 16 }}><MetaPessoal meta={meta ?? null} faturado={inicioMes.bruto} /></View>
                  <LinhaDesempenho atual={inicioMes.linhaAtual} anterior={inicioMes.linhaAnterior} totalDias={inicioMes.diasDoMes}
                    rotuloAtual={rotuloMesAno(inicioMes.mes).split(' ')[0]}
                    rotuloAnterior={rotuloMesAno(inicioMes.anterior).split(' ')[0]} />
                </>
              ))}
            </Painel>

            <Numeros itens={[
              { rotulo: 'Comissão do mês', valor: semResumo ? '—' : formatarMoeda(inicioMes.comissao), sigiloso: true, onPress: () => abrir('comissoes'),
                apoio: semResumo ? undefined : inicioMes.comissaoPendente > 0
                  ? <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: C.amberTexto }}><SecretText style={{ fontFamily: F.semi, fontSize: 12.5, color: C.amberTexto }}>{formatarMoeda(inicioMes.comissaoPendente)}</SecretText> a receber</Text>
                  : 'Em dia' },
              { rotulo: 'Clientes agendadas', valor: semResumo ? '—' : String(inicioMes.agendadasMes.clientes),
                apoio: semResumo ? undefined : inicioMes.agendadasSemana ? `No mês, ${inicioMes.agendadasSemana.clientes} nesta semana` : 'No mês' },
              { rotulo: 'Atendimentos', valor: semResumo ? '—' : String(inicioMes.atendimentos), apoio: 'Concluídos no mês' },
              { rotulo: 'Ticket médio', valor: semResumo || inicioMes.ticket === null ? '—' : formatarMoeda(inicioMes.ticket), sigiloso: true,
                apoio: !semResumo && inicioMes.ticket !== null && inicioMes.ticketAnterior !== null
                  ? <SecretText style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{`${inicioMes.ticket >= inicioMes.ticketAnterior ? '+' : '−'}${formatarMoeda(Math.abs(inicioMes.ticket - inicioMes.ticketAnterior))} sobre ${nomeMes(inicioMes.anterior).slice(0, 3)}`}</SecretText>
                  : 'Por atendimento' },
            ]} />
          </MotiView>

          {/* ── Com quem falar ── */}
          {falar.length > 0 && (
            <Painel>
              <TituloPainel titulo="Clientes para reconquistar" apoio="Quem já veio com você e não voltou" />
              {falar.map((c, i) => (
                <Linha key={c.clienteId} primeira={i === 0} antes={<QuadroIcone icone={c.icone} tom={c.tom} />} depois={seta}
                  onPress={() => router.push(`/(empresa)/cliente/${c.clienteId}` as never)} titulo={c.nome} apoio={c.texto} />
              ))}
            </Painel>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Inicio);
