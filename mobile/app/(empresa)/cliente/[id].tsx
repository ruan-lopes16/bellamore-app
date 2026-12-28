import { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  Linking, Alert, Modal,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft, Phone, MessageCircle, Plus,
  MoreHorizontal, AlertTriangle, Archive, Trash2, X, ShieldCheck,
} from 'lucide-react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useClienteDetalhe } from '@/hooks/useClientes';
import { idadeCliente, formatarAniversario, parseEndereco, contatosCliente, textoAniversarioCliente } from '@shared/clientes';
import {
  arquivarCliente, reativarCliente, clienteTemHistorico, excluirCliente, textoItensVenda, textoTaxaHistorico,
  MSG_EXCLUSAO_COM_HISTORICO, type ItemHistorico,
} from '@shared/clientes-consultas';
import { kpisPerfilCliente, tagsPerfilCliente, AVISO_CLIENTE_ARQUIVADA } from '@shared/clientes-segmentos';
import { calcularPacotesAtivosCliente } from '@shared/pacotes';
import { carregarCandidatosVinculo } from '@shared/pacotes-consultas';
import { chaveDiaBRT, hojeBRT } from '@shared/periodos';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { SecretText } from '@/components/Secret';
import { OlhoPadrao } from '@/components/CabecalhoTela';
import { usePermissoes } from '@/lib/permissions';
import { ObservacoesDaCliente, useContagemObs } from '@/components/observacoes/ObservacoesDaCliente';
import { proximoHorario } from '@shared/clientes-ficha';
import { SaldoCliente } from '@/components/SaldoCliente';
import { podeArquivarCliente, podeEditarAnamnese, opcoesRemoverCliente } from '@shared/permissoes';
import {
  normalizarAnamnese, restricoesAnamnese, anamnesePreenchida, ehRestricao,
  PERGUNTAS_SIM_NAO, PERGUNTAS_OPCOES,
} from '@shared/anamnese';
import { formatarMoeda } from '@shared/moeda';
import { BarraDeStatus, comTemaDoUsuario, useTema, type Paleta } from '@/lib/tema';
import { corTagCliente, corTagClientePadrao } from '@/lib/corTagCliente';
import { SkDetalhe } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────

const statusConfig = (C: Paleta): Record<string, { label: string; bg: string; color: string }> => ({
  agendado:   { label: 'Agendado',   bg: C.amberSoft,   color: C.amberTexto },
  confirmado: { label: 'Confirmado', bg: C.primarySoft, color: C.primaryTexto },
  concluido:  { label: 'Concluído',  bg: C.greenSoft,   color: C.greenTexto },
  cancelado:  { label: 'Cancelado',  bg: C.redSoft,     color: C.redTexto },
  faltou:     { label: 'Faltou',     bg: C.redSoft,     color: C.redTexto },
});

/** Abas do perfil (redesign Fichário): Histórico primeiro. */
type Aba = 'historico' | 'observacoes' | 'dados' | 'anamnese';
const ROTULO_ABA: Record<Aba, string> = { historico: 'Histórico', observacoes: 'Observações', dados: 'Dados', anamnese: 'Anamnese' };

// ── Helpers ──────────────────────────────────────────────────

/** "dd/mm" (Brasília) de um instante, para a coluna de data do histórico. */
function diaMesBRT(instante: string): string {
  const [, m, d] = chaveDiaBRT(instante).split('-');
  return `${d}/${m}`;
}

function iniciaisNome(nome: string) {
  return (nome ?? '').split(' ').slice(0, 2).map((n) => n[0]).join('').toUpperCase();
}

// ── Dados cadastrais ─────────────────────────────────────────

function InfoRow({ label, value, ultima = false }: { label: string; value: string; ultima?: boolean }) {
  const { C } = useTema();
  return (
    <View style={{ paddingVertical: 11, paddingHorizontal: 14, borderBottomWidth: ultima ? 0 : 1, borderBottomColor: C.bg }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3, marginBottom: 2 }}>{label}</Text>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.text }}>{value}</Text>
    </View>
  );
}

// ── Anamnese row ─────────────────────────────────────────────

