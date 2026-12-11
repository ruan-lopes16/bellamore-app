import { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, TextInput, useWindowDimensions, Alert,
} from 'react-native';
import Svg, { Rect, G, Text as SvgText } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { ChevronDown, Star } from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useRelatorios, useInicioDosRegistros } from '@/hooks/useRelatorios';
import { usePermissoes } from '@/lib/permissions';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import {
  PERIODOS_RELATORIO, ROTULO_COMPARACAO, rotuloDoPeriodo, hojeBRT, rotuloDataBR, chaveDiaBRT, type PeriodoRelatorio,
} from '@shared/periodos';
import {
  ABAS_RELATORIO, cartoesKpiRelatorio, linhasResumoFinanceiro, rotulosEixoVisiveis, type AbaRelatorio, type CartaoKpiRelatorio,
} from '@shared/relatorios';
import { textoConfirmarPagamento, type ComissoesDaProfissional } from '@shared/comissoes';
import { notaAvulsasNoFechamento, variacaoPercentual } from '@shared/kpis-financeiros';
import { SecretText } from '@/components/Secret';
import { SmoothTabs } from '@/components/SmoothTabs';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { definicaoRelatorio } from '@shared/exportacao/relatorios';
import { formatarMoeda } from '@shared/moeda';
import { comTemaDoUsuario, useTema, BarraDeStatus } from '@/lib/tema';
import { SkNumeros, SkLista } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────

/** Máscara DD/MM/AAAA aplicada ao digitar — mesmo padrão usado em nova-despesa.tsx */
function mascaraData(v: string) {
  const n = v.replace(/\D/g, '').slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}

/** 'DD/MM/AAAA' → 'yyyy-MM-dd'; null enquanto a digitação estiver incompleta ou se a data não existe (ex.: 31/02). */
function paraIsoBR(v: string): string | null {
  const p = v.split('/');
  if (p.length !== 3 || p[0].length !== 2 || p[1].length !== 2 || p[2].length !== 4) return null;
  const iso = `${p[2]}-${p[1]}-${p[0]}`;
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  // Data impossível (31/02) não pode rolar para o mês seguinte: confere ida e volta.
  const [y, m, dia] = [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  if (y !== Number(p[2]) || m !== Number(p[1]) || dia !== Number(p[0])) return null;
  return iso;
}

// ── Helpers ──────────────────────────────────────────────────

/** Moeda completa (sem abreviar "k"), igual ao web. */
function initials(nome: string) {
  return nome.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}

// ── Avatar colorido ───────────────────────────────────────────

function Avatar({ nome }: { nome: string; index: number }) {
  const { C } = useTema();
  return (
    <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11.5, color: C.primaryTexto }}>
        {initials(nome)}
      </Text>
    </View>
  );
}

// ── Blocos reutilizáveis ─────────────────────────────────────

function Secao({ titulo, extra, children }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14.5, color: C.text }}>{titulo}</Text>
        {extra}
      </View>
      {children}
    </View>
  );
}

function Vazio({ texto }: { texto: string }) {
  const { C } = useTema();
  return (
    <View style={{ padding: 20, alignItems: 'center' }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3, textAlign: 'center' }}>{texto}</Text>
    </View>
  );
}

function CartaoKpi({ c }: { c: Omit<CartaoKpiRelatorio, 'id'> }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: C.text2 }}>{c.rotulo}</Text>
        {c.delta !== null ? (
          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3 }}>
            <Text style={{ color: c.delta >= 0 ? C.greenTexto : C.redTexto }}>{c.delta >= 0 ? '+' : '−'}{Math.abs(c.delta)}%</Text> {c.rotuloDelta}
          </Text>
        ) : c.sub ? (
          <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3 }}>{c.sub}</SecretText>
        ) : null}
      </View>
      <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: c.negativo && c.rotulo.startsWith('Resultado') ? C.redTexto : C.text }}>{c.valor}</SecretText>
    </View>
  );
}

