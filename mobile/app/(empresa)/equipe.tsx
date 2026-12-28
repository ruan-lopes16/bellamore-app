import { useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  Alert, RefreshControl, Linking,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Phone, Edit3, RotateCcw, PowerOff, UserCog, CheckCircle2, ChevronDown,
} from 'lucide-react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { chaveMesBRT, rotuloMesAno } from '@shared/periodos';
import { carregarEquipe, alterarAtivo, alterarPapel, type MembroEquipe } from '@shared/equipe-consultas';
import { rotuloContrato, numerosVisiveis } from '@shared/equipe';
import { pagarComissoes } from '@shared/comissoes-consultas';
import { MENSAGEM_PAGAMENTO_PARCIAL } from '@shared/comissoes';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes, podeAtribuirRole } from '@/lib/permissions';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { SecretText } from '@/components/Secret';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, BotaoCriar, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { definicaoEquipe } from '@shared/exportacao/equipe';
import { supabase } from '@/lib/supabase';
import { configVazia, contarExcecoes, rotulosExcecoes, podeGerenciarMembro } from '@shared/permissoes';
import { carregarConfigPermissoes } from '@shared/permissoes-consultas';
import { formatarMoeda } from '@shared/moeda';
import { toWhatsApp } from '@shared/mascaras';
import { ConvitesPendentesSecao, HistoricoEquipeSecao } from '@/components/EquipeConvites';
import { UltimosAcessos } from '@/components/UltimosAcessos';
import { BarraDeStatus, comTemaDoUsuario, useTema } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { SkLista } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────

/** Cores do avatar (cor fixa por pessoa), com o par para o modo escuro. */
const CORES_AVATAR = [
  { claro: '#6A3FB8', escuro: '#B79BEA' },
  { claro: '#B0477A', escuro: '#E59BBE' },
  { claro: '#1F7A5E', escuro: '#6FCFA8' },
  { claro: '#9A5A12', escuro: '#E3AE66' },
  { claro: '#2F5D9C', escuro: '#8AB2E8' },
];

// ── Helpers ──────────────────────────────────────────────────

function iniciaisNome(nome: string) {
  return (nome ?? '').split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}
// ── Hook ─────────────────────────────────────────────────────

/** Equipe do mês atual (Brasília) pela mesma função do web; a dona aparece na lista. */
function useEquipe(habilitado: boolean) {
  const { empresaAtiva } = useAuthStore();
  const empresaId = empresaAtiva?.id;
  const mes = chaveMesBRT(new Date());

  return useQuery({
    queryKey: ['equipe', empresaId, mes],
    enabled: !!empresaId && habilitado,
    // Sempre refaz ao voltar à tela: pagamentos, comandas e status mudam os números em outras telas.
    staleTime: 0,
    queryFn: () => carregarEquipe(supabase, empresaId!, mes),
  });
}

// ── Linha de profissional ─────────────────────────────────────

function rotuloPapel(role: MembroEquipe['role']) {
  return role === 'owner' ? 'Dona' : role === 'gestor' ? 'Gestora' : 'Profissional';
}

/** Cor fixa por pessoa (derivada do nome): a mesma em toda visita. */
function corDoNome(nome: string, escuro: boolean) {
  let h = 0;
  for (let i = 0; i < (nome ?? '').length; i++) h = (h * 31 + nome.charCodeAt(i)) % CORES_AVATAR.length;
  const c = CORES_AVATAR[h];
  return escuro ? { texto: c.escuro, fundo: c.escuro + '26' } : { texto: c.claro, fundo: c.claro + '1F' };
}

function Etiqueta({ texto, cor, fundo }: { texto: string; cor: string; fundo: string }) {
  return (
    <View style={{ backgroundColor: fundo, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: cor }}>{texto}</Text>
    </View>
  );
}

function Acao({ icone, texto, cor, onPress, disabled }: { icone: React.ReactNode; texto: string; cor: string; onPress: () => void; disabled?: boolean }) {
  const { C } = useTema();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled}
      style={{ flexGrow: 1, flexBasis: '45%', height: 38, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? 0.5 : 1 }}>
      {icone}
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: cor }}>{texto}</Text>
    </TouchableOpacity>
  );
}

