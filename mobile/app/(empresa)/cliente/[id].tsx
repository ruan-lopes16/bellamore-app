import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Archive, CalendarClock, CalendarPlus, CheckCircle2, ChevronRight, ClipboardList, Info,
  MoreHorizontal, Package, Pencil, Phone, Receipt, ShieldCheck, ShoppingBag, Sparkles, Trash2, UserX, type LucideIcon,
} from 'lucide-react-native';
import { IconeWhats } from '@/components/IconeWhats';
import { Toque } from '@/components/Toque';
import { useClienteDetalhe } from '@/hooks/useClientes';
import { idadeCliente, formatarAniversario, parseEndereco, contatosCliente, textoAniversarioCliente } from '@shared/clientes';
import {
  arquivarCliente, reativarCliente, clienteTemHistorico, excluirCliente, textoItensVenda, textoTaxaHistorico,
  MSG_EXCLUSAO_COM_HISTORICO, type ItemHistorico,
} from '@shared/clientes-consultas';
import { kpisPerfilCliente, tagsPerfilCliente, AVISO_CLIENTE_ARQUIVADA } from '@shared/clientes-segmentos';
import { calcularPacotesAtivosCliente } from '@shared/pacotes';
import { carregarCandidatosVinculo } from '@shared/pacotes-consultas';
import { chaveDiaBRT, hojeBRT, horaBRT, rotuloDataBR } from '@shared/periodos';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { SecretText } from '@/components/Secret';
import { BotaoTopo, BotaoVoltar, COR_FAIXA, FaixaTopo, OlhoPadrao, TopoFormulario } from '@/components/CabecalhoTela';
import { Gaveta } from '@/components/Gaveta';
import { SmoothTabs } from '@/components/SmoothTabs';
import {
  Atalho, Botao, F, Linha, Numeros, Painel, QuadroIcone, Retrato, Selo, SeloSituacao, SITUACAO, TituloPainel, Vazio, type Tom,
} from '@/components/Pecas';
import { usePermissoes } from '@/lib/permissions';
import { ObservacoesDaCliente, useContagemObs } from '@/components/observacoes/ObservacoesDaCliente';
import { apoioKpisCliente, proximoHorario, ritmoDeRetorno, textoRitmo, type RitmoRetorno } from '@shared/clientes-ficha';
import { SaldoCliente } from '@/components/SaldoCliente';
import { podeArquivarCliente, podeEditarAnamnese, opcoesRemoverCliente } from '@shared/permissoes';
import {
  normalizarAnamnese, restricoesAnamnese, anamnesePreenchida, ehRestricao,
  PERGUNTAS_SIM_NAO, PERGUNTAS_OPCOES,
} from '@shared/anamnese';
import { formatarMoeda } from '@shared/moeda';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { tomTagCliente } from '@/lib/corTagCliente';
import { SkDetalhe } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────

/** Abas do perfil (redesign Fichário): Histórico primeiro. */
type Aba = 'historico' | 'observacoes' | 'dados' | 'anamnese';
const ROTULO_ABA: Record<Aba, string> = { historico: 'Histórico', observacoes: 'Observações', dados: 'Dados', anamnese: 'Anamnese' };

// ── Helpers ──────────────────────────────────────────────────

/** "17/12/2026 às 11:30" (Brasília), para a linha do histórico. */
function dataHora(instante: string): string {
  return `${rotuloDataBR(chaveDiaBRT(instante))} às ${horaBRT(instante)}`;
}

// ── Dados cadastrais ─────────────────────────────────────────

