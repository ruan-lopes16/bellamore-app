import { Fragment, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, Alert, KeyboardAvoidingView,
  Platform, Linking, Switch,
} from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { podeFiltrarPorProfissional, filtrarCartoesPorProfissional, filtrarBacklogPorProfissional, carregarProfissionaisDoBacklog } from '@shared/comanda-filtro-profissional';
import { MotiView } from 'moti';
import Animated from 'react-native-reanimated';
import { entrada, ENTRADA_LINHA, SAIDA_LINHA, LAYOUT_LINHA } from '@/lib/movimento';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ChevronLeft, ChevronRight, Check, Trash2, User,
  Banknote, Zap, CreditCard, Gift, Tag, Receipt, AlertCircle, Send,
} from 'lucide-react-native';
import {
  format, parseISO, addDays, startOfWeek, startOfMonth,
  addMonths, subMonths, isSameDay, isSameMonth, eachDayOfInterval,
} from 'date-fns';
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
import { usePermissoes } from '@/lib/permissions';
import { servicosDoHorario } from '@/components/observacoes/LeituraObservacao';
import { LembreteDaComanda, ObservacaoAoFechar } from '@/components/observacoes/NaComanda';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { mensagemErroBanco } from '@shared/erros';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import { useQueryClient } from '@tanstack/react-query';
import SuccessCheck from '@/components/SuccessCheck';
import PagamentosEditor, { METODOS_PAGAMENTO } from '@/components/comanda/PagamentosEditor';
import { aplicarDescontoReserva, somarTaxasReservaPagas } from '@shared/taxa-reserva';
import {
  calcularPacotesAtivosCliente, dataValidade, pacotesDoAtendimento, AVISO_PACOTE_PARCIAL, servicoIdsDoAtendimento,
  vinculosPacoteSemCobertura, MOTIVO_FECHAR_PACOTE_PARCIAL, bloqueioCargaPacotes,
  atendimentosVinculados, ROTULO_DESVINCULAR_TODOS,
  type EstadoCargaPacotes, type PacoteClienteOpt,
} from '@shared/pacotes';
import {
  marcarAgendamentosFechados, agruparValoresPorAgendamento, cartoesComandaDoDia, linhasConferemComValor,
  descricaoLinhasAgrupadas, type ComandaSoExtras,
} from '@shared/comanda';
import { resumoCabecalhoComanda } from '@shared/comanda-cabecalho';
import {
  calcularDesconto, resumoComanda, montarPagamentos, parseValorBR, diffItensComanda, taxaDoSplit,
  type ItemComandaOriginal, type ModoDesconto,
} from '@shared/comanda-fechamento';
import {
  configIndisponivel, AVISO_CARTOES_SEM_TAXA, nomeBandeira, acrescimoRepasse,
  type ConfigCartoes,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import { formatarMoeda } from '@shared/moeda';
import { valorCobradoAtendimento } from '@shared/kpis-financeiros';
import {
  carregarBacklogComandas, carregarComandasSoExtrasDoDia, carregarComissoesPagasDosItens,
} from '@shared/comanda-consultas';
import { limitesDias, limitesMes, chaveDiaExibido, hojeBRT, chaveDiaBRT, horaBRT, rotuloDataBR, rotuloDataHoraBRT } from '@shared/periodos';
import {
  simularEdicaoComanda, carregarAlteracoesComanda, instanteBRT, mascararDataBR, mascararHora, diaDeDataBR, horaValida,
  ROTULO_DIA_HORA, type ResumoAlteracao, type AlteracaoComanda,
} from '@shared/comanda-alteracoes';
import { ResumoAlteracaoModal } from '@/components/comanda/ResumoAlteracaoModal';
import { HistoricoAlteracoes } from '@/components/comanda/HistoricoAlteracoes';
import { invalidarAgenda } from '@shared/agenda-consultas';
import { dataDoDia } from '@shared/agenda-grade';
import { carregarCandidatosVinculo, carregarPendentesCliente } from '@shared/pacotes-consultas';
import { gerarTextoRecibo, linkWhatsAppRecibo } from '@shared/comanda-recibo';
import { novoUuid } from '@shared/uuid';
import {
  saldoParaUsar, ROTULO_SALDO, REGRAS_SALDO_SEM_109, limiteSaldoComanda, textoTiposSaldo, type RegrasSaldo,
} from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarRegrasSaldo } from '@shared/saldo-cliente-consultas';
import {
  montarPayloadFechamento, montarPayloadEdicao, fecharComandaNoBanco, editarComandaNoBanco,
  vinculosAlterados, restaurarValoresPeloCatalogo, ROTULO_SESSAO_PACOTE,
  ErroGravacaoComanda, mensagemFalhaGravacao, ehComandaJaFechada, AVISO_COMANDA_JA_FECHADA,
  assinaturaGravacao, chaveDaTentativa, tentativaFoiGravada, AVISO_REPETIR_ALTERADO, AVISO_COMANDA_JA_GRAVADA,
  type TentativaSemResposta,
  itensTelaACobrar, mesclarItensACobrar, exigeVenderPacote,
  TEXTO_ITEM_A_COBRAR, TITULO_TIRAR_A_COBRAR, MSG_A_COBRAR_SEM_090, AVISO_PENDENTES_NAO_CARREGADOS,
} from '@shared/comanda-gravacao';
import { FaixaTopo } from '@/components/CabecalhoTela';
import { BarraDeStatus, comTemaDoUsuario, useTema, PALETA_CLARA, type Paleta } from '@/lib/tema';
import { BarraBusca } from '@/components/BarraBusca';
import { SecretText } from '@/components/Secret';
import { filtrarPorBusca } from '@shared/busca';
import { Sk, SkCartoes } from '@/components/Esqueleto';


const statusCor = (C: Paleta): Record<string, { bg: string; text: string }> => ({
  agendado:   { bg: C.amberSoft, text: C.amberTexto },
  confirmado: { bg: C.primarySoft, text: C.primaryTexto },
  concluido:  { bg: C.greenSoft, text: C.greenTexto },
  faltou:     { bg: C.redSoft, text: C.redTexto },
});

/** Métodos de pagamento (mesmos chips do bloco de pagamento compartilhado). */
const METODOS = METODOS_PAGAMENTO;

/**
 * Saldo da cliente como forma de pagamento (igual ao web): nunca entra nos chips de método. O split
 * de saldo é criado sozinho (o primeiro da lista), sem maquininha, parcelas, taxa ou cortesia.
 */
const METODO_SALDO = { key: 'saldo', label: ROTULO_SALDO, bg: '#F0FDFA', cor: '#0F766E' } as const;

/** Rótulo e cores de um método gravado (saldo incluído). */
function infoMetodo(metodo: string) {
  if (metodo === 'saldo') return METODO_SALDO;
  return METODOS.find(x => x.key === metodo) ?? METODOS[0];
}

/** Valor em reais escrito no campo (vírgula decimal). */
function valorParaCampo(v: number) { return v.toFixed(2).replace('.', ','); }

/** Caminho antigo (sem a 090) não usa saldo: nada foi gravado, a pessoa escolhe outra forma. Mesmo texto do web. */
const MSG_SALDO_SEM_FUNCAO = 'O saldo da cliente não pode ser usado: o banco precisa de atualização. Escolha outra forma de pagamento e tente de novo.';

type AgDia = {
  id: string;
  data_hora_inicio: string;
  status: string;
  valor: number;
  /** Parte do desconto da comanda (090); ausente antes da 090 = 0. */
  desconto_rateado?: number | string | null;
  comanda_id: string | null;
  pacote_cliente_id: string | null;
  /** O recado "só para este horário". */
  observacao?: string | null;
  cliente:      { id: string; nome: string; telefone?: string } | null;
  profissional: { id: string; nome: string } | null;
  servico:      { id: string; nome: string; preco: number }    | null;
  /** Linhas do atendimento multi-serviço (vazio no legado de serviço único). */
  agendamento_servicos: AgServicoDia[] | null;
};

type AgServicoDia = {
  id: string;
  valor: number;
  ordem: number;
  servico: { id: string; nome: string } | null;
};

type ComandaItem = {
  uid: string;
  tipo: 'agendamento' | 'servico' | 'produto' | 'pacote';
  descricao: string;
  profissional?: string;
  valor: number;
  quantidade: number;
  agendamento_id?: string;
  /** id da linha em `agendamento_servicos` (atendimento multi-serviço) — o valor cobrado volta pra ela. */
  ag_servico_id?: string;
  servico_id?: string;
  produto_id?: string;
  pacote_id?: string;
  /** Pacote "a cobrar" (096): o `pacote_clientes` pendente que este item cobra. Ausente = pacote novo. */
  pacote_cliente_id?: string;
  profissional_id?: string;
  /** Linha já gravada em `comanda_itens` (edição de comanda fechada). */
  item_id?: string;
  /**
   * Extra novo: id de `comanda_itens` gerado na tela ao incluir (novoUuid) e mandado como `item_id`
   * para `editar_comanda` (090) — a nova tentativa reenvia o mesmo e o item não duplica. Separado de
   * `item_id` porque o caminho antigo (diffItensComanda) usa `item_id` = "já gravado".
   */
  novo_item_id?: string;
  /** Comissão deste extra já paga: profissional e remoção travadas (o banco recusaria — 085). */
  comissao_paga?: boolean;
};

/**
 * Split de pagamento na tela (valor como texto). Reaberto na edição de comanda fechada, carrega
 * como foi gravado (`taxaGravada`, `metodoGravado`, `parcelasGravadas`, `maquininhaGravada`,
 * `bandeiraGravada`, `criadoEm`): a taxa da época vale enquanto método, parcelas, maquininha e
 * bandeira não mudarem (taxaDoSplit / montarPagamentos), igual ao web.
 * `maquininhaId` ausente = a padrão; cartão novo já nasce com a padrão (seletor em chips com 2+ ativas).
 */
type Split = {
  metodo: string; valor: string; bandeira?: string; parcelas?: number;
  maquininhaId?: string | null;
  taxaGravada?: number | null; metodoGravado?: string; parcelasGravadas?: number; criadoEm?: string | null;
  maquininhaGravada?: string | null; bandeiraGravada?: string | null;
  /** `pagamentos.id` do reaberto: `editar_comanda` (090) mantém id/taxa/data se nada do cartão mudou. */
  pagamentoId?: string | null;
  /** 109: cartão com a taxa repassada à cliente (o cartão passa valor + acréscimo). */
  repassarTaxa?: boolean;
};

type ClienteComanda = {
  id: string;
  /** Identidade do cartão (cliente + comanda, ou cliente + 'aberta') — cartoesComandaDoDia. */
  chave: string;
  /** Comanda fechada deste cartão; null = atendimentos ainda abertos. */
  comandaId: string | null;
  nome: string;
  telefone?: string;
  agendamentos: AgDia[];
};

function fmtHora(iso: string) { return horaBRT(iso); }
function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}
function avatarHue(nome: string) {
  let h = 0;
  for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) % 360;
  return h;
}
let uidCount = 0;
function uid() { return `tmp_${++uidCount}`; }
/** Itens que a pessoa acabou de adicionar: só eles entram com animação (a carga da comanda não). */
const UIDS_NOVOS = new Set<string>();
function uidNovo() { const u = uid(); UIDS_NOVOS.add(u); return u; }

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

type Etapa = 'lista' | 'comanda' | 'sucesso';

/** Comanda só com extras que falhou depois de criada (mesmo texto no web). */
const AVISO_COMANDA_PARCIAL = 'A comanda foi criada mas não terminou de gravar — confira em Comanda/Financeiro antes de lançar de novo';