/** Cartão simples (rótulo + valor) usado nas abas Clientes, Comissões e Avaliações. */
function CartaoSimples({ rotulo, valor, cor: corProp, secreto = true }: { rotulo: string; valor: string; cor?: string; secreto?: boolean }) {
  const { C } = useTema();
  const cor = corProp ?? C.text;
  const estilo = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: cor } as const;
  return (
    <View style={{ flexGrow: 1, flexBasis: '30%', minWidth: 0, paddingHorizontal: 12, paddingVertical: 12 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginBottom: 3 }}>{rotulo}</Text>
      {secreto ? <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={estilo}>{valor}</SecretText> : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={estilo}>{valor}</Text>}
    </View>
  );
}

function LinhaRanking({ pos, nome, valor, detalhe, pct, extra, cor: corProp }: {
  pos: number; nome: string; valor: string; detalhe: string; pct: number; extra?: string; cor?: string; ultimo: boolean;
}) {
  const { C } = useTema();
  const cor = corProp ?? C.primary;
  return (
    <View style={{ paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text4, minWidth: 16 }}>{pos}</Text>
        <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>{nome}</Text>
        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{detalhe}</Text>
        <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{valor}</SecretText>
      </View>
      <View style={{ height: 4, backgroundColor: C.bg, borderRadius: 2, marginTop: 6, marginLeft: 26 }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: cor, width: `${Math.min(pct, 100)}%` }} />
      </View>
      {extra && <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3, marginTop: 3, marginLeft: 26 }}>{extra}</SecretText>}
    </View>
  );
}

function GraficoBarras({ pontos }: { pontos: { rotulo: string; valor: number }[] }) {
  const { C } = useTema();
  const { width } = useWindowDimensions();
  const W = width - 32 - 28;
  const H = 140, BASE = 18, TOPO = 8;
  const max = Math.max(...pontos.map(p => p.valor), 1);
  const passo = W / Math.max(pontos.length, 1);
  const barra = Math.max(passo * 0.6, 2);
  // Com muitos pontos (gráfico do mês), só uma parte dos rótulos aparece para não se sobrepor.
  const visiveis = new Set(rotulosEixoVisiveis(pontos.length, 10));
  return (
    <Svg width={W} height={H}>
      {pontos.map((p, i) => {
        const h = (p.valor / max) * (H - BASE - TOPO);
        const x = i * passo + (passo - barra) / 2;
        return (
          <G key={`${p.rotulo}-${i}`}>
            <Rect x={x} y={H - BASE - h} width={barra} height={p.valor > 0 ? Math.max(h, 2) : 0} rx={3} fill={C.primary} />
            {visiveis.has(i) && (
              <SvgText x={x + barra / 2} y={H - 4} fontSize={10} fill={C.text3} textAnchor="middle">{p.rotulo}</SvgText>
            )}
          </G>
        );
      })}
    </Svg>
  );
}