function InfoRow({ label, value, primeira = false }: { label: string; value: string; primeira?: boolean }) {
  const { C } = useTema();
  return (
    <View style={{ paddingVertical: 11, paddingHorizontal: 16, borderTopWidth: primeira ? 0 : 1, borderTopColor: C.linha }}>
      <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3, marginBottom: 1 }}>{label}</Text>
      <Text style={{ fontFamily: F.medio, fontSize: 15, color: C.text }}>{value}</Text>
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
    <View style={{ paddingVertical: 11, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderTopWidth: 1, borderTopColor: C.linha }}>
      <Text style={{ flex: 1.3, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text2 }}>
        {pergunta}
      </Text>
      <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: respostaColor, textAlign: 'right' }}>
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
function LinhaHistorico({ item, primeira }: { item: ItemHistorico; primeira: boolean }) {
  const { C } = useTema();
  const data = dataHora(item.data);

  let titulo: string;
  let subtitulo: string;
  let icone: LucideIcon = Receipt;
  let tom: Tom = 'marca';
  let status: string | null = null;
  let valor: string | null = formatarMoeda(item.valor);
  let destino: string | null = null;

  switch (item.tipo) {
    case 'atendimento':
      titulo = item.servicos || 'Serviço';
      subtitulo = item.profissional ? `com ${item.profissional.split(' ')[0]}` : 'atendimento';
      status = item.status === 'concluido' ? null : item.status;
      icone = item.status === 'concluido' ? CheckCircle2 : CalendarClock;
      tom = item.status === 'concluido' ? 'verde' : SITUACAO[item.status]?.tom === 'rosa' || item.status === 'faltou' ? 'rosa' : 'marca';
      // Sessão de pacote vale R$ 0 no total gasto: mostra o rótulo em vez do valor.
      if (item.pacote) valor = null;
      destino = `/(empresa)/agendamento/${item.id}`;
      break;
    case 'extra':
      titulo = item.descricao;
      subtitulo = 'serviço extra da comanda';
      icone = Sparkles;
      destino = `/(empresa)/agendamento/${item.comandaId}?tipo=comanda`;
      break;
    case 'venda':
      // Sem tela de detalhe de venda (nem no web): os itens ficam visíveis na própria linha.
      titulo = 'Venda avulsa';
      subtitulo = textoItensVenda(item.itens);
      icone = ShoppingBag;
      break;
    case 'taxa_reserva':
    case 'taxa_cancelamento': {
      const taxa = textoTaxaHistorico(item.tipo, item.status, item.metodo);
      titulo = taxa.titulo;
      subtitulo = taxa.detalhe;
      break;
    }
  }

  const rota = destino;
  return (
    <Linha primeira={primeira} onPress={rota ? () => router.push(rota as any) : undefined}
      antes={<QuadroIcone icone={icone} tom={tom} />} titulo={titulo} apoio={`${data}, ${subtitulo}`}
      depois={<View style={{ alignItems: 'flex-end', gap: 4 }}>
        {valor !== null
          ? <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{valor}</SecretText>
          : <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text3 }}>Sessão de pacote</Text>}
        {status && <SeloSituacao status={status} />}
      </View>} />
  );
}

/** Ritmo de retorno: as visitas numa linha do tempo e quando ela costuma voltar (igual ao web). */
function Ritmo({ ritmo }: { ritmo: RitmoRetorno }) {
  const { C } = useTema();
  const ponto = (p: number) => ({ position: 'absolute' as const, left: `${p}%` as `${number}%` });
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.linha }}
      accessible accessibilityLabel={`Ritmo de retorno. ${textoRitmo(ritmo)}${ritmo.retorno ? `. Costuma voltar em ${rotuloDataBR(ritmo.retorno.dia)}` : ''}`}>
      <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>Ritmo de retorno</Text>
      <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3, marginTop: 1 }}>
        {textoRitmo(ritmo)}{ritmo.retorno ? `. ${ritmo.retorno.atrasado ? 'Era esperada em' : 'Próxima por volta de'} ${rotuloDataBR(ritmo.retorno.dia).slice(0, 5)}` : ''}
      </Text>
      <View style={{ height: 52, marginTop: 6, marginHorizontal: 6 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 22, height: 2, borderRadius: 1, backgroundColor: C.trilho }} />
        <View style={{ ...ponto(ritmo.hoje), top: 10, width: 2, height: 26, marginLeft: -1, borderRadius: 1, backgroundColor: C.rose }} />
        <Text style={{ ...ponto(ritmo.hoje), top: -7, width: 40, marginLeft: -20, textAlign: 'center', fontFamily: F.semi, fontSize: 12, color: C.rose }}>hoje</Text>
        {ritmo.visitas.map((v) => <View key={v.id} style={{ ...ponto(v.posicao), top: 17, width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: C.accent }} />)}
        {ritmo.retorno?.posicao != null && (
          <View style={{ ...ponto(ritmo.retorno.posicao), top: 17, width: 12, height: 12, marginLeft: -6, borderRadius: 6, borderWidth: 2, borderColor: C.accent, backgroundColor: C.surface }} />
        )}
        {ritmo.meses.map((m) => (
          <Text key={m.chave} style={{ ...ponto(m.posicao), top: 36, width: 36, marginLeft: -4, fontFamily: F.normal, fontSize: 12, color: C.text3 }}>{MESES[Number(m.chave.slice(5)) - 1]}</Text>
        ))}
      </View>
    </View>
  );
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// ── Tela principal ───────────────────────────────────────────