/** Linha da lista: nome, papel e faturado; tocar abre os números do mês, o pagamento e as ações. */
function LinhaProf({ membro, primeira, aberta, onAlternar, visiveis, podeAlterarRole, podeGerenciar, podePagar, pagando, excecoes, rotulosExcecoes, onVerExcecoes, onEditar, onToggle, onPagar, onAlterarRole }: {
  membro: MembroEquipe;
  primeira: boolean;
  aberta: boolean;
  onAlternar: () => void;
  /** Números que a pessoa logada pode ver (`numerosVisiveis`): sem a chave, "—" em vez de zeros falsos. */
  visiveis: { producao: boolean; comissao: boolean };
  /** Quantidade de exceções individuais de permissão (0 = sem selo). */
  excecoes: number;
  /** Nomes das permissões que diferem do papel (no web é o tooltip do selo; aqui aparece sob o selo). */
  rotulosExcecoes: string[];
  onVerExcecoes: () => void;
  /** Editar, ativar/desativar — mesma regra do web (`podeGerenciarMembro`). */
  podeGerenciar: boolean;
  podeAlterarRole: boolean;
  /** `comissoes.pagar` — o banco exige essa chave no UPDATE de `comissoes`. */
  podePagar: boolean;
  pagando: boolean;
  onEditar: () => void;
  onToggle: () => void;
  onPagar: () => void;
  onAlterarRole: () => void;
}) {
  const { C, escuro } = useTema();
  const cor = membro.ativo ? corDoNome(membro.user.nome, escuro) : { texto: C.text4, fundo: C.bg };
  const temPendente = visiveis.comissao && membro.comissao_pendente > 0;

  function ligar() {
    if (membro.user.telefone) Linking.openURL(`tel:${membro.user.telefone}`);
  }
  function whatsapp() {
    // toWhatsApp não duplica o DDI de número já salvo com 55.
    if (membro.user.telefone) Linking.openURL(`https://wa.me/${toWhatsApp(membro.user.telefone)}`);
  }

  return (
    <View style={{ borderTopWidth: primeira ? 0 : 1, borderTopColor: C.bg, opacity: membro.ativo ? 1 : 0.62 }}>
      <TouchableOpacity onPress={onAlternar} activeOpacity={0.7} accessibilityState={{ expanded: aberta }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: cor.fundo, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: cor.texto }}>{iniciaisNome(membro.user.nome)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{membro.user.nome}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{rotuloPapel(membro.role)} · </Text>
            <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>{`${membro.percentual_comissao}%`}</SecretText>
            {!membro.ativo && <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}> · Desativada</Text>}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
            {visiveis.producao ? formatarMoeda(membro.total_mes) : '—'}
          </SecretText>
          {temPendente && (
            <SecretText style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.amberTexto }}>
              {`${formatarMoeda(membro.comissao_pendente)} a pagar`}
            </SecretText>
          )}
        </View>
        <View style={{ transform: [{ rotate: aberta ? '180deg' : '0deg' }] }}>
          <ChevronDown size={16} color={C.text4} />
        </View>
      </TouchableOpacity>

      {aberta && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          {/* Etiquetas */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Etiqueta texto={membro.ativo ? 'Ativa' : 'Desativada'} cor={membro.ativo ? C.greenTexto : C.text3} fundo={membro.ativo ? C.greenSoft : C.bg} />
            {membro.tipo_contrato && <Etiqueta texto={rotuloContrato(membro.tipo_contrato)} cor={C.text2} fundo={C.bg} />}
            {membro.role !== 'owner' && excecoes > 0 && (
              <TouchableOpacity onPress={onVerExcecoes}>
                <Etiqueta texto={`${excecoes} ${excecoes === 1 ? 'exceção' : 'exceções'} de permissão`} cor={C.primaryTexto} fundo={C.primarySoft} />
              </TouchableOpacity>
            )}
          </View>
          {membro.role !== 'owner' && excecoes > 0 && rotulosExcecoes.length > 0 && (
            <Text numberOfLines={2} style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
              {rotulosExcecoes.join(', ')}
            </Text>
          )}

          {/* Números do mês */}
          <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: C.border, borderRadius: 10 }}>
            {[
              { value: visiveis.producao ? String(membro.atendimentos_mes) : '—', label: 'Atendimentos' },
              { value: visiveis.producao ? formatarMoeda(membro.total_mes) : '—',  label: 'Faturado' },
              { value: visiveis.comissao ? formatarMoeda(membro.comissao_mes) : '—', label: 'Comissão' },
            ].map((s, i) => (
              <View key={s.label} style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 9, borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: C.border }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3 }}>{s.label}</Text>
                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text, marginTop: 1 }}>
                  {s.value}
                </SecretText>
              </View>
            ))}
          </View>

          {/* Pagar comissão do mês */}
          {membro.ativo && temPendente && podePagar && (
            <TouchableOpacity onPress={onPagar} disabled={pagando}
              style={{ height: 44, borderRadius: 10, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: pagando ? 0.6 : 1 }}>
              {pagando ? (
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}>Registrando...</Text>
              ) : (
                <>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}>Pagar </Text>
                  <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}>{formatarMoeda(membro.comissao_pendente)}</SecretText>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}> do mês</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {/* Pendente do mês sem permissão de pagar: só informa */}
          {membro.ativo && temPendente && !podePagar && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.amberTexto }}>Comissão a pagar no mês: </Text>
              <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.amberTexto }}>{formatarMoeda(membro.comissao_pendente)}</SecretText>
            </View>
          )}

          {membro.ativo && visiveis.comissao && membro.comissao_pendente_anterior > 0 && (
            <TouchableOpacity onPress={() => router.push('/(empresa)/comissoes' as any)} style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.amberTexto }}>+ </Text>
              <SecretText style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.amberTexto }}>{formatarMoeda(membro.comissao_pendente_anterior)}</SecretText>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.amberTexto }}> de meses anteriores — pague em Comissões</Text>
            </TouchableOpacity>
          )}

          {/* Sem comissoes.ver_todas a RLS esconde as comissões da colega: nunca "Comissão em dia" falso. */}
          {membro.ativo && !visiveis.comissao && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>Comissão pendente: —</Text>
          )}

          {membro.ativo && visiveis.comissao && !temPendente && membro.comissao_pendente_anterior === 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={13} color={C.greenTexto} strokeWidth={2.5} />
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.greenTexto }}>Comissão em dia</Text>
            </View>
          )}

          {/* Ações */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {membro.user.telefone ? (
              <>
                <Acao icone={<MaterialCommunityIcons name="whatsapp" size={15} color={C.greenTexto} />} texto="WhatsApp" cor={C.greenTexto} onPress={whatsapp} />
                <Acao icone={<Phone size={14} color={C.text2} strokeWidth={2} />} texto="Ligar" cor={C.text2} onPress={ligar} />
              </>
            ) : null}
            {podeGerenciar && (
              <Acao icone={<Edit3 size={14} color={C.text} strokeWidth={2} />} texto="Editar" cor={C.text} onPress={onEditar} />
            )}
            {podeAlterarRole && (
              <Acao icone={<UserCog size={14} color={C.text2} strokeWidth={2} />}
                texto={membro.role === 'gestor' ? 'Rebaixar' : 'Promover a gestora'} cor={C.text2} onPress={onAlterarRole} />
            )}
            {podeGerenciar && (membro.ativo ? (
              <Acao icone={<PowerOff size={14} color={C.rose} strokeWidth={2} />} texto="Desativar" cor={C.rose} onPress={onToggle} />
            ) : (
              <Acao icone={<RotateCcw size={14} color={C.primaryTexto} strokeWidth={2} />} texto="Reativar" cor={C.primaryTexto} onPress={onToggle} />
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Equipe() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const { empresaAtiva, isOwner, user, roleAtivo } = useAuthStore();
  const { pode, papel, permissoesCarregadas } = usePermissoes();
  // O selo leva à aba Permissões, que só dona/gestora enxergam.
  const veSeloExcecoes = isOwner || papel === 'gestor';
  const podeGerenciarEquipe = pode('equipe.gerenciar');
  const podePagar = pode('comissoes.pagar');
  const qc = useQueryClient();

  const { data: membros = [], isLoading, isFetching, isError, error, refetch } = useEquipe(podeGerenciarEquipe);
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const pagandoRef = useRef(false);

  const { data: cfgPermissoes } = useQuery({
    queryKey: ['equipe-permissoes', empresaAtiva?.id],
    enabled: !!empresaAtiva?.id && veSeloExcecoes && podeGerenciarEquipe,
    staleTime: 1000 * 60,
    queryFn: () => carregarConfigPermissoes(supabase, empresaAtiva!.id).catch(() => configVazia()),
  });

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  const onRefresh = useCallback(() => refetch(), [refetch]);

  if (!fontsLoaded) return null;

  if (permissoesCarregadas && !podeGerenciarEquipe) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16, color: C.text2, textAlign: 'center' }}>
          Sem permissão para gerenciar a equipe
        </Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: '#fff' }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const empresaId = empresaAtiva?.id;
  const meuRole = isOwner ? 'owner' : (roleAtivo ?? 'profissional');
  const membrosVisiveis = filtrarPorBusca(membros, busca, (m) => [m.user?.nome, m.user?.email]);
  const ativos   = membros.filter((m) => m.ativo).length;
  const mesChave = chaveMesBRT(new Date());
  const mesNome  = rotuloMesAno(mesChave);
  // Sem permissões ou empresa ainda: só carregamento — nunca zeros, "Nenhuma profissional" nem o botão de adicionar.
  const carregando = !permissoesCarregadas || !empresaAtiva || isLoading;
  // Em erro sem dados: só o banner — nunca "nenhuma profissional" com zeros.
  const semDados = isError && membros.length === 0;
  // user_id → nome, para as frases do histórico (o banco só devolve nome de quem é colega).
  const nomesEquipe: Record<string, string> = {};
  for (const m of membros) if (m.user?.nome) nomesEquipe[m.user_id] = m.user.nome;
  const verConvitesEHistorico = !!empresaId && (podeGerenciarEquipe || isOwner);
  const erroCarga = isError ? (error instanceof Error ? error.message : 'Não foi possível carregar a equipe.') : '';

  /** Recarrega a equipe (aguardável) e invalida profissionais e os números financeiros. */
  function invalidarTudo() {
    qc.invalidateQueries({ queryKey: ['profissionais'] });
    invalidarFinanceiro(qc);
    return qc.invalidateQueries({ queryKey: ['equipe'] });
  }

  async function gravarAtivo(m: MembroEquipe, ativo: boolean) {
    if (!empresaId) return;
    try {
      await alterarAtivo(supabase, empresaId, m.id, ativo);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível salvar.');
      return;
    }
    invalidarTudo();
  }

  function toggleAtivo(m: MembroEquipe) {
    if (!m.ativo) { gravarAtivo(m, true); return; }
    Alert.alert(
      'Desativar profissional',
      `"${m.user.nome}" não aparecerá em novos agendamentos. Esta ação pode ser desfeita reativando o perfil.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Desativar', style: 'destructive', onPress: () => { gravarAtivo(m, false); } },
      ],
    );
  }

  async function trocarPapel(m: MembroEquipe) {
    if (!empresaId || m.role === 'owner') return;
    const novoRole = m.role === 'gestor' ? 'profissional' : 'gestor';
    try {
      await alterarPapel(supabase, empresaId, m.id, novoRole);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível trocar o papel.');
      return;
    }
    invalidarTudo();
  }

  /** Pagar = só as pendentes do MÊS ATUAL (decisão do dono); as anteriores ficam para a tela Comissões. Sem otimismo. */
  async function pagarDoMes(m: MembroEquipe) {
    if (!empresaId || pagandoRef.current || m.ids_pendentes_mes.length === 0) return;
    pagandoRef.current = true;
    setPagandoId(m.id);
    try {
      const r = await pagarComissoes(supabase, empresaId, m.ids_pendentes_mes);
      if (r.naoConfirmados.length > 0) {
        Alert.alert('Erro', r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
      }
      await invalidarTudo();
    } finally {
      pagandoRef.current = false;
      setPagandoId(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={onRefresh} tintColor={C.accent} />}
      >
        {/* ── Header padrão ── */}
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Equipe" apoio={`${mesNome} · ${ativos} ${ativos === 1 ? 'profissional ativa' : 'profissionais ativas'}`} marginBottom={12}>
            <Espacador />
            <BotaoExportar
              redondo
              disabled={carregando || isError}
              definicao={definicaoEquipe(mesChave)}
              getLinhas={() => membros.map((m) => {
                const v = numerosVisiveis(user?.id, m.user_id, pode);
                return { nome: m.user.nome, telefone: m.user.telefone ?? null, percentual: m.percentual_comissao,
                  atendimentosMes: v.producao ? m.atendimentos_mes : null, totalMes: v.producao ? m.total_mes : null, ativo: m.ativo };
              })}
              cor={C.text2}
            />
            {!carregando && (
              <BotaoCriar rotulo="Convidar" onPress={() => router.push('/(empresa)/convidar-profissional' as any)} />
            )}
          </CabecalhoTela>
        </FaixaTopo>

        {/* ── Erro de carga ── */}
        {erroCarga ? (
          <View style={{ marginHorizontal: 16, marginBottom: 12, backgroundColor: C.roseSoft, borderRadius: 10, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.rose, lineHeight: 18 }}>
              {erroCarga}
            </Text>
            <TouchableOpacity onPress={() => refetch()}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.rose, textDecorationLine: 'underline' }}>
                Tentar de novo
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {carregando && (
          <SkLista linhas={4} />
        )}

        {/* ── Convites pendentes (migration 092; some sem ela) ── */}
        {verConvitesEHistorico && !carregando && (
          <View>
            <ConvitesPendentesSecao empresaId={empresaId!} isOwner={isOwner} />
          </View>
        )}

        {/* ── Lista ── */}
        {!semDados && !carregando && (
          <>
            {membros.length > 6 && (
              <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar profissional por nome ou e-mail"
                style={{ marginHorizontal: 16, marginBottom: 10 }} />
            )}
            {busca.trim().length > 0 && membrosVisiveis.length === 0 && (
              <Text style={{ textAlign: 'center', marginBottom: 12, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text3 }}>
                Nenhuma profissional encontrada para “{busca.trim()}”.
              </Text>
            )}
            <View style={{ marginHorizontal: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
              {membrosVisiveis.map((m, i) => (
                <LinhaProf
                  key={m.id}
                  membro={m}
                  primeira={i === 0}
                  aberta={abertoId === m.id}
                  onAlternar={() => setAbertoId((a) => (a === m.id ? null : m.id))}
                  visiveis={numerosVisiveis(user?.id, m.user_id, pode)}
                  podeAlterarRole={podeAtribuirRole(meuRole, 'gestor') && m.role !== 'owner' && m.user_id !== user?.id}
                  podeGerenciar={podeGerenciarMembro({ isOwner, userId: user?.id ?? '' }, podeGerenciarEquipe, { role: m.role, userId: m.user_id })}
                  podePagar={podePagar}
                  pagando={pagandoId === m.id}
                  excecoes={veSeloExcecoes && cfgPermissoes ? contarExcecoes(cfgPermissoes, m.user_id, m.role) : 0}
                  rotulosExcecoes={veSeloExcecoes && cfgPermissoes ? rotulosExcecoes(cfgPermissoes, m.user_id, m.role) : []}
                  onVerExcecoes={() => router.push(`/(empresa)/configuracoes?aba=permissoes&membro=${m.user_id}` as any)}
                  onEditar={() => router.push(`/(empresa)/editar-profissional/${m.id}` as any)}
                  onToggle={() => toggleAtivo(m)}
                  onPagar={() => pagarDoMes(m)}
                  onAlterarRole={() => trocarPapel(m)}
                />
              ))}

              {membros.length === 0 && (
                <View style={{ padding: 28, alignItems: 'center', gap: 12 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>
                    Nenhuma profissional na equipe ainda.
                  </Text>
                  <TouchableOpacity
                    onPress={() => router.push('/(empresa)/convidar-profissional' as any)}
                    style={{ backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 }}
                  >
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: '#fff' }}>
                      Convidar profissional
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </>
        )}

        {/* ── Últimos acessos (migration 113; permissão extra) ── */}
        {!!empresaId && !carregando && pode('equipe.ver_acessos') && <UltimosAcessos empresaId={empresaId} />}

        {/* ── Histórico (migration 092; some sem ela) ── */}
        {verConvitesEHistorico && !carregando && (
          <View style={{ marginTop: 16 }}>
            <HistoricoEquipeSecao empresaId={empresaId!} nomes={nomesEquipe} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Equipe);
