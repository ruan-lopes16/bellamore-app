import { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, StatusBar, Alert, Modal,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banknote } from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { router } from 'expo-router';
import { usePermissoes } from '@/lib/permissions';
import { useComissoesGestor } from '@/hooks/useComissoesGestor';
import { PERIODOS_COMISSAO, rotuloPeriodoComissao, chaveDiaBRT, rotuloDataBR, type PeriodoComissao } from '@shared/periodos';
import {
  FILTROS_COMISSAO, filtrarComissoes, agruparComissoesPorData, rotuloPercentualComissao,
  type ComissoesDaProfissional, type FiltroComissao,
} from '@shared/comissoes';
import { SecretText } from '@/components/Secret';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { definicaoComissoes } from '@shared/exportacao/comissoes';
import { formatarMoeda } from '@shared/moeda';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';

const F = {
  r: 'PlusJakartaSans_400Regular',
  m: 'PlusJakartaSans_500Medium',
  s: 'PlusJakartaSans_600SemiBold',
  b: 'PlusJakartaSans_700Bold',
};

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}

// ── Modal confirmação ─────────────────────────────────────────

function ModalPagamento({
  profissional, rotuloPeriodo, onClose, onConfirmar,
}: {
  profissional: ComissoesDaProfissional | null;
  rotuloPeriodo: string;
  onClose: () => void;
  onConfirmar: () => Promise<unknown>;
}) {
  const { C } = useTema();
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    setSalvando(true);
    try {
      await onConfirmar();
      onClose();
    } catch (e) {
      Alert.alert('Não foi possível registrar o pagamento', (e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal visible={!!profissional} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
          <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 36 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 16 }} />
            <Text style={{ fontFamily: F.r, fontSize: 12.5, color: C.text3 }}>Confirmar pagamento</Text>
            <Text style={{ fontFamily: F.s, fontSize: 18, color: C.text, marginBottom: 16 }}>{profissional?.nome}</Text>
            <View style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 20 }}>
              <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }}>A repassar · pendentes de {rotuloPeriodo}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.s, fontSize: 24, color: C.text, letterSpacing: -0.3 }}>
                {formatarMoeda(profissional?.pendente ?? 0)}
              </SecretText>
            </View>
            <TouchableOpacity onPress={confirmar} disabled={salvando} style={{ backgroundColor: C.primary, borderRadius: 10, height: 48, alignItems: 'center', justifyContent: 'center', opacity: salvando ? 0.7 : 1 }}>
              {salvando
                ? <ActivityIndicator color="#fff" />
                : <Text style={{ fontFamily: F.s, fontSize: 15, color: '#fff' }}>Confirmar pagamento</Text>}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Comissoes() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  /** Profissional cujo detalhe aparece abaixo da lista (null = a primeira). */
  const [selId, setSelId] = useState<string | null>(null);

  // Trava de permissão dentro da tela (a rota também é alcançável pela Equipe ou por deep link).
  const { pode } = usePermissoes();
  const podeVer = pode('comissoes.ver_todas');
  const podePagar = pode('comissoes.pagar');

  const { limites, profissionais, resumo, pronto, isFetching, isError, erro, refetch, pagar } =
    useComissoesGestor(periodo, deslocamento, podeVer);
  // Modal derivado da lista atual: reflete o valor depois do refetch.
  const pagando = profissionais.find((x) => x.profissionalId === pagandoId && x.pendente > 0) ?? null;
  const setPagando = (x: ComissoesDaProfissional | null) => setPagandoId(x?.profissionalId ?? null);
  const rotulo = rotuloPeriodoComissao(periodo, limites);
  const podeAvancar = deslocamento < 0;

  const selecionada = profissionais.find((p) => p.profissionalId === selId) ?? profissionais[0] ?? null;
  // Detalhe da selecionada: filtro (todas/pendentes/pagas) + busca por cliente ou serviço.
  const detalhe = selecionada
    ? filtrarPorBusca(filtrarComissoes(selecionada.itens, filtro), busca, (c) => [c.clienteNome, c.servicoNome])
    : [];
  const grupos = agruparComissoesPorData(detalhe, periodo);
  const agruparMeses = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) return null;

  if (!podeVer) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ fontFamily: F.s, fontSize: 16, color: C.text2, textAlign: 'center' }}>
          Sem permissão para ver as comissões da equipe
        </Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Text style={{ fontFamily: F.s, fontSize: 13, color: '#fff' }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const painel = { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, marginHorizontal: 16, overflow: 'hidden' as const };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => refetch()} tintColor={C.accent} />}
      >
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16 }}>
          <CabecalhoTela rotulo="Caixa" titulo="Comissões" marginBottom={12}
            acoesTopo={
              <BotaoExportar
                redondo
                definicao={pronto && !isError ? definicaoComissoes(rotulo) : null}
                getLinhas={() => profissionais.flatMap((p) => p.itens).map((c) => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), servico: c.servicoNome, valorServico: c.valorServico, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' }))}
                cor={C.text2}
              />
            } />
        </View>

        {/* Período: seletor compacto + navegação (nunca o futuro) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}
          contentContainerStyle={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 3 }}>
            {PERIODOS_COMISSAO.map(p => {
              const ativo = periodo === p.key;
              return (
                <TouchableOpacity key={p.key} onPress={() => { setPeriodo(p.key as PeriodoComissao); setDeslocamento(0); }}
                  accessibilityState={{ selected: ativo }}
                  style={{ height: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', backgroundColor: ativo ? C.primary : 'transparent' }}>
                  <Text style={{ fontFamily: F.m, fontSize: 13, color: ativo ? '#fff' : C.text3 }}>{p.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
        <View style={{ marginHorizontal: 16, marginBottom: 14, flexDirection: 'row' }}>
          <SeletorMes rotulo={rotulo}
            onAnterior={() => setDeslocamento((d) => d - 1)}
            onSeguinte={podeAvancar ? () => setDeslocamento((d) => d + 1) : null} />
        </View>

        {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
        {isError && (
          <TouchableOpacity onPress={() => refetch()} activeOpacity={0.8}
            style={{ marginHorizontal: 16, marginBottom: 12, backgroundColor: C.redSoft, borderRadius: 10, padding: 12 }}>
            <Text style={{ fontFamily: F.s, fontSize: 13, color: C.redTexto, marginBottom: 2 }}>
              Não foi possível carregar as comissões
            </Text>
            <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text2 }}>
              {erro?.message ?? 'Falha ao buscar os dados'} · Toque para tentar de novo
            </Text>
          </TouchableOpacity>
        )}

        {/* Os 3 números do período numa faixa */}
        <View style={[painel, { flexDirection: 'row', marginBottom: 14 }]}>
          {[
            { label: 'Comissões', val: resumo.total, cor: C.text },
            { label: 'Já pago', val: resumo.pago, cor: C.text },
            { label: 'A pagar', val: resumo.pendente, cor: resumo.pendente > 0 ? C.rose : C.text },
          ].map((s, i) => (
            <View key={s.label} style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 12, borderLeftWidth: i > 0 ? 1 : 0, borderLeftColor: C.border }}>
              <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }} numberOfLines={1}>{s.label}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.s, fontSize: 16, color: s.cor, marginTop: 3 }}>
                {pronto && !isError ? formatarMoeda(s.val) : '—'}
              </SecretText>
            </View>
          ))}
        </View>

        {!pronto || isError ? (
          !isError ? <ActivityIndicator color={C.primaryTexto} style={{ marginTop: 24 }} /> : null
        ) : profissionais.length === 0 ? (
          <View style={[painel, { alignItems: 'center', paddingVertical: 32 }]}>
            <Banknote size={22} color={C.text4} />
            <Text style={{ fontFamily: F.s, fontSize: 14.5, color: C.text, marginTop: 8 }}>Sem comissões</Text>
            <Text style={{ fontFamily: F.r, fontSize: 12.5, color: C.text3, marginTop: 2 }}>Nenhuma comissão neste período.</Text>
          </View>
        ) : (
          <>
            {/* Uma linha por profissional, "Pagar" ao lado */}
            <View style={[painel, { marginBottom: 14 }]}>
              {profissionais.map((p, idx) => {
                const sel = p.profissionalId === selecionada?.profissionalId;
                return (
                  <View key={p.profissionalId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: C.bg, backgroundColor: sel ? C.primarySoft : 'transparent' }}>
                    <TouchableOpacity onPress={() => setSelId(p.profissionalId)} accessibilityState={{ selected: sel }}
                      style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? C.surface : C.primarySoft }}>
                        <Text style={{ fontFamily: F.s, fontSize: 11.5, color: C.primaryTexto }}>{iniciais(p.nome)}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontFamily: F.s, fontSize: 13.5, color: C.text }} numberOfLines={1}>{p.nome}</Text>
                        <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }} numberOfLines={1}>
                          {p.pendente > 0 ? 'a pagar ' : 'tudo pago · '}
                          <SecretText style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }}>{formatarMoeda(p.pendente > 0 ? p.pendente : p.total)}</SecretText>
                          {p.percentual !== null ? ` · ${rotuloPercentualComissao(p.percentual)}` : ''}
                        </Text>
                      </View>
                    </TouchableOpacity>
                    {p.pendente > 0 && podePagar && (
                      <TouchableOpacity onPress={() => setPagando(p)} accessibilityRole="button"
                        style={{ height: 34, paddingHorizontal: 14, borderRadius: 8, backgroundColor: C.primary, justifyContent: 'center' }}>
                        <Text style={{ fontFamily: F.s, fontSize: 13, color: '#fff' }}>Pagar</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>

            {/* Detalhe da selecionada: atendimento por atendimento */}
            {selecionada && (
              <View style={painel}>
                <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
                  <View>
                    <Text style={{ fontFamily: F.s, fontSize: 14.5, color: C.text }} numberOfLines={1}>{selecionada.nome}</Text>
                    <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }}>Detalhe de {rotulo}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {FILTROS_COMISSAO.map(({ key, label }) => {
                      const ativo = filtro === key;
                      return (
                        <TouchableOpacity key={key} onPress={() => setFiltro(key)}
                          style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: ativo ? C.primary : C.surface, borderWidth: ativo ? 0 : 1, borderColor: C.border }}>
                          <Text style={{ fontFamily: F.m, fontSize: 12.5, color: ativo ? '#fff' : C.text2 }}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar cliente ou serviço" />
                </View>

                {detalhe.length === 0 ? (
                  <Text style={{ textAlign: 'center', paddingVertical: 24, fontFamily: F.r, fontSize: 13, color: C.text3 }}>
                    {busca.trim() ? `Nada encontrado para “${busca.trim()}”.` : 'Nenhuma comissão neste filtro.'}
                  </Text>
                ) : grupos.map((g) => (
                  <View key={g.chave}>
                    {agruparMeses && (
                      <Text style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2, fontFamily: F.m, fontSize: 12, color: C.text3 }}>{g.rotulo}</Text>
                    )}
                    {g.itens.map((c) => {
                      const pago = c.status === 'pago';
                      return (
                        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontFamily: F.m, fontSize: 13.5, color: C.text }} numberOfLines={1}>{c.servicoNome}</Text>
                            <Text style={{ fontFamily: F.r, fontSize: 12, color: C.text3 }} numberOfLines={1}>
                              {rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm)).slice(0, 5)}{c.clienteNome ? ` · ${c.clienteNome}` : ''}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <SecretText style={{ fontFamily: F.s, fontSize: 13.5, color: C.text }}>{formatarMoeda(c.valorComissao)}</SecretText>
                            <View style={{ marginTop: 3, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: pago ? C.greenSoft : C.amberSoft }}>
                              <Text style={{ fontFamily: F.m, fontSize: 11, color: pago ? C.greenTexto : C.amberTexto }}>{pago ? 'Pago' : 'Pendente'}</Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <ModalPagamento
        profissional={pagando}
        rotuloPeriodo={rotulo}
        onClose={() => setPagando(null)}
        onConfirmar={async () => {
          if (!pagando) return;
          await pagar(pagando);
          Alert.alert('Comissões pagas', 'O pagamento foi registrado.');
        }}
      />
    </View>
  );
}

export default comTemaDoUsuario(Comissoes);