function CartaoComissoes({ p, rotuloPeriodo, onPagar, pagando, podePagar }: {
  p: ComissoesDaProfissional; rotuloPeriodo: string; onPagar: (p: ComissoesDaProfissional) => Promise<unknown>; pagando: boolean; podePagar: boolean;
}) {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  function confirmar() {
    Alert.alert('Confirmar pagamento', textoConfirmarPagamento(p.nome, formatarMoeda(p.pendente), rotuloPeriodo), [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pagar', onPress: async () => {
        try {
          await onPagar(p);
          Alert.alert('Pronto', 'Comissões marcadas como pagas.');
        } catch (e) { Alert.alert('Não foi possível registrar o pagamento', (e as Error).message); }
      } },
    ]);
  }
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 10, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{p.nome}</Text>
          <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 1 }}>
            a pagar {formatarMoeda(p.pendente)} · pago {formatarMoeda(p.pago)}
          </SecretText>
        </View>
        {podePagar && p.pendente > 0 && (
          <TouchableOpacity onPress={confirmar} disabled={pagando} style={{ backgroundColor: C.primary, borderRadius: 8, paddingHorizontal: 14, height: 34, justifyContent: 'center', opacity: pagando ? 0.6 : 1 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: '#fff' }}>Pagar</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => setAberto(a => !a)} accessibilityLabel={aberto ? 'Ocultar' : 'Detalhar'}>
          <View style={{ transform: [{ rotate: aberto ? '180deg' : '0deg' }] }}><ChevronDown size={16} color={C.text4} /></View>
        </TouchableOpacity>
      </View>
      {aberto && p.itens.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}>{c.clienteNome} · {c.servicoNome}</Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
              {rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm))} · {c.percentual}%
            </Text>
          </View>
          <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>{formatarMoeda(c.valorComissao)}</SecretText>
          <View style={{ borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: c.status === 'pago' ? C.greenSoft : C.amberSoft }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: c.status === 'pago' ? C.greenTexto : C.amberTexto }}>
              {c.status === 'pago' ? 'Pago' : 'Pendente'}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Relatorios() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const [periodo, setPeriodo] = useState<PeriodoRelatorio>('mes');
  const [semanaOffset, setSemanaOffset] = useState(0);   // só em 'semana'
  const [anoOffset, setAnoOffset] = useState(0);         // só em 'ano'
  const hoje = hojeBRT();
  const [customIniStr, setCustomIniStr] = useState(() => `01/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`);
  const [customFimStr, setCustomFimStr] = useState(() => `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`);
  // Visão Geral (pedido do dono, 2026-12): do primeiro registro até hoje, com as datas ajustáveis.
  const isoParaBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const inicioQ = useInicioDosRegistros(periodo === 'geral');
  const inicioRegistros = inicioQ.data ?? (inicioQ.isError ? `${hoje.slice(0, 4)}-01-01` : null);
  const [geralIniStr, setGeralIniStr] = useState('');
  const [geralFimStr, setGeralFimStr] = useState(() => isoParaBR(hoje));
  useEffect(() => { if (inicioRegistros && !geralIniStr) setGeralIniStr(isoParaBR(inicioRegistros)); }, [inicioRegistros, geralIniStr]);
  const opcoes = useMemo(() => ({
    semanaOffset,
    anoOffset,
    custom: { ini: paraIsoBR(customIniStr) ?? `${hoje.slice(0, 7)}-01`, fim: paraIsoBR(customFimStr) ?? hoje },
    geral: { ini: paraIsoBR(geralIniStr) ?? inicioRegistros ?? '', fim: paraIsoBR(geralFimStr) ?? hoje },
  }), [semanaOffset, anoOffset, customIniStr, customFimStr, geralIniStr, geralFimStr, inicioRegistros, hoje]);

  // Data completa (10 caracteres) mas inexistente: avisa e mantém o último intervalo válido.
  const invalida = (a: string, b: string) => (a.length === 10 && !paraIsoBR(a)) || (b.length === 10 && !paraIsoBR(b));
  const dataCustomInvalida = (periodo === 'custom' && invalida(customIniStr, customFimStr))
    || (periodo === 'geral' && invalida(geralIniStr, geralFimStr));

  const [aba, setAba] = useState<AbaRelatorio>('financeiro');
  const r = useRelatorios(periodo, opcoes, aba);
  const { resumo, clientes, servicos, profissionais, mesesComFechamento, atual, isLoading, isError, refetch } = r;
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const podePagar = pode('comissoes.pagar');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = permissoes.permissoesCarregadas ? avisoExtrasSoProprias(permissoes) : null;
  const rotuloAtual = rotuloDoPeriodo(periodo, atual);

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => refetch(), [refetch]);

  if (!fontsLoaded) return null;

  const notaFechamento = mesesComFechamento.length > 0 ? (
    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, padding: 12 }}>
      Período inclui mês com fechamento importado — detalhamentos mostram só os lançamentos ao vivo.
    </Text>
  ) : null;

  // Exportação: linha padrão da aba exibida (mesmos arrays que alimentam a tela; mesmas colunas do web).
  // Avaliações não exporta (web também não); some enquanto a aba carrega ou falha.
  const abaPronta = !isError && (aba === 'comissoes' ? r.comissoes.pronto : aba === 'estoque' ? r.insumosPronto && !!r.kpis : !!r.kpis);
  const definicaoExp = aba !== 'avaliacoes' && abaPronta
    ? definicaoRelatorio(aba, ABAS_RELATORIO.find(a => a.key === aba)?.label ?? '', rotuloAtual)
    : null;
  const linhasExportacao = (): unknown[] =>
    aba === 'servicos' ? servicos.map(s => ({ nome: s.nome, quantidade: s.quantidade, valor: s.receita })) :
    aba === 'equipe' ? profissionais.map(p => ({ nome: p.nome, quantidade: p.atendimentos, valor: p.faturamento, comissao: p.comissao })) :
    aba === 'clientes' ? r.topClientes.map(c => ({ nome: c.nome, quantidade: c.visitas, valor: c.total })) :
    aba === 'estoque' ? r.insumos.ranking.map(e => ({ nome: e.nome, quantidade: e.qtd, custo: e.custo })) :
    aba === 'comissoes' ? r.comissoes.porProfissional.flatMap(p => p.itens).map(c => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), cliente: c.clienteNome, servico: c.servicoNome, valorAtendimento: c.valorAtendimento, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' })) :
    r.concluidos;

  // Geral não tem período anterior: sem variação.
  const dFat    = resumo && periodo !== 'geral' ? variacaoPercentual(resumo.faturamento, resumo.faturamentoAnterior) : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        {/* ── Cabeçalho padrão ── */}
        <FaixaTopo>
          <MotiView
            from={{ opacity: 0, translateY: -6 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={entrada()}
          >
            <CabecalhoTela rotulo="Caixa" titulo="Relatórios" marginBottom={12} />

            {/* Seletor de período */}
            <SmoothTabs
              variant="pill"
              tabs={PERIODOS_RELATORIO}
              active={periodo}
              onChange={key => {
                setPeriodo(key as PeriodoRelatorio);
                if (key === 'semana') setSemanaOffset(0);
                if (key === 'ano') setAnoOffset(0);
              }}
              style={{ marginBottom: 12 }}
            />

            {/* Linha 2: período à esquerda, exportar à direita */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              {periodo === 'custom' || periodo === 'geral' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                  <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, height: 38, justifyContent: 'center' }}>
                    <TextInput
                      value={periodo === 'geral' ? geralIniStr : customIniStr}
                      onChangeText={v => (periodo === 'geral' ? setGeralIniStr : setCustomIniStr)(mascaraData(v))}
                      placeholder="DD/MM/AAAA"
                      placeholderTextColor={C.text4}
                      keyboardType="numeric"
                      maxLength={10}
                      style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, width: 82 }}
                    />
                  </View>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>até</Text>
                  <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, height: 38, justifyContent: 'center' }}>
                    <TextInput
                      value={periodo === 'geral' ? geralFimStr : customFimStr}
                      onChangeText={v => (periodo === 'geral' ? setGeralFimStr : setCustomFimStr)(mascaraData(v))}
                      placeholder="DD/MM/AAAA"
                      placeholderTextColor={C.text4}
                      keyboardType="numeric"
                      maxLength={10}
                      style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text, width: 82 }}
                    />
                  </View>
                </View>
              ) : periodo === 'semana' ? (
                <SeletorMes rotulo={rotuloAtual} onAnterior={() => setSemanaOffset(o => o - 1)} onSeguinte={semanaOffset < 0 ? () => setSemanaOffset(o => o + 1) : null} />
              ) : periodo === 'ano' ? (
                <SeletorMes rotulo={rotuloAtual} onAnterior={() => setAnoOffset(o => o - 1)} onSeguinte={anoOffset < 0 ? () => setAnoOffset(o => o + 1) : null} />
              ) : (
                <View style={{ height: 40, justifyContent: 'center' }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{rotuloAtual}</Text>
                </View>
              )}
              <Espacador />
              {definicaoExp && (
                <BotaoExportar redondo definicao={definicaoExp} getLinhas={linhasExportacao} cor={C.text2} />
              )}
            </View>
            {dataCustomInvalida && (
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.rose, marginTop: -6, marginBottom: 12 }}>
                Data inválida. Use uma data que exista (DD/MM/AAAA).
              </Text>
            )}

            {/* Faixa: faturamento bruto + lucro real, com a comparação embutida */}
            <View style={{ flexDirection: 'row', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
              <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 14, paddingVertical: 12 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>Faturamento bruto</Text>
                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 19, color: C.text, marginTop: 2 }}>
                  {resumo && !isError ? formatarMoeda(resumo.faturamento) : '—'}
                </SecretText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  {dFat !== null && !isError && (<View style={{ flexDirection: 'row' }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: dFat >= 0 ? C.greenTexto : C.redTexto }}>
                      {`${dFat >= 0 ? '+' : '−'}${Math.abs(dFat)}%`}
                    </Text>
                  </View>)}
                  <Text style={{ flexShrink: 1, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3 }}>
                    {ROTULO_COMPARACAO[periodo]}
                  </Text>
                </View>
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 14, paddingVertical: 12, borderLeftWidth: 1, borderLeftColor: C.border }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>Lucro real</Text>
                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 19, color: r.kpis && r.kpis.lucro < 0 ? C.redTexto : C.text, marginTop: 2 }}>
                  {r.kpis && !isError ? formatarMoeda(r.kpis.lucro) : '—'}
                </SecretText>
              </View>
            </View>
          </MotiView>
        </FaixaTopo>

        {isError && (
          <View style={{ marginHorizontal: 16, marginTop: 14, backgroundColor: C.redSoft, borderRadius: 10, padding: 12 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.redTexto, marginBottom: 6 }}>
              Não foi possível carregar os relatórios.
            </Text>
            <TouchableOpacity onPress={onRefresh}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.redTexto, textDecorationLine: 'underline' }}>Tentar de novo</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Abas ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14, marginBottom: 14, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 18, borderBottomWidth: 1, borderBottomColor: C.border, minWidth: '100%' }}>
          {ABAS_RELATORIO.map(a => {
            const ativa = aba === a.key;
            return (
              <TouchableOpacity key={a.key} onPress={() => setAba(a.key)} accessibilityRole="tab" accessibilityState={{ selected: ativa }}
                style={{ paddingBottom: 9, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: ativa ? C.primary : 'transparent' }}>
                <Text style={{ fontFamily: ativa ? 'PlusJakartaSans_600SemiBold' : 'PlusJakartaSans_500Medium', fontSize: 13.5, color: ativa ? C.text : C.text3 }}>
                  {a.key === 'financeiro' ? 'Geral' : a.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Abas calculadas da carga principal: nada é desenhado com erro ou sem dados. */}
        {/* Erro geral: só o banner do topo avisa (sem repetir a mensagem dentro da aba). */}
        {(aba === 'financeiro' || aba === 'servicos' || aba === 'equipe' || aba === 'clientes') && !r.kpis && !isError && (
          <View style={{ gap: 12 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
        )}

        {/* ── Financeiro ── */}
        {aba === 'financeiro' && r.kpis && r.kpisAnt && !isError && (
          <>
            <Secao titulo="Indicadores">
              {cartoesKpiRelatorio(r.kpis, r.kpisAnt, { periodo, isOwner: r.isOwner, retiradasPeriodo: r.retiradasPeriodo, fmt: formatarMoeda })
                .filter(c => c.id !== 'bruto' && c.id !== 'lucro')
                .map(c => <CartaoKpi key={c.id} c={c} />)}
              {/* Pessoas diferentes com horário no período (sem cancelados) — mesmo cartão do web. */}
              <CartaoKpi c={{
                rotulo: 'Clientes agendadas',
                valor: r.agendadas ? String(r.agendadas.atual.clientes) : '—',
                sub: r.agendadas ? `${r.agendadas.atual.horarios} horários` : null,
                delta: r.agendadas ? variacaoPercentual(r.agendadas.atual.clientes, r.agendadas.anterior.clientes) : null,
                rotuloDelta: ROTULO_COMPARACAO[periodo],
                negativo: false,
              }} />
            </Secao>
            {avisoExtras && (
              <Text style={{ marginHorizontal: 16, marginTop: -6, marginBottom: 14, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3 }}>
                {avisoExtras}
              </Text>
            )}

            <Secao titulo="Faturamento">
              {r.serie.length === 0 || r.serie.every(p => p.valor === 0)
                ? <Vazio texto="Sem faturamento no período" />
                : <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}><GraficoBarras pontos={r.serie} /></View>}
              {notaFechamento}
            </Secao>

            <Secao titulo="Resumo financeiro">
              <View style={{ paddingHorizontal: 14, paddingBottom: 4 }}>
                {linhasResumoFinanceiro(r.kpis, { isOwner: r.isOwner, retiradasPeriodo: r.retiradasPeriodo }).map(l => (
                  <View key={l.id}>
                    <View style={{
                      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                      paddingVertical: 10, borderBottomWidth: l.tipo === 'resultado' ? 0 : 1, borderBottomColor: C.bg,
                    }}>
                      <Text style={{
                        fontFamily: l.tipo === 'resultado' || l.tipo === 'total' ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium',
                        fontSize: 13.5, color: l.tipo === 'resultado' || l.tipo === 'total' ? C.text : C.text2,
                      }}>{l.rotulo}</Text>
                      <SecretText style={{
                        fontFamily: l.tipo === 'resultado' ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_600SemiBold',
                        fontSize: l.tipo === 'resultado' ? 15 : 13.5,
                        color: l.tipo === 'resultado' ? (l.valor >= 0 ? C.greenTexto : C.redTexto) : l.tipo === 'saida' ? C.text2 : C.text,
                      }}>{l.tipo === 'saida' && l.valor > 0 ? '− ' : ''}{formatarMoeda(l.valor)}</SecretText>
                    </View>
                    {l.id === 'bruto' && mesesComFechamento.length > 0 && (
                      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, paddingVertical: 6 }}>
                        {notaAvulsasNoFechamento({ mesesComFechamento })}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </Secao>

            <Secao titulo="Despesas por categoria">
              {r.despesasPorCategoria.length === 0
                ? <Vazio texto="Nenhuma despesa paga no período" />
                : r.despesasPorCategoria.slice(0, 6).map((d, i, arr) => (
                  <LinhaRanking key={`${d.nome}-${i}`} pos={i + 1} nome={d.nome} valor={formatarMoeda(d.valor)} detalhe=""
                    pct={d.pct} cor={C.text3} ultimo={i === arr.length - 1} />
                ))}
            </Secao>
          </>
        )}

        {/* ── Serviços ── */}
        {aba === 'servicos' && r.kpis && !isError && (
          <Secao titulo="Serviços por receita">
            {servicos.length === 0
              ? <Vazio texto="Sem atendimentos no período" />
              : servicos.map((s, i) => (
                <LinhaRanking key={s.servico_id} pos={i + 1} nome={s.nome} valor={formatarMoeda(s.receita)}
                  detalhe={`${s.quantidade} atend.`} pct={s.percentual}
                  extra={`Ticket médio: ${formatarMoeda(s.quantidade > 0 ? s.receita / s.quantidade : 0)}`}
                  ultimo={i === servicos.length - 1} />
              ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Total</Text>
              <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
                {resumo ? formatarMoeda(resumo.faturamento) : '—'}
              </SecretText>
            </View>
            {notaFechamento}
          </Secao>
        )}

        {/* ── Equipe ── */}
        {aba === 'equipe' && r.kpis && !isError && (
          <Secao titulo="Desempenho por profissional">
            {profissionais.length === 0
              ? <Vazio texto="Sem dados no período" />
              : profissionais.map((p, i) => (
                <View key={p.profissional_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 14, borderTopWidth: 1, borderTopColor: C.bg }}>
                  <Avatar nome={p.nome} index={i} />
                  <View style={{ flex: 1 }}>
                    <LinhaRanking pos={i + 1} nome={p.nome} valor={formatarMoeda(p.faturamento)}
                      detalhe={`${p.atendimentos} atend.`} pct={p.percentual}
                      extra={p.comissao > 0 ? `Comissão ${formatarMoeda(p.comissao)}` : undefined}
                      ultimo={i === profissionais.length - 1} />
                  </View>
                </View>
              ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Total comissões no período</Text>
              <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{formatarMoeda(r.kpis.comissoes)}</SecretText>
            </View>
            {notaFechamento}
          </Secao>
        )}

        {/* ── Clientes ── */}
        {aba === 'clientes' && r.kpis && !isError && (
          <>
            <View style={{ marginHorizontal: 16, marginBottom: 14, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
              <CartaoSimples rotulo="Novas" valor={String(clientes?.novos ?? 0)} secreto={false} />
              <CartaoSimples rotulo="Retornaram" valor={String(clientes?.retornaram ?? 0)} secreto={false} />
              <CartaoSimples rotulo="Sumidas +60d" valor={clientes?.sumidos == null ? '—' : String(clientes.sumidos)} secreto={false} />
              <CartaoSimples rotulo="Total atendidas" valor={String(clientes?.totalAtendidas ?? 0)} secreto={false} />
              <CartaoSimples rotulo="Taxa retorno" valor={clientes && clientes.totalAtendidas > 0 ? `${clientes.pctRetorno}%` : '—'} secreto={false} />
            </View>
            <Secao titulo="Top clientes">
              {r.topClientes.length === 0
                ? <Vazio texto="Sem atendimentos no período" />
                : r.topClientes.map((c, i) => (
                  <LinhaRanking key={c.cliente_id} pos={i + 1} nome={c.nome} valor={formatarMoeda(c.total)}
                    detalhe={`${c.visitas} ${c.visitas === 1 ? 'visita' : 'visitas'}`} pct={c.percentual}
                    ultimo={i === r.topClientes.length - 1} />
                ))}
            </Secao>
          </>
        )}

        {/* ── Estoque ── */}
        {aba === 'estoque' && (
          isError
            ? null
            : r.insumosErro
            ? <Vazio texto="Não foi possível carregar o estoque." />
            : !r.insumosPronto || !r.kpis
              ? <View style={{ gap: 12 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
              : r.insumos.ranking.length === 0
                ? <Vazio texto="Nenhum material consumido no período" />
                : (
                  <Secao titulo="Insumos consumidos"
                    extra={<SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>total {formatarMoeda(r.insumos.custoTotal)}</SecretText>}>
                    {r.insumos.ranking.map((e, i) => (
                      <LinhaRanking key={e.produtoId} pos={i + 1} nome={e.nome} valor={formatarMoeda(e.custo)}
                        detalhe={`${e.qtd % 1 === 0 ? e.qtd : e.qtd.toFixed(2)} un.`} pct={e.pct}
                        ultimo={i === r.insumos.ranking.length - 1} />
                    ))}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>Custo médio / atendimento</Text>
                      <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
                        {r.insumos.custoMedioPorAtendimento == null ? '—' : formatarMoeda(r.insumos.custoMedioPorAtendimento)}
                      </SecretText>
                    </View>
                  </Secao>
                )
        )}

        {/* ── Comissões ── */}
        {aba === 'comissoes' && (
          isError
            ? null
            : r.comissoes.isError
            ? <Vazio texto="Não foi possível carregar as comissões." />
            : !r.comissoes.pronto
              ? <View style={{ gap: 12 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
              : (
                <>
                  <View style={{ marginHorizontal: 16, marginBottom: 14, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
                    <CartaoSimples rotulo="A pagar" valor={formatarMoeda(r.comissoes.resumo.pendente)} cor={r.comissoes.resumo.pendente > 0 ? C.rose : C.text} />
                    <CartaoSimples rotulo="Já pago" valor={formatarMoeda(r.comissoes.resumo.pago)} />
                    <CartaoSimples rotulo="Comissões no período" valor={String(r.comissoes.resumo.quantidade)} secreto={false} />
                  </View>
                  {r.comissoes.porProfissional.length === 0
                    ? <Vazio texto="Sem comissões no período" />
                    : r.comissoes.porProfissional.map(p => (
                      <CartaoComissoes key={p.profissionalId} p={p} rotuloPeriodo={rotuloAtual} podePagar={podePagar}
                        onPagar={x => r.pagarComissoes(x.idsPendentes)} pagando={r.pagando} />
                    ))}
                </>
              )
        )}

        {/* ── Avaliações ── */}
        {aba === 'avaliacoes' && (
          isError
            ? null
            : r.avaliacoesErro
            ? <Vazio texto="Não foi possível carregar as avaliações." />
            : !r.avaliacoesPronto
              ? <View style={{ gap: 12 }}><SkNumeros n={4} /><SkLista linhas={4} avatar={false} /></View>
              : r.avaliacoes.total === 0
                ? <Vazio texto="Nenhuma avaliação registrada neste período." />
                : (
                  <>
                    <View style={{ marginHorizontal: 16, marginBottom: 14, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
                      <CartaoSimples rotulo="Nota média" valor={r.avaliacoes.notaMedia != null ? r.avaliacoes.notaMedia.toFixed(1) : '—'} secreto={false} />
                      <CartaoSimples rotulo="Profissionais avaliados" valor={String(r.avaliacoes.ranking.length)} secreto={false} />
                      <CartaoSimples rotulo="Com nota 5" valor={r.avaliacoes.pctNota5 != null ? `${r.avaliacoes.pctNota5}%` : '—'} secreto={false} />
                    </View>
                    <Secao titulo="Nota média por profissional">
                      {r.avaliacoes.ranking.map((p, i, arr) => (
                        <View key={`${p.nome}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.bg }}>
                          <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>{p.nome}</Text>
                          <Star size={12} color={C.amberTexto} fill={C.amberTexto} />
                          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>{p.media.toFixed(1)}</Text>
                          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3 }}>({p.qtd})</Text>
                        </View>
                      ))}
                    </Secao>
                    <Secao titulo="Avaliações recentes">
                      {r.avaliacoesRecentes.map((av, i, arr) => (
                        <View key={i} style={{ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.bg }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>
                              {av.cliente?.nome ?? 'Cliente'}{av.profissional?.user?.nome ? ` · ${av.profissional.user.nome}` : ''}
                            </Text>
                            <Star size={11} color={C.amberTexto} fill={C.amberTexto} />
                            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2 }}>{av.nota}</Text>
                          </View>
                          {av.comentario ? (
                            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text2, marginTop: 4 }}>“{av.comentario}”</Text>
                          ) : null}
                          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3, marginTop: 4 }}>
                            {rotuloDataBR(chaveDiaBRT(av.created_at))}
                          </Text>
                        </View>
                      ))}
                    </Secao>
                  </>
                )
        )}

      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Relatorios);
