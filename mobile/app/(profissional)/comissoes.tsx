import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, 
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView } from 'moti';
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
import {
  PERIODOS_COMISSAO, limitesPeriodoComissao, rotuloPeriodoComissao, hojeBRT, rotuloDataHoraBRT,
  type PeriodoComissao,
} from '@shared/periodos';
import { FILTROS_COMISSAO, filtrarComissoes, type FiltroComissao } from '@shared/comissoes';

import { SmoothTabs } from '@/components/SmoothTabs';
import { SecretText } from '@/components/Secret';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import {
  useComissoesProfissional, useResumoComissoes,
  type ComissaoItem,
} from '@/hooks/useProfissional';
import { formatarMoeda } from '@shared/moeda';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';

// ── Constantes ───────────────────────────────────────────────


// ── Card de comissão ─────────────────────────────────────────

function ComissaoCard({ item, index }: { item: ComissaoItem; index: number }) {
  const { C } = useTema();
  const pago = item.status === 'pago';

  return (
    <MotiView
      from={{ opacity: 0, translateY: 4 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 280, delay: index * 40 }}
    >
      <View style={{
        backgroundColor: C.surface,
        borderWidth: 1, borderColor: C.border,
        borderRadius: 16, padding: 14,
        shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
      }}>
        {/* Header: cliente + data */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text, flex: 1 }} numberOfLines={1}>
            {item.clienteNome}
          </Text>
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginLeft: 8 }}>
            {rotuloDataHoraBRT(item.dataAtendimento ?? item.criadaEm)}
          </Text>
        </View>

        {/* Serviço */}
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginBottom: 10 }} numberOfLines={1}>
          {item.servicoNome}
        </Text>

        {/* Footer: cálculo + status */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Cálculo transparente */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>
              Bruto <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text2 }}>{formatarMoeda(item.valorServico)}</SecretText>
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>×</Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.accent }}>
              {item.percentual}%
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>=</Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: C.greenTexto, letterSpacing: -0.5 }}>
              <SecretText>{formatarMoeda(item.valorComissao)}</SecretText>
            </Text>
          </View>

          {/* Status */}
          <View style={{
            backgroundColor: pago ? C.greenSoft : C.amberSoft,
            borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3,
          }}>
            <Text style={{
              fontFamily: 'PlusJakartaSans_700Bold',
              fontSize: 9, textTransform: 'uppercase',
              color: pago ? C.greenTexto : C.amberTexto,
              letterSpacing: 0.3,
            }}>
              {pago ? 'Pago' : 'Pendente'}
            </Text>
          </View>
        </View>
      </View>
    </MotiView>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Comissoes() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();

  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  // Períodos de calendário em Brasília, iguais ao web (nunca o futuro).
  const l = limitesPeriodoComissao(periodo, hojeBRT(), deslocamento);
  const rotulo = rotuloPeriodoComissao(periodo, l);
  const podeAvancar = deslocamento < 0;

  const { data: itens = [], isLoading, isError: erroLista, error: errLista, refetch } = useComissoesProfissional(l);
  const { data: resumo, isLoading: carregandoResumo, isError: erroResumo, error: errResumo, refetch: refetchResumo } = useResumoComissoes(l);
  const comissoes = filtrarComissoes(itens, filtro);
  const erro = erroResumo || erroLista;
  // Sem número (erro, carregando ou sem resumo): "—", nunca zeros enganosos.
  const semNumero = erro || isLoading || carregandoResumo || !resumo;
  // Nunca mostrar R$ 0 no lugar dos números quando a consulta falha.
  const fmtRes = (n: number) => (semNumero ? '—' : formatarMoeda(n));
  const numRes = (n: number) => (semNumero ? '—' : String(n));

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => { refetch(); refetchResumo(); }, [refetch, refetchResumo]);

  if (!fontsLoaded) return null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        {/* ── Header padrão (2026-12) ── */}
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 24 }}>
          <CabecalhoTela rotulo="Minha conta" titulo="Minhas comissões" marginBottom={12} />
        </View>

        {/* ── Período ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 24, gap: 6 }}>
          {PERIODOS_COMISSAO.map(p => {
            const ativo = periodo === p.key;
            return (
              <TouchableOpacity key={p.key} onPress={() => { setPeriodo(p.key as PeriodoComissao); setDeslocamento(0); }}
                style={{ height: 32, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: ativo ? C.primary : 'transparent' }}>
                <Text style={{ fontFamily: ativo ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_600SemiBold', fontSize: 12, color: ativo ? '#fff' : C.text3 }}>{p.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ── Navegação do período (nunca o futuro) ── */}
        <View style={{ marginHorizontal: 24, marginBottom: 16, flexDirection: 'row' }}>
          <SeletorMes rotulo={rotulo}
            onAnterior={() => setDeslocamento(d => d - 1)}
            onSeguinte={podeAvancar ? () => setDeslocamento(d => d + 1) : null} />
        </View>

        {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
        {erro && (
          <TouchableOpacity
            onPress={() => { refetch(); refetchResumo(); }}
            activeOpacity={0.8}
            style={{ marginHorizontal: 24, marginBottom: 12, backgroundColor: C.redSoft, borderWidth: 1, borderColor: C.red, borderRadius: 14, padding: 12 }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.redTexto, marginBottom: 2 }}>
              Não foi possível carregar suas comissões
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text2 }}>
              {[errResumo, errLista].filter(Boolean).map(e => (e as Error).message).join(" · ") || "Falha ao buscar os dados"} · Tentar de novo
            </Text>
          </TouchableOpacity>
        )}

        {/* ── Destaque: bruto produzido e comissão do período (padrão 2026-12, igual ao web) ── */}
        <MotiView
          from={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'timing', duration: 400, delay: 100 }}
          style={{ marginHorizontal: 24, marginBottom: 10 }}
        >
          <LinearGradient
            colors={['#2C1654', '#4A2A86']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ borderRadius: 20, padding: 18, flexDirection: 'row', gap: 12 }}
          >
            {[
              { label: 'Bruto produzido', value: fmtRes(resumo?.faturamentoBruto ?? 0) },
              { label: 'Total comissão', value: fmtRes(resumo?.total ?? 0) },
            ].map((k) => (
              <View key={k.label} style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 10, color: 'rgba(255,255,255,0.6)', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 }}>
                  {k.label}
                </Text>
                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: '#fff', letterSpacing: -0.5 }}>{k.value}</SecretText>
              </View>
            ))}
          </LinearGradient>
        </MotiView>

        {/* ── KPIs (2 × 2) ── */}
        <MotiView
          from={{ opacity: 0, translateY: 6 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 380, delay: 140 }}
          style={{ marginHorizontal: 24, marginBottom: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {[
            { label: 'Recebido', value: fmtRes(resumo?.pago ?? 0), color: C.greenTexto },
            { label: 'A receber', value: fmtRes(resumo?.pendente ?? 0), color: C.amberTexto },
            { label: 'Atendimentos', value: numRes(resumo?.atendimentos ?? 0), color: C.primaryTexto },
            { label: 'Comissão média', value: fmtRes(resumo?.ticketMedio ?? 0), color: C.primaryTexto },
          ].map((k) => (
            <View key={k.label} style={{
              width: '48.5%', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
              borderRadius: 16, padding: 12,
            }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9.5, color: C.text3, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 }}>
                {k.label}
              </Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, color: k.color, letterSpacing: -0.5 }}>
                {k.value}
              </SecretText>
            </View>
          ))}
        </MotiView>

        {/* ── Filtros ── */}
        <SmoothTabs
          tabs={FILTROS_COMISSAO}
          active={filtro}
          onChange={key => setFiltro(key as FiltroComissao)}
          activeColor={C.primary}
          trackBg={C.surface}
          trackBorder={C.border}
          inactiveTextColor={C.text3}
          style={{ marginHorizontal: 24, marginBottom: 16 }}
        />

        {/* ── Lista ── */}
        <View style={{ paddingHorizontal: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 18, color: C.text }}>
              {semNumero ? '—' : comissoes.length} {filtro === 'todas' ? 'comissões' : filtro === 'pendentes' ? 'pendentes' : 'pagas'}
            </Text>
          </View>

          {semNumero ? (isLoading && !erro ? <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>Carregando…</Text> : null) : comissoes.length === 0 ? (
            <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 24, alignItems: 'center' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>
                Nenhuma comissão neste período.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              {comissoes.map((item, i) => (
                <ComissaoCard key={item.id} item={item} index={i} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Comissoes);