function NovaComandaScreen() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const empresaAtiva = useAuthStore(s => s.empresaAtiva);
  const meuUserId = useAuthStore(s => s.user?.id ?? '');
  const { pode, permissoesCarregadas } = usePermissoes();
  const { atendimento } = useLocalSearchParams<{ atendimento?: string }>();
  const podeOutras = pode('agenda.gerenciar_outras');
  const podeFechar   = pode('comanda.fechar');
  const podeDesconto = pode('comanda.desconto');
  const podeVenderPacote = pode('pacotes.vender');
  const podeEditarFechada = pode('comanda.editar_fechada');
  const empresaId = empresaAtiva?.id ?? null;
  const qc = useQueryClient();
  // 109: o que o saldo paga, troco como saldo e repasse da taxa (sem a 109: regras da 108). Igual ao web.
  const [regrasSaldo, setRegrasSaldo] = useState<RegrasSaldo>(REGRAS_SALDO_SEM_109);
  const [trocoParaSaldo, setTrocoParaSaldo] = useState(false);
  useEffect(() => {
    if (!empresaId) return;
    carregarRegrasSaldo(supabase as any, empresaId).then(setRegrasSaldo);
  }, [empresaId]);
  /** Estoque mudou (produtos vendidos, insumos dos atendimentos): atualiza a tela de Estoque e os alertas. */
  const invalidarEstoque = () => {
    qc.invalidateQueries({ queryKey: ['estoque'] });
    qc.invalidateQueries({ queryKey: ['estoque-movimentos'] });
    qc.invalidateQueries({ queryKey: ['estoque-baixo'] });
  };

  const [loading, setLoading] = useState(true);
  // Dia da comanda (como no web): semana de 7 dias a partir do domingo, ou visão do mês.
  const [dataComanda, setDataComanda] = useState<Date>(() => dataDoDia(hojeBRT()));
  const [view, setView] = useState<'semana' | 'mes'>('semana');
  const [semana, setSemana] = useState<Date[]>(() =>
    Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(dataDoDia(hojeBRT()), { weekStartsOn: 0 }), i)));
  const [agsMes, setAgsMes] = useState<Map<string, number>>(new Map());
  const [backlog, setBacklog] = useState<{ id: string; data: Date; profissional_id?: string | null }[]>([]);
  // Filtro "Profissional" (só para quem vê todas): só filtra o que aparece, nada de cálculo/gravação
  const verTodas = podeFiltrarPorProfissional(pode('agenda.ver_equipe'), podeOutras);
  const [profFiltro, setProfFiltro] = useState('');
  useEffect(() => {
    AsyncStorage.getItem('comanda.filtroProfissional').then(v => { if (v) setProfFiltro(v); }).catch(() => {});
  }, []);
  function escolherProfFiltro(v: string) {
    setProfFiltro(v);
    AsyncStorage.setItem('comanda.filtroProfissional', v).catch(() => {});
  }
  const filtroAtivo = verTodas ? profFiltro : '';
  const reqDiaRef = useRef(0);
  const [erroDia, setErroDia] = useState<string | null>(null);
  const [agDia, setAgDia] = useState<AgDia[]>([]);
  // Comandas fechadas no dia sem nenhum atendimento (só extras) — viram cartões próprios, como no web
  const [soExtrasDia, setSoExtrasDia] = useState<ComandaSoExtras[]>([]);
  const [erroSoExtras, setErroSoExtras] = useState<string | null>(null);
  // Edição de comanda já fechada: id da comanda (null = fechamento novo)
  const [comandaExistenteId, setComandaExistenteId] = useState<string | null>(null);
  // Extras como estavam no banco ao reabrir a comanda fechada (base do diff na edição)
  const [itensOriginais, setItensOriginais] = useState<ItemComandaOriginal[]>([]);
  // Contador das aberturas de comanda: resposta de uma abertura antiga é ignorada
  const aberturaRef = useRef(0);
  // 110: dia e hora de cada atendimento na comanda fechada (gravados em 'yyyy-MM-dd'/'HH:mm' e os
  // textos dos campos em 'DD/MM/AAAA'/'HH:mm'), resumo da simulação, histórico e "Fechada em".
  const [datasOriginais, setDatasOriginais] = useState<Record<string, { dia: string; hora: string }>>({});
  const [datasTexto,     setDatasTexto]     = useState<Record<string, { data: string; hora: string }>>({});
  const [resumoAlteracao, setResumoAlteracao] = useState<ResumoAlteracao | null>(null);
  const [alteracoes, setAlteracoes] = useState<AlteracaoComanda[]>([]);
  const [fechadaEm, setFechadaEm] = useState<{ at: string | null; original: string | null }>({ at: null, original: null });
  /** Atendimentos com dia/hora trocados (agendamentoId → instante ISO) e se algum campo está incompleto. */
  const { datasAlteradas, datasInvalidas } = useMemo(() => {
    const out: Record<string, string> = {};
    let invalidas = false;
    for (const [agId, t] of Object.entries(datasTexto)) {
      const dia = diaDeDataBR(t.data);
      if (!dia || !horaValida(t.hora)) { invalidas = true; continue; }
      const o = datasOriginais[agId];
      if (o && (o.dia !== dia || o.hora !== t.hora)) out[agId] = instanteBRT(dia, t.hora);
    }
    return { datasAlteradas: out, datasInvalidas: invalidas };
  }, [datasTexto, datasOriginais]);
  // Carga da comanda fechada falhou: bloqueia o Salvar (itens/pagamentos não foram lidos)
  const [cargaFalhou, setCargaFalhou] = useState(false);
  // Comanda fechada sendo lida do banco (itens/pagamentos ainda não chegaram)
  const [carregandoComanda, setCarregandoComanda] = useState(false);
  const [taxasReservaPagas, setTaxasReservaPagas] = useState<{ agendamento_id: string; valor: number }[]>([]);
  // Falha ao ler as taxas de reserva pagas do dia: bloqueia fechar/salvar comanda com atendimento
  const [erroTaxasReserva, setErroTaxasReserva] = useState<string | null>(null);
  const [recarregandoTaxas, setRecarregandoTaxas] = useState(false);
  const [servicos, setServicos] = useState<{ id: string; nome: string; preco: number }[]>([]);
  const [produtos, setProdutos] = useState<{ id: string; nome: string; preco_venda: number }[]>([]);
  const [membros, setMembros] = useState<{ id: string; nome: string }[]>([]);
  const [pacotesCat, setPacotesCat] = useState<{ id: string; nome: string; preco: number; validade_dias: number | null }[]>([]);
  const [pacotesClienteAtivos, setPacotesClienteAtivos] = useState<PacoteClienteOpt[]>([]);
  // Carga desses pacotes ('carregando'/'erro' com vínculo bloqueia o fechamento) e o "Tentar de novo".
  const [estadoPacotes, setEstadoPacotes] = useState<EstadoCargaPacotes>('ok');
  const [recargaPacotes, setRecargaPacotes] = useState(0);
  // string = vinculado (sessão existente ou venda nova); null = explicitamente
  // desvinculado nesta sessão (precisa gravar `pacote_cliente_id: null` no
  // fechamento, pra sobrescrever um vínculo que já existia no banco vindo da
  // Agenda); ausente da chave = nunca mexido, fechamento não toca na coluna.
  const [pacoteLinks, setPacoteLinks] = useState<Record<string, string | null>>({});
  // Edição de comanda fechada (105): vínculos como estavam gravados, para mandar só o que mudou.
  const [pacoteLinksOriginais, setPacoteLinksOriginais] = useState<Record<string, string | null>>({});

  const [etapa, setEtapa] = useState<Etapa>('lista');
  const [clienteSel, setClienteSel] = useState<ClienteComanda | null>(null);
  const [itens, setItens] = useState<ComandaItem[]>([]);
  // Desconto digitado em % (padrão) ou R$; grava-se sempre o valor em reais (calcularDesconto).
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoModo, setDescontoModo] = useState<ModoDesconto>('percentual');
  const [splits, setSplits] = useState<Split[]>([]);
  // Maquininhas, bandeiras e taxas por parcela (migration 086; sem ela, a configuração legada da 084).
  const [config, setConfig] = useState<ConfigCartoes>(() => configIndisponivel());
  // Falha ao ler a configuração de cartões: avisa uma vez por sessão da tela, não a cada recarga do dia.
  const avisoCartoesRef = useRef(false);
  // Vira true no primeiro sucesso: uma falha passageira na recarga do dia (que roda depois de todo
  // fechamento) não troca a config boa por configIndisponivel() — igual à tela de Vendas.
  const configCarregadaRef = useRef(false);
  const [fechando, setFechando] = useState(false);
  const [sucessoData, setSucessoData] = useState<{
    /** Cliente cadastrada e serviços feitos, para o convite de anotar (115). */
    clienteId?: string; servicoIds: string[];
    nome: string; valor: number; telefone?: string;
    splits: Split[]; itensCount: number;
    itens: { descricao: string; quantidade: number; valor: number }[];
    dataIso: string;
    desconto: number;          // desconto manual, sem a taxa de reserva
    descontoReserva: number;   // taxa de reserva já paga, descontada separadamente do total
  } | null>(null);
  const [showExtras, setShowExtras] = useState(false);
  // Próximo cliente da fila (comanda aberta + horário já passou) — avança sem precisar voltar
  const [proximoCliente, setProximoCliente] = useState<ClienteComanda | null>(null);
  // Comandas só com extras criadas que falharam numa etapa seguinte (cliente → comanda_id):
  // bloqueiam um novo fechamento da mesma cliente nesta tela (ver falharAposCriar).
  const [comandasParciais, setComandasParciais] = useState<Record<string, string>>({});
  // Fechamentos pela função (090) que ficaram "sem resposta" (podem ter gravado), por cartão do dia
  // (`cartaoDoFechamento`). Só aí a chave (`comanda_id`) é reaproveitada, e só com o MESMO conteúdo
  // (chaveDaTentativa); sem pendente cada tentativa usa chave nova. Abrir de novo o cartão mantém a
  // pendência. Resolvido no sucesso, em erro definitivo ou no "Recarregar" (tentativaFoiGravada).
  const [pendentes, setPendentes] = useState<Record<string, TentativaSemResposta>>({});
  const [conferindoPendente, setConferindoPendente] = useState(false);
  // Saldo da cliente (igual ao web): disponível agora, o que esta comanda (fechada, reaberta) já usou
  // — volta ao disponível na edição —, se a pessoa mexeu no valor do split de saldo à mão (para de
  // recalcular, como o adiantado) e se o banco não tem a função (caminho antigo: sem saldo).
  const [saldoCliente, setSaldoCliente] = useState(0);
  const [saldoDestaComanda, setSaldoDestaComanda] = useState(0);
  const [saldoEditado, setSaldoEditado] = useState(false);
  const [semFuncaoSaldo, setSemFuncaoSaldo] = useState(false);

  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  /** Carrega (ou recarrega, após uma falha no fechamento) os atendimentos do dia e os catálogos. */
  const carregarDia = useCallback(async () => {
    if (!empresaId) return;
    // Só a resposta da chamada mais recente pode alterar o estado (troca rápida de dia).
    const req = ++reqDiaRef.current;
    const diaBrt = chaveDiaExibido(dataComanda);
    const limites = limitesDias(diaBrt, diaBrt);
    await Promise.all([
      supabase.from('agendamentos')
        .select(`*,
          cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
          profissional:users!agendamentos_profissional_id_fkey(id, nome),
          servico:servicos(id, nome, preco),
          agendamento_servicos(id, valor, ordem, servico:servicos(id, nome))`)
        .eq('empresa_id', empresaId)
        .gte('data_hora_inicio', limites.startIso)
        .lte('data_hora_inicio', limites.endIso)
        .not('status', 'in', '("cancelado","faltou")')
        .order('data_hora_inicio'),
      supabase.from('servicos').select('id, nome, preco').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
      supabase.from('produtos').select('id, nome, preco_venda').eq('empresa_id', empresaId).eq('ativo', true).eq('tipo', 'venda').order('nome'),
      supabase.from('pacotes').select('id, nome, preco, validade_dias').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
      // Configuração de cartões (sem a 086 → legada). Erro de leitura não derruba o dia: avisa e
      // usa configIndisponivel (cartão sem taxa) — nunca as taxas antigas da 084 nem o padrão.
      carregarConfigCartoes(supabase, empresaId).then(
        c => ({ config: c, erro: null as string | null }),
        (e: unknown) => ({
          config: configIndisponivel(),
          erro: `${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}` as string | null,
        }),
      ),
      supabase.from('empresa_membros')
        .select('user_id, users:users!empresa_membros_user_id_fkey(nome)')
        .eq('empresa_id', empresaId).eq('ativo', true),
    ]).then(async ([rAgs, rServs, rProds, rPacotes, rCartoes, rMembros]) => {
      if (req !== reqDiaRef.current) return;
      if (rAgs.error) {
        setErroDia(mensagemErroBanco(rAgs.error, 'carregar os atendimentos do dia'));
        setAgDia([]);
        setSoExtrasDia([]);
        setLoading(false);
        return;
      }
      setErroDia(null);
      if (!rCartoes.erro) { configCarregadaRef.current = true; setConfig(rCartoes.config); }
      else if (!configCarregadaRef.current) setConfig(rCartoes.config);
      if (rCartoes.erro && !avisoCartoesRef.current) {
        avisoCartoesRef.current = true;
        Alert.alert('Cartões', rCartoes.erro);
      }
      const agsDoDia = (rAgs.data ?? []) as unknown as AgDia[];

      // Taxas de reserva já pagas — buscadas só depois de sabermos os
      // agendamentos do dia, e escopadas a esses ids via `.in(...)`. NUNCA
      // buscar sem esse filtro: o PostgREST limita a 1000 linhas por
      // requisição por padrão e, sem ORDER BY, a truncagem mantém um
      // recorte arbitrário (na prática, as linhas mais antigas) e descarta
      // o resto — é exatamente aí que a taxa paga HOJE cairia sem este
      // filtro, zerando o desconto em silêncio.
      const agIds = agsDoDia.map(ag => ag.id);
      const dia = chaveDiaExibido(dataComanda);
      const [rTaxasReserva, rSoExtras] = await Promise.all([
        agIds.length > 0
          ? supabase.from('taxas_reserva').select('agendamento_id, valor')
              .eq('empresa_id', empresaId).eq('status', 'pago').in('agendamento_id', agIds)
          : Promise.resolve({ data: [] as { agendamento_id: string; valor: number }[], error: null }),
        // Comandas fechadas no dia só com extras (sem atendimento): cartões próprios, como no web.
        carregarComandasSoExtrasDoDia(supabase, empresaId, limitesDias(dia, dia))
          .then(lista => ({ lista, erro: null as string | null }))
          .catch((e: unknown) => ({
            lista: [] as ComandaSoExtras[],
            erro: mensagemErroBanco({ message: e instanceof Error ? e.message : '' }, 'carregar as comandas do dia'),
          })),
      ]);

      if (req !== reqDiaRef.current) return;

      // Sem as taxas pagas o desconto da reserva viraria R$ 0 em silêncio (cliente cobrado a
      // mais): guarda o erro, que BLOQUEIA fechar/salvar comanda com atendimento (bloqueioTaxaReserva).
      if (rTaxasReserva.error) {
        console.error('Erro ao buscar taxas de reserva pagas:', rTaxasReserva.error.message);
        setErroTaxasReserva(mensagemErroBanco(rTaxasReserva.error, 'carregar as taxas de reserva pagas'));
      } else {
        setErroTaxasReserva(null);
      }
      setRecarregandoTaxas(false);

      setAgDia(agsDoDia);
      setSoExtrasDia(rSoExtras.lista);
      setErroSoExtras(rSoExtras.erro);
      setServicos((rServs.data ?? []) as any[]);
      setProdutos((rProds.data ?? []) as any[]);
      setMembros(((rMembros.data ?? []) as any[]).map(m => ({ id: m.user_id as string, nome: (m.users?.nome as string | undefined) ?? 'Profissional' })));
      setPacotesCat((rPacotes.data ?? []) as { id: string; nome: string; preco: number; validade_dias: number | null }[]);
      setTaxasReservaPagas((rTaxasReserva.data ?? []) as { agendamento_id: string; valor: number }[]);
      setLoading(false);
    });
  }, [empresaId, dataComanda]);

  useEffect(() => { carregarDia(); }, [carregarDia]);

  // Trocar de dia fecha a comanda aberta e volta para a lista.
  // A lista antiga some na hora: nunca aparece sob o rótulo do novo dia.
  useEffect(() => {
    // Abertura de comanda fechada ainda em voo não pode reabrir a tela depois da troca de dia.
    aberturaRef.current++;
    setClienteSel(null);
    setComandaExistenteId(null);
    setCarregandoComanda(false);
    setEtapa('lista');
    setLoading(true);
    setAgDia([]);
    setSoExtrasDia([]);
    setErroSoExtras(null);
    setTaxasReservaPagas([]);
    setErroTaxasReserva(null);
    setRecarregandoTaxas(false);
    setErroDia(null);
  }, [dataComanda, empresaId]);

  /**
   * Relê só as taxas de reserva pagas dos atendimentos do dia ("Tentar de novo" do bloqueio),
   * sem sair da comanda — mesmo comportamento do web. Resposta de outro dia é ignorada.
   */
  async function recarregarTaxasReserva() {
    if (!empresaId) return;
    const req = reqDiaRef.current;
    const agIds = agDia.map(ag => ag.id);
    setRecarregandoTaxas(true);
    const r = agIds.length > 0
      ? await supabase.from('taxas_reserva').select('agendamento_id, valor')
          .eq('empresa_id', empresaId).eq('status', 'pago').in('agendamento_id', agIds)
      : { data: [] as { agendamento_id: string; valor: number }[], error: null };
    if (req !== reqDiaRef.current) return;
    setRecarregandoTaxas(false);
    if (r.error) {
      setErroTaxasReserva(mensagemErroBanco(r.error, 'carregar as taxas de reserva pagas'));
      return;
    }
    setTaxasReservaPagas((r.data ?? []) as { agendamento_id: string; valor: number }[]);
    setErroTaxasReserva(null);
  }

  /** Comandas não fechadas (atendimentos passados sem comanda), de qualquer dia. Erro -> lista vazia. */
  const carregarBacklog = useCallback(async () => {
    if (!empresaId) return;
    try {
      const agora = new Date().toISOString();
      const rows = await carregarBacklogComandas(supabase, empresaId, agora);
      // Profissional de cada atendimento do backlog (só para o filtro; falha não derruba o aviso)
      const profs = await carregarProfissionaisDoBacklog(supabase, empresaId, agora).catch(() => new Map<string, string | null>());
      setBacklog(rows.map(r => ({ id: r.id, data: dataDoDia(chaveDiaBRT(r.data_hora_inicio)), profissional_id: profs.get(r.id) ?? null })));
    } catch {
      setBacklog([]);
    }
  }, [empresaId]);

  useEffect(() => { carregarBacklog(); }, [carregarBacklog]);

  // Contagem de atendimentos por dia para a visão mensal
  useEffect(() => {
    if (!empresaId || view !== 'mes') return;
    const mes = limitesMes(chaveDiaExibido(dataComanda).slice(0, 7));
    let ativo = true;
    supabase.from('agendamentos')
      .select('data_hora_inicio')
      .eq('empresa_id', empresaId)
      .not('status', 'in', '("cancelado","faltou")')
      .gte('data_hora_inicio', mes.startIso)
      .lte('data_hora_inicio', mes.endIso)
      .then(({ data: rows }: { data: { data_hora_inicio: string }[] | null }) => {
        if (!ativo) return;
        const map = new Map<string, number>();
        (rows ?? []).forEach(r => {
          const k = chaveDiaBRT(r.data_hora_inicio);
          map.set(k, (map.get(k) ?? 0) + 1);
        });
        setAgsMes(map);
      });
    return () => { ativo = false; };
  }, [view, dataComanda, empresaId]);

  /** Move a seleção um dia por vez; realoca a faixa da semana quando o dia sai da semana visível */
  function navDia(dir: number) {
    const novaData = addDays(dataComanda, dir);
    setDataComanda(novaData);
    if (!semana.some(s => isSameDay(s, novaData)))
      setSemana(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(novaData, { weekStartsOn: 0 }), i)));
  }
  function navMes(dir: number) {
    setDataComanda(d => dir > 0 ? addMonths(d, 1) : subMonths(d, 1));
  }
  function selecionarDia(d: Date) {
    setDataComanda(d);
    setView('semana');
    if (!semana.some(s => isSameDay(s, d)))
      setSemana(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d, { weekStartsOn: 0 }), i)));
  }

  // Um cartão por comanda fechada (a mesma cliente pode ter duas no dia) + os atendimentos
  // ainda abertos da cliente + comandas só com extras — mesma regra do web (shared/comanda).
  const clientesDia = useMemo<ClienteComanda[]>(() =>
    cartoesComandaDoDia(agDia, soExtrasDia).map(c => ({
      id: c.clienteId, chave: c.chave, nome: c.nome, telefone: c.telefone,
      agendamentos: c.agendamentos, comandaId: c.comandaId,
    })), [agDia, soExtrasDia]);
  // Busca por cliente ou serviço (mesma regra do web).
  const [buscaCliente, setBuscaCliente] = useState('');
  const clientesVisiveis = useMemo(
    () => filtrarPorBusca(filtrarCartoesPorProfissional(clientesDia, filtroAtivo), buscaCliente, c => [
      c.nome,
      ...c.agendamentos.flatMap(a => [a.servico?.nome, ...(a.agendamento_servicos ?? []).map(s => s.servico?.nome)]),
    ]),
    [clientesDia, filtroAtivo, buscaCliente]);
  const backlogVisivel = useMemo(() => filtrarBacklogPorProfissional(backlog, filtroAtivo), [backlog, filtroAtivo]);

  // Dia da comanda (Brasília): a validade do pacote vale no dia do atendimento, não "hoje".
  const diaComanda = chaveDiaExibido(dataComanda);
  useEffect(() => {
    if (!clienteSel || clienteSel.id === '__sem__' || !empresaId) {
      setPacotesClienteAtivos([]); setEstadoPacotes('ok'); return;
    }
    // Carga única (paginada, inclui os "a cobrar") e regra única de elegibilidade, no dia de Brasília
    // (igual ao web e à Agenda). Enquanto carrega (ou se falhou), atendimento com vínculo bloqueia o
    // fechamento (bloqueioCargaPacotes): não se sabe ainda se o pacote cobre o atendimento zerado.
    let vivo = true;
    setPacotesClienteAtivos([]);
    setEstadoPacotes('carregando');
    carregarCandidatosVinculo(supabase, empresaId, clienteSel.id)
      .then(rows => {
        if (!vivo) return;
        setPacotesClienteAtivos(calcularPacotesAtivosCliente(rows, diaComanda));
        setEstadoPacotes('ok');
      })
      .catch(e => {
        if (!vivo) return;
        setPacotesClienteAtivos([]);
        setEstadoPacotes('erro');
        Alert.alert('Erro', mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes da cliente'));
      });
    return () => { vivo = false; };
  }, [clienteSel?.id, empresaId, recargaPacotes, diaComanda]);

  /** Soma o valor de todos os agendamentos já concluídos (comandas fechadas) hoje */
  const totalDia = useMemo(
    () => agDia.filter(ag => ag.status === 'concluido').reduce((s, ag) => s + valorCobradoAtendimento(ag), 0),
    [agDia],
  );
  /**
   * Total do dia da profissional do filtro (padrão do dono, 2026-12, igual ao web): o número grande
   * segue o filtro e o total do salão fica ao lado. Com "Todas", só o total do salão.
   */
  const totalDiaProf = useMemo(
    () => filtroAtivo
      ? agDia.filter(ag => ag.status === 'concluido' && ag.profissional?.id === filtroAtivo)
          .reduce((s, ag) => s + valorCobradoAtendimento(ag), 0)
      : null,
    [agDia, filtroAtivo],
  );
  const nomeProfFiltro = filtroAtivo ? (membros.find(m => m.id === filtroAtivo)?.nome ?? '').split(' ')[0] : '';
  const pctDiaProf = totalDiaProf !== null && totalDia > 0 ? Math.min(100, Math.round((totalDiaProf / totalDia) * 100)) : 0;

  /** Próximo cliente da fila: comanda ainda aberta e horário do atendimento já passou */
  function proximoClienteAberto(excluirChave: string): ClienteComanda | null {
    const agora = new Date();
    return clientesDia.find(c =>
      c.comandaId === null &&
      c.chave !== excluirChave &&
      !temAtendimentoDeOutra(c) &&
      c.agendamentos.some(a => a.status !== 'concluido' || !a.comanda_id) &&
      c.agendamentos.some(a => parseISO(a.data_hora_inicio) <= agora)
    ) ?? null;
  }

  // Quem está conferindo o recibo decide se quer avançar para a próxima cliente.
  const [avancar, definirAvanco] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!avancar || etapa !== 'sucesso' || !proximoCliente || !podeFechar || temAtendimentoDeOutra(proximoCliente)) return;
    const timer = setTimeout(() => {
      abrirComanda(proximoCliente);
      setSucessoData(null);
      setProximoCliente(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [avancar, etapa, proximoCliente, podeFechar, podeOutras, meuUserId]));

  // Os itens podem ter mudado depois de abrir o painel. Ao receber um atalho
  // recarregamos o dia antes de selecionar o cartão, sem descartar uma edição.
  const [atalho, pedirAbertura] = useState<string | null>(null);
  useEffect(() => {
    if (!atendimento || !permissoesCarregadas || !empresaId) return;
    router.setParams({ atendimento: '' });
    if (etapa === 'comanda') {
      Alert.alert('Comanda em andamento', 'Conclua ou feche a comanda atual antes de abrir outra.');
      return;
    }
    if (!podeFechar) return;
    pedirAbertura(atendimento);
    if (loading && diaComanda === hojeBRT()) return;
    setLoading(true);
    selecionarDia(dataDoDia(hojeBRT()));
  }, [atendimento, permissoesCarregadas, empresaId, etapa, podeFechar, loading, diaComanda]);

  useEffect(() => {
    if (!atalho || loading || !permissoesCarregadas || !meuUserId) return;
    pedirAbertura(null);
    if (erroDia) return;
    const cartao = clientesDia.find(c => c.agendamentos.some(a => a.id === atalho));
    if (!cartao || cartao.comandaId || !podeFechar || temAtendimentoDeOutra(cartao)) {
      Alert.alert('Atendimento indisponível', 'Confira os horários em aberto e a profissional responsável.');
      return;
    }
    abrirComanda(cartao);
  }, [atalho, loading, clientesDia, erroDia, permissoesCarregadas, meuUserId, podeFechar, podeOutras]);

  /**
   * Atendimento de outra profissional sem 'agenda.gerenciar_outras': o banco recusaria o UPDATE
   * do agendamento no fechamento (e a comanda já teria sido inserida — ficaria órfã). Trava antes.
   */
  function temAtendimentoDeOutra(c: ClienteComanda): boolean {
    return c.agendamentos.some(a => !podeMexerNoAgendamento(a.profissional?.id, meuUserId, podeOutras));
  }

  function abrirComanda(cliente: ClienteComanda) {
    setClienteSel(cliente);
    setComandaExistenteId(null);
    const abertura = ++aberturaRef.current;
    setCargaFalhou(false);
    setCarregandoComanda(false);
    setItensOriginais([]);
    setShowExtras(false);
    setDescontoEntrada('');
    setDescontoModo('percentual');
    setSplits([]);
    setSaldoEditado(false);
    setSaldoDestaComanda(0);
    setTrocoParaSaldo(false);
    carregarSaldo(cliente.id, abertura);

    const linksIniciais: Record<string, string> = {};
    for (const ag of cliente.agendamentos) {
      if (ag.pacote_cliente_id) linksIniciais[ag.id] = ag.pacote_cliente_id;
    }
    setPacoteLinks(linksIniciais);

    // Um atendimento "concluído" sem comanda_id (ex.: marcado direto pelo
    // atalho de status, sem nunca passar por uma comanda) precisa continuar
    // aparecendo aqui pra poder ser cobrado — senão a comanda nasce vazia em
    // R$0. Só sai da lista quando já está vinculado a uma comanda de verdade.
    // Atendimento multi-serviço vira uma linha por serviço (com ag_servico_id),
    // igual ao web — o valor cobrado de cada linha volta pra agendamento_servicos.
    setItens(
      cliente.agendamentos
        .filter(ag => ag.status !== 'concluido' || !ag.comanda_id)
        .flatMap<ComandaItem>(ag => {
          const coberto = !!ag.pacote_cliente_id;
          const linhas = [...(ag.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
          if (linhas.length > 0) {
            return linhas.map(s => ({
              uid: uid(), tipo: 'agendamento' as const, descricao: s.servico?.nome ?? 'Serviço',
              profissional: ag.profissional?.nome, valor: coberto ? 0 : Number(s.valor), quantidade: 1,
              agendamento_id: ag.id, ag_servico_id: s.id, servico_id: s.servico?.id, profissional_id: ag.profissional?.id,
            }));
          }
          return [{
            uid: uid(), tipo: 'agendamento' as const, descricao: ag.servico?.nome ?? 'Serviço',
            profissional: ag.profissional?.nome, valor: coberto ? 0 : Number(ag.valor), quantidade: 1,
            agendamento_id: ag.id, servico_id: ag.servico?.id, profissional_id: ag.profissional?.id,
          }];
        }),
    );
    setEtapa('comanda');

    // Pacotes "a cobrar" da cliente (vendidos com "Cobrar na comanda", 096) entram como itens
    // "Pacote X — a cobrar", removíveis. Sem a 096 a lista vem vazia. Só na comanda NOVA: na edição
    // de comanda fechada os pacotes ficam congelados (abrirComandaFechada não passa por aqui).
    // Resposta de uma abertura antiga (outra cliente/dia) é ignorada pelo contador. Igual ao web.
    if (cliente.id !== '__sem__' && empresaId) {
      carregarPendentesCliente(supabase, empresaId, cliente.id)
        .then(pendentes => {
          if (aberturaRef.current !== abertura) return;
          const novos: ComandaItem[] = itensTelaACobrar(pendentes).map(i => ({
            uid: uid(), tipo: 'pacote', descricao: i.descricao, valor: i.valor, quantidade: 1,
            pacote_id: i.pacote_id, pacote_cliente_id: i.pacote_cliente_id,
          }));
          setItens(prev => mesclarItensACobrar(prev, novos));
        })
        .catch(e => {
          if (aberturaRef.current !== abertura) return;
          Alert.alert('Erro', `${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes a cobrar')} ${AVISO_PENDENTES_NAO_CARREGADOS}`);
        });
    }
  }

  /** Volta para a lista do dia; uma abertura de comanda fechada ainda em voo é descartada. */
  function voltarParaLista() {
    aberturaRef.current++;
    setCarregandoComanda(false);
    setEtapa('lista');
  }

  /**
   * Reabre uma comanda já fechada para edição — mesma sequência do web (`abrirComandaFechada`):
   * só os atendimentos DESTA comanda, desconto manual reaberto em R$, extras com `item_id` (base
   * do diff) e `comissao_paga`, pagamentos com a taxa/data de quando foram gravados. Toda resposta
   * de uma abertura que já não é a mais recente é ignorada (aberturaRef).
   */
  /**
   * 110: dia e hora editáveis de cada atendimento, histórico e "Fechada em" da comanda fechada (igual
   * ao web). Sem a 110 o histórico vem vazio e o select de fechada_original_at falha (sem rótulo).
   */
  function carregarDadosDaComandaFechada(comandaId: string, agsDaComanda: AgDia[], abertura: number) {
    const originais: Record<string, { dia: string; hora: string }> = {};
    const textos: Record<string, { data: string; hora: string }> = {};
    for (const ag of agsDaComanda) {
      const dia = chaveDiaBRT(ag.data_hora_inicio);
      const hora = horaBRT(ag.data_hora_inicio);
      originais[ag.id] = { dia, hora };
      textos[ag.id] = { data: rotuloDataBR(dia), hora };
    }
    setDatasOriginais(originais); setDatasTexto(textos); setResumoAlteracao(null); setAlteracoes([]);
    setFechadaEm({ at: null, original: null });
    carregarAlteracoesComanda(supabase, comandaId)
      .then(l => { if (abertura === aberturaRef.current) setAlteracoes(l); })
      .catch(() => { /* histórico é só leitura: a falha não impede a edição */ });
    supabase.from('comandas').select('fechada_at, fechada_original_at').eq('id', comandaId).maybeSingle()
      .then(({ data }) => {
        const c = data as { fechada_at: string | null; fechada_original_at: string | null } | null;
        if (abertura === aberturaRef.current && c) setFechadaEm({ at: c.fechada_at, original: c.fechada_original_at });
      });
  }

  async function abrirComandaFechada(cliente: ClienteComanda) {
    const abertura = ++aberturaRef.current;
    const comandaId = cliente.comandaId;
    if (!comandaId || !empresaId) { abrirComanda(cliente); return; }

    setClienteSel(cliente);
    setComandaExistenteId(comandaId);
    // Zera tudo ANTES de ler: nada da comanda anterior pode vazar para esta.
    setItens([]); setItensOriginais([]); setCargaFalhou(false); setCarregandoComanda(true);
    setDescontoEntrada(''); setDescontoModo('valor'); setSplits([]); setShowExtras(false);
    // Edição: o split de saldo reabre como foi gravado (não recalcula sozinho ao abrir).
    setSaldoEditado(true); setSaldoDestaComanda(0); setTrocoParaSaldo(false);
    carregarSaldo(cliente.id, abertura);
    // 109: o troco desta comanda ficou como saldo? (sem a 109 a coluna não existe: fica false)
    supabase.from('saldo_movimentos').select('id').eq('comanda_origem_id', comandaId).eq('tipo', 'credito').limit(1)
      .then(({ data }) => { if (abertura === aberturaRef.current) setTrocoParaSaldo((data ?? []).length > 0); });

    // Só os atendimentos DESTA comanda: a mesma cliente pode ter mais de uma
    // comanda no dia, e misturá-las regravaria valores/pagamentos da outra.
    // Comanda só com extras não tem atendimento nenhum (lista vazia).
    const agsDaComanda = cliente.agendamentos.filter(ag => ag.comanda_id === comandaId);
    carregarDadosDaComandaFechada(comandaId, agsDaComanda, abertura);
    // Vínculo de pacote semeado do banco. 105: a edição pode vincular/desvincular; os originais
    // guardam o gravado para mandar só a diferença (igual ao web).
    const linksExistentes: Record<string, string> = {};
    for (const ag of agsDaComanda) {
      if (ag.pacote_cliente_id) linksExistentes[ag.id] = ag.pacote_cliente_id;
    }
    setPacoteLinks(linksExistentes);
    setPacoteLinksOriginais(linksExistentes);

    const agItems: ComandaItem[] = agsDaComanda.flatMap<ComandaItem>(ag => {
      const linhas = [...(ag.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
      // M7: só reabre por linha quando as linhas somam o valor gravado (linha tirada no
      // fechamento não volta); senão, uma linha só com o valor do atendimento.
      if (linhas.length > 0 && linhasConferemComValor(ag)) {
        return linhas.map(s => ({
          uid: uid(), tipo: 'agendamento' as const, descricao: s.servico?.nome ?? 'Serviço',
          profissional: ag.profissional?.nome, valor: Number(s.valor), quantidade: 1,
          agendamento_id: ag.id, ag_servico_id: s.id, servico_id: s.servico?.id, profissional_id: ag.profissional?.id,
        }));
      }
      return [{
        uid: uid(), tipo: 'agendamento' as const, descricao: descricaoLinhasAgrupadas(linhas, ag.servico),
        profissional: ag.profissional?.nome, valor: Number(ag.valor), quantidade: 1,
        agendamento_id: ag.id, servico_id: ag.servico?.id, profissional_id: ag.profissional?.id,
      }];
    });
    setEtapa('comanda');

    const [rCmd, rItens, rPags] = await Promise.all([
      supabase.from('comandas').select('desconto, desconto_reserva').eq('id', comandaId).eq('empresa_id', empresaId).single(),
      supabase.from('comanda_itens')
        .select('id,tipo,descricao,servico_id,produto_id,pacote_id,profissional_id,quantidade,valor_unit')
        .eq('comanda_id', comandaId).order('created_at'),
      // taxa_perc, maquininha_id e created_at: o pagamento reaberto mantém a taxa, a maquininha e a data
      lerPagamentosDaComanda(comandaId),
    ]);
    if (abertura !== aberturaRef.current) return;
    // Sem os dados gravados não dá para editar com segurança (salvar zeraria desconto/itens/
    // pagamentos): avisa, trava o Salvar e volta para a lista.
    const errCarga = rCmd.error ?? rItens.error ?? rPags.error;
    if (errCarga) {
      setItens([]); setItensOriginais([]); setCargaFalhou(true); setCarregandoComanda(false);
      Alert.alert('Erro', mensagemErroBanco(errCarga, 'abrir a comanda'));
      setEtapa('lista');
      return;
    }
    const cmd = rCmd.data as { desconto: number | null; desconto_reserva: number | null } | null;

    // `comandas.desconto` guarda manual + taxa de reserva; reabre só a parte manual, em R$.
    const descontoManual = Math.max(Number(cmd?.desconto ?? 0) - Number(cmd?.desconto_reserva ?? 0), 0);

    const extras: ComandaItem[] = ((rItens.data ?? []) as any[]).map(item => ({
      uid: uid(), tipo: item.tipo as 'servico' | 'produto' | 'pacote',
      item_id: item.id as string,
      descricao: item.descricao ?? '—',
      valor: Number(item.valor_unit), quantidade: Number(item.quantidade),
      servico_id: item.servico_id ?? undefined,
      produto_id: item.produto_id ?? undefined,
      pacote_id: item.pacote_id ?? undefined,
      profissional_id: item.profissional_id ?? undefined,
      profissional: item.profissional_id ? membros.find(m => m.id === item.profissional_id)?.nome : undefined,
    }));

    // Extras com comissão já paga ficam travados (profissional e remoção) — o banco recusaria (085).
    // Falha na leitura (fora "sem a 085") = carga falha, igual ao web: sem saber o que está pago,
    // salvar destravaria itens pagos e o trigger recusaria no meio do salvamento.
    let pagas: Set<string>;
    try {
      pagas = await carregarComissoesPagasDosItens(supabase, extras.map(e => e.item_id!));
    } catch (e) {
      if (abertura !== aberturaRef.current) return;
      setItens([]); setItensOriginais([]); setSplits([]); setDescontoEntrada('');
      setCargaFalhou(true); setCarregandoComanda(false);
      Alert.alert('Erro', mensagemErroBanco(e as { code?: string; message?: string }, 'abrir a comanda'));
      setEtapa('lista');
      return;
    }
    if (abertura !== aberturaRef.current) return;
    for (const e of extras) e.comissao_paga = pagas.has(e.item_id!);

    setItensOriginais(extras.map(e => ({
      item_id: e.item_id!, valor: e.valor, quantidade: e.quantidade, profissional_id: e.profissional_id ?? null,
    })));
    setDescontoEntrada(descontoManual > 0 ? descontoManual.toFixed(2).replace('.', ',') : '');
    setItens([...agItems, ...extras]);
    // O saldo que esta comanda já usou volta ao disponível na edição (editar_comanda_v2 devolve e reconsome).
    setSaldoDestaComanda(Math.round(((rPags.data ?? []) as any[]).filter(p => p.metodo === 'saldo')
      .reduce((soma: number, p) => soma + Number(p.valor), 0) * 100) / 100);
    setSplits(((rPags.data ?? []) as any[]).map(p => ({
      metodo:   p.metodo,
      valor:    Number(p.valor).toFixed(2).replace('.', ','),
      bandeira: p.bandeira ?? undefined,
      parcelas: p.parcelas ?? 1,
      maquininhaId:     p.maquininha_id ?? null,
      taxaGravada:      p.taxa_perc == null ? null : Number(p.taxa_perc),
      metodoGravado:    p.metodo,
      parcelasGravadas: p.parcelas ?? 1,
      maquininhaGravada: p.maquininha_id ?? null,
      bandeiraGravada:  p.bandeira ?? null,
      criadoEm:         p.created_at ?? null,
      pagamentoId:      p.id ?? null,
      repassarTaxa:     Number(p.acrescimo_taxa ?? 0) > 0,
    })));
    setCarregandoComanda(false);
  }

  /**
   * Saldo disponível da cliente (RPC saldo_disponivel_cliente). Sem cliente cadastrada: 0. Falha na
   * leitura = 0 (a comanda segue sem saldo). Resposta de uma abertura antiga é ignorada. Igual ao web.
   */
  function carregarSaldo(clienteId: string, abertura: number, manterAtual = false) {
    // Releitura depois de erro mantém o valor atual até a resposta (zerar tiraria o split de saldo).
    if (!manterAtual) setSaldoCliente(0);
    if (clienteId === '__sem__') return;
    carregarSaldoDisponivel(supabase, clienteId).catch(() => 0).then(saldo => {
      if (abertura !== aberturaRef.current) return;
      setSaldoCliente(saldo);
    });
  }

  /**
   * Pagamentos gravados da comanda. Sem a migration 086 a coluna `maquininha_id` não existe:
   * relê sem ela (todos ficam como "gravados antes da 086", maquininha null). Igual ao web.
   */
  async function lerPagamentosDaComanda(comandaId: string) {
    const base = 'id,metodo,valor,bandeira,parcelas,taxa_perc,created_at';
    // 109: acrescimo_taxa (repasse). Sem a 109 a coluna não existe: relê sem ela.
    const r109 = await supabase.from('pagamentos').select(`${base},maquininha_id,acrescimo_taxa`).eq('comanda_id', comandaId).order('created_at');
    if (!r109.error || !/acrescimo_taxa/.test(r109.error.message ?? '')) return r109;
    const r = await supabase.from('pagamentos').select(`${base},maquininha_id`).eq('comanda_id', comandaId).order('created_at');
    if (r.error && /maquininha_id/.test(r.error.message ?? '')) {
      return supabase.from('pagamentos').select(base).eq('comanda_id', comandaId).order('created_at');
    }
    return r;
  }

  function adicionarServico(s: { id: string; nome: string; preco: number }) {
    setItens(prev => [...prev, { uid: uidNovo(), novo_item_id: novoUuid(), tipo: 'servico', descricao: s.nome, valor: s.preco, quantidade: 1, servico_id: s.id }]);
    setShowExtras(false);
  }
  function adicionarProduto(p: { id: string; nome: string; preco_venda: number }) {
    setItens(prev => [...prev, { uid: uidNovo(), novo_item_id: novoUuid(), tipo: 'produto', descricao: p.nome, valor: p.preco_venda, quantidade: 1, produto_id: p.id }]);
    setShowExtras(false);
  }
  function adicionarPacote(p: { id: string; nome: string; preco: number }) {
    setItens(prev => [...prev, { uid: uidNovo(), novo_item_id: novoUuid(), tipo: 'pacote', descricao: p.nome, valor: p.preco, quantidade: 1, pacote_id: p.id }]);
    setShowExtras(false);
  }
  /**
   * Só no fechamento novo: na edição de comanda fechada o atendimento não sai (continuaria
   * concluído com esta comanda_id, contando na receita) — igual ao web.
   */
  const emEdicao = comandaExistenteId !== null;
  const podeTirarAtendimento = !emEdicao;

  function removerItem(u: string) { setItens(prev => prev.filter(i => i.uid !== u)); }

  /** Tira o atendimento da comanda (todas as linhas dele) e limpa o vínculo de pacote; o agendamento continua aberto. */
  function tirarAtendimento(agendamentoId: string) {
    Alert.alert('Tirar da comanda', 'O agendamento continua aberto.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Tirar', style: 'destructive', onPress: () => {
        setItens(prev => prev.filter(i => i.agendamento_id !== agendamentoId));
        setPacoteLinks(prev => {
          const { [agendamentoId]: _removido, ...resto } = prev;
          return resto;
        });
      } },
    ]);
  }

  // Mesma leitura de valor dos pagamentos (parseValorBR): '1.234,56' não vira 1,234.
  // Texto sem nenhum dígito mantém o valor anterior; '0' zera de propósito.
  function atualizarValor(u: string, texto: string) {
    if (!/\d/.test(texto)) return;
    const v = parseValorBR(texto);
    setItens(prev => prev.map(i => i.uid === u ? { ...i, valor: v } : i));
  }
  /** ± na quantidade; pacote é vendido por unidade (inteiro, mínimo 1 — o banco recusa fração). */
  function atualizarQtd(u: string, delta: number) {
    setItens(prev => prev.map(i => {
      if (i.uid !== u) return i;
      const q = Math.max(1, i.quantidade + delta);
      return { ...i, quantidade: i.tipo === 'pacote' ? Math.max(1, Math.round(q)) : q };
    }));
  }
  function atualizarProfissional(u: string, profId: string) {
    const m = membros.find(x => x.id === profId);
    setItens(prev => prev.map(i => i.uid === u ? { ...i, profissional_id: profId || undefined, profissional: m?.nome } : i));
  }

  function vincularPacote(agendamentoId: string, pacoteClienteId: string) {
    setPacoteLinks(prev => ({ ...prev, [agendamentoId]: pacoteClienteId }));
    setItens(prev => prev.map(i => i.agendamento_id === agendamentoId ? { ...i, valor: 0 } : i));
  }

  function desvincularPacote(agendamentoId: string) {
    // NÃO apagar a chave — precisa ficar como `null` explícito, distinto de
    // "nunca mexido" (chave ausente). Um agendamento pode chegar na comanda
    // já com `pacote_cliente_id` gravado no banco (vínculo feito na Agenda);
    // se a chave só fosse apagada, o fechamento cairia no update em lote
    // (que não toca em `pacote_cliente_id`) e o vínculo antigo sobreviveria
    // no banco — cobrando o valor cheio na comanda E consumindo a sessão do
    // pacote de qualquer forma via trigger. `null` força o update individual
    // que sobrescreve a coluna.
    setPacoteLinks(prev => ({ ...prev, [agendamentoId]: null }));
    // Na edição o valor gravado do atendimento coberto é R$ 0,00: volta ao preço de tabela do serviço.
    setItens(prev => comandaExistenteId
      ? restaurarValoresPeloCatalogo(prev, [agendamentoId], id => servicos.find(s => s.id === id)?.preco)
      : restaurarValoresAtendimentos(prev, [agendamentoId]));
  }

  /** Restaura o valor de tabela dos atendimentos `ids`: por linha no multi-serviço, total no legado. */
  function restaurarValoresAtendimentos(prev: ComandaItem[], ids: string[]): ComandaItem[] {
    return prev.map(i => {
      if (!i.agendamento_id || !ids.includes(i.agendamento_id)) return i;
      const ag = agDia.find(a => a.id === i.agendamento_id);
      if (!ag) return i;
      if (i.ag_servico_id) {
        const s = (ag.agendamento_servicos ?? []).find(x => x.id === i.ag_servico_id);
        return s && i.valor !== Number(s.valor) ? { ...i, valor: Number(s.valor) } : i;
      }
      return i.valor !== Number(ag.valor) ? { ...i, valor: Number(ag.valor) } : i;
    });
  }

  // A7: atendimento que chegou vinculado (banco/Agenda) a um pacote que NÃO cobre todos os serviços
  // (ou com linha sem servico_id) não é zerado: as linhas ficam com o valor normal, o selo mostra o
  // aviso e o fechamento fica bloqueado até "Desvincular". Só na comanda nova (edição: vínculo só
  // leitura) e só com o pacote na lista carregada — fora dela não dá para saber a cobertura. Igual ao web.
  const atendimentosPacoteParcial = emEdicao
    ? []
    : vinculosPacoteSemCobertura(itens, pacoteLinks, pacotesClienteAtivos);
  // Lista de pacotes ainda carregando (ou com erro) e atendimento vinculado: não dá para saber a
  // cobertura — bloqueia também, para nunca fechar um atendimento zerado às cegas. Igual ao web.
  const bloqueioCargaPacote = emEdicao ? null : bloqueioCargaPacotes(estadoPacotes, itens, pacoteLinks);
  const bloqueioPacoteParcial = bloqueioCargaPacote
    ?? (atendimentosPacoteParcial.length > 0 ? MOTIVO_FECHAR_PACOTE_PARCIAL : null);
  useEffect(() => {
    if (emEdicao) return;
    setItens(prev => {
      const ids = vinculosPacoteSemCobertura(prev, pacoteLinks, pacotesClienteAtivos);
      if (ids.length === 0) return prev;
      const novo = restaurarValoresAtendimentos(prev, ids);
      return novo.every((x, k) => x === prev[k]) ? prev : novo;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacotesClienteAtivos, pacoteLinks, emEdicao, agDia]);

  // ── Totais pela regra única (shared/comanda-fechamento.ts), igual ao web
  const subtotal  = itens.reduce((s, i) => s + i.valor * i.quantidade, 0);
  const descontoEntradaN = parseValorBR(descontoEntrada);
  const { valor: descontoN, erro: erroDesconto } = calcularDesconto(subtotal, descontoEntradaN, descontoModo);
  const agendamentoIdsNaComanda = itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!);
  const descontoReservaN = somarTaxasReservaPagas(agendamentoIdsNaComanda, taxasReservaPagas);
  const { descontoReservaAplicado } = aplicarDescontoReserva(subtotal, descontoN, descontoReservaN);

  // Saldo da cliente: só com cliente cadastrada e a função do banco (090). Usa no máximo o total a
  // pagar depois da reserva e do desconto; na edição, o que esta comanda já usou volta ao disponível.
  const podeUsarSaldo = !!clienteSel && clienteSel.id !== '__sem__' && !semFuncaoSaldo;
  const totalAntesDoSaldo = Math.max(subtotal - descontoN - descontoReservaAplicado, 0);
  const saldoUsavel = Math.round((saldoCliente + saldoDestaComanda) * 100) / 100;
  // 109: só os tipos de item liberados nas Configurações (o banco confere de novo).
  const limiteTiposSaldo = limiteSaldoComanda(itens, descontoN + descontoReservaAplicado, totalAntesDoSaldo, regrasSaldo);
  const tetoSaldo = saldoParaUsar(saldoUsavel, limiteTiposSaldo);
  // Split de saldo automático (o primeiro): recalcula com o total enquanto a pessoa não mexeu no
  // valor; mexido, só desce até o teto (nunca vira troco). Mantém id/data do pagamento reaberto.
  useEffect(() => {
    setSplits(atual => {
      const idx = atual.findIndex(s => s.metodo === 'saldo');
      const semSaldo = atual.filter(s => s.metodo !== 'saldo');
      if (!podeUsarSaldo) return idx < 0 ? atual : semSaldo;
      const existente = idx >= 0 ? atual[idx] : null;
      let valor: number;
      if (saldoEditado) {
        if (!existente) return atual;
        const digitado = parseValorBR(existente.valor);
        if (digitado <= tetoSaldo + 0.005) return atual;
        valor = tetoSaldo;
      } else {
        // Automático: só o que os outros pagamentos ainda não cobrem (não gasta saldo virando troco).
        const outros = semSaldo.reduce((t, x) => t + Math.max(parseValorBR(x.valor), 0), 0);
        valor = Math.round(Math.min(tetoSaldo, Math.max(totalAntesDoSaldo - outros, 0)) * 100) / 100;
      }
      if (valor <= 0) return idx < 0 ? atual : semSaldo;
      const campo = valorParaCampo(valor);
      if (existente && existente.valor === campo && idx === 0) return atual;
      return [{ ...(existente ?? {}), metodo: 'saldo', valor: campo }, ...semSaldo];
    });
  }, [tetoSaldo, saldoEditado, podeUsarSaldo]);
  const splitSaldo = splits.find(s => s.metodo === 'saldo') ?? null;
  /** Valor do saldo digitado: limitado ao disponível e ao total a pagar; para de recalcular sozinho. */
  function atualizarValorSaldo(valor: string) {
    setSaldoEditado(true);
    setSplits(prev => prev.map(s => s.metodo !== 'saldo' ? s
      : { ...s, valor: parseValorBR(valor) > tetoSaldo + 0.005 ? valorParaCampo(tetoSaldo) : valor }));
  }
  /** "Não usar saldo": tira o split de saldo e para de recriá-lo. */
  function naoUsarSaldo() {
    setSaldoEditado(true);
    setSplits(prev => prev.filter(s => s.metodo !== 'saldo'));
  }
  /** Depois de um erro do banco (ex.: "Saldo da cliente insuficiente"), relê o saldo. */
  function recarregarSaldoAposErro(e: unknown) {
    // Sem resposta: pode ter gravado; reler mudaria o split e a chave da nova tentativa (gravaria em dobro).
    if (e instanceof ErroGravacaoComanda && e.semResposta) return;
    if (clienteSel && clienteSel.id !== '__sem__') carregarSaldo(clienteSel.id, aberturaRef.current, true);
  }

  // Splits já convertidos em número (aceita '10,50', '10.50', '1.234,56', 'R$ 10,00')
  const splitsNumericos = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({
    subtotal, desconto: descontoN, erroDesconto, descontoReserva: descontoReservaAplicado, splits: splitsNumericos,
  });
  const { total, recebido, falta, troco } = resumo;
  // 109: troco como saldo e repasse da taxa (mesmas contas do web)
  const podeGuardarTroco = regrasSaldo.disponivel && regrasSaldo.aceitaTroco && !!clienteSel && clienteSel.id !== '__sem__' && troco > 0.01;
  const guardarTroco = podeGuardarTroco && trocoParaSaldo;
  const acrescimoTotal = Math.round(splitsNumericos.reduce((s, x) => {
    const cartao = x.metodo === 'credito' || x.metodo === 'debito';
    return s + (cartao && x.repassarTaxa && regrasSaldo.repassePermitido ? acrescimoRepasse(x.valor, taxaDoSplit(x, config)) : 0);
  }, 0) * 100) / 100;
  const comandaParcialAberta = !!clienteSel && !!comandasParciais[clienteSel.id];
  // Botão principal: "Fechar comanda" (comanda.fechar) ou "Salvar alterações" (comanda.editar_fechada),
  // mesma regra do web (resumo.podeFechar, itens > 0, carga da comanda fechada ok).
  const podeAcaoPrincipal = emEdicao ? podeEditarFechada : podeFechar;
  // Taxas de reserva não lidas + comanda com atendimento: o desconto da reserva sairia R$ 0
  // (cobrança a mais). Bloqueia fechar/salvar até recarregar — mesma regra do web.
  const bloqueioTaxaReserva = erroTaxasReserva && agendamentoIdsNaComanda.length > 0
    ? `Não foi possível ler as taxas de reserva pagas — sem elas o desconto da reserva sairia R$ 0. Tente de novo antes de fechar. (${erroTaxasReserva})`
    : null;
  const botaoDesabilitado = fechando || itens.length === 0 || !podeAcaoPrincipal || !resumo.podeFechar
    || !!bloqueioTaxaReserva || !!bloqueioPacoteParcial
    || (emEdicao ? (cargaFalhou || carregandoComanda) : comandaParcialAberta);


  /**
   * Falha no fechamento: avisa com a etapa, libera o botão e recarrega o dia (o que já foi
   * gravado aparece como está no banco). Nunca mostra a tela de sucesso.
   */
  function falharFechamento(
    etapa: string,
    erro: { code?: string | null; message?: string | null } | string | null,
    acao = 'fechar a comanda',
  ) {
    const msg = typeof erro === 'string' ? erro : mensagemErroBanco(erro, acao);
    Alert.alert('Erro', `${msg} (etapa: ${etapa})`);
    setFechando(false);
    carregarDia();
  }

  /**
   * Grava o valor cobrado de volta nos atendimentos — mesma lógica do
   * `persistirValoresAgendamento` do web: primeiro `agendamentos.valor` (total
   * do grupo) junto com `extraUpdate` ({ status: 'concluido', comanda_id }) e o
   * vínculo de pacote, tudo no MESMO UPDATE do status; depois cada
   * `agendamento_servicos.valor` (multi-serviço). `.select('id')` + contagem: UPDATE barrado
   * por RLS devolve sucesso com 0 linhas. Retorna a falha (com etapa) ou null.
   */
  async function persistirValoresAgendamento(
    extraUpdate: Record<string, unknown>,
    pacoteLinksPorAgendamento: Record<string, string | null>,
  ): Promise<{ etapa: string; erro: { code?: string | null; message?: string | null } | string } | null> {
    const grupos = agruparValoresPorAgendamento(itens, pacoteLinksPorAgendamento);
    // Edição de comanda fechada chama sem `comanda_id` (só regrava o valor) — textos próprios, como no web.
    const ehFechamento = 'comanda_id' in extraUpdate;
    const etapaAg = ehFechamento ? 'concluir atendimento' : 'valor do atendimento';
    const erroAg = ehFechamento
      ? 'Não foi possível vincular o atendimento à comanda. Verifique sua permissão.'
      : 'Não foi possível salvar o valor do atendimento. Verifique sua permissão.';
    const erroLinhas = ehFechamento
      ? 'O atendimento foi fechado, mas os valores dos serviços não foram salvos — abra a comanda no computador e confira os valores.'
      : 'O valor do atendimento foi salvo, mas os valores dos serviços não — abra a comanda de novo e confira os valores.';
    // Ordem por atendimento: PRIMEIRO `agendamentos` (valor, status, comanda_id, vínculo),
    // DEPOIS `agendamento_servicos`. Ao contrário, uma falha no atendimento deixava as linhas
    // zeradas pelo pacote sem o vínculo gravado (item reabria R$ 0 sem pacote = receita perdida).
    // Os triggers (065/075/078) não leem `agendamento_servicos`.
    for (const g of grupos) {
      // `undefined` = agendamento fora do mapa de vínculos, não mexe na coluna.
      // `null` (desvínculo explícito) ou string (vínculo) SÃO gravados — por
      // isso o teste é presença (!== undefined), não truthiness.
      const vinculo = g.pacoteClienteId !== undefined ? { pacote_cliente_id: g.pacoteClienteId } : {};
      const { data, error } = await supabase.from('agendamentos')
        .update({ valor: g.novoValorTotal, ...extraUpdate, ...vinculo })
        .eq('id', g.agendamentoId).eq('empresa_id', empresaId!).select('id');
      if (error) return { etapa: etapaAg, erro: error };
      if (!data || data.length === 0) return { etapa: etapaAg, erro: erroAg };
      for (const linha of g.linhasServico) {
        const { data: dLinha, error: eLinha } = await supabase.from('agendamento_servicos')
          .update({ valor: linha.valor }).eq('id', linha.agServicoId).eq('empresa_id', empresaId!)
          .select('id');
        if (eLinha || !dLinha || dLinha.length === 0) {
          return { etapa: 'valor dos serviços', erro: erroLinhas };
        }
      }
    }
    return null;
  }

  /**
   * Salva a edição de uma comanda já fechada — mesma ordem do `editarComanda` do web:
   * 1) extras por diferença (diffItensComanda: UPDATE/DELETE por id, INSERT dos novos — nunca
   *    apaga tudo, a comissão do serviço extra mora no item, 085). PRIMEIRO porque é a etapa
   *    que o trigger da 085 pode recusar ('Comissão deste serviço já foi paga'): a recusa
   *    aborta antes de mexer no total/desconto da comanda e nos valores dos atendimentos;
   * 2) UPDATE de `comandas` (total, desconto, desconto_reserva), conferindo linhas afetadas;
   * 3) valor dos atendimentos (persistirValoresAgendamento sem status/comanda_id — o trigger
   *    075 acerta a comissão);
   * 4) apaga os pagamentos, confere que não sobrou nenhum e reinsere (montarPagamentos mantém
   *    a taxa e a data dos reabertos não alterados) — sempre por último.
   * Qualquer falha avisa com a etapa e trava o Salvar (cargaFalhou): parte pode já ter sido
   * gravada e a base do diff ficou velha — é preciso reabrir a comanda para não duplicar itens.
   */
  async function editarComanda(comandaId: string, confirmado = false) {
    if (cargaFalhou || carregandoComanda) {
      Alert.alert('Comanda não carregada', 'Não foi possível ler a comanda — volte e abra-a de novo antes de salvar.');
      return;
    }
    if (!clienteSel || !empresaId || fechando || !podeEditarFechada) return;
    if (bloqueioTaxaReserva) { Alert.alert('Não é possível salvar', bloqueioTaxaReserva); return; }
    if (datasInvalidas) { Alert.alert('Confira o dia e a hora', 'Use o dia no formato DD/MM/AAAA e a hora no formato HH:MM.'); return; }
    setFechando(true);

    // 0. Caminho principal: `editar_comanda` (090) grava o estado completo numa transação (qualquer
    //    erro desfaz tudo). Extra novo vai com o id gerado na tela ao incluir (novo_item_id), o mesmo
    //    em toda nova tentativa. Sem a 090 (`via: 'antigo'`) segue o caminho em passos abaixo.
    //    110: antes de gravar, simula no banco e mostra o resumo (datas, valores, comissão de cada
    //    profissional no mês atual); "Confirmar" chama de novo com `confirmado`.
    let resultadoEdicao: Awaited<ReturnType<typeof editarComandaNoBanco>>;
    try {
      const payload = montarPayloadEdicao({
        comandaId, empresaId, desconto: descontoN,
        itens: itens.map(i => ({ ...i, item_id: i.item_id ?? i.novo_item_id })),
        splits: splitsNumericos, config,
        pacoteLinks: vinculosAlterados(pacoteLinksOriginais, pacoteLinks),
        trocoParaSaldo: guardarTroco,
        datas: datasAlteradas,
      });
      if (!confirmado) {
        const resumo = await simularEdicaoComanda(supabase, payload);
        // Não é erro: mostra o resumo e espera o "Confirmar".
        if (resumo && resumo.mudancas.length > 0) { setFechando(false); setResumoAlteracao(resumo); return; }
      }
      resultadoEdicao = await editarComandaNoBanco(supabase, payload);
      setResumoAlteracao(null);
    } catch (e) {
      setResumoAlteracao(null);
      avisarErroFuncao(e, 'salvar a comanda');
      recarregarSaldoAposErro(e);
      return;
    }
    if (resultadoEdicao.via === 'funcao') { concluirEdicao(); return; }
    // Caminho antigo (sem a 090) não usa saldo: nada foi gravado; tira o split e pede outra forma.
    if (splitsNumericos.some(sp => sp.metodo === 'saldo' && sp.valor > 0)) {
      setSemFuncaoSaldo(true); setFechando(false);
      Alert.alert('Não é possível salvar', MSG_SALDO_SEM_FUNCAO);
      return;
    }

    const falhar = (etapaFalha: string, erro: Parameters<typeof falharFechamento>[1]) => {
      setCargaFalhou(true);
      const msg = typeof erro === 'string' ? erro : mensagemErroBanco(erro, 'salvar a comanda');
      falharFechamento(etapaFalha, `${msg} Volte e abra a comanda de novo para conferir.`, 'salvar a comanda');
    };

    // 1. Itens extras por diferença
    const { inserir, atualizar, apagar } = diffItensComanda(itensOriginais, itens
      .filter(i => i.tipo !== 'agendamento')
      .map(i => ({ item_id: i.item_id, tipo: i.tipo as 'servico' | 'produto' | 'pacote', descricao: i.descricao,
        servico_id: i.servico_id, produto_id: i.produto_id, pacote_id: i.pacote_id,
        profissional_id: i.profissional_id ?? null, quantidade: i.quantidade, valor: i.valor })));

    for (const id of apagar) {
      const { data, error } = await supabase.from('comanda_itens').delete()
        .eq('id', id).eq('empresa_id', empresaId).select('id');
      if (error) { falhar('remover item', mensagemErroBanco(error, 'remover o item da comanda')); return; }
      if (!data || data.length === 0) { falhar('remover item', 'Não foi possível remover o item da comanda. Verifique sua permissão.'); return; }
    }
    for (const u of atualizar) {
      const { data, error } = await supabase.from('comanda_itens')
        .update({ valor_unit: u.valor_unit, quantidade: u.quantidade, profissional_id: u.profissional_id })
        .eq('id', u.item_id).eq('empresa_id', empresaId).select('id');
      if (error) { falhar('salvar item', mensagemErroBanco(error, 'salvar o item da comanda')); return; }
      if (!data || data.length === 0) { falhar('salvar item', 'Não foi possível salvar o item da comanda. Verifique sua permissão.'); return; }
    }
    if (inserir.length > 0) {
      const { error } = await supabase.from('comanda_itens').insert(inserir.map(i => ({
        comanda_id: comandaId, empresa_id: empresaId, tipo: i.tipo, descricao: i.descricao,
        servico_id: i.servico_id ?? null, produto_id: i.produto_id ?? null, pacote_id: i.pacote_id ?? null,
        profissional_id: i.profissional_id ?? null, quantidade: i.quantidade, valor_unit: i.valor,
      })));
      if (error) { falhar('incluir item', mensagemErroBanco(error, 'salvar os itens da comanda')); return; }
    }

    // 2. Comanda (.select: RLS barrando devolve 0 linhas sem erro)
    const { data: cmdAtualizada, error: errCmd } = await supabase.from('comandas')
      .update({ valor_total: subtotal, desconto: descontoN + descontoReservaAplicado, desconto_reserva: descontoReservaAplicado })
      .eq('id', comandaId).eq('empresa_id', empresaId).select('id');
    if (errCmd) { falhar('salvar comanda', errCmd); return; }
    if (!cmdAtualizada || cmdAtualizada.length === 0) {
      falhar('salvar comanda', 'Não foi possível salvar a comanda. Verifique sua permissão.'); return;
    }

    // 3. Valor editado dos procedimentos no próprio atendimento (sem status/comanda_id/vínculo)
    const falhaValor = await persistirValoresAgendamento({}, {});
    if (falhaValor) { falhar(falhaValor.etapa, falhaValor.erro); return; }

    // 4. Pagamentos: apaga, confere que apagou (sem a policy da 075 o DELETE falha em silêncio
    //    e os pagamentos duplicariam), reinsere pela regra única.
    const { error: errPagDel } = await supabase.from('pagamentos').delete()
      .eq('comanda_id', comandaId).select('id');
    if (errPagDel) { falhar('substituir pagamentos', mensagemErroBanco(errPagDel, 'substituir os pagamentos')); return; }
    const { count: restantes, error: errConf } = await supabase.from('pagamentos')
      .select('id', { count: 'exact', head: true }).eq('comanda_id', comandaId);
    if (errConf) { falhar('substituir pagamentos', mensagemErroBanco(errConf, 'conferir os pagamentos')); return; }
    if ((restantes ?? 0) > 0) {
      falhar('substituir pagamentos', 'Não foi possível substituir os pagamentos (permissão). Aplique a migration 075 no banco.');
      return;
    }
    const linhasPag = montarPagamentos(splitsNumericos, { empresaId, comandaId, config, total: resumo.total });
    if (linhasPag.length > 0) {
      const rPag = await supabase.from('pagamentos').insert(linhasPag);
      if (rPag.error) {
        falhar('pagamentos', `${mensagemErroBanco(rPag.error, 'lançar o pagamento')} A comanda ficou sem pagamento — lance o pagamento de novo.`);
        return;
      }
    }

    concluirEdicao();
  }

  /** Splits do recibo da tela de sucesso: cortesia automática aparece como "Cortesia R$ 0,00". */
  function splitsDoSucesso(): Split[] {
    const lancados = splits.filter(s => parseValorBR(s.valor) > 0);
    return lancados.length === 0 && resumo.cortesiaAutomatica ? [{ metodo: 'cortesia', valor: '0,00' }] : lancados;
  }

  /** Pós-sucesso da edição (pela função ou pelo caminho em passos): o mesmo de sempre. */
  function concluirEdicao() {
    if (!clienteSel) return;
    setFechando(false);
    // Receita, comissão, taxas de cartão e alerta de comandas abertas mudaram: atualiza tudo.
    invalidarFinanceiro(qc);
    invalidarEstoque();
    invalidarAgenda(qc);
    carregarBacklog();
    carregarDia();
    setComandaExistenteId(null);
    setProximoCliente(null);
    setSucessoData({
      clienteId: clienteSel.id !== '__sem__' ? clienteSel.id : undefined,
      servicoIds: [...new Set(itens.map(i => i.servico_id).filter((id): id is string => !!id))],
      nome: clienteSel.nome, valor: total, telefone: clienteSel.telefone,
      splits: splitsDoSucesso(),
      itensCount: itens.length,
      itens: itens.map(i => ({ descricao: i.descricao, quantidade: i.quantidade, valor: i.valor })),
      dataIso: new Date().toISOString(),
      desconto: descontoN, descontoReserva: descontoReservaAplicado,
    });
    setEtapa('sucesso');
  }

  /**
   * Erro de `fechar_comanda`/`editar_comanda` (090): nada foi gravado (a transação desfaz tudo),
   * exceto "sem resposta", em que pode ter gravado (o fechamento guarda a tentativa: a próxima, igual,
   * repete a chave). Mesmo texto do web (mensagemFalhaGravacao); o título não repete a mensagem.
   * Relê o dia só quando outro aparelho já fechou a comanda do atendimento (igual ao web).
   */
  function avisarErroFuncao(e: unknown, acao: string) {
    setFechando(false);
    const semResposta = e instanceof ErroGravacaoComanda && e.semResposta;
    Alert.alert(semResposta ? 'Atenção' : 'Erro', mensagemFalhaGravacao(e, acao));
    if (ehComandaJaFechada(e)) carregarDia();
  }

  /** Cartão do fechamento para a tentativa pendente: dia exibido + cartão (`cliente|aberta` se repete entre dias). */
  function cartaoDoFechamento(c: ClienteComanda): string {
    return `${chaveDiaExibido(dataComanda)}|${c.chave}`;
  }

  /** Tira a tentativa pendente do cartão (resolvida: gravou, erro definitivo ou conferida). */
  function resolverPendente(cartao: string) {
    setPendentes(prev => {
      if (!(cartao in prev)) return prev;
      const { [cartao]: _resolvida, ...resto } = prev;
      return resto;
    });
  }

  /**
   * "Recarregar" da tentativa que ficou sem resposta: confere no banco (só leitura) se a comanda
   * daquela chave existe. Gravou → relê o dia, volta para a lista e avisa; não gravou → libera (a
   * próxima tentativa usa chave nova). Erro na conferência mantém a pendência. Igual ao web.
   */
  async function conferirTentativaPendente() {
    if (!clienteSel || conferindoPendente) return;
    const cartao = cartaoDoFechamento(clienteSel);
    const p = pendentes[cartao];
    if (!p) return;
    setConferindoPendente(true);
    try {
      const gravou = await tentativaFoiGravada(supabase, 'comandas', p.chave);
      resolverPendente(cartao);
      if (gravou) {
        invalidarFinanceiro(qc);
        invalidarEstoque();
        carregarBacklog();
        carregarDia();
        setClienteSel(null);
        setComandaExistenteId(null);
        voltarParaLista();
        Alert.alert('Comanda', AVISO_COMANDA_JA_GRAVADA);
      }
    } catch (e) {
      Alert.alert('Erro', e instanceof Error && e.message ? e.message : 'Não foi possível conferir a comanda.');
    } finally {
      setConferindoPendente(false);
    }
  }

  /**
   * Pós-sucesso do fechamento (pela função ou pelo caminho em passos): marca os atendimentos como
   * fechados na lista, invalida financeiro/estoque, recarrega backlog e o dia (totalDia passa a
   * considerar o desconto rateado gravado pela função) e mostra o sucesso com o recibo.
   */
  function concluirFechamento(
    comandaId: string,
    gruposValor: ReturnType<typeof agruparValoresPorAgendamento>,
    agIds: string[],
  ) {
    if (!clienteSel) return;
    setFechando(false);
    // Receita, comissão e alerta de comandas abertas mudaram: atualiza todas as telas.
    invalidarFinanceiro(qc);
    invalidarEstoque();
    invalidarAgenda(qc);
    carregarBacklog();
    // Valor cobrado, vínculo de pacote, status E comanda_id — senão o atendimento
    // continua listado como aberto (e o "Total do dia" usa o valor antigo).
    setAgDia(prev => marcarAgendamentosFechados(prev.map(ag => {
      const g = gruposValor.find(x => x.agendamentoId === ag.id);
      if (!g) return ag;
      return {
        ...ag,
        valor: g.novoValorTotal,
        pacote_cliente_id: g.pacoteClienteId !== undefined ? g.pacoteClienteId : ag.pacote_cliente_id,
      };
    }), agIds, comandaId));
    // Relê do banco: o desconto rateado (090) só existe lá e o "Total do dia" desconta ele.
    carregarDia();
    setProximoCliente(proximoClienteAberto(clienteSel.chave));
    setSucessoData({
      clienteId: clienteSel.id !== '__sem__' ? clienteSel.id : undefined,
      servicoIds: [...new Set(itens.map(i => i.servico_id).filter((id): id is string => !!id))],
      nome: clienteSel.nome, valor: total, telefone: clienteSel.telefone,
      // Cortesia automática (total R$ 0 sem pagamento — a linha que montarPagamentos grava)
      // aparece como "Cortesia R$ 0,00" em vez de uma lista vazia.
      splits: splitsDoSucesso(),
      itensCount: itens.length,
      itens: itens.map(i => ({ descricao: i.descricao, quantidade: i.quantidade, valor: i.valor })),
      dataIso: new Date().toISOString(),
      desconto: descontoN, descontoReserva: descontoReservaAplicado,
    });
    setEtapa('sucesso');
  }

  async function fecharComanda() {
    if (!clienteSel || !empresaId || fechando) return;
    // Mesma regra do botão: total coberto (troco permitido; R$0 = cortesia) e desconto ≤ subtotal.
    if (!resumo.podeFechar) {
      Alert.alert('Não é possível fechar', resumo.motivo ?? 'Não foi possível fechar a comanda.');
      return;
    }
    if (bloqueioTaxaReserva) { Alert.alert('Não é possível fechar', bloqueioTaxaReserva); return; }
    // Comanda já fechada reaberta: UPDATE (editarComanda), não um novo INSERT.
    if (comandaExistenteId) { await editarComanda(comandaExistenteId); return; }
    // A7: pacote vinculado que não cobre o atendimento inteiro — desvincular antes de fechar.
    if (bloqueioPacoteParcial) { Alert.alert('Não é possível fechar', bloqueioPacoteParcial); return; }
    if (!podeFechar) return;
    // Comanda desta cliente criada e não terminada nesta tela: nada de um segundo INSERT.
    if (comandasParciais[clienteSel.id]) { Alert.alert('Comanda não terminou de gravar', AVISO_COMANDA_PARCIAL); return; }
    // Sem `pacotes.vender` o banco recusaria o INSERT em pacote_clientes depois
    // de a comanda já ter sido criada — barra antes de gravar qualquer coisa.
    // O pacote "a cobrar" (já vendido) exige só comanda.fechar.
    if (!podeVenderPacote && exigeVenderPacote(itens)) {
      Alert.alert('Sem permissão', 'Você não tem permissão para vender pacotes. Remova o pacote da comanda para fechar.');
      return;
    }
    setFechando(true);

    // 0. Caminho principal: `fechar_comanda` (090) grava tudo numa transação — comanda, atendimentos,
    //    itens, venda de produtos/pacotes, baixa de estoque e pagamentos; qualquer erro desfaz tudo.
    //    O banco confere a duplicidade (UPDATE ... WHERE comanda_id IS NULL), então a conferência
    //    abaixo só roda no caminho antigo. Chave (comanda_id) nova a cada tentativa; só depois de
    //    "sem resposta" e com o MESMO conteúdo reaproveita a da tentativa pendente (se a 1ª gravou, a
    //    função devolve a mesma comanda). Conteúdo alterado com pendente: bloqueia e manda conferir
    //    (Recarregar) — a mesma chave devolveria a gravação antiga como sucesso. Igual ao web.
    //    Taxa do cartão vem da configuração carregada (configIndisponivel = sem taxa, nunca inventada).
    const gruposFuncao = agruparValoresPorAgendamento(itens, pacoteLinks);
    const agIdsFuncao = [...new Set(itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!))];
    const cartao = cartaoDoFechamento(clienteSel);
    const payload = montarPayloadFechamento({
      comandaId: '', empresaId, clienteId: clienteSel.id, desconto: descontoN,
      itens, pacoteLinks, splits: splitsNumericos, config,
      trocoParaSaldo: guardarTroco,
    });
    const assinatura = assinaturaGravacao(payload);
    const chave = chaveDaTentativa(pendentes[cartao] ?? null, cartao, assinatura);
    if (!chave) {
      setFechando(false);
      Alert.alert('Atenção', AVISO_REPETIR_ALTERADO);
      return;
    }
    let resultadoFechamento: Awaited<ReturnType<typeof fecharComandaNoBanco>>;
    try {
      resultadoFechamento = await fecharComandaNoBanco(supabase, { ...payload, comanda_id: chave });
    } catch (e) {
      // "Sem resposta": pode ter gravado — guarda a tentativa. Erro definitivo: nada gravado com ela.
      if (e instanceof ErroGravacaoComanda && e.semResposta) {
        setPendentes(prev => ({ ...prev, [cartao]: { chave, assinatura, cartao } }));
      } else {
        resolverPendente(cartao);
      }
      avisarErroFuncao(e, 'fechar a comanda');
      // Ex.: "Saldo da cliente insuficiente" (o saldo mudou em outro lugar): relê o disponível.
      recarregarSaldoAposErro(e);
      return;
    }
    resolverPendente(cartao);
    if (resultadoFechamento.via === 'funcao') {
      concluirFechamento(chave, gruposFuncao, agIdsFuncao);
      return;
    }

    // Caminho antigo (sem a 090) não usa saldo: nada foi gravado; tira o split e pede outra forma.
    if (splitsNumericos.some(sp => sp.metodo === 'saldo' && sp.valor > 0)) {
      setSemFuncaoSaldo(true); setFechando(false);
      Alert.alert('Não é possível fechar', MSG_SALDO_SEM_FUNCAO);
      return;
    }

    // Caminho antigo (sem a 090): ele venderia um pacote NOVO no lugar do "a cobrar". Pendente só
    // existe com a 096 (que vem depois da 090), então isto não acontece — mas nunca grava em dobro.
    if (itens.some(i => i.pacote_cliente_id)) {
      Alert.alert('Não é possível fechar', MSG_A_COBRAR_SEM_090);
      setFechando(false);
      return;
    }

    // Sem a 090 (via === 'antigo'): caminho em passos, igual a antes.
    // Barra fechamento duplicado: se algum atendimento desta comanda já ganhou
    // comanda (outro aparelho, lista desatualizada), criar outra geraria
    // pagamento em dobro. Confere no banco, não na lista local.
    const agIdsNaComanda = itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!);
    if (agIdsNaComanda.length > 0) {
      const { data: jaFechados, error: errCheck } = await supabase.from('agendamentos')
        .select('id').in('id', agIdsNaComanda).not('comanda_id', 'is', null);
      if (errCheck) { falharFechamento('conferir comanda existente', errCheck); return; }
      if (jaFechados && jaFechados.length > 0) {
        Alert.alert('Atenção', AVISO_COMANDA_JA_FECHADA);
        setFechando(false);
        carregarDia();
        return;
      }
    }

    // 1. Comanda. Id gerado aqui e SEM RETURNING: a policy de SELECT de comandas só mostra à
    //    profissional as comandas ligadas a atendimentos dela, e a recém-criada ainda não está
    //    ligada — o RETURNING era recusado (42501) mesmo com comanda.fechar. profissional_id =
    //    quem fechou deixa a comanda visível para ela (inclusive só com extras, na edição).
    const comandaId = novoUuid();
    const { error: errComanda } = await supabase
      .from('comandas').insert({
        id: comandaId,
        profissional_id: meuUserId || null,
        empresa_id: empresaId,
        clientes_id: clienteSel.id === '__sem__' ? null : clienteSel.id,
        valor_total: subtotal, desconto: descontoN + descontoReservaAplicado,
        desconto_reserva: descontoReservaAplicado,
        status: 'fechada', fechada_at: new Date().toISOString(),
      });

    if (errComanda) { falharFechamento('criar comanda', errComanda); return; }
    // Ids dos atendimentos que ainda estão na comanda agora.
    const agIds = [...new Set(itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!))];
    const pacoteLinksFinal: Record<string, string | null> = { ...pacoteLinks };

    // Falha depois de a comanda já existir. Comanda só com extras não tem atendimento que a
    // "trave" (a checagem de duplicado acima só olha atendimentos): guarda o id e bloqueia
    // um novo fechamento nesta tela, senão venda/estoque/receita seriam lançados de novo.
    const clienteId = clienteSel.id;
    const falharAposCriar = (etapaFalha: string, erro: Parameters<typeof falharFechamento>[1]) => {
      if (agIds.length === 0) setComandasParciais(prev => ({ ...prev, [clienteId]: comandaId }));
      invalidarEstoque(); // parte do fechamento (insumos, produtos) pode já ter baixado o estoque
      falharFechamento(etapaFalha, erro);
    };

    // 2. Atendimentos: valor cobrado + concluído + comanda_id + vínculo de
    // pacote (se houver) no MESMO update do status — o trigger
    // fn_registrar_uso_pacote só dispara na transição pra 'concluido' e só
    // nesse momento lê NEW.pacote_cliente_id; gravar o vínculo num update
    // separado, depois do status já ter virado 'concluido', faria o trigger
    // rodar sem enxergar o vínculo (ele não dispara de novo). O mesmo vale pro
    // trg_gerar_comissao, que já nasce com o valor cobrado.
    //
    // A distinção é `undefined` (chave nunca mexida — não toca na coluna) vs
    // "presente" (string = vínculo novo/existente, ou `null` = desvínculo
    // explícito — os dois SOBRESCREVEM o que já está no banco). Checar
    // truthiness reintroduziria o bug: um `null` explícito também é falsy e um
    // `pacote_cliente_id` antigo gravado pela Agenda sobreviveria no banco —
    // cobrando o valor cheio na comanda E consumindo a sessão do pacote mesmo
    // assim via trigger. agruparValoresPorAgendamento já faz esse teste de presença.
    const gruposValor = agruparValoresPorAgendamento(itens, pacoteLinksFinal);
    if (agIds.length > 0) {
      const falha = await persistirValoresAgendamento({ status: 'concluido', comanda_id: comandaId }, pacoteLinksFinal);
      if (falha) { falharAposCriar(falha.etapa, falha.erro); return; }
    }

    // 3. Itens extras (serviços, produtos e pacotes avulsos)
    const extras = itens.filter(i => i.tipo !== 'agendamento');
    if (extras.length > 0) {
      const rItens = await supabase.from('comanda_itens').insert(
        extras.map(i => ({
          comanda_id: comandaId, empresa_id: empresaId, tipo: i.tipo,
          descricao: i.descricao, servico_id: i.servico_id ?? null,
          produto_id: i.produto_id ?? null, pacote_id: i.pacote_id ?? null, profissional_id: i.profissional_id ?? null,
          quantidade: i.quantidade, valor_unit: i.valor,
        })),
      );
      if (rItens.error) { falharAposCriar('itens da comanda', rItens.error); return; }
    }

    // 4. Produtos: baixa de estoque (só avisa) + venda com itens (conferida)
    const extrasProdutos = extras.filter(i => i.tipo === 'produto' && i.produto_id);
    if (extrasProdutos.length > 0) {
      const { error: errEst } = await supabase.from('estoque_movimentos').insert(
        extrasProdutos.map(i => ({
          produto_id: i.produto_id!, empresa_id: empresaId,
          tipo: 'saida', quantidade: i.quantidade,
          motivo: `Produto via comanda — ${i.descricao}`,
          // Liga a baixa ao atendimento: é o ramo de RLS que deixa a profissional baixar estoque.
          agendamento_id: agIds[0] ?? null,
        })),
      );
      if (errEst) Alert.alert('Estoque', mensagemErroBanco(errEst, 'baixar o estoque dos produtos'));
      const totalProdutos = extrasProdutos.reduce((s, i) => s + i.valor * i.quantidade, 0);
      // Id gerado aqui e INSERT sem .select(): o RETURNING exige o SELECT de vendas, que a
      // profissional sem vendas.acessar não tem — falharia depois da comanda e do estoque gravados.
      const vendaId = novoUuid();
      const { error: errVendaProd } = await supabase.from('vendas').insert({
        id: vendaId,
        empresa_id: empresaId,
        cliente_id: clienteSel.id === '__sem__' ? null : clienteSel.id,
        valor_total: totalProdutos, desconto: 0, observacao: 'Via comanda',
      });
      if (errVendaProd) { falharAposCriar('venda dos produtos', errVendaProd); return; }
      const rVendaItens = await supabase.from('venda_itens').insert(
        extrasProdutos.map(i => ({
          empresa_id: empresaId, venda_id: vendaId,
          produto_id: i.produto_id!, quantidade: i.quantidade,
          preco_unitario: i.valor,
        })),
      );
      if (rVendaItens.error) { falharAposCriar('itens da venda dos produtos', rVendaItens.error); return; }
    }

    // 5. Vender pacotes adicionados na comanda (gera pacote_clientes para o cliente)
    const extrasPacotes = extras.filter(i => i.tipo === 'pacote' && i.pacote_id);
    if (extrasPacotes.length > 0 && clienteSel.id !== '__sem__') {
      // Dia de Brasília e validade pela regra única (shared/pacotes: sem validade = null).
      const dataInicio = hojeBRT();
      const novasVendas = extrasPacotes.flatMap(i => {
        const pacoteInfo = pacotesCat.find(p => p.id === i.pacote_id);
        if (!pacoteInfo) return [];
        const validade = dataValidade(pacoteInfo.validade_dias, dataInicio);
        return Array.from({ length: Math.max(1, Math.round(i.quantidade)) }, () => ({
          empresa_id:    empresaId,
          pacote_id:     i.pacote_id!,
          cliente_id:    clienteSel.id,
          data_inicio:   dataInicio,
          data_validade: validade,
          valor_pago:    i.valor,
          status:        'ativo',
        }));
      });
      if (novasVendas.length > 0) {
        const { error: errPac } = await supabase.from('pacote_clientes').insert(novasVendas);
        if (errPac) { falharAposCriar('venda de pacote', errPac); return; }
        // Registra a venda do pacote como faturamento (uma vez, no ato).
        // As sessões consumidas depois NÃO contam como receita.
        const totalPacotes = novasVendas.reduce((s, v) => s + Number(v.valor_pago ?? 0), 0);
        if (totalPacotes > 0) {
          const { error: errVenda } = await supabase.from('vendas').insert({
            empresa_id:  empresaId,
            cliente_id:  clienteSel.id,
            valor_total: totalPacotes,
            desconto:    0,
            observacao:  `Pacote(s) via comanda`,
          });
          if (errVenda) { falharAposCriar('venda de pacote', errVenda); return; }
        }
      }
    }

    // 6. Pagamentos pela regra única (montarPagamentos): cartão com
    // bandeira/parcelas/taxa/líquido; se nenhum split foi lançado e o total
    // fechou em R$ 0 (sessão de pacote cobrindo tudo, ou desconto de 100%),
    // grava um "Cortesia" de R$ 0 — fica claro no relatório de formas de
    // pagamento que esse fechamento não gerou cobrança nova, sem somar na receita.
    const linhasPag = montarPagamentos(splitsNumericos, { empresaId, comandaId, config, total: resumo.total });
    if (linhasPag.length > 0) {
      const rPag = await supabase.from('pagamentos').insert(linhasPag);
      if (rPag.error) {
        falharAposCriar('pagamentos', `${mensagemErroBanco(rPag.error, 'lançar o pagamento')} A comanda foi fechada sem o pagamento — abra a comanda no computador para lançar o pagamento.`);
        return;
      }
    }

    concluirFechamento(comandaId, gruposValor, agIds);
  }

  if (!fontsLoaded) return null;

  // ── Tela de sucesso ──
  if (etapa === 'sucesso' && sucessoData) {
    return (
      <View style={{ flex: 1, backgroundColor: C.surface, paddingTop: insets.top }}>
        <BarraDeStatus />
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 24 }}>
          <View style={{ marginBottom: 16 }}>
            <SuccessCheck size={84} />
          </View>
          <MotiView from={{ translateY: 8, opacity: 0 }} animate={{ translateY: 0, opacity: 1 }}
            transition={entrada(200)}
            style={{ alignItems: 'center' }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 20, color: C.text, textAlign: 'center' }}>
              Comanda fechada
            </Text>
            <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: C.text, textAlign: 'center', marginTop: 4 }}>
              {formatarMoeda(sucessoData.valor)}
            </SecretText>
          </MotiView>

          {/* Cards conectados: Cliente → Pagamento */}
          <MotiView
            from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }}
            transition={entrada(320)}
            style={{ width: '100%', maxWidth: 320, marginTop: 20 }}>
            <View style={{
              backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderBottomWidth: 0,
              borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 12,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                <User size={11} color={C.text3} strokeWidth={2.5} />
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>
                  Cliente
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <LinearGradient
                  colors={[`hsl(${avatarHue(sucessoData.nome)},60%,50%)`, `hsl(${avatarHue(sucessoData.nome)},50%,35%)`]}
                  style={{ width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#fff', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11 }}>{iniciais(sucessoData.nome)}</Text>
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
                    {sucessoData.nome}
                  </Text>
                  {sucessoData.telefone && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>{sucessoData.telefone}</Text>
                  )}
                </View>
              </View>
            </View>
            <View style={{
              backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderTopWidth: 0,
              borderBottomLeftRadius: 16, borderBottomRightRadius: 16, padding: 12,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                <ChevronRight size={11} color={C.text3} strokeWidth={2.5} />
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>
                  Pagamento
                </Text>
              </View>
              <View style={{ gap: 6 }}>
                {sucessoData.splits.map((s, i) => {
                  const m = infoMetodo(s.metodo);
                  return (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: m.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, gap: 8 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: m.cor, flex: 1 }}>
                        {m.label}
                        {s.bandeira ? ` ${nomeBandeira(config, s.bandeira)}` : ''}
                        {s.metodo === 'credito' && (s.parcelas ?? 1) > 1 ? ` ${s.parcelas}x` : ''}
                      </Text>
                      <SecretText style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: m.cor }}>
                        {formatarMoeda(parseValorBR(s.valor))}
                      </SecretText>
                    </View>
                  );
                })}
              </View>
            </View>
          </MotiView>

          <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={entrada(450)}>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, textAlign: 'center', marginTop: 10 }}>
              {sucessoData.itensCount} {sucessoData.itensCount === 1 ? 'item' : 'itens'}
              {sucessoData.descontoReserva > 0 && ` · Taxa de reserva paga ${formatarMoeda(sucessoData.descontoReserva)}`}
              {sucessoData.desconto > 0 && ` · Desconto ${formatarMoeda(sucessoData.desconto)}`}
            </Text>
            {proximoCliente && (
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44, marginTop: 10 }}>
                <Switch accessibilityLabel="Avançar automaticamente em cinco segundos" value={avancar} onValueChange={definirAvanco} />
                <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2, flexShrink: 1 }}>Avançar automaticamente em 5 s</Text>
              </View>
            )}
          </MotiView>

          {sucessoData.clienteId && sucessoData.servicoIds.length > 0 && (
            <View style={{ width: '100%', marginTop: 20 }}>
              <ObservacaoAoFechar cliente={{ id: sucessoData.clienteId, nome: sucessoData.nome }} servicoIds={sucessoData.servicoIds}
                aoEditar={() => definirAvanco(false)} />
            </View>
          )}

          {sucessoData.telefone && (
            <TouchableOpacity
              onPress={() => {
                const texto = gerarTextoRecibo({
                  nome: sucessoData.nome, valor: sucessoData.valor, dataIso: sucessoData.dataIso,
                  itens: sucessoData.itens,
                  splits: sucessoData.splits.map(sp => {
                    const v = parseValorBR(sp.valor);
                    const cartao = sp.metodo === 'credito' || sp.metodo === 'debito';
                    const acrescimo = cartao && sp.repassarTaxa ? acrescimoRepasse(v, taxaDoSplit(sp, config)) : 0;
                    return { metodo: sp.metodo, valor: v, bandeira: sp.bandeira, parcelas: sp.parcelas, acrescimo };
                  }),
                  desconto: sucessoData.desconto, descontoReserva: sucessoData.descontoReserva,
                  nomeBandeira: chave => nomeBandeira(config, chave),
                });
                Linking.openURL(linkWhatsAppRecibo(sucessoData.telefone!, texto))
                  .catch(() => Alert.alert('WhatsApp', 'Não foi possível abrir o WhatsApp.'));
              }}
              activeOpacity={0.8}
              style={{ marginTop: 24, backgroundColor: C.green, borderRadius: 12, paddingHorizontal: 28, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Send size={16} color="#fff" />
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>Enviar recibo por WhatsApp</Text>
            </TouchableOpacity>
          )}

          {proximoCliente && podeFechar && !temAtendimentoDeOutra(proximoCliente) && (
            <TouchableOpacity
              onPress={() => { abrirComanda(proximoCliente); setSucessoData(null); setProximoCliente(null); }}
              activeOpacity={0.8}
              style={{ marginTop: 24, backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 28, paddingVertical: 13 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: '#fff' }}>
                Ir agora para {proximoCliente.nome}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => { setEtapa('lista'); setClienteSel(null); setSucessoData(null); setProximoCliente(null); }}
            accessibilityRole="button" style={{ marginTop: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.primaryTexto }}>Voltar à lista</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  // ── Lista de clientes ──
  if (etapa === 'lista') {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <BarraDeStatus />
        {/* Header na faixa roxa (redesign Fichário, 2026-12) */}
        <FaixaTopo marginBottom={0}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Voltar" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <ChevronLeft size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: '#B9A9D6' }}>Atendimento · Comandas</Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 20, color: '#fff', textTransform: 'capitalize' }}>
              {chaveDiaExibido(dataComanda) === hojeBRT() ? 'Hoje' : format(dataComanda, "EEEE, d 'de' MMM", { locale: ptBR })}
            </Text>
          </View>
        </View>
        </FaixaTopo>

        {/* Escolha do dia: semana / mês, "Hoje" e aviso de comandas abertas */}
        <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, borderBottomWidth: 1, borderColor: C.border, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity onPress={() => (view === 'mes' ? navMes(-1) : navDia(-1))}
              style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
              <ChevronLeft size={16} color={C.text3} />
            </TouchableOpacity>
            <Text style={{ flex: 1, textAlign: 'center', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.text2, textTransform: 'capitalize' }}>
              {view === 'mes'
                ? format(dataComanda, 'MMMM yyyy', { locale: ptBR })
                : format(dataComanda, "EEE, d 'de' MMM", { locale: ptBR })}
            </Text>
            <TouchableOpacity onPress={() => (view === 'mes' ? navMes(1) : navDia(1))}
              style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
              <ChevronRight size={16} color={C.text3} />
            </TouchableOpacity>
            {chaveDiaExibido(dataComanda) !== hojeBRT() && (
              <TouchableOpacity onPress={() => selecionarDia(dataDoDia(hojeBRT()))}
                style={{ borderRadius: 10, backgroundColor: C.primarySoft, paddingHorizontal: 10, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto }}>Hoje</Text>
              </TouchableOpacity>
            )}
            <View style={{ flexDirection: 'row', backgroundColor: C.surface, borderRadius: 10, padding: 2 }}>
              {(['semana', 'mes'] as const).map(v => (
                <TouchableOpacity key={v} onPress={() => setView(v)}
                  style={{ borderRadius: 8, paddingHorizontal: 9, height: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? C.primary : 'transparent' }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11, color: view === v ? '#fff' : C.text3 }}>
                    {v === 'semana' ? 'Semana' : 'Mês'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {view === 'semana' && (
            <View style={{ flexDirection: 'row', gap: 2 }}>
              {semana.map(d => {
                const sel = isSameDay(d, dataComanda);
                return (
                  <TouchableOpacity key={d.toISOString()} onPress={() => selecionarDia(d)}
                    style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 12, backgroundColor: sel ? C.primary : 'transparent' }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 10, marginBottom: 2, color: sel ? 'rgba(255,255,255,0.75)' : C.text3 }}>
                      {DIAS[d.getDay()]}
                    </Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: sel ? '#fff' : chaveDiaExibido(d) === hojeBRT() ? C.rose : C.text2 }}>
                      {format(d, 'd')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {verTodas && membros.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {[{ id: '', nome: 'Todas' }, ...membros].map(m => {
                const ativo = profFiltro === m.id;
                return (
                  <TouchableOpacity key={m.id || 'todas'} onPress={() => escolherProfFiltro(m.id)}
                    accessibilityState={{ selected: ativo }}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: ativo ? C.primary : C.border, backgroundColor: ativo ? C.primarySoft : C.surface }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: ativo ? C.primaryTexto : C.text3 }}>
                      {m.id ? m.nome : 'Profissional: Todas'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Total do dia: segue a profissional do filtro, com o total do salão ao lado. */}
          {!loading && (
            <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flexShrink: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12.5, color: C.text3 }}>
                  Total do dia{totalDiaProf !== null && nomeProfFiltro ? ` · ${nomeProfFiltro}` : ''}
                </Text>
                <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 18, letterSpacing: -0.3, color: (totalDiaProf ?? totalDia) > 0 ? C.greenTexto : C.text4 }}>
                  {formatarMoeda(totalDiaProf ?? totalDia)}
                </SecretText>
              </View>
              {totalDiaProf !== null && (
                <>
                  <View style={{ height: 6, borderRadius: 3, marginTop: 8, overflow: 'hidden', backgroundColor: C.bg }}>
                    <View style={{ height: '100%', width: `${pctDiaProf}%`, borderRadius: 3, backgroundColor: C.green }} />
                  </View>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3, marginTop: 6 }}>
                    <SecretText style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.text3 }}>{`${pctDiaProf}% do dia`}</SecretText>
                    {' · Total do salão '}
                    <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11.5, color: C.text }}>{formatarMoeda(totalDia)}</SecretText>
                  </Text>
                </>
              )}
            </View>
          )}

          {view !== 'mes' && (
            <BarraBusca valor={buscaCliente} onChange={setBuscaCliente} placeholder="Buscar cliente ou serviço" />
          )}

          {backlogVisivel.length > 0 && (
            <TouchableOpacity onPress={() => selecionarDia(backlogVisivel[0].data)} activeOpacity={0.7}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.roseSoft, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(212,96,138,0.25)', paddingHorizontal: 12, paddingVertical: 8 }}>
              <AlertCircle size={14} color={C.rose} strokeWidth={2.5} />
              <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 11.5, color: C.rose }}>
                {backlogVisivel.length === 1 ? '1 comanda não fechada' : `${backlogVisivel.length} comandas não fechadas`}
                {' · mais antiga '}{format(backlogVisivel[0].data, 'dd/MM')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {view === 'mes' ? (
          <ScrollView contentContainerStyle={{ padding: 12 }}>
            <View style={{ flexDirection: 'row', marginBottom: 4 }}>
              {DIAS.map(d => (
                <Text key={d} style={{ flex: 1, textAlign: 'center', fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 10, color: C.text4, paddingVertical: 4 }}>{d}</Text>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {eachDayOfInterval({
                start: startOfWeek(startOfMonth(dataComanda), { weekStartsOn: 0 }),
                end: addDays(startOfWeek(startOfMonth(dataComanda), { weekStartsOn: 0 }), 41),
              }).map(d => {
                const key = format(d, 'yyyy-MM-dd');
                const count = agsMes.get(key) ?? 0;
                const sel = isSameDay(d, dataComanda);
                const dMes = isSameMonth(d, dataComanda);
                return (
                  <View key={key} style={{ width: `${100 / 7}%`, padding: 1 }}>
                    <TouchableOpacity onPress={() => selecionarDia(d)}
                      style={{ aspectRatio: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: sel ? C.primary : chaveDiaExibido(d) === hojeBRT() ? C.primarySoft : 'transparent' }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13,
                        color: sel ? '#fff' : chaveDiaExibido(d) === hojeBRT() ? C.primaryTexto : dMes ? C.text2 : C.text4 }}>
                        {format(d, 'd')}
                      </Text>
                      {count > 0 && (
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 9, color: sel ? 'rgba(255,255,255,0.8)' : C.rose }}>
                          {count}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        ) : loading ? (
          <View style={{ flex: 1, paddingTop: 12 }}>
            <SkCartoes n={6} altura={64} />
          </View>
        ) : erroDia ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 }}>
            <AlertCircle size={28} color={C.rose} />
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2, textAlign: 'center' }}>{erroDia}</Text>
            <TouchableOpacity onPress={() => { setLoading(true); carregarDia(); }}
              style={{ borderRadius: 10, backgroundColor: C.primarySoft, paddingHorizontal: 14, height: 34, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto }}>Tentar de novo</Text>
            </TouchableOpacity>
          </View>
        ) : clientesVisiveis.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
            <Receipt size={28} color={C.text4} />
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text3, marginTop: 8 }}>
              {buscaCliente.trim() ? `Nenhuma cliente encontrada para “${buscaCliente.trim()}”`
                : chaveDiaExibido(dataComanda) === hojeBRT() ? 'Nenhum atendimento hoje' : 'Nenhum atendimento neste dia'}
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 12, gap: 8 }}>
            {erroSoExtras && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.redSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
                <AlertCircle size={14} color={C.redTexto} />
                <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.redTexto }}>{erroSoExtras}</Text>
              </View>
            )}
            {[...clientesVisiveis.filter(c => c.comandaId === null), ...clientesVisiveis.filter(c => c.comandaId !== null)].map((cliente, idx, lista) => {
              // Um cartão por comanda fechada (cartoesComandaDoDia). Concluído sem
              // comanda_id (status mudado direto, sem nunca fechar) continua no
              // cartão aberto — senão não existiria outro jeito de cobrá-lo.
              const jaFeita = cliente.comandaId !== null;
              const deOutra = temAtendimentoDeOutra(cliente);
              // Comanda fechada só reabre para quem pode editá-la (igual ao web).
              const travado = deOutra || (jaFeita && !podeEditarFechada);
              // Comanda só com extras não tem atendimento nenhum.
              const ag1 = cliente.agendamentos[0];
              // Abertas primeiro, como cartões em destaque; fechadas depois, em cinza (igual ao web).
              const nAbertas = lista.filter(c => c.comandaId === null).length;
              const rotuloGrupo = idx === 0 && !jaFeita
                ? `A fechar · ${nAbertas}`
                : jaFeita && (idx === 0 || lista[idx - 1].comandaId === null)
                ? `Fechadas · ${lista.length - nAbertas}`
                : null;
              return (
                <Fragment key={cliente.chave}>
                {rotuloGrupo && (
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.text3, marginTop: idx > 0 ? 10 : 0, marginLeft: 2 }}>
                    {rotuloGrupo}
                  </Text>
                )}
                <MotiView
                  from={{ opacity: 0, translateY: 8 }}
                  animate={{ opacity: 1, translateY: 0 }}
                  transition={entrada(idx * 60)}>
                  <TouchableOpacity
                    onPress={() => { if (travado) return; if (jaFeita) abrirComandaFechada(cliente); else abrirComanda(cliente); }}
                    disabled={travado}
                    activeOpacity={0.7}
                    style={jaFeita ? {
                      backgroundColor: 'transparent', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8,
                      opacity: travado ? 0.6 : 1,
                    } : {
                      backgroundColor: C.surface, borderRadius: 12, padding: 12,
                      borderWidth: 1, borderColor: C.border,
                      shadowColor: '#14101A', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1,
                      opacity: travado ? 0.5 : 1,
                    }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View
                        style={{ width: jaFeita ? 28 : 36, height: jaFeita ? 28 : 36, borderRadius: 18, backgroundColor: jaFeita ? C.bg : C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: jaFeita ? C.text4 : C.primaryTexto, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: jaFeita ? 11 : 12 }}>{iniciais(cliente.nome)}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: jaFeita ? 'PlusJakartaSans_500Medium' : 'PlusJakartaSans_600SemiBold', fontSize: jaFeita ? 13 : 14.5, color: jaFeita ? C.text3 : C.text }}>
                          {cliente.nome}
                        </Text>
                        <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: jaFeita ? C.text4 : C.text2 }}>
                          {!ag1 ? 'Só produtos/serviços extras' : `${fmtHora(ag1.data_hora_inicio)} · ${
                            (ag1.agendamento_servicos ?? []).length > 0
                              ? [...(ag1.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem).map(s => s.servico?.nome).filter(Boolean).join(' + ')
                              : ag1.servico?.nome ?? '—'
                          }`}
                        </Text>
                        {deOutra && (
                          <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text4 }}>
                            Atendimento de outra profissional
                          </Text>
                        )}
                      </View>
                      {jaFeita ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <Check size={13} color={C.text4} strokeWidth={2.5} />
                          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text4 }}>
                            Fechada
                          </Text>
                        </View>
                      ) : (
                        <ChevronRight size={17} color={C.primaryTexto} />
                      )}
                    </View>
                    {cliente.agendamentos.length > 1 && (
                      <View style={{ flexDirection: 'row', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
                        {cliente.agendamentos.map(ag => {
                          const sc = statusCor(C)[ag.status] ?? { bg: C.bg, text: C.text3 };
                          return (
                            <View key={ag.id} style={{ backgroundColor: sc.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 10, color: sc.text }}>{fmtHora(ag.data_hora_inicio)}</Text>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </TouchableOpacity>
                </MotiView>
                </Fragment>
              );
            })}
          </ScrollView>
        )}
      </View>
    );
  }

  // ── Comanda aberta ──
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flex: 1, backgroundColor: C.surface, paddingTop: insets.top }}>
        <BarraDeStatus />

        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border }}>
          <TouchableOpacity onPress={voltarParaLista}
            style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <ChevronLeft size={20} color={C.text3} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 15, color: C.text }}>
              {clienteSel?.nome}
            </Text>
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
              {clienteSel ? resumoCabecalhoComanda(clienteSel.agendamentos) : ''}{emEdicao ? ' · editando' : ''}
            </Text>
            {emEdicao && fechadaEm.at && (
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3 }}>
                Fechada em {rotuloDataHoraBRT(fechadaEm.at)}
                {fechadaEm.original && fechadaEm.original !== fechadaEm.at ? ` · originalmente ${rotuloDataHoraBRT(fechadaEm.original)}` : ''}
              </Text>
            )}
          </View>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140, gap: 20 }}>
          {clienteSel && clienteSel.id !== '__sem__' && !comandaExistenteId && clienteSel.agendamentos.length > 0 && (
            <LembreteDaComanda cliente={clienteSel} servicoIds={clienteSel.agendamentos.flatMap(servicosDoHorario)}
              recado={clienteSel.agendamentos.map(a => a.observacao?.trim()).filter(Boolean).join('. ')} />
          )}

          {/* ── 110: dia e hora dos atendimentos e histórico (comanda fechada) ── */}
          {emEdicao && Object.keys(datasTexto).length > 0 && (
            <View>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5, color: C.text, marginBottom: 10 }}>
                {ROTULO_DIA_HORA}
              </Text>
              <View style={{ borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
                {Object.entries(datasTexto).map(([agId, t], idx) => {
                  const ag = clienteSel?.agendamentos.find(a => a.id === agId);
                  const mudou = !!datasAlteradas[agId];
                  const campo = { borderWidth: 1, borderColor: C.border, borderRadius: 8, backgroundColor: C.bg,
                    paddingHorizontal: 8, paddingVertical: 6, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text,
                    opacity: podeEditarFechada && !fechando ? 1 : 0.6 } as const;
                  return (
                    <View key={agId} style={{ padding: 12, gap: 8, borderTopWidth: idx === 0 ? 0 : 1, borderColor: C.border }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13.5, color: C.text }}>
                        {ag?.servico?.nome ?? 'Atendimento'}
                        {mudou ? <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11.5, color: C.amberTexto }}>  alterado</Text> : null}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput value={t.data} placeholder="DD/MM/AAAA" placeholderTextColor={C.text4}
                          keyboardType="number-pad" maxLength={10} editable={podeEditarFechada && !fechando}
                          accessibilityLabel="Dia do atendimento"
                          onChangeText={v => setDatasTexto(p => ({ ...p, [agId]: { ...p[agId], data: mascararDataBR(v) } }))}
                          style={[campo, { flex: 1 }]} />
                        <TextInput value={t.hora} placeholder="HH:MM" placeholderTextColor={C.text4}
                          keyboardType="number-pad" maxLength={5} editable={podeEditarFechada && !fechando}
                          accessibilityLabel="Hora do atendimento"
                          onChangeText={v => setDatasTexto(p => ({ ...p, [agId]: { ...p[agId], hora: mascararHora(v) } }))}
                          style={[campo, { width: 84 }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
              <HistoricoAlteracoes alteracoes={alteracoes} />
            </View>
          )}

          {/* ── Itens ── */}
          <View>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5, color: C.text, marginBottom: 10 }}>
              Itens
            </Text>
            {carregandoComanda && (
              <View style={{ gap: 8, marginBottom: 8 }}>
                {[1, 2, 3].map(i => <Sk key={i} h={58} r={10} />)}
              </View>
            )}
            {itens.map((item, idxItem) => {
              // Travas iguais às do web. Edição de comanda fechada: produto/pacote já baixaram
              // estoque ou foram vendidos no fechamento — valor, quantidade e remoção só leitura;
              // quantidade travada em todos; atendimento não sai da comanda.
              const itemSoLeitura = emEdicao && (item.tipo === 'produto' || item.tipo === 'pacote');
              // Atendimento coberto por sessão de pacote: valor travado em R$ 0 (novo e edição).
              const cobertoPorPacote = item.tipo === 'agendamento' && !!item.agendamento_id && !!pacoteLinks[item.agendamento_id];
              // Pacote "a cobrar": valor combinado na venda (a função recusa outro valor; desconto
              // só pelo desconto da comanda) e quantidade 1. Pode sair da comanda (fica pendente).
              const aCobrar = item.tipo === 'pacote' && !!item.pacote_cliente_id;
              const valorSoLeitura = itemSoLeitura || cobertoPorPacote || aCobrar;
              const qtdSoLeitura = emEdicao || aCobrar;
              const travadoComissao = emEdicao && !!item.comissao_paga;
              const podeRemover = (!emEdicao || item.tipo === 'servico') && !travadoComissao;
              const mostrarLixeira = podeRemover && (item.tipo !== 'agendamento' || (podeTirarAtendimento && !!item.agendamento_id));
              return (
              <Animated.View key={item.uid}
                // Linha que entra (item recém-adicionado) e sai; as de baixo deslizam para o lugar.
                entering={UIDS_NOVOS.has(item.uid) ? ENTRADA_LINHA : undefined}
                exiting={SAIDA_LINHA} layout={LAYOUT_LINHA}
                style={{
                backgroundColor: C.surface,
                borderRadius: 12, padding: 14, marginBottom: 8,
                borderWidth: 1, borderColor: C.border,
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
                      {item.descricao}
                    </Text>
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text3, marginTop: 2 }}>
                      {item.tipo === 'agendamento' ? 'Serviço agendado' : item.tipo === 'servico' ? 'Serviço extra' : item.tipo === 'produto' ? 'Produto' : 'Pacote'}
                      {item.profissional ? ` · ${item.profissional}` : ''}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>
                    {formatarMoeda(item.valor * item.quantidade)}
                  </Text>
                  {mostrarLixeira && (
                    <TouchableOpacity
                      onPress={() => item.tipo === 'agendamento' ? tirarAtendimento(item.agendamento_id!) : removerItem(item.uid)}
                      accessibilityLabel={item.tipo === 'agendamento' ? 'Remover da comanda (não cancela o agendamento)' : aCobrar ? TITULO_TIRAR_A_COBRAR : 'Remover'}
                      style={{ width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
                      <Trash2 size={14} color={C.redTexto} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Valor e quantidade editáveis; valor travado quando o atendimento é coberto por pacote */}
                <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>R$</Text>
                    <TextInput
                      key={`${item.uid}-${item.valor}`}
                      defaultValue={item.valor.toFixed(2).replace('.', ',')}
                      keyboardType="decimal-pad"
                      editable={!valorSoLeitura}
                      onEndEditing={e => { if (!valorSoLeitura) atualizarValor(item.uid, e.nativeEvent.text); }}
                      style={{ opacity: valorSoLeitura ? 0.6 : 1, minWidth: 80, borderWidth: 1, borderColor: C.border, borderRadius: 8, backgroundColor: C.surface, paddingHorizontal: 8, paddingVertical: 4, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}
                    />
                  </View>
                  {item.tipo !== 'agendamento' && qtdSoLeitura && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text3 }}>Qtd {item.quantidade}</Text>
                  )}
                  {item.tipo !== 'agendamento' && !qtdSoLeitura && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity onPress={() => atualizarQtd(item.uid, -1)}
                        style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>−</Text>
                      </TouchableOpacity>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text, minWidth: 16, textAlign: 'center' }}>{item.quantidade}</Text>
                      <TouchableOpacity onPress={() => atualizarQtd(item.uid, 1)}
                        style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>+</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {item.quantidade > 1 && (
                    <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3 }}>
                      {item.quantidade}x = {formatarMoeda(item.valor * item.quantidade)}
                    </Text>
                  )}
                </View>
                {aCobrar && !emEdicao && (
                  <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 11, color: C.text3, marginTop: 6 }}>
                    {TEXTO_ITEM_A_COBRAR}
                  </Text>
                )}


                {/* Profissional do serviço extra (gera a comissão) */}
                {item.tipo === 'servico' && (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 6 }}>
                      {[{ id: '', nome: 'Sem profissional' }, ...membros].map(m => {
                        const ativo = (item.profissional_id ?? '') === m.id;
                        return (
                          <TouchableOpacity key={m.id || 'nenhum'}
                            onPress={() => { if (!travadoComissao) atualizarProfissional(item.uid, m.id); }}
                            disabled={travadoComissao}
                            accessibilityState={{ selected: ativo, disabled: travadoComissao }}
                            style={{ opacity: travadoComissao && !ativo ? 0.4 : 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: ativo ? C.primary : C.border, backgroundColor: ativo ? C.primarySoft : C.surface }}>
                            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: ativo ? C.primaryTexto : C.text3 }}>{m.nome}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                    {travadoComissao && (
                      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3, marginTop: 6 }}>
                        Comissão já paga — profissional e remoção travadas
                      </Text>
                    )}
                  </>
                )}

                {/* Vínculo com sessão de pacote — atendimento multi-serviço vira
                    várias linhas; o seletor aparece só na primeira linha de cada
                    atendimento (o vínculo é por atendimento, não por linha). */}
                {item.tipo === 'agendamento' && item.agendamento_id
                  && itens.findIndex(x => x.agendamento_id === item.agendamento_id) === idxItem && (() => {
                  const agendamentoId = item.agendamento_id!;
                  const idVinculado = pacoteLinks[agendamentoId];
                  // Na edição o pacote vinculado pode ter saído dos ativos (esgotou com esta sessão):
                  // o selo continua, com nome genérico, para dar para desvincular (105, igual ao web).
                  const pacoteVinculado = pacotesClienteAtivos.find(p => p.id === idVinculado)
                    ?? (emEdicao && idVinculado ? { id: idVinculado, nome: '' } : undefined);
                  if (pacoteVinculado) {
                    // Pacote que não cobre o atendimento inteiro (A7): selo em âmbar com o aviso,
                    // valor normal e fechamento bloqueado até "Desvincular" — igual ao web.
                    const parcial = atendimentosPacoteParcial.includes(agendamentoId);
                    return (
                      <TouchableOpacity onPress={() => desvincularPacote(agendamentoId)}
                        style={{ marginTop: 8, backgroundColor: parcial ? C.amberSoft : C.greenSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: parcial ? C.amberTexto : C.greenTexto, flex: 1 }}>
                            {pacoteVinculado.nome ? `${ROTULO_SESSAO_PACOTE} — ${pacoteVinculado.nome}` : ROTULO_SESSAO_PACOTE}
                          </Text>
                          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text4 }}>Desvincular</Text>
                        </View>
                        {parcial && (
                          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.amberTexto, marginTop: 4 }}>
                            {AVISO_PACOTE_PARCIAL}
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  }
                  // Na edição (105) vincular também vale: editar_comanda_v2 grava o vínculo junto com o
                  // R$ 0,00 (sem a 105 a gravação recusa, nunca zera sem vínculo), igual ao web.
                  // Pacote só vale se cobrir TODOS os serviços do atendimento (A7). Linha do atendimento
                  // sem servico_id = não dá para saber se cobre: não oferece pacote.
                  const servicoIds = servicoIdsDoAtendimento(itens.filter(i => i.agendamento_id === agendamentoId));
                  if (!servicoIds) return null;
                  const { elegiveis, temParcial } = pacotesDoAtendimento(pacotesClienteAtivos, servicoIds);
                  if (elegiveis.length === 0) {
                    return temParcial ? (
                      <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3, marginTop: 8 }}>
                        {AVISO_PACOTE_PARCIAL}
                      </Text>
                    ) : null;
                  }
                  return (
                    <View style={{ marginTop: 8, gap: 4 }}>
                      {elegiveis.map((p: any) => (
                        <TouchableOpacity key={p.id}
                          onPress={() => vincularPacote(agendamentoId, p.id)}
                          style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
                          <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.text }}>
                            Vincular: {p.nome}
                          </Text>
                          <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 11, color: C.text3 }}>
                            {p.saldoTexto}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  );
                })()}
              </Animated.View>
              );
            })}

            {/* Adicionar extras */}
            <TouchableOpacity onPress={() => setShowExtras(!showExtras)}
              // Enquanto a comanda fechada carrega, um extra incluído seria sobrescrito pela leitura.
              disabled={carregandoComanda}
              activeOpacity={0.7}
              style={{ opacity: carregandoComanda ? 0.5 : 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border, borderStyle: 'dashed' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>+ Adicionar extra</Text>
            </TouchableOpacity>

            {showExtras && (
              <View style={{ marginTop: 8, backgroundColor: C.bg, borderRadius: 14, padding: 12, gap: 4 }}>
                {servicos.length > 0 && (
                  <>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text3, marginBottom: 4 }}>Serviços</Text>
                    {servicos.map(s => (
                      <TouchableOpacity key={s.id} onPress={() => adicionarServico(s)}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, backgroundColor: C.surface, marginBottom: 4 }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}>{s.nome}</Text>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>{formatarMoeda(s.preco)}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}
                {/* Produto e pacote não entram na edição: editarComanda não baixa estoque nem vende pacote (igual ao web) */}
                {!emEdicao && produtos.length > 0 && (
                  <>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text3, marginTop: 8, marginBottom: 4 }}>Produtos</Text>
                    {produtos.map(p => (
                      <TouchableOpacity key={p.id} onPress={() => adicionarProduto(p)}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, backgroundColor: C.surface, marginBottom: 4 }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}>{p.nome}</Text>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>{formatarMoeda(p.preco_venda)}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}
                {!emEdicao && podeVenderPacote && pacotesCat.length > 0 && clienteSel && clienteSel.id !== '__sem__' && (
                  <>
                    <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12.5, color: C.text3, marginTop: 8, marginBottom: 4 }}>Pacotes</Text>
                    {pacotesCat.map(p => (
                      <TouchableOpacity key={p.id} onPress={() => adicionarPacote(p)}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, backgroundColor: C.surface, marginBottom: 4 }}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text }}>{p.nome}</Text>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text3 }}>{formatarMoeda(p.preco)}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}
              </View>
            )}
          </View>

          {/* ── Desconto ── */}
          {podeDesconto && (
          <View>
            <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5, color: C.text, marginBottom: 10 }}>Desconto</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: erroDesconto ? C.red : C.border }}>
              <Tag size={16} color={C.text3} />
              <Text style={{ flex: 1, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text2, marginLeft: 10 }}>Desconto</Text>
              {/* Seletor % / R$ — trocar o modo limpa o valor para não reinterpretar o número */}
              <View style={{ flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: C.border, overflow: 'hidden', marginRight: 8 }}>
                {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => {
                  const ativo = descontoModo === modo;
                  return (
                    <TouchableOpacity key={modo}
                      onPress={() => { if (!ativo) { setDescontoModo(modo); setDescontoEntrada(''); } }}
                      accessibilityRole="button" accessibilityState={{ selected: ativo }}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, backgroundColor: ativo ? C.primary : C.surface }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: ativo ? '#fff' : C.text3 }}>{rotulo}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                value={descontoEntrada} onChangeText={setDescontoEntrada}
                keyboardType="decimal-pad" placeholder={descontoModo === 'percentual' ? '0' : '0,00'}
                placeholderTextColor={C.text4}
                style={{ width: 64, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text, textAlign: 'right' }}
              />
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.text3, marginLeft: 4 }}>
                {descontoModo === 'percentual' ? '%' : 'R$'}
              </Text>
            </View>
            {erroDesconto && (
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.redTexto, marginTop: 6 }}>{erroDesconto}</Text>
            )}
          </View>
          )}

          {/* ── Resumo ── */}
          <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.border }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text2 }}>Subtotal</Text>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>{formatarMoeda(subtotal)}</Text>
            </View>
            {descontoReservaAplicado > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.border }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text2 }}>Taxa de reserva paga</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>− {formatarMoeda(descontoReservaAplicado)}</Text>
              </View>
            )}
            {descontoN > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.border }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14, color: C.text2 }}>
                  Desconto{descontoModo === 'percentual' ? ` ${String(descontoEntradaN).replace('.', ',')}%` : ''}
                </Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: C.text }}>− {formatarMoeda(descontoN)}</Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: C.text }}>Total</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: C.text }}>{formatarMoeda(total)}</Text>
            </View>
          </View>

          {/* ── Pagamento ── (bloco compartilhado com Vendas do app) */}
          <PagamentosEditor
            splits={splits} setSplits={setSplits} config={config}
            resumo={{ recebido, falta, troco }}
            permitirCortesia={podeDesconto}
            topo={podeUsarSaldo && saldoUsavel > 0 ? (
              <View style={{ marginBottom: 10, gap: 8 }}>
                {/* Saldo da cliente disponível (na edição, inclui o que esta comanda já usou) */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 13, color: C.text2, flexShrink: 1 }}>
                    {ROTULO_SALDO}: <SecretText style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13, color: C.text }}>{formatarMoeda(saldoUsavel)}</SecretText> disponível
                  </Text>
                  {!splitSaldo && tetoSaldo > 0 && (
                    <TouchableOpacity onPress={() => setSaldoEditado(false)} accessibilityRole="button" hitSlop={8}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.primaryTexto, textDecorationLine: 'underline' }}>Usar saldo</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {/* Split de saldo: valor limitado ao disponível e ao total; sem maquininha/parcelas */}
                {splitSaldo && (
                  <View style={{ backgroundColor: METODO_SALDO.bg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: PALETA_CLARA.border, gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: 8 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: METODO_SALDO.cor, flex: 1 }}>{METODO_SALDO.label}</Text>
                      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: PALETA_CLARA.text3 }}>R$</Text>
                      <TextInput
                        value={splitSaldo.valor}
                        onChangeText={atualizarValorSaldo}
                        keyboardType="decimal-pad" placeholder="0,00"
                        placeholderTextColor={PALETA_CLARA.text4}
                        accessibilityLabel="Valor usado do saldo da cliente"
                        style={{ width: 80, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14, color: PALETA_CLARA.text, textAlign: 'right' }}
                      />
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: PALETA_CLARA.text3, flexShrink: 1 }}>
                        Até {formatarMoeda(tetoSaldo)} nesta comanda
                        {limiteTiposSaldo < totalAntesDoSaldo - 0.005 ? `. ${textoTiposSaldo(regrasSaldo)}` : ''}
                      </Text>
                      <TouchableOpacity onPress={naoUsarSaldo} accessibilityRole="button" hitSlop={8}>
                        <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: PALETA_CLARA.text2, textDecorationLine: 'underline' }}>Não usar saldo</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            ) : null}
            repasse={{ permitido: regrasSaldo.repassePermitido, padrao: regrasSaldo.repassePadrao }}
            troco={{ podeGuardar: podeGuardarTroco, guardar: trocoParaSaldo, setGuardar: setTrocoParaSaldo }}
          />
          {acrescimoTotal > 0 && (
            <View style={{ marginTop: 10, borderRadius: 12, padding: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 13, color: C.text3 }}>Taxa repassada</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, color: C.text }}>+ {formatarMoeda(acrescimoTotal)}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>Cliente paga</Text>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, color: C.text }}>{formatarMoeda(recebido + acrescimoTotal)}</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Footer — Fechar comanda */}
        <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 12, backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.border }}>
          {!emEdicao && !podeFechar && (
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.redTexto, textAlign: 'center', marginBottom: 8 }}>
              Você não tem permissão para fechar comanda.
            </Text>
          )}
          {emEdicao && !podeEditarFechada && (
            <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: C.redTexto, textAlign: 'center', marginBottom: 8 }}>
              Você não tem permissão para editar comanda fechada.
            </Text>
          )}
          {emEdicao && cargaFalhou && (
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.redTexto, textAlign: 'center', marginBottom: 8 }}>
              Volte e abra a comanda de novo antes de salvar.
            </Text>
          )}
          {bloqueioPacoteParcial && (
            <View style={{ alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: estadoPacotes === 'carregando' && bloqueioCargaPacote ? C.text3 : C.redTexto, textAlign: 'center' }}>
                {bloqueioPacoteParcial}
              </Text>
              {bloqueioCargaPacote && estadoPacotes === 'erro' && (
                <TouchableOpacity onPress={() => setRecargaPacotes(n => n + 1)} activeOpacity={0.7} style={{ marginTop: 4 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto, textDecorationLine: 'underline' }}>
                    Tentar de novo
                  </Text>
                </TouchableOpacity>
              )}
              {bloqueioCargaPacote && estadoPacotes === 'erro' && (
                <TouchableOpacity
                  onPress={() => { atendimentosVinculados(itens, pacoteLinks).forEach(id => desvincularPacote(id)); }}
                  activeOpacity={0.7} style={{ marginTop: 6 }}>
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.redTexto, textDecorationLine: 'underline' }}>
                    {ROTULO_DESVINCULAR_TODOS}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {bloqueioTaxaReserva && (
            <View style={{ alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.redTexto, textAlign: 'center' }}>
                {bloqueioTaxaReserva}
              </Text>
              <TouchableOpacity onPress={recarregarTaxasReserva} disabled={recarregandoTaxas} activeOpacity={0.7}
                style={{ marginTop: 4, opacity: recarregandoTaxas ? 0.5 : 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto, textDecorationLine: 'underline' }}>
                  {recarregandoTaxas ? 'Carregando...' : 'Tentar de novo'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          {!emEdicao && clienteSel && pendentes[cartaoDoFechamento(clienteSel)] && (
            <View style={{ alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.amberTexto, textAlign: 'center' }}>
                A tentativa anterior ficou sem resposta e pode ter fechado a comanda. Repita sem mudar nada, ou confira antes.
              </Text>
              <TouchableOpacity onPress={conferirTentativaPendente} disabled={conferindoPendente} activeOpacity={0.7}
                style={{ marginTop: 4, opacity: conferindoPendente ? 0.5 : 1 }}>
                <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12, color: C.primaryTexto, textDecorationLine: 'underline' }}>
                  {conferindoPendente ? 'Conferindo...' : 'Recarregar'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          {!emEdicao && comandaParcialAberta && (
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: C.redTexto, textAlign: 'center', marginBottom: 8 }}>
              {AVISO_COMANDA_PARCIAL}
            </Text>
          )}
          {podeAcaoPrincipal && itens.length > 0 && resumo.motivo && (
            <Text style={{ fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12, color: erroDesconto ? C.redTexto : C.amberTexto, textAlign: 'center', marginBottom: 8 }}>
              {resumo.motivo}
            </Text>
          )}
          {podeAcaoPrincipal && itens.length > 0 && resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
            <Text style={{ fontFamily: 'PlusJakartaSans_400Regular', fontSize: 12, color: C.text4, textAlign: 'center', marginBottom: 8 }}>
              Total R$ 0 — será registrado como Cortesia
            </Text>
          )}
          {/* Total ao lado do botão (o resumo completo fica acima, na rolagem) */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flexShrink: 0, maxWidth: '42%' }}>
              <Text style={{ fontFamily: 'PlusJakartaSans_500Medium', fontSize: 11, color: C.text3 }}>Total</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
                style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 19, color: C.text, letterSpacing: -0.2 }}>
                {formatarMoeda(total)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={fecharComanda}
              disabled={botaoDesabilitado}
              activeOpacity={0.8}
              style={{
                flex: 1, height: 50, borderRadius: 12, backgroundColor: C.primary,
                alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
                opacity: botaoDesabilitado ? 0.5 : 1,
              }}>
              {fechando ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Check size={18} color="#fff" strokeWidth={2.5} />
                  <Text style={{ fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15, color: '#fff' }}>
                    {emEdicao ? 'Salvar alterações' : 'Fechar comanda'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
      <ResumoAlteracaoModal
        resumo={resumoAlteracao}
        gravando={fechando}
        onVoltar={() => setResumoAlteracao(null)}
        onConfirmar={() => { if (comandaExistenteId) editarComanda(comandaExistenteId, true); }}
      />
    </KeyboardAvoidingView>
  );
}

export default comTemaDoUsuario(NovaComandaScreen);