function AnamneseRow({ pergunta, resposta, tipo }: {
  pergunta: string; resposta: string;
  tipo: 'alerta' | 'ok' | 'neutro';
}) {
  const { C } = useTema();
  const respostaColor = tipo === 'alerta' ? C.redTexto : tipo === 'ok' ? C.greenTexto : C.text2;
  return (
    <View style={{
      paddingVertical: 11, paddingHorizontal: 14,
      flexDirection: 'row', alignItems: 'flex-start', gap: 10,
      borderBottomWidth: 1, borderBottomColor: C.bg,
    }}>
      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text3, flex: 1, lineHeight: 17 }}>
        {pergunta}
      </Text>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: respostaColor, textAlign: 'right', flex: 1, lineHeight: 17 }}>
        {resposta}
      </Text>
    </View>
  );
}

// ── Linha do histórico ───────────────────────────────────────

/**
 * Uma linha do histórico único (`ItemHistorico` de shared/clientes-consultas):
 * atendimento e serviço extra abrem o detalhe (o extra pela comanda, `?tipo=comanda`);
 * venda mostra os itens; taxas mostram o status e a forma de pagamento.
 */
function LinhaHistorico({ item, ultima }: { item: ItemHistorico; ultima: boolean }) {
  const { C } = useTema();
  const data = diaMesBRT(item.data);

  let titulo: string;
  let subtitulo: string;
  let badge: { label: string; bg: string; color: string } | null = null;
  let valor: string | null = formatarMoeda(item.valor);
  let destino: string | null = null;

  switch (item.tipo) {
    case 'atendimento':
      titulo = item.servicos || 'Serviço';
      subtitulo = item.profissional ? `Com ${item.profissional.split(' ')[0]}` : 'Atendimento';
      badge = statusConfig(C)[item.status] ?? statusConfig(C).agendado;
      // Sessão de pacote vale R$ 0 no total gasto: mostra o rótulo em vez do valor.
      if (item.pacote) valor = null;
      destino = `/(empresa)/agendamento/${item.id}`;
      break;
    case 'extra':
      titulo = item.descricao;
      subtitulo = 'Serviço extra da comanda';
      destino = `/(empresa)/agendamento/${item.comandaId}?tipo=comanda`;
      break;
    case 'venda':
      // Sem tela de detalhe de venda (nem no web): os itens ficam visíveis na própria linha.
      titulo = 'Venda avulsa';
      subtitulo = textoItensVenda(item.itens);
      break;
    case 'taxa_reserva':
    case 'taxa_cancelamento': {
      const taxa = textoTaxaHistorico(item.tipo, item.status, item.metodo);
      titulo = taxa.titulo;
      subtitulo = taxa.detalhe;
      break;
    }
  }

  const conteudo = (
    <>
      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text, width: 42 }}>{data}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: C.text }}>
          {titulo}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 1 }}>
          {subtitulo}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        {valor !== null ? (
          <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>
            {valor}
          </SecretText>
        ) : (
          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>
            Sessão de pacote
          </Text>
        )}
        {badge && (
          <View style={{ backgroundColor: badge.bg, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10.5, color: badge.color }}>
              {badge.label}
            </Text>
          </View>
        )}
      </View>
    </>
  );

  const estilo = {
    paddingHorizontal: 14, paddingVertical: 11,
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10,
    borderBottomWidth: ultima ? 0 : 1, borderBottomColor: C.bg,
  };

  if (!destino) return <View style={estilo}>{conteudo}</View>;
  const rota = destino;
  return (
    <TouchableOpacity onPress={() => router.push(rota as any)} style={estilo} activeOpacity={0.7}>
      {conteudo}
    </TouchableOpacity>
  );
}

// ── Tela principal ───────────────────────────────────────────

