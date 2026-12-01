import { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, Platform, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView } from 'moti';
import {
  Bell, Calendar, FileText, User, DollarSign,
  TrendingUp, AlertTriangle, ChevronRight, Receipt,
  Home, BarChart2, Users, MoreHorizontal, TrendingDown,
  ChevronLeft, UserMinus, Cake, CalendarPlus,
} from 'lucide-react-native';
import {
  useFonts,
  Fraunces_400Regular,
  Fraunces_600SemiBold,
  Fraunces_700Bold,
} from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import { useAuthStore } from '@/stores/authStore';
import { SecretText, PrivacyToggle } from '@/components/Secret';
import { useDashboard } from '@/hooks/useDashboard';
import { useSino } from '@/hooks/useNotificacoes';
import { usePermissoes } from '@/lib/permissions';
import TiltCard from '@/components/TiltCard';
import { SparkLinha } from '@/components/SparkLinha';
import { rotuloMesAno, horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
import { cartoesKpiDashboard, rotuloProgressoMeta } from '@shared/dashboard';
import { formatarMoeda } from '@shared/moeda';
import { saudacao, primeiroNome } from '@shared/saudacao';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';

// ── Helpers ─────────────────────────────────────────────────

function iniciaisNome(nome: string) {
  return nome
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
}

const AVATAR_COLORS = [
  ['#7C3AED', '#A855F7'],
  ['#B45309', '#D97706'],
  ['#065F46', '#10B981'],
  ['#9D174D', '#EC4899'],
  ['#1D4ED8', '#60A5FA'],
  ['#7C2D12', '#EA580C'],
];

function avatarColors(nome: string): [string, string] {
  const idx = nome.charCodeAt(0) % AVATAR_COLORS.length;
  return AVATAR_COLORS[idx] as [string, string];
}

const STATUS_CONFIG = {
  agendado:   { label: 'Agendado',   bg: '#F3EFFE', text: '#7C3AED' },
  confirmado: { label: 'Confirmado', bg: '#EAFAF5', text: '#0D7E5F' },
  concluido:  { label: 'Concluído',  bg: '#EAFAF5', text: '#0D7E5F' },
  cancelado:  { label: 'Cancelado',  bg: '#FEF2F2', text: '#DC2626' },
  faltou:     { label: 'Faltou',     bg: '#FEF3E2', text: '#B45309' },
};

// ── Constantes de cor ────────────────────────────────────────


// ── Componente principal ─────────────────────────────────────

function Dashboard() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { user, empresaAtiva } = useAuthStore();
  const { pode } = usePermissoes();
  const podeVerEstoque = pode('estoque.acessar');
  const podeVerFinanceiro = pode('financeiro.ver');
  const podeFecharComanda = pode('comanda.fechar');
  const [mesSolicitado, setMesSolicitado] = useState<string | null>(null);
  const [larguraHero, setLarguraHero] = useState(0);

  const {
    nav,
    kpisMes,
    kpisAnt,
    sparkline,
    meta,
    metaValor,
    metaPronta,
    isOwner,
    retiradasMes,
    emprestimosAbertos,
    despesasVencendo,
    reconquista,
    aniversariantes,
    hojePronto,
    agendamentosHoje,
    receitaHoje,
    receitaMes,
    variacaoReceitaMes,
    comissoesPendentes,
    estoqueBaixo,
    comandasNaoFechadas,
    financeiroPronto,
    comissoesPendentesPronto,
    mesDosNumeros,
    trocaMes,
    agendadas,
    receitaPrevista,
    isLoading,
    isError,
    erro,
    refetch,
  } = useDashboard(mesSolicitado, { podeVerFinanceiro, podeFecharComanda });
  // Troca de mês em curso: números do mês anterior esmaecidos até os novos chegarem.
  const opacidadeMes = trocaMes.atualizando ? 0.45 : 1;

  // Sino = avisos não lidos + alertas que pedem ação (contagemSino, igual ao web). null = sem número.
  const countNotifNaoLidas = useSino() ?? 0;

  const [fontsLoaded] = useFonts({
    Fraunces_400Regular,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const hoje = new Date();
  const dataFormatada = format(hoje, "EEEE',' d 'de' MMMM", { locale: ptBR });
  const dataCapitalizada = dataFormatada.charAt(0).toUpperCase() + dataFormatada.slice(1);

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  if (!fontsLoaded) return null;

  const cartoesMes = cartoesKpiDashboard(kpisMes, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt: formatarMoeda });

  // ── RENDER ──────────────────────────────────────────────────
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />
        }
      >
        {/* ── Header ── */}
        <MotiView
          from={{ opacity: 0, translateY: -8 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 400 }}
          style={{
            paddingTop: insets.top + 12,
            paddingHorizontal: 24,
            paddingBottom: 16,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
        >
          <View>
            <Text style={{
              fontFamily: 'Fraunces_600SemiBold',
              fontSize: 28,
              color: C.text,
              lineHeight: 32,
            }}>
              {saudacao(primeiroNome(user?.nome), new Date())}
            </Text>
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              marginTop: 6,
              backgroundColor: C.primarySoft,
              borderWidth: 1,
              borderColor: 'rgba(44,22,84,0.1)',
              borderRadius: 20,
              paddingVertical: 3,
              paddingHorizontal: 10,
              alignSelf: 'flex-start',
            }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent }} />
              <Text style={{
                fontFamily: 'PlusJakartaSans_500Medium',
                fontSize: 11,
                color: C.primaryTexto,
              }}>
                {empresaAtiva?.nome ?? 'Meu Estúdio'}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, paddingTop: 4 }}>
            <PrivacyToggle color={C.text2} bg={C.surface} borderColor={C.border} />
            <TouchableOpacity
              onPress={() => router.push('/(empresa)/notificacoes' as any)}
              style={{
                width: 38, height: 38,
                borderRadius: 12,
                backgroundColor: C.surface,
                borderWidth: 1,
                borderColor: C.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Bell size={16} color={C.text2} strokeWidth={1.8} />
              {/* Badge de notificação — count de não lidas */}
              {countNotifNaoLidas > 0 && (
                <View style={{
                  position: 'absolute',
                  top: -4, right: -4,
                  minWidth: 16, height: 16,
                  borderRadius: 8,
                  backgroundColor: C.rose,
                  borderWidth: 1.5,
                  borderColor: C.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 3,
                }}>
                  <Text style={{
                    fontFamily: 'PlusJakartaSans_700Bold',
                    fontSize: 9, color: '#fff', lineHeight: 11,
                  }}>
                    {countNotifNaoLidas > 9 ? '9+' : countNotifNaoLidas}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push('/(empresa)/configuracoes' as any)}
              style={{
                width: 38, height: 38,
                borderRadius: 12,
                overflow: 'hidden',
              }}
            >
              <LinearGradient
                colors={[C.primary, '#5B2D99']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{
                  fontFamily: 'PlusJakartaSans_700Bold',
                  fontSize: 13,
                  color: '#fff',
                }}>
                  {iniciaisNome(user?.nome ?? 'U')}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </MotiView>

        {/* ── Pílula de data ── */}
        <MotiView
          from={{ opacity: 0, translateY: -4 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 400, delay: 60 }}
          style={{ marginHorizontal: 24, marginBottom: 16 }}
        >
          <TouchableOpacity
            onPress={() => router.push('/(empresa)/agenda' as any)}
            style={{
              backgroundColor: C.surface,
              borderWidth: 1,
              borderColor: C.border,
              borderRadius: 14,
              padding: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              shadowColor: C.primary,
              shadowOpacity: 0.05,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 2 },
              elevation: 2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{
                width: 30, height: 30,
                backgroundColor: C.primarySoft,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <Calendar size={14} color={C.primaryTexto} strokeWidth={2} />
              </View>
              <View>
                <Text style={{
                  fontFamily: 'PlusJakartaSans_600SemiBold',
                  fontSize: 13,
                  color: C.text,
                }}>
                  {dataCapitalizada}
                </Text>
                <Text style={{
                  fontFamily: 'PlusJakartaSans_400Regular',
                  fontSize: 11,
                  color: C.text3,
                  marginTop: 1,
                }}>
                  {agendamentosHoje.length} atendimentos hoje
                </Text>
              </View>
            </View>
            <Text style={{
              fontFamily: 'PlusJakartaSans_600SemiBold',
              fontSize: 11,
              color: C.accent,
            }}>
              Ver agenda
            </Text>
          </TouchableOpacity>
        </MotiView>

        {/* ── Navegação de mês (nunca o futuro) ── */}
        {podeVerFinanceiro && (
          <View style={{ marginHorizontal: 24, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity onPress={() => setMesSolicitado(nav.anterior)} accessibilityLabel="Mês anterior" style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
              <ChevronLeft size={14} color={C.text3} strokeWidth={2.4} />
            </TouchableOpacity>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.text3, textTransform: 'uppercase', letterSpacing: 1.2 }}>
              {rotuloMesAno(nav.chave)}
            </Text>
            {nav.seguinte ? (
              <TouchableOpacity onPress={() => setMesSolicitado(nav.seguinte)} accessibilityLabel="Próximo mês" style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
                <ChevronRight size={14} color={C.text3} strokeWidth={2.4} />
              </TouchableOpacity>
            ) : <View style={{ width: 26 }} />}
            {!nav.isMesAtual && (
              <TouchableOpacity onPress={() => setMesSolicitado(null)} style={{ backgroundColor: C.primarySoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: C.accent }}>Hoje</Text>
              </TouchableOpacity>
            )}
            {trocaMes.aviso && (
              <View accessibilityRole="progressbar" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 4, flexShrink: 1 }}>
                <ActivityIndicator size="small" color={C.text4} />
                <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 10, color: C.text4, flexShrink: 1 }}>
                  {trocaMes.aviso}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ── Card hero receita ── */}
        {podeVerFinanceiro && (
          <MotiView
            from={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: opacidadeMes, scale: 1 }}
            transition={{ type: 'timing', duration: 450, delay: 100 }}
            style={{ marginHorizontal: 24, marginBottom: 12 }}
          >
            <TiltCard>
            <TouchableOpacity
              onPress={() => router.push('/(empresa)/financeiro' as any)}
              activeOpacity={0.92}
            >
              <LinearGradient
                colors={['#2C1654', '#3D1F72']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                onLayout={e => setLarguraHero(e.nativeEvent.layout.width)}
                style={{
                  borderRadius: 20,
                  padding: 22,
                  overflow: 'hidden',
                  shadowColor: '#1A0A3C',
                  shadowOpacity: 0.25,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 6 },
                  elevation: 8,
                }}
              >
                <Text style={{
                  fontFamily: 'PlusJakartaSans_500Medium',
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.5)',
                  letterSpacing: 1.5,
                  textTransform: 'uppercase',
                  marginBottom: 8,
                }}>
                  {nav.isFuturo ? 'Receita prevista' : 'Receita do Mês'} · {rotuloMesAno(mesDosNumeros)}
                </Text>

                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{
                  fontFamily: 'PlusJakartaSans_700Bold',
                  fontSize: 44,
                  color: '#fff',
                  lineHeight: 48,
                  letterSpacing: -1,
                  marginBottom: 10,
                }}>{nav.isFuturo
                  ? (receitaPrevista === null ? '—' : formatarMoeda(receitaPrevista))
                  : financeiroPronto ? formatarMoeda(receitaMes) : '—'}</SecretText>
                {nav.isFuturo && (
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>
                    Soma do que já está agendado até agora. Muda conforme entram novos horários.
                  </Text>
                )}

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {variacaoReceitaMes !== null && !nav.isFuturo && (
                    <View style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: 'rgba(255,255,255,0.1)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.08)',
                      borderRadius: 20,
                      paddingVertical: 4,
                      paddingHorizontal: 10,
                    }}>
                      {variacaoReceitaMes >= 0
                        ? <TrendingUp size={10} color="#A8F0D4" strokeWidth={2.5} />
                        : <TrendingDown size={10} color="#F4B8CE" strokeWidth={2.5} />}
                      <Text style={{
                        fontFamily: 'PlusJakartaSans_700Bold',
                        fontSize: 11,
                        color: variacaoReceitaMes >= 0 ? '#A8F0D4' : '#F4B8CE',
                      }}>
                        <SecretText>{`${variacaoReceitaMes >= 0 ? '+' : ''}${variacaoReceitaMes}%`}</SecretText> vs mês anterior
                      </Text>
                    </View>
                  )}
                  <Text style={{
                    fontFamily: 'PlusJakartaSans_600SemiBold',
                    fontSize: 11,
                    color: 'rgba(255,255,255,0.6)',
                  }}>
                    Lucro <SecretText>{financeiroPronto ? formatarMoeda(kpisMes.lucro) : '—'}</SecretText>
                  </Text>
                  <Text style={{
                    fontFamily: 'PlusJakartaSans_400Regular',
                    fontSize: 11,
                    color: 'rgba(255,255,255,0.35)',
                  }}>
                    Toque para detalhes
                  </Text>
                </View>
                {kpisMes.mesesComFechamento.length > 0 && (
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: 'rgba(255,255,255,0.45)', marginTop: 8 }}>
                    Mês com fechamento importado — o gráfico diário mostra só os lançamentos ao vivo.
                  </Text>
                )}
                <View pointerEvents="none" style={{ position: 'absolute', right: 16, bottom: 10 }}>
                  {/* Largura segue o cartão (40%, máx. 200) para não passar por cima do texto em tela estreita */}
                  <SparkLinha dados={sparkline} largura={larguraHero > 0 ? Math.min(200, Math.round(larguraHero * 0.4)) : 120} />
                </View>
              </LinearGradient>
            </TouchableOpacity>
            </TiltCard>
          </MotiView>
        )}

        {/* ── Erro ao carregar: nunca mostrar zeros no lugar dos números ── */}
        {isError && (
          <TouchableOpacity
            onPress={() => refetch()}
            activeOpacity={0.8}
            style={{ marginHorizontal: 24, marginBottom: 12, backgroundColor: C.roseSoft, borderWidth: 1, borderColor: C.rose, borderRadius: 14, padding: 12 }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.rose, marginBottom: 2 }}>
              Não foi possível carregar o painel
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text2 }}>
              {erro?.message ?? 'Falha ao buscar alguns dados'} · Toque para tentar de novo
            </Text>
          </TouchableOpacity>
        )}

        {/* ── KPIs do mês (mesma lista do web) ── */}
        {podeVerFinanceiro && financeiroPronto && (
          <View style={{ marginHorizontal: 24, marginBottom: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8, opacity: opacidadeMes }}>
            {cartoesMes.map(c => {
              const cor = c.tom === 'negativo' ? C.rose : c.tom === 'alerta' ? C.amberTexto : C.primaryTexto;
              return (
                <View key={c.id} style={{ width: '48%', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 12 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>{c.rotulo}</Text>
                  <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: cor }}>{c.valor}</SecretText>
                  {c.delta !== null && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 10, color: c.delta >= 0 ? C.greenTexto : C.rose, marginTop: 4 }}>
                      {c.delta >= 0 ? '▲' : '▼'} {Math.abs(c.delta)}%
                    </Text>
                  )}
                  {c.sub && (
                    <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: c.subDestaque ? 'PlusJakartaSans_600SemiBold' : 'PlusJakartaSans_400Regular', fontSize: 10, color: c.subDestaque ? C.amberTexto : C.text4, marginTop: 4 }}>{c.sub}</SecretText>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* ── KPIs mini ── */}
        <MotiView
          from={{ opacity: 0, translateY: 6 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 400, delay: 160 }}
          style={{
            marginHorizontal: 24,
            marginBottom: 20,
            flexDirection: 'row',
            gap: 8,
          }}
        >
          {/* Agendamentos hoje */}
          <View style={{
            flex: 1,
            backgroundColor: C.surface,
            borderWidth: 1,
            borderColor: C.border,
            borderRadius: 16,
            padding: 14,
            shadowColor: C.primary,
            shadowOpacity: 0.04,
            shadowRadius: 6,
            elevation: 1,
          }}>
            <Text style={{
              fontFamily: 'PlusJakartaSans_500Medium',
              fontSize: 9,
              color: C.text3,
              textTransform: 'uppercase',
              letterSpacing: 1,
              marginBottom: 8,
            }}>
              Hoje
            </Text>
            <Text style={{
              fontFamily: 'PlusJakartaSans_700Bold',
              fontSize: 28,
              color: C.text,
              lineHeight: 30,
              marginBottom: 4,
            }}>
              {agendamentosHoje.length}
            </Text>
            <Text style={{
              fontFamily: 'PlusJakartaSans_400Regular',
              fontSize: 10,
              color: C.text3,
            }}>
              agendamentos
            </Text>
          </View>

          {/* Receita hoje */}
          {podeVerFinanceiro && (
          <View style={{
            flex: 1,
            backgroundColor: C.surface,
            borderWidth: 1,
            borderColor: C.border,
            borderRadius: 16,
            padding: 14,
            shadowColor: C.primary,
            shadowOpacity: 0.04,
            shadowRadius: 6,
            elevation: 1,
          }}>
            <Text style={{
              fontFamily: 'PlusJakartaSans_500Medium',
              fontSize: 9,
              color: C.text3,
              textTransform: 'uppercase',
              letterSpacing: 1,
              marginBottom: 8,
            }}>
              Receita Hoje
            </Text>
            <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{
              fontFamily: 'PlusJakartaSans_700Bold',
              fontSize: 20,
              color: C.greenTexto,
              lineHeight: 22,
              marginBottom: 4,
            }}>{hojePronto ? formatarMoeda(receitaHoje) : '—'}</SecretText>
            <View style={{
              backgroundColor: C.greenSoft,
              borderRadius: 6,
              paddingHorizontal: 6,
              paddingVertical: 2,
              alignSelf: 'flex-start',
            }}>
              <Text style={{
                fontFamily: 'PlusJakartaSans_700Bold',
                fontSize: 9,
                color: C.greenTexto,
              }}>
                confirmada
              </Text>
            </View>
          </View>

          )}

          {/* Comissões pendentes */}
          {podeVerFinanceiro && (
          <View style={{
            flex: 1,
            backgroundColor: C.surface,
            borderWidth: 1,
            borderColor: C.border,
            borderRadius: 16,
            padding: 14,
            shadowColor: C.primary,
            shadowOpacity: 0.04,
            shadowRadius: 6,
            elevation: 1,
          }}>
            <Text style={{
              fontFamily: 'PlusJakartaSans_500Medium',
              fontSize: 9,
              color: C.text3,
              textTransform: 'uppercase',
              letterSpacing: 1,
              marginBottom: 8,
            }}>
              Comissões
            </Text>
            <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{
              fontFamily: 'PlusJakartaSans_700Bold',
              fontSize: 20,
              color: C.amberTexto,
              lineHeight: 22,
              marginBottom: 4,
            }}>{comissoesPendentesPronto ? formatarMoeda(comissoesPendentes.total) : '—'}</SecretText>
            <View style={{
              backgroundColor: C.amberSoft,
              borderRadius: 6,
              paddingHorizontal: 6,
              paddingVertical: 2,
              alignSelf: 'flex-start',
            }}>
              <Text style={{
                fontFamily: 'PlusJakartaSans_700Bold',
                fontSize: 9,
                color: C.amberTexto,
              }}>
                pendente
              </Text>
            </View>
          </View>
          )}
        </MotiView>

        {/* ── Clientes agendadas (mesma regra do web: pessoas diferentes, sem cancelados) ── */}
        {podeVerFinanceiro && (
          <View style={{ marginHorizontal: 24, marginBottom: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <CalendarPlus size={17} color={C.primaryTexto} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 1 }}>
                Clientes agendadas · {rotuloMesAno(nav.chave)}
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 2 }}>
                {agendadas === null ? ' '
                  : nav.isMesAtual ? `${agendadas.dia.clientes} hoje · ${agendadas.semana.clientes} nesta semana`
                  : nav.isFuturo ? 'Agendadas até agora' : 'No mês'}
              </Text>
            </View>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, color: C.primaryTexto }}>
              {agendadas === null ? '—' : agendadas.mes.clientes}
            </Text>
          </View>
        )}

        {/* ── Meta do mês ── */}
        {podeVerFinanceiro && metaPronta && meta.temMeta && (
          <View style={{ opacity: opacidadeMes, marginHorizontal: 24, marginBottom: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 1 }}>Meta do mês</Text>
              <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text2 }}>{formatarMoeda(kpisMes.bruto)} / {formatarMoeda(metaValor)}</SecretText>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.primarySoft, overflow: 'hidden' }}>
              <View style={{ height: 8, borderRadius: 4, width: `${meta.percentual}%`, backgroundColor: meta.atingida ? C.green : C.accent }} />
            </View>
            <SecretText style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: C.text3, marginTop: 6 }}>{rotuloProgressoMeta(meta, formatarMoeda)}</SecretText>
          </View>
        )}

        {/* ── Ações rápidas ── */}
        <MotiView
          from={{ opacity: 0, translateY: 6 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 400, delay: 200 }}
        >
          <Text style={{
            fontFamily: 'PlusJakartaSans_600SemiBold',
            fontSize: 11,
            color: C.text3,
            textTransform: 'uppercase',
            letterSpacing: 1.5,
            marginHorizontal: 24,
            marginBottom: 10,
          }}>
            Ações rápidas
          </Text>

          <View style={{
            marginHorizontal: 24,
            flexDirection: 'row',
            gap: 8,
            marginBottom: 20,
          }}>
            {[
              { icon: Calendar, label: 'Agendar', bg: C.primarySoft, color: C.primaryTexto, route: '/(empresa)/novo-agendamento' },
              { icon: FileText, label: 'Comanda', bg: C.roseSoft, color: C.rose, route: '/(empresa)/nova-comanda' },
              { icon: User, label: 'Cliente', bg: C.greenSoft, color: C.greenTexto, route: '/(empresa)/novo-cliente' },
              { icon: DollarSign, label: 'Despesa', bg: C.amberSoft, color: C.amberTexto, route: '/(empresa)/nova-despesa' },
            ].map(({ icon: Icon, label, bg, color, route }) => (
              <TouchableOpacity
                key={label}
                onPress={() => router.push(route as any)}
                style={{
                  flex: 1,
                  backgroundColor: C.surface,
                  borderWidth: 1,
                  borderColor: C.border,
                  borderRadius: 14,
                  paddingVertical: 14,
                  paddingHorizontal: 6,
                  alignItems: 'center',
                  gap: 7,
                  shadowColor: C.primary,
                  shadowOpacity: 0.04,
                  shadowRadius: 6,
                  elevation: 1,
                }}
              >
                <View style={{
                  width: 34, height: 34,
                  borderRadius: 10,
                  backgroundColor: bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <Icon size={16} color={color} strokeWidth={2} />
                </View>
                <Text style={{
                  fontFamily: 'PlusJakartaSans_600SemiBold',
                  fontSize: 9,
                  color: C.text2,
                  textAlign: 'center',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                }}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </MotiView>

        {/* ── Agenda de hoje ── */}
        <MotiView
          from={{ opacity: 0, translateY: 8 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 400, delay: 240 }}
        >
          <View style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginHorizontal: 24,
            marginBottom: 12,
          }}>
            <Text style={{
              fontFamily: 'Fraunces_600SemiBold',
              fontSize: 20,
              color: C.text,
            }}>
              Agenda de Hoje
            </Text>
            <TouchableOpacity onPress={() => router.push('/(empresa)/agenda' as any)}>
              <Text style={{
                fontFamily: 'PlusJakartaSans_600SemiBold',
                fontSize: 11,
                color: C.accent,
              }}>
                Ver todos
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ marginHorizontal: 24, gap: 6 }}>
            {agendamentosHoje.length === 0 ? (
              <View style={{
                backgroundColor: C.surface,
                borderWidth: 1,
                borderColor: C.border,
                borderRadius: 16,
                padding: 20,
                alignItems: 'center',
              }}>
                <Calendar size={24} color={C.text4} strokeWidth={1.5} />
                <Text style={{
                  fontFamily: 'PlusJakartaSans_400Regular',
                  fontSize: 13,
                  color: C.text3,
                  marginTop: 8,
                }}>
                  Nenhum agendamento para hoje
                </Text>
              </View>
            ) : (
              agendamentosHoje.map((ag, i) => {
                const hora = horaBRT(ag.data_hora_inicio);
                const ampm = Number(hora.split(':')[0]) < 12 ? 'AM' : 'PM';
                const statusCfg = STATUS_CONFIG[ag.status] ?? STATUS_CONFIG.agendado;
                const [c1, c2] = avatarColors(ag.cliente?.nome ?? 'A');

                return (
                  <MotiView
                    key={ag.id}
                    from={{ opacity: 0, translateX: -8 }}
                    animate={{ opacity: 1, translateX: 0 }}
                    transition={{ type: 'timing', duration: 350, delay: 260 + i * 60 }}
                  >
                    <TouchableOpacity
                      onPress={() => router.push(`/(empresa)/agendamento/${ag.id}` as any)}
                      style={{
                        backgroundColor: C.surface,
                        borderWidth: 1,
                        borderColor: i === 0 ? C.accent + '40' : C.border,
                        borderLeftWidth: i === 0 ? 3 : 1,
                        borderLeftColor: i === 0 ? C.accent : C.border,
                        borderRadius: 16,
                        padding: 14,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        shadowColor: C.primary,
                        shadowOpacity: 0.04,
                        shadowRadius: 6,
                        elevation: 1,
                      }}
                    >
                      {/* Hora */}
                      <View style={{ minWidth: 42, alignItems: 'center' }}>
                        <Text style={{
                          fontFamily: 'PlusJakartaSans_700Bold',
                          fontSize: 13,
                          color: C.text,
                          lineHeight: 16,
                        }}>
                          {hora}
                        </Text>
                        <Text style={{
                          fontFamily: 'PlusJakartaSans_400Regular',
                          fontSize: 9,
                          color: C.text3,
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                        }}>
                          {ampm}
                        </Text>
                      </View>

                      {/* Divisor */}
                      <View style={{ width: 1, height: 32, backgroundColor: C.border }} />

                      {/* Avatar */}
                      <LinearGradient
                        colors={[c1, c2]}
                        style={{
                          width: 32, height: 32,
                          borderRadius: 10,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{
                          fontFamily: 'PlusJakartaSans_700Bold',
                          fontSize: 11,
                          color: '#fff',
                        }}>
                          {iniciaisNome(ag.cliente?.nome ?? 'CL')}
                        </Text>
                      </LinearGradient>

                      {/* Info */}
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: 'PlusJakartaSans_600SemiBold',
                            fontSize: 13,
                            color: C.text,
                            marginBottom: 2,
                          }}
                        >
                          {ag.cliente?.nome}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: 'PlusJakartaSans_400Regular',
                            fontSize: 11,
                            color: C.text3,
                          }}
                        >
                          {ag.servico?.nome} · {ag.profissional?.nome}
                        </Text>
                      </View>

                      {/* Valor + status */}
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{
                          fontFamily: 'PlusJakartaSans_700Bold',
                          fontSize: 13,
                          color: C.text,
                          marginBottom: 4,
                        }}>
                          <SecretText>{formatarMoeda(ag.valor)}</SecretText>
                        </Text>
                        <View style={{
                          backgroundColor: statusCfg.bg,
                          borderRadius: 6,
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                        }}>
                          <Text style={{
                            fontFamily: 'PlusJakartaSans_700Bold',
                            fontSize: 9,
                            color: statusCfg.text,
                            textTransform: 'uppercase',
                            letterSpacing: 0.3,
                          }}>
                            {statusCfg.label}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  </MotiView>
                );
              })
            )}
          </View>
        </MotiView>

        {/* ── Reconquistar / Aniversariantes ── */}
        {podeVerFinanceiro && reconquista.length > 0 && (
          <View style={{ marginTop: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 24, marginBottom: 12 }}>
              <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 20, color: C.text }}>Reconquistar</Text>
              <View style={{ backgroundColor: C.roseSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: C.rose }}>{reconquista.length}</Text>
              </View>
            </View>
            <View style={{ marginHorizontal: 24, gap: 6 }}>
              {reconquista.map(c => (
                <TouchableOpacity key={c.clienteId} onPress={() => router.push(`/(empresa)/cliente/${c.clienteId}` as any)}
                  style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 30, height: 30, backgroundColor: C.roseSoft, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                    <UserMinus size={14} color={C.rose} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text }}>{c.nome}</Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3, marginTop: 1 }}>Sem visita há {c.diasSemVisita} dias</Text>
                  </View>
                  <ChevronRight size={14} color={C.text4} strokeWidth={2} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {podeVerFinanceiro && aniversariantes.length > 0 && (
          <View style={{ marginTop: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 24, marginBottom: 12 }}>
              <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 20, color: C.text }}>Aniversariantes</Text>
              <View style={{ backgroundColor: C.primarySoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: C.accent }}>{aniversariantes.length}</Text>
              </View>
            </View>
            <View style={{ marginHorizontal: 24, gap: 6 }}>
              {aniversariantes.map(c => (
                <TouchableOpacity key={c.id} onPress={() => router.push(`/(empresa)/cliente/${c.id}` as any)}
                  style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 30, height: 30, backgroundColor: C.primarySoft, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                    <Cake size={14} color={C.accent} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text }}>{c.nome}</Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3, marginTop: 1 }}>
                      {`${c.dataAniversario.slice(8, 10)}/${c.dataAniversario.slice(5, 7)} · ${c.rotulo}`}
                    </Text>
                  </View>
                  <ChevronRight size={14} color={C.text4} strokeWidth={2} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* ── Alertas ── */}
        {((podeVerEstoque && estoqueBaixo.length > 0) || (podeVerFinanceiro && comissoesPendentes.quantidade > 0) || (podeVerFinanceiro && despesasVencendo.length > 0) || (podeFecharComanda && comandasNaoFechadas.quantidade > 0)) && (
          <MotiView
            from={{ opacity: 0, translateY: 8 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={{ type: 'timing', duration: 400, delay: 320 }}
          >
            <View style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginHorizontal: 24,
              marginTop: 20,
              marginBottom: 12,
            }}>
              <Text style={{
                fontFamily: 'Fraunces_600SemiBold',
                fontSize: 20,
                color: C.text,
              }}>
                Alertas
              </Text>
            </View>

            <View style={{ marginHorizontal: 24, gap: 6 }}>
              {podeVerEstoque && (
                estoqueBaixo.map((produto) => (
                  <TouchableOpacity
                    key={produto.id}
                    onPress={() => router.push('/(empresa)/estoque' as any)}
                    style={{
                      backgroundColor: C.amberSoft,
                      borderWidth: 1,
                      borderColor: 'rgba(180,83,9,0.12)',
                      borderRadius: 14,
                      padding: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <View style={{
                      width: 30, height: 30,
                      backgroundColor: 'rgba(180,83,9,0.1)',
                      borderRadius: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <AlertTriangle size={14} color={C.amberTexto} strokeWidth={2} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{
                        fontFamily: 'PlusJakartaSans_600SemiBold',
                        fontSize: 12,
                        color: C.amberTexto,
                        lineHeight: 16,
                      }}>
                        Estoque baixo: {produto.nome}
                      </Text>
                      <Text style={{
                        fontFamily: 'PlusJakartaSans_400Regular',
                        fontSize: 10,
                        color: C.text3,
                        marginTop: 1,
                      }}>
                        {produto.estoque_atual} un. restantes · mínimo: {produto.estoque_minimo}
                      </Text>
                    </View>
                    <ChevronRight size={14} color={C.amberTexto} strokeWidth={2} />
                  </TouchableOpacity>
                ))
              )}

              {podeVerFinanceiro && despesasVencendo.map(d => (
                <TouchableOpacity
                  key={d.id}
                  onPress={() => router.push('/(empresa)/financeiro' as any)}
                  style={{ backgroundColor: C.roseSoft, borderWidth: 1, borderColor: 'rgba(212,96,138,0.15)', borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                >
                  <View style={{ width: 30, height: 30, backgroundColor: 'rgba(212,96,138,0.12)', borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                    <DollarSign size={14} color={C.rose} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.rose, lineHeight: 16 }}>{d.descricao}</Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3, marginTop: 1 }}>
                      Vence {d.data_vencimento.slice(8, 10)}/{d.data_vencimento.slice(5, 7)} · <SecretText>{formatarMoeda(Number(d.valor))}</SecretText>
                    </Text>
                  </View>
                  <ChevronRight size={14} color={C.rose} strokeWidth={2} />
                </TouchableOpacity>
              ))}

              {podeFecharComanda && comandasNaoFechadas.quantidade > 0 && comandasNaoFechadas.maisAntiga && (
                <TouchableOpacity
                  onPress={() => router.push(`/(empresa)/agendamento/${comandasNaoFechadas.maisAntiga!.id}` as any)}
                  style={{
                    backgroundColor: C.roseSoft,
                    borderWidth: 1,
                    borderColor: 'rgba(212,96,138,0.15)',
                    borderRadius: 14,
                    padding: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <View style={{
                    width: 30, height: 30,
                    backgroundColor: 'rgba(212,96,138,0.12)',
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Receipt size={14} color={C.rose} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{
                      fontFamily: 'PlusJakartaSans_600SemiBold',
                      fontSize: 12,
                      color: C.rose,
                      lineHeight: 16,
                    }}>
                      <SecretText>{comandasNaoFechadas.quantidade}</SecretText>{' '}
                      {comandasNaoFechadas.quantidade === 1 ? 'comanda não fechada' : 'comandas não fechadas'}
                    </Text>
                    <Text style={{
                      fontFamily: 'PlusJakartaSans_400Regular',
                      fontSize: 10,
                      color: C.text3,
                      marginTop: 1,
                    }}>
                      Mais antiga: {rotuloDataHoraBRT(comandasNaoFechadas.maisAntiga.data_hora_inicio)}
                    </Text>
                  </View>
                  <ChevronRight size={14} color={C.rose} strokeWidth={2} />
                </TouchableOpacity>
              )}

              {podeVerFinanceiro && comissoesPendentes.quantidade > 0 && (
                <TouchableOpacity
                  onPress={() => router.push('/(empresa)/comissoes' as any)}
                  style={{
                    backgroundColor: C.primarySoft,
                    borderWidth: 1,
                    borderColor: 'rgba(155,111,232,0.12)',
                    borderRadius: 14,
                    padding: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <View style={{
                    width: 30, height: 30,
                    backgroundColor: 'rgba(155,111,232,0.1)',
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <DollarSign size={14} color={C.accent} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{
                      fontFamily: 'PlusJakartaSans_600SemiBold',
                      fontSize: 12,
                      color: C.primaryTexto,
                      lineHeight: 16,
                    }}>
                      <SecretText>{comissoesPendentes.quantidade}</SecretText> comissões pendentes de pagamento
                    </Text>
                    <Text style={{
                      fontFamily: 'PlusJakartaSans_400Regular',
                      fontSize: 10,
                      color: C.text3,
                      marginTop: 1,
                    }}>
                      Total: <SecretText>{comissoesPendentesPronto ? formatarMoeda(comissoesPendentes.total) : '—'}</SecretText>
                    </Text>
                  </View>
                  <ChevronRight size={14} color={C.accent} strokeWidth={2} />
                </TouchableOpacity>
              )}
            </View>
          </MotiView>
        )}
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Dashboard);
