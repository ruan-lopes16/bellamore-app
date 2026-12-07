import { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  RefreshControl, StatusBar, Alert, Modal,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { LinearGradient } from 'expo-linear-gradient';
import { Banknote, CircleCheck } from 'lucide-react-native';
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

import { router } from 'expo-router';
import { usePermissoes } from '@/lib/permissions';
import { useComissoesGestor } from '@/hooks/useComissoesGestor';
import { CategoriaIcon, CategoriaIconCustom } from '@/components/CategoriaIcon';
import { PERIODOS_COMISSAO, rotuloPeriodoComissao, horaBRT, chaveDiaBRT, type PeriodoComissao } from '@shared/periodos';
import {
  FILTROS_COMISSAO, filtrarComissoes, agruparComissoesPorData, rotuloPercentualComissao,
  type ComissoesDaProfissional, type FiltroComissao,
} from '@shared/comissoes';
import { resolverCategoriaServico, type CategoriaCustom, type CategoriaServico } from '@shared/categorias';
import { SecretText } from '@/components/Secret';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { definicaoComissoes } from '@shared/exportacao/comissoes';
import { formatarMoeda } from '@shared/moeda';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { casaBusca, filtrarPorBusca } from '@shared/busca';

// ── Constantes ───────────────────────────────────────────────

const AVATAR_COLORS = [
  ['#7C3AED', '#A855F7'], ['#D4608A', '#E879A0'],
  ['#0891B2', '#22D3EE'], ['#0D7E5F', '#10B981'],
  ['#B45309', '#F59E0B'],
];

// ── Helpers ──────────────────────────────────────────────────

function initials(nome: string) {
  return nome.split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}

// ── Card do profissional ──────────────────────────────────────

/** Bruto (valor do serviço) das comissões listadas — soma em centavos. */
function brutoDe(itens: { valorServico: number }[]): number {
  return Math.round(itens.reduce((t, c) => t + Math.round(c.valorServico * 100), 0)) / 100;
}

function ProfCard({
  item, index, filtro, periodo, categorias, onPagar, podePagar,
}: {
  item: ComissoesDaProfissional;
  index: number;
  filtro: FiltroComissao;
  periodo: PeriodoComissao;
  categorias: CategoriaCustom[];
  onPagar: () => void;
  /** `comissoes.pagar` — o banco exige essa chave no UPDATE de `comissoes`. */
  podePagar: boolean;
}) {
  const { C } = useTema();
  const [from, to] = AVATAR_COLORS[index % AVATAR_COLORS.length];
  const grupos = agruparComissoesPorData(filtrarComissoes(item.itens, filtro), periodo);

  if (grupos.length === 0) return null;

  const temPendente = item.pendente > 0;

  return (
    <MotiView
      from={{ opacity: 0, translateY: 6 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 380, delay: index * 60 }}
      style={{
        backgroundColor: C.surface,
        borderWidth: 1, borderColor: C.border, borderRadius: 18,
        marginHorizontal: 24, marginBottom: 12, overflow: 'hidden',
        shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1,
      }}
    >
      {/* Cabeçalho: nome inteiro, números do período e "Pagar R$ X" largo */}
      <View style={{ padding: 14, gap: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <LinearGradient colors={[from, to]} style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>
              {initials(item.nome)}
            </Text>
          </LinearGradient>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text, lineHeight: 18 }}>
              {item.nome}
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3, marginTop: 2 }}>
              {`${item.atendimentos} atend.${item.percentual !== null ? ` · ${rotuloPercentualComissao(item.percentual)} de comissão` : ''}`}
            </Text>
          </View>
          {!temPendente && (
            <View style={{ backgroundColor: C.greenSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <CircleCheck size={12} color={C.greenTexto} strokeWidth={2} />
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: C.greenTexto }}>Pago</Text>
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: C.bg }}>
          {[
            { label: 'Bruto',    val: brutoDe(item.itens), cor: C.primaryTexto },
            { label: 'Comissão', val: item.total,          cor: C.text },
            { label: 'Pendente', val: item.pendente,       cor: temPendente ? C.amberTexto : C.greenTexto },
          ].map(n => (
            <View key={n.label} style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9.5, color: C.text3, textTransform: 'uppercase', letterSpacing: 1 }}>{n.label}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: n.cor, marginTop: 4 }}>
                {formatarMoeda(n.val)}
              </SecretText>
            </View>
          ))}
        </View>

        {temPendente && podePagar && (
          <TouchableOpacity onPress={onPagar} accessibilityRole="button"
            style={{ height: 46, borderRadius: 14, backgroundColor: C.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Banknote size={16} color="#fff" strokeWidth={2} />
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>
              Pagar <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>{formatarMoeda(item.pendente)}</SecretText>
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Lista de comissões, agrupada por data */}
      {grupos.map((g) => (
        <View key={g.chave}>
          {periodo !== 'dia' && (
            <View style={{ paddingHorizontal: 14, paddingVertical: 6, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 9, color: C.text3, letterSpacing: 1, textTransform: 'uppercase' }}>
                {g.rotulo}
              </Text>
            </View>
          )}
          {g.itens.map((c, i) => {
            const r = resolverCategoriaServico(c.servicoCategoria, c.servicoCategoriaId, categorias);
            return (
              <View
                key={c.id}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingHorizontal: 14, paddingVertical: 11,
                  borderBottomWidth: i < g.itens.length - 1 ? 1 : 0, borderBottomColor: C.border,
                }}
              >
                <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: r.bg, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {r.iconeCustom
                    ? <CategoriaIconCustom name={r.iconeCustom} size={16} color={r.cor} />
                    : <CategoriaIcon categoria={(r.iconeBuiltin ?? 'outros') as CategoriaServico} size={16} color={r.cor} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text, marginBottom: 1 }}>
                    {c.servicoNome}
                  </Text>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 10, color: C.text3 }}>
                    {c.clienteNome ? `${c.clienteNome} · ` : ''}<SecretText>bruto {formatarMoeda(c.valorServico)} × {c.percentual}%</SecretText>
                    {c.dataAtendimento ? ' · ' + horaBRT(c.dataAtendimento) : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.text }}>
                    {formatarMoeda(c.valorComissao)}
                  </SecretText>
                  <View style={{
                    marginTop: 3, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
                    backgroundColor: c.status === 'pago' ? C.greenSoft : C.amberSoft,
                  }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 8, textTransform: 'uppercase', color: c.status === 'pago' ? C.greenTexto : C.amberTexto }}>
                      {c.status === 'pago' ? 'Pago' : 'Pendente'}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ))}

      {/* Footer com ação */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border }}>
        <View>
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: C.text3 }}>
            {temPendente ? 'Pendente para repassar' : 'Tudo repassado'}
          </Text>
          <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: temPendente ? C.amberTexto : C.greenTexto }}>
            {formatarMoeda(temPendente ? item.pendente : item.pago)}
          </SecretText>
        </View>
      </View>
    </MotiView>
  );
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
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end', alignItems: 'center' }}>
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
          <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 36, width: 390 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 20 }} />
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, color: C.text3, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 }}>Confirmar pagamento</Text>
            <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 22, color: C.text, marginBottom: 20 }}>
              {profissional?.nome}
            </Text>
            <View style={{ backgroundColor: C.amberSoft, borderRadius: 14, padding: 14, alignItems: 'center', marginBottom: 24 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.amberTexto, marginBottom: 4 }}>Pendentes de {rotuloPeriodo}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 32, color: C.amberTexto, letterSpacing: -1 }}>
                {formatarMoeda(profissional?.pendente ?? 0)}
              </SecretText>
            </View>
            <TouchableOpacity onPress={confirmar} disabled={salvando} style={{ backgroundColor: C.green, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', opacity: salvando ? 0.7 : 1 }}>
              {salvando
                ? <ActivityIndicator color="#fff" />
                : <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>Confirmar pagamento</Text>
              }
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

  // Trava de permissão dentro da tela (a rota também é alcançável pela Equipe ou por deep link).
  const { pode } = usePermissoes();
  const podeVer = pode('comissoes.ver_todas');
  const podePagar = pode('comissoes.pagar');

  const { limites, profissionais, resumo, categorias, pronto, isFetching, isError, erro, refetch, pagar } =
    useComissoesGestor(periodo, deslocamento, podeVer);
  // Modal derivado da lista atual: reflete o valor depois do refetch.
  const pagando = profissionais.find((x) => x.profissionalId === pagandoId && x.pendente > 0) ?? null;
  const setPagando = (x: ComissoesDaProfissional | null) => setPagandoId(x?.profissionalId ?? null);
  const rotulo = rotuloPeriodoComissao(periodo, limites);
  // Busca (igual ao web): nome da profissional mostra todas as linhas dela; senão filtra por cliente/serviço.
  const profsBusca = profissionais
    .map((p) => ({ p, itens: casaBusca(busca, p.nome) ? p.itens : filtrarPorBusca(p.itens, busca, (c) => [c.clienteNome, c.servicoNome]) }))
    .filter((x) => x.itens.length > 0);
  const podeAvancar = deslocamento < 0;

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) return null;

  if (!podeVer) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 20, color: C.text3, textAlign: 'center' }}>
          Sem permissão para ver as comissões da equipe
        </Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: '#fff' }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => refetch()} tintColor={C.accent} />}
      >
        {/* Header padrão */}
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 24 }}>
          <CabecalhoTela rotulo="Equipe" titulo="Comissões" marginBottom={12} />
        </View>

        {/* Período */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}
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

        {/* Navegação do período (nunca o futuro) + Exportar */}
        <View style={{ marginHorizontal: 24, marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <SeletorMes rotulo={rotulo}
            onAnterior={() => setDeslocamento((d) => d - 1)}
            onSeguinte={podeAvancar ? () => setDeslocamento((d) => d + 1) : null} />
          <BotaoExportar
            redondo
            definicao={pronto && !isError ? definicaoComissoes(rotulo) : null}
            getLinhas={() => profissionais.flatMap((p) => p.itens).map((c) => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), servico: c.servicoNome, valorServico: c.valorServico, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' }))}
            cor={C.text2}
          />
        </View>

        {/* Erro ao carregar: nunca mostrar zeros no lugar dos números */}
        {isError && (
          <TouchableOpacity
            onPress={() => refetch()}
            activeOpacity={0.8}
            style={{ marginHorizontal: 24, marginBottom: 12, backgroundColor: C.roseSoft, borderWidth: 1, borderColor: C.rose, borderRadius: 14, padding: 12 }}
          >
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.rose, marginBottom: 2 }}>
              Não foi possível carregar as comissões
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text2 }}>
              {erro?.message ?? 'Falha ao buscar os dados'} · Toque para tentar de novo
            </Text>
          </TouchableOpacity>
        )}

        {/* Resumo */}
        <MotiView from={{ opacity: 0, translateY: 6 }} animate={{ opacity: 1, translateY: 0 }} transition={{ type: 'timing', duration: 380, delay: 80 }}
          style={{ flexDirection: 'row', gap: 8, marginHorizontal: 24, marginBottom: 16 }}
        >
          {[
            { label: 'Total', val: resumo.total,    color: C.primaryTexto },
            { label: 'Pendente', val: resumo.pendente, color: C.amberTexto   },
            { label: 'Pago',    val: resumo.pago,    color: C.greenTexto   },
          ].map((s) => (
            <View key={s.label} style={{ flex: 1, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14, shadowColor: C.primary, shadowOpacity: 0.04, shadowRadius: 6, elevation: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 9, color: C.text3, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>{s.label}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: s.color, letterSpacing: -0.5, lineHeight: 20 }}>
                {pronto ? formatarMoeda(s.val) : '—'}
              </SecretText>
            </View>
          ))}
        </MotiView>

        {/* Filtros */}
        <View style={{ flexDirection: 'row', gap: 6, marginHorizontal: 24, marginBottom: 16 }}>
          {FILTROS_COMISSAO.map(({ key, label }) => (
            <TouchableOpacity key={key} onPress={() => setFiltro(key)} style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 20, backgroundColor: filtro === key ? C.primary : C.surface, borderWidth: 1, borderColor: filtro === key ? C.primary : C.border }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: filtro === key ? '#fff' : C.text3 }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar por profissional, cliente ou serviço"
          style={{ marginHorizontal: 24, marginBottom: 16 }} />
        {pronto && busca.trim().length > 0 && profsBusca.length === 0 && profissionais.length > 0 && (
          <Text style={{ textAlign: 'center', marginBottom: 16, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
            Nada encontrado para “{busca.trim()}”.
          </Text>
        )}

        {/* Cards */}
        {pronto && profissionais.length === 0
          ? (
            <View style={{ alignItems: 'center', paddingTop: 60 }}>
              <Text style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 20, color: C.text3 }}>Sem comissões</Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, marginTop: 6 }}>Nenhuma comissão neste período.</Text>
            </View>
          )
          : !pronto ? null : profsBusca.map(({ p, itens }, i) => (
            <ProfCard
              key={p.profissionalId}
              item={{ ...p, itens }}
              index={i}
              filtro={filtro}
              periodo={periodo}
              categorias={categorias}
              onPagar={() => setPagando(p)}
              podePagar={podePagar}
            />
          ))
        }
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