function ClientePerfil() {
  const { C } = useTema();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [aba, setAba] = useState<Aba>('historico');
  const totalObs = useContagemObs(id);
  const qc = useQueryClient();
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const empresaId = useAuthStore((s) => s.empresaAtiva?.id);

  const { data: cliente, isLoading, isError, refetch } = useClienteDetalhe(id);

  // Pacotes ativos da cliente (quadro abaixo de "Atenção"), mesma regra da Agenda e da Comanda.
  const pacotes = useQuery({
    queryKey: ['cliente-pacotes-ativos', empresaId, id],
    enabled: !!empresaId && !!id,
    queryFn: async () => {
      const rows = await carregarCandidatosVinculo(supabase as any, empresaId!, id);
      const validade = new Map(rows.map((r) => [r.id, r.data_validade]));
      return calcularPacotesAtivosCliente(rows, hojeBRT()).map((p) => ({ ...p, validade: validade.get(p.id) ?? null }));
    },
  });

  const [modalRemover, setModalRemover] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [gravandoAtivo, setGravandoAtivo] = useState(false);

  /** Lista (segmentos/arquivadas) e perfil mudam juntos ao arquivar ou reativar. */
  function invalidarClientes() {
    qc.invalidateQueries({ queryKey: ['clientes'] });
    qc.invalidateQueries({ queryKey: ['cliente-detalhe'] });
  }

  async function arquivar() {
    setModalRemover(false);
    if (!empresaId || gravandoAtivo) return;
    setGravandoAtivo(true);
    try {
      await arquivarCliente(supabase as any, empresaId, id);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível arquivar a cliente.');
      return;
    } finally {
      setGravandoAtivo(false);
    }
    invalidarClientes();
    router.back();
  }

  async function reativar() {
    setModalRemover(false);
    if (!empresaId || gravandoAtivo) return;
    setGravandoAtivo(true);
    try {
      await reativarCliente(supabase as any, empresaId, id);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível reativar a cliente.');
      return;
    } finally {
      setGravandoAtivo(false);
    }
    invalidarClientes();
  }

  /** Exclusão definitiva: só sem histórico (mesma regra e textos do web, em shared). */
  async function pedirExclusao() {
    setModalRemover(false);
    try {
      if (await clienteTemHistorico(supabase as any, id)) {
        Alert.alert('Não é possível excluir', MSG_EXCLUSAO_COM_HISTORICO);
        return;
      }
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível conferir o histórico da cliente.');
      return;
    }
    Alert.alert(
      'Excluir permanentemente',
      `"${cliente?.nome}" será excluída para sempre — essa ação não pode ser desfeita.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Excluir para sempre', style: 'destructive', onPress: confirmarExcluir },
      ],
    );
  }

  async function confirmarExcluir() {
    if (!empresaId) return;
    setExcluindo(true);
    try {
      // .select('id') + conferência de linhas: RLS que recusa devolve sucesso com 0 linhas.
      await excluirCliente(supabase as any, empresaId, id);
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : 'Não foi possível excluir a cliente.');
      return;
    } finally {
      setExcluindo(false);
    }
    invalidarClientes();
    router.back();
  }

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) return null;
  if (isLoading) return <SkDetalhe />;

  if (!cliente) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text, textAlign: 'center' }}>
          {isError ? 'Não foi possível carregar a cliente.' : 'Cliente não encontrada.'}
        </Text>
        {isError && (
          <TouchableOpacity onPress={() => refetch()} style={{ marginTop: 16 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Tentar novamente</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const idade = idadeCliente(cliente.data_nascimento);
  const idadeLabel = idade !== null ? `${idade} anos` : null;
  const aniversario = textoAniversarioCliente(cliente.data_nascimento, hojeBRT());
  const end = parseEndereco(cliente.endereco);
  const enderecoLinha = [end.logradouro, end.numero].filter(Boolean).join(', ');

  // Ficha no formato canônico (aceita também os formatos antigos) — igual ao web
  const fichaAnamnese = normalizarAnamnese(cliente.anamnese?.respostas);
  const restricoes = restricoesAnamnese(fichaAnamnese);
  const temAnamnese = anamnesePreenchida(fichaAnamnese);

  // Histórico e KPIs: fonte única de shared. Com erro de carga, "—" e aviso (nunca zero).
  const agregado = cliente.agregado;
  const erroHistorico = cliente.erroHistorico;
  // Tags e KPIs: os mesmos textos do web (shared/clientes-segmentos); sem agregado, "—" e sem segmento.
  const tags = tagsPerfilCliente(cliente, agregado, hojeBRT());
  const kpis = kpisPerfilCliente(agregado, hojeBRT());
  const contatos = contatosCliente(cliente.telefone);
  const arquivada = cliente.ativo === false;
  const remover = opcoesRemoverCliente(arquivada, pode);

  const painel = { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' as const };
  const tituloSecao = { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14.5, color: C.text };
  const botaoContorno = {
    height: 38, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6,
  };
  const linhasDados = [
    { label: 'Nome completo', value: cliente.nome ?? '—' },
    cliente.telefone ? { label: 'Telefone', value: cliente.telefone } : null,
    cliente.email ? { label: 'E-mail', value: cliente.email } : null,
    formatarAniversario(cliente.data_nascimento) !== ''
      ? { label: 'Aniversário', value: `${formatarAniversario(cliente.data_nascimento)}${idadeLabel ? ` · ${idadeLabel}` : ''}` } : null,
    enderecoLinha !== '' ? { label: 'Endereço', value: enderecoLinha } : null,
    end.bairro !== '' ? { label: 'Bairro', value: end.bairro } : null,
    end.complemento !== '' ? { label: 'Complemento', value: end.complemento } : null,
  ].filter((l): l is { label: string; value: string } => l !== null);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BarraDeStatus comFundo />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 48, gap: 14 }}>

        {/* ── Cabeçalho ── */}
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar para Clientes"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6 }}>
              <ChevronLeft size={16} color={C.text3} strokeWidth={2.2} />
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text3 }}>Clientes</Text>
            </TouchableOpacity>
            <OlhoPadrao />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.primaryTexto }}>{iniciaisNome(cliente.nome ?? '')}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={2} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: C.text, letterSpacing: -0.3, lineHeight: 27 }}>
                {cliente.nome}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 3 }}>
                {tags.map((tag) => {
                  const cfg = corTagCliente(C)[tag] ?? corTagClientePadrao(C);
                  return (
                    <View key={tag} style={{ backgroundColor: cfg.bg, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: cfg.color }}>{tag}</Text>
                    </View>
                  );
                })}
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>
                  {[cliente.telefone, aniversario].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
          </View>

          {/* Ações: contatos e "Mais" (arquivar/excluir) contornados; Agendar é a principal */}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {/* tel: só com os dígitos e wa.me com o DDI, de `contatosCliente`; sem telefone, somem (igual ao web). */}
            {contatos && (
              <TouchableOpacity onPress={() => Linking.openURL(contatos.ligar)} style={botaoContorno} accessibilityLabel="Ligar">
                <Phone size={15} color={C.text2} strokeWidth={2} />
              </TouchableOpacity>
            )}
            {contatos && (
              <TouchableOpacity onPress={() => Linking.openURL(contatos.whatsapp)} style={botaoContorno} accessibilityLabel="WhatsApp">
                <MessageCircle size={15} color={C.text2} strokeWidth={2} />
              </TouchableOpacity>
            )}
            {/* "Mais" só abre arquivar/excluir: some se a pessoa não pode nenhum dos dois (regra única). */}
            {remover.algum && (
              <TouchableOpacity onPress={() => setModalRemover(true)} style={botaoContorno} accessibilityLabel="Mais opções">
                <MoreHorizontal size={15} color={C.text2} strokeWidth={2} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => router.push(`/(empresa)/novo-agendamento?clienteId=${id}` as any)}
              style={{ flex: 1, height: 38, borderRadius: 10, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Plus size={16} color="#fff" strokeWidth={2.4} />
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: '#fff' }}>Agendar</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Cliente arquivada: Reativar (mesma permissão de arquivar) ── */}
        {arquivada && (
          <View style={{ ...painel, backgroundColor: C.amberSoft, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Archive size={14} color={C.amberTexto} strokeWidth={2} />
            <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.amberTexto }}>
              {AVISO_CLIENTE_ARQUIVADA}
            </Text>
            {podeArquivarCliente(pode) && (
              <TouchableOpacity
                onPress={reativar}
                disabled={gravandoAtivo}
                style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, opacity: gravandoAtivo ? 0.6 : 1 }}
              >
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.primaryTexto }}>Reativar</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* ── Aviso de erro do histórico (KPIs mostram "—") ── */}
        {!!erroHistorico && (
          <TouchableOpacity onPress={() => refetch()} style={{ ...painel, backgroundColor: C.redSoft, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={14} color={C.redTexto} strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.redTexto }}>
                Não foi possível carregar o histórico.
              </Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11.5, color: C.text3, marginTop: 1 }}>
                {erroHistorico} Toque para tentar novamente.
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {/* ── Os 4 números da cliente numa faixa (2 × 2) ── */}
        <View style={{ ...painel, flexDirection: 'row', flexWrap: 'wrap' }}>
          {kpis.map((k, i) => (
            <View key={k.rotulo} style={{
              width: '50%', paddingHorizontal: 14, paddingVertical: 12,
              borderLeftWidth: i % 2 === 1 ? 1 : 0, borderTopWidth: i >= 2 ? 1 : 0, borderColor: C.border,
            }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>{k.rotulo}</Text>
              {k.secreto && k.valor !== '—' ? (
                <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
                  style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 19, color: C.text, letterSpacing: -0.3, marginTop: 2 }}>
                  {k.valor}
                </SecretText>
              ) : (
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
                  style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: k.rotulo === 'Serviço favorito' ? 15 : 19, color: C.text, letterSpacing: -0.3, marginTop: 2 }}>
                  {k.valor}
                </Text>
              )}
            </View>
          ))}
        </View>

        {/* ── Atenção: restrições da anamnese, observações e situação da ficha ── */}
        {(!!cliente.observacoes || pode('anamnese.ver')) && (
          <View style={{ ...painel, padding: 14, gap: 8 }}>
            <Text style={tituloSecao}>Atenção</Text>
            {pode('anamnese.ver') && restricoes.map((r) => (
              <View key={r} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: C.roseSoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
                <AlertTriangle size={14} color={C.rose} strokeWidth={2} style={{ marginTop: 1 }} />
                <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.rose }}>{r}</Text>
              </View>
            ))}
            {!!cliente.observacoes && (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13.5, color: C.text2, lineHeight: 19 }}>{cliente.observacoes}</Text>
            )}
            {pode('anamnese.ver') && (temAnamnese ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={13} color={C.greenTexto} strokeWidth={2} />
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>Anamnese preenchida</Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.text3 }}>Ficha de anamnese não preenchida.</Text>
                {podeEditarAnamnese(pode) && (
                  <TouchableOpacity onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.primaryTexto }}>Preencher</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        )}

        {/* ── Pacotes ativos (só quando há algum, ou com erro de carga) ── */}
        {(pacotes.isError || (pacotes.data && pacotes.data.length > 0)) && (
          <View style={painel}>
            <Text style={{ ...tituloSecao, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>Pacotes ativos</Text>
            {pacotes.isError ? (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12.5, color: C.redTexto, paddingHorizontal: 14, paddingBottom: 12 }}>
                Não foi possível carregar os pacotes.
              </Text>
            ) : (pacotes.data ?? []).map((p) => (
              <View key={p.id} style={{ paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.bg }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>{p.nome}</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 1 }}>
                  {p.saldoTexto}{p.validade ? ` · válido até ${p.validade.slice(8, 10)}/${p.validade.slice(5, 7)}` : ''}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* ── Saldo da cliente ── */}
        {empresaId && id && (
          <SaldoCliente empresaId={empresaId} clienteId={id}
            podeAjustar={permissoes.isOwner || permissoes.papel === 'gestor'}
            onMudou={() => { void qc.invalidateQueries({ queryKey: ['cliente-detalhe'] }); void qc.invalidateQueries({ queryKey: ['saldo-em-aberto'] }); }}/>
        )}

        {/* ── Abas ── */}
        <View style={painel}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ borderBottomWidth: 1, borderBottomColor: C.border }} contentContainerStyle={{ gap: 20, paddingHorizontal: 14 }}>
            {(['historico', 'observacoes', 'dados', 'anamnese'] as Aba[]).filter((a) => (a === 'anamnese' ? pode('anamnese.ver') : a !== 'observacoes' || totalObs !== null)).map((a) => (
              <TouchableOpacity key={a} onPress={() => setAba(a)} accessibilityRole="tab" accessibilityState={{ selected: aba === a }}
                style={{ height: 42, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: aba === a ? C.primary : 'transparent', marginBottom: -1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13.5, color: aba === a ? C.text : C.text3 }}>
                  {ROTULO_ABA[a]}{a === 'observacoes' && !!totalObs && <Text style={{ color: C.text3 }}>  {totalObs}</Text>}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Aba: Histórico (lista única por data, fonte única de shared) */}
          {aba === 'historico' && (
            erroHistorico ? (
              <View style={{ padding: 20, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.redTexto, textAlign: 'center' }}>
                  Não foi possível carregar o histórico.
                </Text>
                <TouchableOpacity onPress={() => refetch()}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.primaryTexto }}>Tentar novamente</Text>
                </TouchableOpacity>
              </View>
            ) : cliente.historico.length === 0 ? (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3, padding: 20, textAlign: 'center' }}>
                Nenhum registro no histórico
              </Text>
            ) : (
              cliente.historico.map((item, i) => (
                <LinhaHistorico key={`${item.tipo}-${item.id}`} item={item} ultima={i === cliente.historico.length - 1} />
              ))
            )
          )}

          {/* Aba: Observações por procedimento (115) */}
          {aba === 'observacoes' && totalObs !== null && (
            <View style={{ padding: 12 }}>
              <ObservacoesDaCliente cliente={{ id: cliente.id, nome: cliente.nome }}
                proximo={proximoHorario(cliente.historico, Date.now())?.servicos.split(' + ')}
                feitos={cliente.historico.flatMap((i) => (i.tipo === 'atendimento' ? i.servicos.split(' + ') : []))} />
            </View>
          )}

          {/* Aba: Dados cadastrais */}
          {aba === 'dados' && (
            <>
              {pode('clientes.editar') && (
                <TouchableOpacity onPress={() => router.push(`/(empresa)/cliente/${id}/editar` as any)}
                  style={{ alignSelf: 'flex-end', paddingHorizontal: 14, paddingTop: 10 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.primaryTexto }}>Editar</Text>
                </TouchableOpacity>
              )}
              {linhasDados.map((l, i) => <InfoRow key={l.label} label={l.label} value={l.value} ultima={i === linhasDados.length - 1} />)}
            </>
          )}

          {/* Aba: Anamnese */}
          {aba === 'anamnese' && pode('anamnese.ver') && (
            !temAnamnese ? (
              <View style={{ padding: 20, alignItems: 'center', gap: 12 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>
                  Ficha de anamnese não preenchida
                </Text>
                {podeEditarAnamnese(pode) && (
                  <TouchableOpacity
                    onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)}
                    style={{ backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }}
                  >
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: '#fff' }}>Preencher agora</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <>
                {podeEditarAnamnese(pode) && (
                  <TouchableOpacity onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)}
                    style={{ alignSelf: 'flex-end', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.primaryTexto }}>Editar</Text>
                  </TouchableOpacity>
                )}
                {PERGUNTAS_SIM_NAO.map((p) => {
                  const r = fichaAnamnese[p.key];
                  const texto = r.resposta === 'sim' ? (r.detalhe ? `Sim — ${r.detalhe}` : 'Sim')
                    : r.resposta === 'nao' ? 'Não' : 'Não respondido';
                  const alerta = r.resposta === 'sim' && ehRestricao(p.key);
                  return (
                    <AnamneseRow
                      key={p.key} pergunta={p.label} resposta={texto}
                      tipo={alerta ? 'alerta' : r.resposta === 'nao' ? 'ok' : 'neutro'}
                    />
                  );
                })}
                {PERGUNTAS_OPCOES.map((p) => {
                  const rotulo = p.opcoes.find((o) => o.valor === fichaAnamnese[p.key])?.rotulo;
                  return (
                    <AnamneseRow key={p.key} pergunta={p.label} resposta={rotulo ?? 'Não respondido'} tipo="neutro" />
                  );
                })}
                {!!fichaAnamnese.info_adicionais && (
                  <AnamneseRow pergunta="Informações adicionais" resposta={fichaAnamnese.info_adicionais} tipo="neutro" />
                )}
                <AnamneseRow
                  pergunta="Declaração"
                  resposta={fichaAnamnese.declaracao_aceita ? 'Declaração aceita' : 'Declaração não aceita'}
                  tipo={fichaAnamnese.declaracao_aceita ? 'ok' : 'neutro'}
                />
              </>
            )
          )}
        </View>

      </ScrollView>

      {/* Modal de escolha: arquivar ou excluir */}
      <Modal visible={modalRemover} transparent animationType="fade" onRequestClose={() => setModalRemover(false)}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setModalRemover(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
          <TouchableOpacity activeOpacity={1} onPress={() => {}}
            style={{ backgroundColor: C.surface, borderRadius: 20, padding: 20, width: '100%', maxWidth: 340 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 17, color: C.text }}>Remover cliente</Text>
              <TouchableOpacity onPress={() => setModalRemover(false)}>
                <X size={18} color={C.text4} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3, marginBottom: 14 }}>
              O que você deseja fazer com "{cliente?.nome}"?
            </Text>
            {/* Arquivada não tem "Arquivar" aqui: reativa pelo aviso (igual ao web). */}
            {remover.arquivar && (
            <TouchableOpacity onPress={arquivar} disabled={gravandoAtivo}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border, marginBottom: 10, opacity: gravandoAtivo ? 0.6 : 1 }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.amberSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Archive size={16} color={C.amberTexto} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>Arquivar</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
                  Some das listas, mas o histórico é mantido
                </Text>
              </View>
            </TouchableOpacity>
            )}
            {remover.excluir && (
            <TouchableOpacity onPress={pedirExclusao} disabled={excluindo}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border, opacity: excluindo ? 0.6 : 1 }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.roseSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={16} color={C.rose} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>Excluir permanentemente</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>Apaga para sempre — só é possível sem histórico</Text>
              </View>
            </TouchableOpacity>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

export default comTemaDoUsuario(ClientePerfil);
