import { BuscaGlobal } from '@/components/BuscaGlobal';
import { ProximoHorario } from '@/components/ProximoHorario';
import { filaDoDia } from '@/lib/navegacaoEstudio';
import { useRelogio } from '@/hooks/useRelogio';
import { dataDoDia } from '@shared/agenda-grade';
import { hojeBRT, horaBRT } from '@shared/periodos';
import { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Target, Pencil, AlertTriangle, UserX, CalendarDays, Bell, TrendingUp, TrendingDown } from 'lucide-react-native';
import { format } from 'date-fns';
import { rotuloMesAno } from '@shared/periodos';
import { ptBR } from 'date-fns/locale';
import {
  useFonts,
  Fraunces_600SemiBold,
} from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useAuthStore } from '@/stores/authStore';
import { saudacao, primeiroNome } from '@shared/saudacao';
import { SecretText, PrivacyToggle } from '@/components/Secret';
import { useSino } from '@/hooks/useNotificacoes';
import {
  useAgendaProfissional, useKpisDiaProfissional, useInicioProfissional,
  useMetaPessoal, useDefinirMetaPessoal, useClientesReconquistaProfissional,
} from '@/hooks/useProfissional';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import { SeletorMes } from '@/components/SeletorMes';
import { progressoMetaPessoal } from '@shared/dashboard-profissional';
import { formatarMoeda } from '@shared/moeda';
import { comTemaDoUsuario, useTema, BarraDeStatus } from '@/lib/tema';
import { Sk } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────


// ── Card de meta pessoal ──────────────────────────────────────

// `empresaId` não é usado diretamente aqui — `useDefinirMetaPessoal` já lê a
// empresa ativa via seu próprio `useAuthStore()` (fix da migration 079,
// escopo por empresa). O prop existe pra deixar explícito, no call site,
// que este card é sempre relativo à empresa em foco na tela.
function MetaPessoalCard({ meta, faturamentoBruto, empresaId }: { meta: number | null; faturamentoBruto: number; empresaId: string }) {
  const { C } = useTema();
  const definirMeta = useDefinirMetaPessoal();
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(meta ? String(meta) : '');
  const progresso = progressoMetaPessoal(faturamentoBruto, meta);

  async function salvar() {
    const num = valor.trim() ? parseFloat(valor.replace(',', '.')) : null;
    if (valor.trim() && (!Number.isFinite(num) || (num as number) < 0)) return;
    // p_empresa_id é resolvido dentro de useDefinirMetaPessoal (empresaAtiva
    // do próprio hook) — não duplicar aqui pra não dar type error na
    // mutationFn, que só aceita o valor numérico.
    await definirMeta.mutateAsync(num);
    setEditando(false);
  }

  return (
    <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 14, marginHorizontal: 16, marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Target size={14} color={progresso.temMeta && progresso.percentual >= 100 ? C.greenTexto : C.accent} />
        <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.6 }}>
          Minha meta do mês
        </Text>
        <TouchableOpacity onPress={() => { setValor(meta ? String(meta) : ''); setEditando((v) => !v); }}>
          <Pencil size={14} color={C.text3} />
        </TouchableOpacity>
      </View>
      {editando ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="Sem meta"
            style={{ flex: 1, height: 38, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}
          />
          <TouchableOpacity onPress={salvar} disabled={definirMeta.isPending}
            style={{ height: 38, paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: '#fff' }}>Salvar</Text>
          </TouchableOpacity>
        </View>
      ) : progresso.temMeta ? (
        <>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: progresso.percentual >= 100 ? C.greenTexto : C.text2, marginBottom: 6 }}>
            <SecretText>{formatarMoeda(faturamentoBruto)} / {formatarMoeda(meta!)}</SecretText>
          </Text>
          <View style={{ height: 8, borderRadius: 999, backgroundColor: C.bg, overflow: 'hidden' }}>
            <View style={{ height: 8, borderRadius: 999, width: `${progresso.percentual}%`, backgroundColor: progresso.percentual >= 100 ? C.green : C.accent }} />
          </View>
        </>
      ) : (
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4 }}>
          Sem meta definida — toque no lápis para definir.
        </Text>
      )}
    </View>
  );
}

// ── Tela principal ────────────────────────────────────────────