/** Ação da faixa só com ícone. */
function AcaoTopo({ icone: Icone, rotulo, onPress }: { icone: LucideIcon; rotulo: string; onPress: () => void }) {
  return (
    <Toque onPress={onPress} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 50, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.13)' }}>
      <Icone size={19} color="#FFFFFF" strokeWidth={2} />
    </Toque>
  );
}

function ClientePerfil() {
  const { C } = useTema();
  const { id } = useLocalSearchParams<{ id: string }>();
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


  if (isLoading) return <SkDetalhe />;

  if (!cliente) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <TopoFormulario titulo="Cliente" voltar={() => router.back()} />
        <Vazio icone={UserX} titulo={isError ? 'Não foi possível carregar a cliente.' : 'Cliente não encontrada.'}
          acao={isError ? <Botao texto="Tentar novamente" onPress={() => refetch()} /> : <Botao texto="Voltar" onPress={() => router.back()} />} />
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

  const apoios = apoioKpisCliente(agregado, cliente.historico);
  const proximo = proximoHorario(cliente.historico, Date.now());
  const ritmo = erroHistorico ? null : ritmoDeRetorno(cliente.historico, hojeBRT());
  const abas = (['historico', 'observacoes', 'dados', 'anamnese'] as Aba[])
    .filter((a) => (a === 'anamnese' ? pode('anamnese.ver') : a !== 'observacoes' || totalObs !== null));
  const linhasDados = [
    { label: 'Nome completo', value: cliente.nome ?? '—' },
    cliente.telefone ? { label: 'Telefone', value: cliente.telefone } : null,
    cliente.email ? { label: 'E-mail', value: cliente.email } : null,
    formatarAniversario(cliente.data_nascimento) !== ''
      ? { label: 'Aniversário', value: `${formatarAniversario(cliente.data_nascimento)}${idadeLabel ? `, ${idadeLabel}` : ''}` } : null,
    enderecoLinha !== '' ? { label: 'Endereço', value: enderecoLinha } : null,
    end.bairro !== '' ? { label: 'Bairro', value: end.bairro } : null,
    end.complemento !== '' ? { label: 'Complemento', value: end.complemento } : null,
  ].filter((l): l is { label: string; value: string } => l !== null);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 }}>

        {/* ── Cabeçalho ── */}
        <FaixaTopo semBusca marginBottom={14}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BotaoVoltar onPress={() => router.back()} />
            <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, color: C.faixaTexto2 }}>Clientes</Text>
            <OlhoPadrao />
            {/* "Mais" só abre arquivar/excluir: some se a pessoa não pode nenhum dos dois (regra única). */}
            {remover.algum && <BotaoTopo icone={MoreHorizontal} rotulo="Mais opções" onPress={() => setModalRemover(true)} />}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 }}>
            <Retrato nome={cliente.nome} tamanho={62} claro />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 24, lineHeight: 29, letterSpacing: -0.5, color: '#FFFFFF' }}>{cliente.nome}</Text>
              <Text style={{ fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: '#CFC1E6' }}>
                {[cliente.telefone, aniversario].filter(Boolean).join(', ')}
              </Text>
              {tags.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                  {tags.map((tag) => <Selo key={tag} tom={tomTagCliente(tag)} texto={tag} />)}
                </View>
              )}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            <Toque onPress={() => router.push(`/(empresa)/novo-agendamento?clienteId=${id}` as any)} accessibilityRole="button"
              style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: C.heroiBotao, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <CalendarPlus size={18} color={COR_FAIXA} strokeWidth={2} />
              <Text style={{ fontFamily: F.forte, fontSize: 15, color: COR_FAIXA }}>Agendar</Text>
            </Toque>
            {/* tel: só com os dígitos e wa.me com o DDI, de `contatosCliente`; sem telefone, somem (igual ao web). */}
            {contatos && <AcaoTopo icone={IconeWhats as unknown as LucideIcon} rotulo="WhatsApp" onPress={() => Linking.openURL(contatos.whatsapp)} />}
            {contatos && <AcaoTopo icone={Phone} rotulo="Ligar" onPress={() => Linking.openURL(contatos.ligar)} />}
          </View>
        </FaixaTopo>

        <View style={{ paddingHorizontal: 16, gap: 14 }}>
        {/* ── Cliente arquivada: Reativar (mesma permissão de arquivar) ── */}
        {arquivada && (
          <View style={{ backgroundColor: C.amberSoft, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Archive size={18} color={C.amberTexto} strokeWidth={2} />
            <Text style={{ flex: 1, fontFamily: F.medio, fontSize: 14, lineHeight: 20, color: C.amberTexto }}>
              {AVISO_CLIENTE_ARQUIVADA}
            </Text>
            {podeArquivarCliente(pode) && <Botao texto="Reativar" onPress={reativar} disabled={gravandoAtivo} />}
          </View>
        )}

        {/* ── Aviso de erro do histórico (KPIs mostram "—") ── */}
        {!!erroHistorico && (
          <Toque onPress={() => refetch()} accessibilityRole="button" style={{ backgroundColor: C.redSoft, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <AlertTriangle size={18} color={C.redTexto} strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.redTexto }}>
                Não foi possível carregar o histórico.
              </Text>
              <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text2, marginTop: 1 }}>
                {erroHistorico} Toque para tentar novamente.
              </Text>
            </View>
          </Toque>
        )}

        {/* ── Os 4 números da cliente, com a linha de apoio (igual ao web) ── */}
        <Numeros itens={kpis.map((k, i) => {
          const apoio = apoios[i];
          return {
            rotulo: k.rotulo, valor: k.valor, sigiloso: k.secreto && k.valor !== '—',
            apoio: !apoio ? undefined : apoio.secreto ? <SecretText style={{ fontFamily: F.normal, fontSize: 12.5, color: C.text3 }}>{apoio.texto}</SecretText> : apoio.texto,
          };
        })} />

        {/* ── Próximo horário ── */}
        {proximo && (
          <Painel>
            <TituloPainel titulo="Próximo horário" />
            <Linha primeira onPress={() => router.push(`/(empresa)/agendamento/${proximo.id}` as any)} antes={<QuadroIcone icone={CalendarClock} />}
              titulo={chaveDiaBRT(proximo.data) === hojeBRT() ? `Hoje às ${horaBRT(proximo.data)}` : dataHora(proximo.data)}
              apoio={`${proximo.servicos || 'Serviço'}${proximo.profissional ? `, com ${proximo.profissional.split(' ')[0]}` : ''}`}
              depois={<ChevronRight size={18} color={C.text3} />} />
          </Painel>
        )}

        {/* ── Atenção: restrições da anamnese, observações e situação da ficha ── */}
        {(!!cliente.observacoes || pode('anamnese.ver')) && (
          <Painel>
            <TituloPainel titulo="Atenção no atendimento" />
            <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 10 }}>
              {pode('anamnese.ver') && restricoes.map((r) => (
                <View key={r} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9, backgroundColor: C.roseSoft, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10 }}>
                  <AlertTriangle size={17} color={C.rose} strokeWidth={2} style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.rose }}>{r}</Text>
                </View>
              ))}
              {!!cliente.observacoes && (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9, backgroundColor: C.primarySoft, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Info size={17} color={C.primaryTexto} strokeWidth={2} style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, fontFamily: F.normal, fontSize: 14, lineHeight: 20, color: C.text }}>{cliente.observacoes}</Text>
                </View>
              )}
              {pode('anamnese.ver') && (temAnamnese ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <ShieldCheck size={17} color={C.greenTexto} strokeWidth={2} />
                  <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text2 }}>Anamnese preenchida</Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3 }}>Ficha de anamnese não preenchida.</Text>
                  {podeEditarAnamnese(pode) && <Atalho texto="Preencher" onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)} />}
                </View>
              ))}
            </View>
          </Painel>
        )}

        {/* ── Pacotes ativos (só quando há algum, ou com erro de carga) ── */}
        {(pacotes.isError || (pacotes.data && pacotes.data.length > 0)) && (
          <Painel>
            <TituloPainel titulo="Pacotes ativos" />
            {pacotes.isError ? (
              <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.redTexto, paddingHorizontal: 16, paddingBottom: 14 }}>
                Não foi possível carregar os pacotes.
              </Text>
            ) : (pacotes.data ?? []).map((p, i) => (
              <Linha key={p.id} primeira={i === 0} antes={<QuadroIcone icone={Package} />} titulo={p.nome}
                apoio={`${p.saldoTexto}${p.validade ? `, válido até ${p.validade.slice(8, 10)}/${p.validade.slice(5, 7)}` : ''}`} />
            ))}
          </Painel>
        )}

        {/* ── Saldo da cliente ── */}
        {empresaId && id && (
          <SaldoCliente empresaId={empresaId} clienteId={id}
            podeAjustar={permissoes.isOwner || permissoes.papel === 'gestor'}
            onMudou={() => { void qc.invalidateQueries({ queryKey: ['cliente-detalhe'] }); void qc.invalidateQueries({ queryKey: ['saldo-em-aberto'] }); }}/>
        )}

        {/* ── Abas ── */}
        <SmoothTabs active={aba} onChange={(a) => setAba(a as Aba)}
          tabs={abas.map((a) => ({ key: a, label: ROTULO_ABA[a] }))} />
        <Painel>
          {/* Aba: Histórico (lista única por data, fonte única de shared) */}
          {aba === 'historico' && (
            erroHistorico ? (
              <Vazio icone={AlertTriangle} titulo="Não foi possível carregar o histórico." acao={<Botao texto="Tentar novamente" onPress={() => refetch()} />} />
            ) : cliente.historico.length === 0 ? (
              <Vazio icone={CalendarClock} titulo="Nenhum registro no histórico" />
            ) : (
              <>
                {ritmo && <Ritmo ritmo={ritmo} />}
                {cliente.historico.map((item, i) => (
                  <LinhaHistorico key={`${item.tipo}-${item.id}`} item={item} primeira={i === 0} />
                ))}
              </>
            )
          )}

          {/* Aba: Observações por procedimento (115) */}
          {aba === 'observacoes' && totalObs !== null && (
            <View style={{ padding: 14 }}>
              <ObservacoesDaCliente cliente={{ id: cliente.id, nome: cliente.nome }}
                proximo={proximoHorario(cliente.historico, Date.now())?.servicos.split(' + ')}
                feitos={cliente.historico.flatMap((i) => (i.tipo === 'atendimento' ? i.servicos.split(' + ') : []))} />
            </View>
          )}

          {/* Aba: Dados cadastrais */}
          {aba === 'dados' && (
            <>
              <TituloPainel titulo="Dados cadastrais" acao={pode('clientes.editar')
                ? <Atalho icone={Pencil} texto="Editar" onPress={() => router.push(`/(empresa)/cliente/${id}/editar` as any)} /> : undefined} />
              {linhasDados.map((l, i) => <InfoRow key={l.label} label={l.label} value={l.value} primeira={i === 0} />)}
            </>
          )}

          {/* Aba: Anamnese */}
          {aba === 'anamnese' && pode('anamnese.ver') && (
            !temAnamnese ? (
              <Vazio icone={ClipboardList} titulo="Ficha de anamnese não preenchida" texto="Alergias, remédios e cuidados aparecem aqui e no topo da ficha."
                acao={podeEditarAnamnese(pode) ? <Botao cheio texto="Preencher agora" onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)} /> : undefined} />
            ) : (
              <>
                <TituloPainel titulo="Anamnese" acao={podeEditarAnamnese(pode)
                  ? <Atalho icone={Pencil} texto="Editar" onPress={() => router.push(`/(empresa)/cliente/${id}/anamnese` as any)} /> : undefined} />
                {PERGUNTAS_SIM_NAO.map((p) => {
                  const r = fichaAnamnese[p.key];
                  const texto = r.resposta === 'sim' ? (r.detalhe ? `Sim: ${r.detalhe}` : 'Sim')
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
        </Painel>
        </View>
      </ScrollView>

      {/* Arquivar ou excluir */}
      <Gaveta visivel={modalRemover} aoFechar={() => setModalRemover(false)} titulo="Remover cliente" apoio={`O que você deseja fazer com ${cliente.nome}?`} corpo={{ padding: 0, gap: 0 }}>
        {/* Arquivada não tem "Arquivar" aqui: reativa pelo aviso (igual ao web). */}
        {remover.arquivar && (
          <Linha primeira antes={<QuadroIcone icone={Archive} tom="ambar" />} titulo="Arquivar" apoio="Some das listas, mas o histórico é mantido"
            onPress={() => { if (!gravandoAtivo) arquivar(); }} />
        )}
        {remover.excluir && (
          <Linha primeira={!remover.arquivar} antes={<QuadroIcone icone={Trash2} tom="rosa" />} titulo="Excluir permanentemente" apoio="Apaga para sempre — só é possível sem histórico"
            onPress={() => { if (!excluindo) pedirExclusao(); }} />
        )}
      </Gaveta>
    </View>
  );
}

export default comTemaDoUsuario(ClientePerfil);