function Inicio() {
  const { C: T } = useTema();
  // Nesta tela o alerta ("rose") sempre foi o vermelho.
  const C = { ...T, rose: T.redTexto, roseSoft: T.redSoft };
  const insets = useSafeAreaInsets();
  const { empresaAtiva, user } = useAuthStore();
  const agora = useRelogio();
  const hoje = dataDoDia(hojeBRT(agora));
  const [mostrarTudo, mostrar] = useState(false);
  // Mês exibido (padrão do dono, 2026-12): null = mês atual; mesma navegação do Dashboard.
  const [mesSolicitado, setMesSolicitado] = useState<string | null>(null);

  const { data: agendaHoje, isLoading: loadingAgenda, refetch: refetchAgenda, isError: erroAgenda, error: errAgenda } = useAgendaProfissional(hoje);
  const { data: kpisDia, isLoading: carregandoKpis, refetch: refetchKpis, isError: erroKpis, error: errKpis } = useKpisDiaProfissional(hoje);
  // carregarInicioProfissional (@shared, mesma função do web): card roxo, agendadas, atendimentos, ticket.
  const { data: inicioMes, isLoading: carregandoResumo, refetch: refetchResumo, isError: erroResumo, error: errResumo, isPlaceholderData: trocandoMes } = useInicioProfissional(mesSolicitado);
  // Nunca mostrar zeros no lugar dos números quando a consulta falha.
  const semResumo = erroResumo || carregandoResumo || !inicioMes;
  const isError = erroKpis || erroResumo || erroAgenda;
  const erro = errKpis ?? errResumo ?? errAgenda;
  const { data: meta, refetch: refetchMeta } = useMetaPessoal();
  const { data: reconquista, refetch: refetchReconquista } = useClientesReconquistaProfissional();
  // Sino da profissional: avisos não lidos + alertas que a permissão dela deixa ver (contagemSino).
  const sino = useSino();

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  async function onRefresh() {
    await Promise.all([refetchAgenda(), refetchKpis(), refetchResumo(), refetchMeta(), refetchReconquista()]);
  }

  if (!fontsLoaded) return null;

  const ags = agendaHoje ?? [];
  const fila = filaDoDia(ags, agora.getTime(), mostrarTudo);
  const concluidos = ags.filter((a) => a.status === 'concluido').length;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loadingAgenda} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        {/* Header (padrão do dono, 2026-12): logo + olho + sino; título com a saudação; mês em pílula. */}
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, gap: 12, marginBottom: 14 }}>
          <BuscaGlobal clara soBusca />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <LogoEmpresa nome={empresaAtiva?.nome ?? 'Meu Estúdio'} logoUrl={empresaAtiva?.logo_url} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <PrivacyToggle color={C.text2} bg={C.surface} borderColor={C.border} size={40} redondo />
              <TouchableOpacity
                onPress={() => router.push('/(profissional)/notificacoes' as any)}
                accessibilityLabel="Notificações"
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}
              >
                <Bell size={16} color={C.text2} strokeWidth={1.8} />
                {!!sino && sino > 0 && (
                  <View style={{
                    position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8,
                    backgroundColor: C.red, borderWidth: 1.5, borderColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
                  }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9, color: '#fff', lineHeight: 11 }}>
                      {sino > 9 ? '9+' : sino}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
          <View>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10.5, color: C.text3, textTransform: 'uppercase', letterSpacing: 1.3, marginBottom: 2 }}>
              {format(hoje, "EEEE, d 'de' MMMM", { locale: ptBR })}
            </Text>
            <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 28, color: C.text, letterSpacing: -0.3, lineHeight: 32 }}>Minha agenda</Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text2, marginTop: 4 }}>
              {saudacao(primeiroNome(user?.nome), new Date())}
            </Text>
          </View>
          {inicioMes && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <SeletorMes rotulo={rotuloMesAno(inicioMes.mes)}
                onAnterior={() => setMesSolicitado(inicioMes.anterior)}
                onSeguinte={inicioMes.seguinte ? () => setMesSolicitado(inicioMes.seguinte) : null}
                ocupado={trocandoMes} />
              {!inicioMes.isMesAtual && (
                <TouchableOpacity onPress={() => setMesSolicitado(null)} style={{ height: 32, justifyContent: 'center', backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 12 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto }}>Hoje</Text>
                </TouchableOpacity>
              )}
              {trocandoMes && <ActivityIndicator size="small" color={C.text4} />}
            </View>
          )}
        </View>

        {fila.proximo && <ProximoHorario key={fila.proximo.id} ag={fila.proximo} />}

        {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
        {isError && (
          <TouchableOpacity
            onPress={onRefresh}
            activeOpacity={0.8}
            style={{ marginHorizontal: 16, marginBottom: 12, backgroundColor: C.roseSoft, borderWidth: 1, borderColor: C.rose, borderRadius: 14, padding: 12 }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.rose, marginBottom: 2 }}>
              Não foi possível carregar seus números
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text2 }}>
              {erro?.message ?? 'Falha ao buscar os dados'} · Toque para tentar de novo
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ opacity: trocandoMes ? 0.45 : 1 }} pointerEvents={trocandoMes ? 'none' : 'auto'}>
        {/* Card roxo: meu faturamento bruto + comissão + linha de desempenho */}
        <LinearGradient colors={['#2C1654', '#4A2A86']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ marginHorizontal: 16, marginBottom: 14, borderRadius: 24, padding: 20 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 10, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: 1.3, marginBottom: 8 }}>
            {inicioMes?.previsto != null ? 'Meu faturamento previsto' : 'Meu faturamento bruto'}
            {inicioMes ? ` · ${rotuloMesAno(inicioMes.mes).split(' ')[0].toLowerCase()}` : ''}
          </Text>
          <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 34, color: '#fff', letterSpacing: -1, lineHeight: 38 }}>
            {semResumo ? '—' : formatarMoeda(inicioMes.previsto ?? inicioMes.bruto)}
          </SecretText>
          {!semResumo && (inicioMes.previsto != null ? (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 8 }}>
              Soma do que já está agendado em {rotuloMesAno(inicioMes.mes)}.
            </Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
                {inicioMes.deltaBruto !== null && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: inicioMes.deltaBruto >= 0 ? 'rgba(52,201,146,0.20)' : 'rgba(232,114,154,0.20)' }}>
                    {inicioMes.deltaBruto >= 0
                      ? <TrendingUp size={10} color="#A8F0D4" strokeWidth={2.5} />
                      : <TrendingDown size={10} color="#F4B8CE" strokeWidth={2.5} />}
                    <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: inicioMes.deltaBruto >= 0 ? '#A8F0D4' : '#F4B8CE' }}>
                      {`${inicioMes.deltaBruto >= 0 ? '+' : ''}${inicioMes.deltaBruto}%`}
                    </SecretText>
                  </View>
                )}
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: 'rgba(255,255,255,0.85)' }}>
                  Comissão <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: 'rgba(255,255,255,0.85)' }}>{formatarMoeda(inicioMes.comissao)}</SecretText>
                </Text>
              </View>
              <LinhaDesempenho atual={inicioMes.linhaAtual} anterior={inicioMes.linhaAnterior} totalDias={inicioMes.diasDoMes}
                rotuloAtual={rotuloMesAno(inicioMes.mes).split(' ')[0]}
                rotuloAnterior={rotuloMesAno(inicioMes.anterior).split(' ')[0]} />
            </>
          ))}
        </LinearGradient>

        {/* KPIs (padrão 2026-12): 2 colunas, mesma altura */}
        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { value: erroAgenda ? '—' : String(ags.length), sub: `${concluidos} ${concluidos === 1 ? 'concluído' : 'concluídos'}`, label: 'Agenda hoje', color: C.accent },
            { value: erroKpis || carregandoKpis || !kpisDia ? '—' : formatarMoeda(kpisDia.receitaDia), sub: 'Meus atendimentos', label: 'Previsto hoje', color: C.primaryTexto },
            { value: semResumo ? '—' : formatarMoeda(inicioMes.comissao), sub: semResumo ? '' : inicioMes.comissaoPendente > 0 ? `${formatarMoeda(inicioMes.comissaoPendente)} pendente` : 'Em dia', label: 'Comissão do mês', color: C.amberTexto },
            { value: semResumo ? '—' : String(inicioMes.agendadasMes.clientes), sub: semResumo ? '' : inicioMes.agendadasSemana ? `no mês · ${inicioMes.agendadasSemana.clientes} nesta semana` : 'no mês', label: 'Clientes agendadas', color: C.accent },
            { value: semResumo ? '—' : String(inicioMes.atendimentos), sub: 'concluídos no mês', label: 'Atendimentos', color: C.greenTexto },
            { value: semResumo || inicioMes.ticket === null ? '—' : formatarMoeda(inicioMes.ticket),
              sub: !semResumo && inicioMes.ticket !== null && inicioMes.ticketAnterior !== null
                ? `${inicioMes.ticket >= inicioMes.ticketAnterior ? '+' : '−'}${formatarMoeda(Math.abs(inicioMes.ticket - inicioMes.ticketAnterior))} vs ${rotuloMesAno(inicioMes.anterior).slice(0, 3).toLowerCase()}`
                : 'por atendimento',
              label: 'Ticket médio', color: C.primaryTexto },
          ].map((s) => (
            <View key={s.label} style={{
              flexGrow: 1, flexBasis: '46%', minHeight: 92, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
              borderRadius: 16, padding: 12,
            }}>
              <Text numberOfLines={2} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.text2, marginBottom: 6 }}>{s.label}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 17, color: s.color, letterSpacing: -0.3, marginTop: 'auto' }}>{s.value}</SecretText>
              {!!s.sub && <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10.5, color: C.text3, marginTop: 3 }}><SecretText>{s.sub}</SecretText></Text>}
            </View>
          ))}
        </View>

        <MetaPessoalCard meta={meta ?? null} faturamentoBruto={inicioMes?.bruto ?? 0} empresaId={empresaAtiva?.id ?? ''} />
        </View>

        {/* Agenda de hoje */}
        <View style={{ marginHorizontal: 16, marginBottom: 20 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.text3, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
            Agenda de hoje ({concluidos} concluído{concluidos !== 1 ? 's' : ''})
          </Text>
          {fila.alternavel && <TouchableOpacity accessibilityRole="button" onPress={() => mostrar(!mostrarTudo)} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: C.primaryTexto, fontFamily: 'PlusJakartaSans_600SemiBold' }}>{mostrarTudo ? 'Só em aberto' : 'Ver todos os horários'}</Text>
          </TouchableOpacity>}
          {loadingAgenda ? (
            <View style={{ gap: 8 }}>{[1, 2, 3].map(i => <Sk key={i} h={60} r={10} />)}</View>
          ) : ags.length === 0 ? (
            <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 20, alignItems: 'center' }}>
              <CalendarDays size={20} color={C.text4} />
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, marginTop: 8 }}>Nenhum atendimento hoje.</Text>
            </View>
          ) : (
            fila.visiveis.map((ag) => (
              <TouchableOpacity key={ag.id} onPress={() => router.push(`/(profissional)/agendamento/${ag.id}` as any)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, marginBottom: 8 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.text, width: 44 }}>
                  {horaBRT(ag.data_hora_inicio)}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>
                    {ag.cliente?.nome ?? 'Cliente'} · {ag.servico?.nome ?? 'Serviço'}
                  </Text>
                </View>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.primaryTexto }}>
                  <SecretText>{formatarMoeda(Number(ag.valor))}</SecretText>
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Reconquista */}
        {reconquista && (reconquista.emRisco.length > 0 || reconquista.naoRetornou.length > 0) && (
          <View style={{ marginHorizontal: 16 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.text3, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
              Clientes para reconquistar
            </Text>
            {reconquista.naoRetornou.slice(0, 6).map((c) => (
              <TouchableOpacity key={c.clienteId} onPress={() => router.push(`/(empresa)/cliente/${c.clienteId}` as any)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, marginBottom: 8 }}>
                <UserX size={16} color={C.text3} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{c.nome}</Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>Veio 1x há {c.diasSemVisita} dias e não voltou</Text>
                </View>
              </TouchableOpacity>
            ))}
            {reconquista.emRisco.slice(0, 6).map((c) => (
              <TouchableOpacity key={c.clienteId} onPress={() => router.push(`/(empresa)/cliente/${c.clienteId}` as any)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.roseSoft, borderWidth: 1, borderColor: 'rgba(192,57,43,0.2)', borderRadius: 14, padding: 12, marginBottom: 8 }}>
                <AlertTriangle size={16} color={C.rose} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{c.nome}</Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.rose }}>{c.totalVisitas} atendimentos · sem vir há {c.diasSemVisita} dias</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Inicio);
