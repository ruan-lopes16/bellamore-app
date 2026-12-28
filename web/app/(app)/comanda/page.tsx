'use client';

/**
 * @file comanda/page.tsx
 * Frente de caixa — Comanda de atendimento.
 *
 * ## Fluxo
 * 1. Página carrega agendamentos do dia (exceto cancelados, faltas e já concluídos)
 * 2. Painel esquerdo lista clientes agrupados por horário de atendimento
 * 3. Ao selecionar um cliente, o painel direito abre a comanda com:
 *    - Todos os agendamentos do cliente no dia como itens de serviço
 *    - Possibilidade de adicionar serviços ou produtos extras
 *    - Campo de desconto
 *    - Formas de pagamento (múltiplas — dividir o valor)
 *    - Botão "Fechar comanda"
 *
 * ## Ao fechar
 * 1. INSERT em `comandas` (status = 'fechada', clientes_id, valor_total, desconto, desconto_reserva)
 *    — `desconto` já vem somado com a taxa de reserva paga aplicada (para o
 *    `valor_final` gerado continuar correto sem mexer na coluna gerada);
 *    `desconto_reserva` guarda só a parte da taxa de reserva, para auditoria.
 * 2. UPDATE em `agendamentos` → status = 'concluido', comanda_id = novo id
 *    (o trigger trg_gerar_comissao dispara automaticamente)
 * 3. INSERT em `comanda_itens` para itens extras (serviços/produtos manuais)
 * 4. INSERT em `pagamentos` para cada split de pagamento
 *
 * ## Cálculo de totais
 * subtotal        = Σ (valor × quantidade) de todos os itens
 * descontoReserva = taxas_reserva pagas dos agendamentos presentes na comanda
 *                   (via `shared/taxa-reserva.ts`), aplicada só depois do desconto manual
 * desconto        = % ou R$ (calcularDesconto; acima do subtotal bloqueia o fechamento)
 * total, falta, troco, podeFechar = resumoComanda (shared/comanda-fechamento.ts)
 * pagamentos      = montarPagamentos (maquininha/bandeira/parcelas/taxa/líquido; total R$0 → Cortesia);
 *                   taxas pela configuração de cartões (carregarConfigCartoes, migration 086)
 *
 * ## Edição de comanda fechada
 * Só os atendimentos da comanda escolhida; desconto manual reaberto em R$; produtos,
 * pacotes e quantidades só leitura; valores de serviço, desconto e pagamentos editáveis.
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Fragment, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { Retrato } from '@/components/Retrato';
import { AtalhoAtendimento, AvancoRecibo } from './FluxoAtendimento';
import { useTecladoComanda } from './useTecladoComanda';
import {
  User, Trash2, X, Check, ChevronRight, ChevronLeft,
  Banknote, Zap, CreditCard, Gift, Receipt, Tag, Pencil,
  AlertCircle, Share2, Info, ArrowRight, Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Secret, PrivacyToggle } from '@/components/privacy';
import { SearchSelect } from '@/components/SearchSelect';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { SmoothTabs } from '@/components/SmoothTabs';
import MigalhaSetor from '@/components/MigalhaSetor';
import {
  format, startOfDay, endOfDay, parseISO,
  addDays, addMonths, subMonths, isSameDay, isSameMonth,
  startOfWeek, startOfMonth, endOfMonth, eachDayOfInterval,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  fmtTaxa, valorLiquido, acrescimoRepasse, configIndisponivel, AVISO_CARTOES_SEM_TAXA, maquininhaPadrao, opcoesMaquininha, bandeirasAtivas, nomeBandeira, parcelasDisponiveis,
  type ConfigCartoes,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import { calcularDesconto, resumoComanda, montarPagamentos, taxaDoSplit, parseValorBR, diffItensComanda, type ItemComandaOriginal, type ModoDesconto } from '@shared/comanda-fechamento';
import { mensagemErroBanco } from '@shared/erros';
import { aplicarDescontoReserva, somarTaxasReservaPagas } from '@shared/taxa-reserva';
import {
  agruparValoresPorAgendamento, marcarAgendamentosFechados, cartoesComandaDoDia, completarLinhasTiradas,
  linhasConferemComValor, descricaoLinhasAgrupadas, type ComandaSoExtras,
} from '@shared/comanda';
import { resumoCabecalhoComanda } from '@shared/comanda-cabecalho';
import type { ItemComandaCru, PagamentoCru } from '@shared/atendimento-detalhe';
import { gerarTextoRecibo, linkWhatsAppRecibo } from '@shared/comanda-recibo';
import { novoUuid } from '@shared/uuid';
import { podeFiltrarPorProfissional, filtrarCartoesPorProfissional, filtrarBacklogPorProfissional, carregarProfissionaisDoBacklog } from '@shared/comanda-filtro-profissional';
import { carregarBacklogComandas, carregarComandasSoExtrasDoDia, carregarComissoesPagasDosItens } from '@shared/comanda-consultas';
import { limitesDias, chaveDiaExibido, hojeBRT, chaveDiaBRT, horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
import {
  simularEdicaoComanda, carregarAlteracoesComanda, instanteBRT, ROTULO_DIA_HORA,
  type ResumoAlteracao, type AlteracaoComanda,
} from '@shared/comanda-alteracoes';
import { ResumoAlteracaoDialog } from '@/components/comanda/ResumoAlteracaoDialog';
import { HistoricoAlteracoes } from '@/components/comanda/HistoricoAlteracoes';
import { dataDoDia } from '@shared/agenda-grade';
import {
  calcularPacotesAtivosCliente, dataValidade, pacotesDoAtendimento, AVISO_PACOTE_PARCIAL, servicoIdsDoAtendimento,
  vinculosPacoteSemCobertura, MOTIVO_FECHAR_PACOTE_PARCIAL, bloqueioCargaPacotes,
  atendimentosVinculados, ROTULO_DESVINCULAR_TODOS,
  type EstadoCargaPacotes, type PacoteClienteOpt,
} from '@shared/pacotes';
import { carregarCandidatosVinculo, carregarPendentesCliente } from '@shared/pacotes-consultas';
import { usePermissoes } from '@/components/PermissoesProvider';
import { podeMexerNoAgendamento } from '@shared/agendamentos';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { valorCobradoAtendimento } from '@shared/kpis-financeiros';
import {
  montarPayloadFechamento, montarPayloadEdicao, fecharComandaNoBanco, editarComandaNoBanco, ErroGravacaoComanda,
  vinculosAlterados, restaurarValoresPeloCatalogo, ROTULO_SESSAO_PACOTE,
  mensagemFalhaGravacao, ehComandaJaFechada, AVISO_COMANDA_JA_FECHADA, assinaturaGravacao, chaveDaTentativa,
  tentativaFoiGravada, AVISO_REPETIR_ALTERADO, AVISO_COMANDA_JA_GRAVADA, type TentativaSemResposta,
  itensTelaACobrar, mesclarItensACobrar, exigeVenderPacote,
  TEXTO_ITEM_A_COBRAR, TITULO_TIRAR_A_COBRAR, MSG_A_COBRAR_SEM_090, AVISO_PENDENTES_NAO_CARREGADOS,
} from '@shared/comanda-gravacao';
import { SucessoCheck } from '@/components/SucessoCheck';
import {
  saldoParaUsar, ROTULO_SALDO, REGRAS_SALDO_SEM_109, limiteSaldoComanda, textoTiposSaldo, TEXTO_REPASSE, type RegrasSaldo,
} from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarRegrasSaldo } from '@shared/saldo-cliente-consultas';
import { DURACAO } from '@shared/movimento';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

type AgServicoDia = { id: string; servico: { id: string; nome: string } | null; valor: number; duracao_minutos: number; ordem: number };
type ExtraGravado = ItemComandaCru & {
  servico_id: string | null; produto_id: string | null; pacote_id: string | null; profissional_id: string | null;
};
type PagamentoGravado = PagamentoCru & {
  created_at: string | null; maquininha_id?: string | null; acrescimo_taxa?: number | null;
};
type AgDia = {
  id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: string;
  valor: number;
  /** Parte do desconto da comanda (090); ausente antes da 090 = 0. */
  desconto_rateado?: number | string | null;
  comanda_id: string | null;
  pacote_cliente_id: string | null;
  cliente:      { id: string; nome: string; telefone?: string } | null;
  profissional: { id: string; nome: string } | null;
  servico:      { id: string; nome: string; preco: number }    | null;
  agendamento_servicos: AgServicoDia[];
};

/** Item dentro da comanda (agendamento ou extra) */
type ComandaItem = {
  uid:            string;       // id temporário único
  tipo:           'agendamento' | 'servico' | 'produto' | 'pacote';
  descricao:      string;
  profissional?:  string;
  valor:          number;       // valor unitário
  quantidade:     number;
  agendamento_id?: string;
  ag_servico_id?: string;   // id da linha em agendamento_servicos (agendamento multi-serviço)
  servico_id?:    string;
  produto_id?:    string;
  pacote_id?:     string;
  pacote_cliente_id?: string; // pacote "a cobrar" (096): o pendente que este item cobra
  profissional_id?: string;
  item_id?:       string;   // linha já gravada em comanda_itens (edição de comanda fechada)
  comissao_paga?: boolean;  // comissão deste extra já paga: profissional e remoção travadas
};

/**
 * Split de pagamento na tela (valor como texto). Reaberto na edição de comanda fechada, carrega
 * como foi gravado (`taxaGravada`, `metodoGravado`, `parcelasGravadas`, `maquininhaGravada`,
 * `bandeiraGravada`, `criadoEm`): a taxa da época vale enquanto método, parcelas, maquininha e
 * bandeira não mudarem (taxaDoSplit / montarPagamentos).
 */
type Split = {
  metodo: string; valor: string; bandeira?: string; parcelas?: number;
  /** Maquininha do cartão (null/ausente = a padrão). */
  maquininhaId?: string | null;
  taxaGravada?: number | null; metodoGravado?: string; parcelasGravadas?: number; criadoEm?: string | null;
  maquininhaGravada?: string | null; bandeiraGravada?: string | null;
  /** `pagamentos.id` do split reaberto: `editar_comanda` (090) mantém id, taxa e data se nada mudou. */
  pagamentoId?: string | null;
  /** 109: cartão com a taxa repassada à cliente (o cartão passa valor + acréscimo). */
  repassarTaxa?: boolean;
};

type ClienteComanda = {
  id: string;
  chave: string;               // identidade do cartão (cliente + comanda, ou cliente + 'aberta')
  comandaId: string | null;    // comanda fechada deste cartão; null = ainda aberta
  nome: string;
  telefone?: string;
  agendamentos: AgDia[];       // todos os ags do dia para esse cliente
};

// ── Constantes ────────────────────────────────────────────────

const METODOS_PAG = [
  { key: 'dinheiro', label: 'Dinheiro', icon: Banknote,   cor: '#16A34A', bg: '#F0FDF4' },
  { key: 'pix',      label: 'PIX',      icon: Zap,        cor: '#4F46E5', bg: '#EEF2FF' },
  { key: 'credito',  label: 'Crédito',  icon: CreditCard, cor: '#D97706', bg: '#FEF3C7' },
  { key: 'debito',   label: 'Débito',   icon: CreditCard, cor: '#9D174D', bg: '#FDF2F8' },
  { key: 'cortesia', label: 'Cortesia', icon: Gift,        cor: '#6B7280', bg: '#F9FAFB' },
] as const;

/**
 * Saldo da cliente como forma de pagamento: nunca entra nos botões de método (METODOS_PAG). O split
 * de saldo é criado sozinho (o primeiro da lista), sem maquininha, parcelas, taxa ou cortesia.
 */
const METODO_SALDO = { key: 'saldo', label: ROTULO_SALDO, icon: Wallet, cor: '#0F766E', bg: '#F0FDFA' } as const;

/** Rótulo, ícone e cor de um método gravado (saldo incluído). */
function infoMetodo(metodo: string) {
  if (metodo === 'saldo') return METODO_SALDO;
  return METODOS_PAG.find(x => x.key === metodo) ?? METODOS_PAG[0];
}

/** Valor em reais escrito no campo (vírgula decimal). */
function valorParaCampo(v: number) { return v.toFixed(2).replace('.', ','); }

/** Caminho antigo (sem a 090) não usa saldo: nada foi gravado, a pessoa escolhe outra forma. */
const MSG_SALDO_SEM_FUNCAO = 'O saldo da cliente não pode ser usado: o banco precisa de atualização. Escolha outra forma de pagamento e tente de novo.';

const STATUS_COR: Record<string, string> = {
  agendado:   'bg-amber-soft text-amber',
  confirmado: 'bg-primary-soft text-primary',
  concluido:  'bg-green-soft text-green',
  faltou:     'bg-red-soft text-red',
};

// ── Helpers ───────────────────────────────────────────────────

function fmtHora(iso: string) { return format(parseISO(iso), 'HH:mm'); }
function uid() { return crypto.randomUUID(); }

type SucessoRecibo = {
  nome: string;
  valor: number;
  telefone?: string;
  itens: ComandaItem[];
  splits: Split[];
  desconto: number;         // desconto manual em R$ (digitado em % ou R$), sem a taxa de reserva
  descontoReserva: number;  // taxa de reserva já paga, descontada separadamente do total
  data: Date;
};

/** Comanda só com extras que falhou depois de criada (mesmo texto no app). */
const AVISO_COMANDA_PARCIAL = 'A comanda foi criada mas não terminou de gravar — confira em Comanda/Financeiro antes de lançar de novo';

// ── Componente principal ──────────────────────────────────────

export default function ComandaPage() {
  const { empresaId } = useEmpresaAtiva();
  return <ComandasDaEmpresa key={empresaId} empresaAtivaId={empresaId} />;
}

/** A troca de empresa descarta o rascunho, a fila e as taxas do vínculo anterior. */
function ComandasDaEmpresa({ empresaAtivaId }: { empresaAtivaId: string }) {
  const { pode } = usePermissoes();
  const podeFechar       = pode('comanda.fechar');
  const podeDesconto     = pode('comanda.desconto');
  const podeEditarFechada = pode('comanda.editar_fechada');
  const podeVenderPacote  = pode('pacotes.vender');
  const podeOutras        = pode('agenda.gerenciar_outras');
  const [meuUserId,         setMeuUserId]         = useState('');
  const [empresaId,         setEmpresaId]         = useState<string | null>(null);
  // Maquininhas, bandeiras e taxas por parcela (migration 086; sem ela, a configuração legada da 084)
  const [config,            setConfig]            = useState<ConfigCartoes>(() => configIndisponivel());
  // Fechar fica desligado até a configuração terminar de carregar (senão a cobrança sairia sem a
  // tabela da empresa). Igual ao app, que carrega a configuração junto com o dia.
  const [configPronta,      setConfigPronta]      = useState(false);
  const [loading,           setLoading]           = useState(true);
  const [agDia,             setAgDia]             = useState<AgDia[]>([]);
  const [taxasReservaPagas, setTaxasReservaPagas] = useState<{ agendamento_id: string; valor: number }[]>([]);
  // Falha ao ler as taxas de reserva pagas do dia: bloqueia fechar/salvar comanda com atendimento
  const [erroTaxasReserva,  setErroTaxasReserva]  = useState<string | null>(null);
  const [recarregandoTaxas, setRecarregandoTaxas] = useState(false);
  // Contador das cargas do dia: resposta de um dia que já não está selecionado é ignorada
  const reqDiaRef = useRef(0);
  const [dataComanda,       setDataComanda]       = useState<Date>(() => dataDoDia(hojeBRT()));
  const [view,            setView]              = useState<'semana' | 'mes'>('semana');
  const [semana,            setSemana]            = useState<Date[]>(() =>
    Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(dataDoDia(hojeBRT()), { weekStartsOn: 0 }), i))
  );
  const [agsMes,            setAgsMes]            = useState<Map<string, number>>(new Map());
  const [comandaExistenteId, setComandaExistenteId] = useState<string | null>(null);
  // Comandas fechadas no dia sem nenhum atendimento (só extras) — viram cartões próprios
  const [soExtrasDia, setSoExtrasDia] = useState<ComandaSoExtras[]>([]);
  // Extras como estavam no banco ao reabrir a comanda fechada (base do diff na edição)
  const [itensOriginais, setItensOriginais] = useState<ItemComandaOriginal[]>([]);
  // Contador de requisição das aberturas de comanda: resposta de uma abertura antiga é ignorada
  const aberturaRef = useRef(0);
  // 110: dia e hora de cada atendimento na comanda fechada (como gravados e como editados),
  // resumo da simulação antes de salvar, histórico e quando a comanda foi fechada.
  const [datasOriginais, setDatasOriginais] = useState<Record<string, { dia: string; hora: string }>>({});
  const [datasEditadas,  setDatasEditadas]  = useState<Record<string, { dia: string; hora: string }>>({});
  const [resumoAlteracao, setResumoAlteracao] = useState<ResumoAlteracao | null>(null);
  const [alteracoes, setAlteracoes] = useState<AlteracaoComanda[]>([]);
  const [fechadaEm, setFechadaEm] = useState<{ at: string | null; original: string | null }>({ at: null, original: null });
  /** Só os atendimentos com dia/hora trocados (agendamentoId → instante ISO de Brasília). */
  const datasAlteradas = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [agId, d] of Object.entries(datasEditadas)) {
      const o = datasOriginais[agId];
      if (o && d.dia && d.hora && (o.dia !== d.dia || o.hora !== d.hora)) out[agId] = instanteBRT(d.dia, d.hora);
    }
    return out;
  }, [datasEditadas, datasOriginais]);
  // Carga da comanda fechada falhou: bloqueia o Salvar (itens/pagamentos não foram lidos)
  const [cargaFalhou, setCargaFalhou] = useState(false);
  // Pacotes ativos do cliente selecionado, elegíveis pra vincular a um atendimento
  const [pacotesClienteAtivos, setPacotesClienteAtivos] = useState<PacoteClienteOpt[]>([]);
  // Carga desses pacotes ('carregando'/'erro' com vínculo bloqueia o fechamento) e o "Tentar de novo".
  const [estadoPacotes, setEstadoPacotes] = useState<EstadoCargaPacotes>('ok');
  const [recargaPacotes, setRecargaPacotes] = useState(0);
  // Vínculos feitos NESTA sessão de comanda (agendamento_id -> pacote_clientes.id), ainda não
  // persistidos. `null` = desvinculado explicitamente (precisa limpar a coluna no banco ao
  // fechar), distinto de "chave ausente" (agendamento nunca teve vínculo tocado nesta sessão).
  const [pacoteLinks, setPacoteLinks] = useState<Record<string, string | null>>({});
  // Edição de comanda fechada (105): vínculos como estavam gravados, para mandar só o que mudou.
  const [pacoteLinksOriginais, setPacoteLinksOriginais] = useState<Record<string, string | null>>({});
  // Backlog de atendimentos já ocorridos (qualquer dia) sem comanda_id — não
  // depende do dia selecionado, para avisar mesmo de dias que o usuário não
  // está vendo agora.
  const [backlog, setBacklog] = useState<{ id: string; data: Date; profissional_id?: string | null }[]>([]);
  // Filtro "Profissional" (só para quem vê todas): só filtra o que aparece, nada de cálculo/gravação
  const verTodas = podeFiltrarPorProfissional(pode('agenda.ver_equipe'), pode('agenda.gerenciar_outras'));
  const [profFiltro, setProfFiltro] = useState(() => {
    if (typeof window === 'undefined') return '';
    try { return localStorage.getItem('comanda.filtroProfissional') ?? ''; } catch { return ''; }
  });
  function escolherProfFiltro(v: string) {
    setProfFiltro(v);
    try { localStorage.setItem('comanda.filtroProfissional', v); } catch { /* sem storage */ }
  }
  const filtroAtivo = verTodas ? profFiltro : '';

  // Catálogos para pesquisa
  const [servicos,  setServicos]    = useState<{ id: string; nome: string; preco: number }[]>([]);
  const [produtos,  setProdutos]    = useState<{ id: string; nome: string; preco_venda: number }[]>([]);
  const [membros,   setMembros]     = useState<{ id: string; nome: string }[]>([]);
  const [pacotesCat, setPacotesCat] = useState<{ id: string; nome: string; preco: number; validade_dias: number | null }[]>([]);

  // Comanda em aberto
  const [clienteSel, setClienteSel] = useState<ClienteComanda | null>(null);
  const [itensLancados, setItens] = useState<ComandaItem[]>([]);
  // Itens que a pessoa acabou de adicionar entram abrindo a linha; os removidos saem fechando.
  const uidsNovos = useRef<Set<string>>(new Set());
  const [saindoUids, setSaindoUids] = useState<string[]>([]);
  const uidNovo = () => { const u = uid(); uidsNovos.current.add(u); return u; };
  // Desconto manual: o que a pessoa digitou + se é % ou R$ (grava-se sempre o valor em reais)
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoModo,    setDescontoModo]    = useState<ModoDesconto>('percentual');
  const [splits,     setSplits]     = useState<Split[]>([]);
  const [fechando,   setFechando]   = useState(false);
  const [toast,      setToast]      = useState('');
  const [sucesso,    setSucesso]    = useState<SucessoRecibo | null>(null);
  const [erro,       setErro]       = useState('');
  // Próximo cliente da fila (comanda aberta + horário já passou) — para avançar sem precisar voltar
  const [chaveProximoCliente, setProximoCliente] = useState<string | null>(null);
  // Comandas só com extras que foram criadas mas falharam numa etapa seguinte (cliente → comanda_id):
  // bloqueiam um novo fechamento da mesma cliente nesta tela (ver falharAposCriar).
  const [comandasParciais, setComandasParciais] = useState<Record<string, string>>({});
  // Fechamentos pela função (090) que ficaram "sem resposta" (podem ter gravado), por cartão do dia
  // (`cartaoDoFechamento`). Só aí a chave (`comanda_id`) é reaproveitada, e só com o MESMO conteúdo
  // (chaveDaTentativa); sem pendente cada tentativa usa chave nova. Resolvido no sucesso, em erro
  // definitivo ou no "Recarregar" (tentativaFoiGravada).
  const [pendentes, setPendentes] = useState<Record<string, TentativaSemResposta>>({});
  const [conferindoPendente, setConferindoPendente] = useState(false);
  // Saldo da cliente (spec 2026-12-11): disponível agora, o que esta comanda (fechada, reaberta) já
  // usou — volta ao disponível na edição —, se a pessoa mexeu no valor do split de saldo à mão
  // (para de recalcular, como o adiantado) e se o banco não tem a função (caminho antigo: sem saldo).
  const [saldoCliente, setSaldoCliente] = useState(0);
  const [saldoDestaComanda, setSaldoDestaComanda] = useState(0);
  const [saldoEditado, setSaldoEditado] = useState(false);
  const [semFuncaoSaldo, setSemFuncaoSaldo] = useState(false);
  // 109: o que o saldo paga, troco como saldo e repasse da taxa (sem a 109: regras da 108).
  const [regrasSaldo, setRegrasSaldo] = useState<RegrasSaldo>(REGRAS_SALDO_SEM_109);
  const [trocoParaSaldo, setTrocoParaSaldo] = useState(false);

  // O aviso (toast) some sozinho
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /** Sair do recibo também cancela o avanço para a próxima cliente. */
  function voltarParaLista() {
    setSucesso(null);
    setProximoCliente(null);
  }

  // ── Carregar empresaId
  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      setMeuUserId(user.id);
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      setEmpresaId(empresaAtivaId);
      try {
        carregarRegrasSaldo(supabase, empresaAtivaId).then(regras => {
          if (ativo) setRegrasSaldo(regras);
        });
        const cartoes = await carregarConfigCartoes(supabase, empresaAtivaId);
        if (ativo) setConfig(cartoes);
      } catch (e) {
        if (!ativo) return;
        // Taxa nunca inventada: nada das taxas antigas da 084 nem do padrão — sem configuração,
        // todo cartão fica "Taxa não cadastrada" e é gravado sem taxa (configIndisponivel).
        setErro(`${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}`);
        setConfig(configIndisponivel());
      } finally {
        if (ativo) setConfigPronta(true);
      }
    })();
    return () => { ativo = false; };
  }, [empresaAtivaId]);

  // Dia da comanda (AAAA-MM-DD): a validade do pacote vale no dia do atendimento, não "hoje"
  const diaComanda = chaveDiaExibido(dataComanda);

  /** Limpa os vínculos disponíveis já na abertura da ficha ou na tentativa de recarga. */
  function prepararPacotes(cliente: ClienteComanda) {
    setPacotesClienteAtivos([]);
    if (cliente.id === '__sem__') {
      setEstadoPacotes('ok');
      return;
    }
    setEstadoPacotes('carregando');
    setRecargaPacotes(n => n + 1);
  }

  // Pacotes ativos do cliente selecionado — pra oferecer vínculo com sessão
  const clienteIdPacotes = clienteSel?.id;
  useEffect(() => {
    if (!clienteIdPacotes || clienteIdPacotes === '__sem__' || !empresaId) return;
    // Carga única (paginada, inclui os "a cobrar") e regra única de elegibilidade, no dia de Brasília.
    // Enquanto carrega (ou se falhou), atendimento com vínculo bloqueia o fechamento
    // (bloqueioCargaPacotes): não se sabe ainda se o pacote cobre o atendimento zerado.
    let vivo = true;
    carregarCandidatosVinculo(supabase, empresaId, clienteIdPacotes)
      .then(rows => {
        if (!vivo) return;
        setPacotesClienteAtivos(calcularPacotesAtivosCliente(rows, diaComanda));
        setEstadoPacotes('ok');
      })
      .catch(e => {
        if (!vivo) return;
        setPacotesClienteAtivos([]);
        setEstadoPacotes('erro');
        setErro(mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes da cliente'));
      });
    return () => { vivo = false; };
  }, [clienteIdPacotes, empresaId, recargaPacotes, diaComanda]);

  // ── Carregar dados do dia selecionado
  /** Invalida a leitura anterior no mesmo evento que muda a data exibida. */
  function mudarDia(data: Date) {
    if (data === dataComanda) return;
    reqDiaRef.current++;
    aberturaRef.current++;
    setDataComanda(data);
    // A lista do dia anterior some na hora: nunca aparece sob o rótulo do novo dia.
    setLoading(true);
    setClienteSel(null);
    voltarParaLista();
    setComandaExistenteId(null);
    setAgDia([]);
    setSoExtrasDia([]);
    setTaxasReservaPagas([]);
    setErroTaxasReserva(null);
    setRecarregandoTaxas(false);
  }

  useEffect(() => {
    if (!empresaId) return;
    // Só a resposta da carga mais recente pode alterar o estado (troca rápida de dia), igual ao
    // `reqDiaRef` do app. Conferido depois de CADA await, antes de qualquer set*.
    const req = ++reqDiaRef.current;
    Promise.all([
      // Agendamentos do dia (exceto cancelados)
      consultarAgendamentosDoDia(empresaId, dataComanda),

      // Catálogos
      supabase.from('servicos').select('id, nome, preco').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
      supabase.from('produtos').select('id, nome, preco_venda').eq('empresa_id', empresaId).eq('ativo', true).eq('tipo', 'venda').order('nome'),
      supabase.from('empresa_membros')
        .select('user_id, users:users!empresa_membros_user_id_fkey(nome)')
        .eq('empresa_id', empresaId).eq('ativo', true),
      supabase.from('pacotes').select('id, nome, preco, validade_dias').eq('empresa_id', empresaId).eq('ativo', true).order('nome'),
    ]).then(async ([rAgs, rServs, rProds, rMembros, rPacotes]) => {
      if (req !== reqDiaRef.current) return;
      const agsDoDia = (rAgs.data ?? []) as unknown as AgDia[];

      // Taxas de reserva já pagas — buscadas só depois de sabermos os
      // agendamentos do dia, e escopadas a esses ids via `.in(...)`. NUNCA
      // buscar sem esse filtro: o PostgREST limita a 1000 linhas por
      // requisição por padrão e, sem ORDER BY, a truncagem mantém um
      // recorte arbitrário (na prática, as linhas mais antigas) e descarta
      // o resto — é exatamente aí que a taxa paga HOJE cairia sem este
      // filtro, zerando o desconto em silêncio.
      const agIds = agsDoDia.map(ag => ag.id);
      const rTaxasReserva = agIds.length > 0
        ? await supabase.from('taxas_reserva').select('agendamento_id, valor')
            .eq('empresa_id', empresaId).eq('status', 'pago').in('agendamento_id', agIds)
        : { data: [] as { agendamento_id: string; valor: number }[], error: null };
      if (req !== reqDiaRef.current) return;

      // Sem as taxas pagas o desconto da reserva viraria R$ 0 em silêncio (cliente cobrado a
      // mais): guarda o erro, que BLOQUEIA fechar/salvar comanda com atendimento (bloqueioTaxaReserva).
      if (rTaxasReserva.error) {
        console.error('Erro ao buscar taxas de reserva pagas:', rTaxasReserva.error.message);
        setErroTaxasReserva(mensagemErroBanco(rTaxasReserva.error, 'carregar as taxas de reserva pagas'));
      }

      let extrasDoDia: ComandaSoExtras[] = [];
      let erroExtras = '';
      try {
        const dia = chaveDiaExibido(dataComanda);
        extrasDoDia = await carregarComandasSoExtrasDoDia(supabase, empresaId, limitesDias(dia, dia));
      } catch (e) {
        erroExtras = mensagemErroBanco({ message: e instanceof Error ? e.message : '' }, 'carregar as comandas do dia');
      }
      if (req !== reqDiaRef.current) return;
      if (erroExtras) setErro(erroExtras);

      setSoExtrasDia(extrasDoDia);
      setAgDia(agsDoDia);
      setServicos((rServs.data ?? []) as { id: string; nome: string; preco: number }[]);
      setProdutos((rProds.data ?? []) as { id: string; nome: string; preco_venda: number }[]);
      setMembros((rMembros.data ?? []).map((m: { user_id: string; users: { nome: string } | { nome: string }[] | null }) => {
        const usuario = Array.isArray(m.users) ? m.users[0] : m.users;
        return { id: m.user_id, nome: usuario?.nome ?? 'Profissional' };
      }));
      setPacotesCat((rPacotes.data ?? []) as { id: string; nome: string; preco: number; validade_dias: number | null }[]);
      setTaxasReservaPagas((rTaxasReserva.data ?? []) as { agendamento_id: string; valor: number }[]);
      setLoading(false);
    });
    return () => {
      if (reqDiaRef.current === req) reqDiaRef.current = req + 1;
    };
  }, [empresaId, dataComanda]);

  /** Agendamentos de um dia (exceto cancelados/faltas), com cliente, profissional e serviços. */
  function consultarAgendamentosDoDia(empId: string, dia: Date) {
    return supabase.from('agendamentos')
      .select(`*,
        cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
        profissional:users!agendamentos_profissional_id_fkey(id, nome),
        servico:servicos(id, nome, preco),
        agendamento_servicos(id,servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome))`)
      .eq('empresa_id', empId)
      .gte('data_hora_inicio', startOfDay(dia).toISOString())
      .lte('data_hora_inicio', endOfDay(dia).toISOString())
      .not('status', 'in', '("cancelado","faltou")')
      .order('data_hora_inicio');
  }

  /** Taxas de reserva pagas dos atendimentos (sempre `.in(ids)`: sem o filtro o limite de 1000 linhas cortaria a de hoje). */
  function consultarTaxasReservaPagas(empId: string, agIds: string[]) {
    return agIds.length > 0
      ? supabase.from('taxas_reserva').select('agendamento_id, valor')
          .eq('empresa_id', empId).eq('status', 'pago').in('agendamento_id', agIds)
      : Promise.resolve({ data: [] as { agendamento_id: string; valor: number }[], error: null });
  }

  /**
   * Relê os atendimentos, as taxas de reserva pagas e as comandas só com extras do dia sem fechar a
   * tela (depois de gravar pela função 090: valores, `comanda_id` e `desconto_rateado` vêm do banco,
   * e o "Total do dia" já sai com o desconto). As taxas são relidas porque a recarga pode trazer um
   * atendimento novo com reserva paga: sem ela o desconto da reserva sairia R$ 0 (cobrança a mais);
   * falha na leitura liga o bloqueio (bloqueioTaxaReserva). Confere o contador do dia (sem
   * incrementar, como recarregarTaxasReserva): troca de dia no meio descarta a resposta.
   */
  async function recarregarDia() {
    if (!empresaId) return;
    const req = reqDiaRef.current;
    const dia = dataComanda;
    const chaveDia = chaveDiaExibido(dia);
    const [rAgs, extras] = await Promise.all([
      consultarAgendamentosDoDia(empresaId, dia),
      carregarComandasSoExtrasDoDia(supabase, empresaId, limitesDias(chaveDia, chaveDia)).catch(() => null),
    ]);
    if (req !== reqDiaRef.current) return;
    if (rAgs.error) { setErro(mensagemErroBanco(rAgs.error, 'recarregar os atendimentos do dia')); return; }
    const agsDoDia = (rAgs.data ?? []) as unknown as AgDia[];
    const rTaxas = await consultarTaxasReservaPagas(empresaId, agsDoDia.map(ag => ag.id));
    if (req !== reqDiaRef.current) return;
    if (rTaxas.error) {
      setErroTaxasReserva(mensagemErroBanco(rTaxas.error, 'carregar as taxas de reserva pagas'));
    } else {
      setTaxasReservaPagas((rTaxas.data ?? []) as { agendamento_id: string; valor: number }[]);
      setErroTaxasReserva(null);
    }
    setAgDia(agsDoDia);
    if (extras) setSoExtrasDia(extras);
  }

  /**
   * Relê só as taxas de reserva pagas dos atendimentos do dia (botão "Tentar de novo" do
   * bloqueio). Mantém a comanda aberta; resposta de um dia que já não está selecionado é ignorada.
   */
  async function recarregarTaxasReserva() {
    if (!empresaId) return;
    const req = reqDiaRef.current;
    setRecarregandoTaxas(true);
    const r = await consultarTaxasReservaPagas(empresaId, agDia.map(ag => ag.id));
    if (req !== reqDiaRef.current) return;
    setRecarregandoTaxas(false);
    if (r.error) {
      setErroTaxasReserva(mensagemErroBanco(r.error, 'carregar as taxas de reserva pagas'));
      return;
    }
    setTaxasReservaPagas((r.data ?? []) as { agendamento_id: string; valor: number }[]);
    setErroTaxasReserva(null);
  }

  // Backlog de comandas não fechadas — atendimentos já ocorridos (data_hora_fim
  // passada), sem comanda_id, que não foram cancelados/faltaram. Cobre tanto
  // quem esqueceu de fechar quanto o atalho "Marcar como concluído" do app
  // mobile, que muda o status sem nunca gerar a comanda.
  const [recargaBacklog, setRecargaBacklog] = useState(0);
  function fetchBacklog() {
    setRecargaBacklog(n => n + 1);
  }
  useEffect(() => {
    if (!empresaId) return;
    let ativo = true;
    const agora = new Date().toISOString();
    carregarBacklogComandas(supabase, empresaId, agora).then(async rows => {
      if (!ativo) return;
      // Profissional de cada atendimento do backlog (só para o filtro; falha não derruba o aviso)
      const profs = await carregarProfissionaisDoBacklog(supabase, empresaId, agora).catch(() => new Map<string, string | null>());
      if (ativo) setBacklog(rows.map(r => ({ id: r.id, data: parseISO(r.data_hora_inicio), profissional_id: profs.get(r.id) ?? null })));
    }).catch(() => { if (ativo) setBacklog([]); });
    return () => { ativo = false; };
  }, [empresaId, recargaBacklog]);

  // Contagem por dia para a visão mensal
  useEffect(() => {
    if (!empresaId || view !== 'mes') return;
    let ativo = true;
    (async () => {
      const { data: rows } = await supabase
        .from('agendamentos')
        .select('data_hora_inicio')
        .eq('empresa_id', empresaId)
        .not('status', 'in', '("cancelado","faltou")')
        .gte('data_hora_inicio', startOfMonth(dataComanda).toISOString())
        .lte('data_hora_inicio', endOfMonth(dataComanda).toISOString());
      if (!ativo) return;
      const map = new Map<string, number>();
      for (const r of rows ?? []) {
        const k = format(parseISO(r.data_hora_inicio), 'yyyy-MM-dd');
        map.set(k, (map.get(k) ?? 0) + 1);
      }
      setAgsMes(map);
    })();
    return () => { ativo = false; };
  }, [view, dataComanda, empresaId]);

  // ── Navegação
  /** Move a seleção um dia por vez; realoca a faixa da semana quando o dia sai da semana visível */
  function navDia(dir: number) {
    const novaData = addDays(dataComanda, dir);
    mudarDia(novaData);
    if (!semana.some(s => isSameDay(s, novaData)))
      setSemana(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(novaData, { weekStartsOn: 0 }), i)));
  }
  function navMes(dir: number) {
    mudarDia(dir > 0 ? addMonths(dataComanda, 1) : subMonths(dataComanda, 1));
  }
  function selecionarDia(d: Date) {
    mudarDia(d);
    setView('semana');
    if (!semana.some(s => isSameDay(s, d)))
      setSemana(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d, { weekStartsOn: 0 }), i)));
  }

  // ── Clientes do dia (agrupados)
  const clientesDia = useMemo<ClienteComanda[]>(() =>
    cartoesComandaDoDia(agDia, soExtrasDia).map(c => ({
      id: c.clienteId, chave: c.chave, nome: c.nome, telefone: c.telefone,
      agendamentos: c.agendamentos, comandaId: c.comandaId,
    })), [agDia, soExtrasDia]);

  const [buscaCliente, setBuscaCliente] = useState('');
  const clientesVisiveis = useMemo(
    () => filtrarPorBusca(filtrarCartoesPorProfissional(clientesDia, filtroAtivo), buscaCliente, c => [
      c.nome,
      ...c.agendamentos.flatMap(a => [a.servico?.nome, ...(a.agendamento_servicos ?? []).map(s => s.servico?.nome)]),
    ]),
    [clientesDia, filtroAtivo, buscaCliente]);
  const backlogVisivel = useMemo(
    () => filtrarBacklogPorProfissional(backlog, filtroAtivo), [backlog, filtroAtivo]);

  /** Soma o valor de todos os agendamentos já concluídos (comandas fechadas) no dia selecionado */
  const totalDia = useMemo(
    () => agDia.filter(ag => ag.status === 'concluido').reduce((s, ag) => s + valorCobradoAtendimento(ag), 0),
    [agDia],
  );
  /**
   * Total do dia da profissional escolhida no filtro (padrão do dono, 2026-12): o número grande segue o
   * filtro e o total do salão fica ao lado. Com "Todas", só o total do salão. Mesma regra de valor.
   */
  const totalDiaProf = useMemo(
    () => filtroAtivo
      ? agDia.filter(ag => ag.status === 'concluido' && ag.profissional?.id === filtroAtivo)
          .reduce((s, ag) => s + valorCobradoAtendimento(ag), 0)
      : null,
    [agDia, filtroAtivo],
  );
  const nomeProfFiltro = filtroAtivo ? (membros.find(m => m.id === filtroAtivo)?.nome ?? '').split(' ')[0] : '';

  /**
   * Atendimento de outra profissional sem `agenda.gerenciar_outras`: o banco recusaria o UPDATE
   * do agendamento no fechamento (e a comanda já teria sido inserida — ficaria órfã). Trava antes.
   */
  function temAtendimentoDeOutra(c: ClienteComanda): boolean {
    return c.agendamentos.some(a => !podeMexerNoAgendamento(a.profissional?.id, meuUserId, podeOutras));
  }

  /** Todos os caminhos de abertura respeitam a mesma permissão, inclusive quando há vários serviços. */
  function bloqueioCartao(c: ClienteComanda): string | undefined {
    if (temAtendimentoDeOutra(c)) return 'Atendimento de outra profissional';
    if (c.comandaId !== null && !podeEditarFechada) return 'Comanda fechada';
    if (c.comandaId === null && !podeFechar) return 'Sem permissão para fechar comanda';
  }

  /** O painel envia só o ID. Abertura limitada aos cartões do dia da empresa ativa. */
  function abrirAtendimento(id: string) {
    if (clienteSel || fechando || sucesso) return;
    const cartao = clientesDia.find(c => c.agendamentos.some(a => a.id === id));
    if (!cartao || bloqueioCartao(cartao)) {
      setToast('Este atendimento não está disponível na sua lista de comandas.');
      return;
    }
    if (cartao.comandaId) void abrirComandaFechada(cartao);
    else abrirComanda(cartao);
  }

  /** Próximo cliente da fila: comanda ainda aberta, horário já passou e que a pessoa pode fechar */
  function proximoClienteAberto(excluirChave: string): ClienteComanda | null {
    const agora = new Date();
    return clientesDia.find(c =>
      c.comandaId === null &&
      c.chave !== excluirChave &&
      !bloqueioCartao(c) &&
      c.agendamentos.some(a => a.status !== 'concluido' || !a.comanda_id) &&
      c.agendamentos.some(a => parseISO(a.data_hora_inicio) <= agora)
    ) ?? null;
  }

  // ── Abrir comanda para um cliente (nova)
  function abrirComanda(cliente: ClienteComanda) {
    if (sucesso) voltarParaLista();
    prepararPacotes(cliente);
    setClienteSel(cliente);
    setComandaExistenteId(null);
    const abertura = ++aberturaRef.current;
    setCargaFalhou(false);
    setItensOriginais([]);
    setErro('');
    setDescontoEntrada('');
    setDescontoModo('percentual');
    setSplits([]);
    setSaldoEditado(false);
    setSaldoDestaComanda(0);
    setTrocoParaSaldo(false);
    carregarSaldo(cliente.id, abertura);

    // Atendimentos já vinculados a um pacote na Agenda (ou numa comanda
    // anterior desta sessão) entram já cobertos — é o que resolve, sem
    // backfill, os atendimentos que hoje ficam travados sem cobrança
    // possível.
    const linksIniciais: Record<string, string> = {};
    for (const ag of cliente.agendamentos) {
      if (ag.pacote_cliente_id) linksIniciais[ag.id] = ag.pacote_cliente_id;
    }
    setPacoteLinks(linksIniciais);

    // Pré-preenche itens — cada serviço do agendamento vira um item separado.
    // Um atendimento "concluído" some daqui SÓ se já está vinculado a uma
    // comanda de verdade (comanda_id) — ou seja, já foi cobrado em outro
    // lugar. Um atendimento "concluído" sem comanda_id (ex.: marcado direto
    // pelo atalho do app, ou um caso do backlog do alerta "comandas não
    // fechadas") precisa continuar aparecendo aqui pra poder ser cobrado —
    // senão abrirComandaFechada() não acha comanda nenhuma, cai de volta
    // pra cá, e esse filtro descartava o único jeito de cobrar por ele,
    // fechando uma comanda vazia em R$0.
    setItens(
      cliente.agendamentos
        .filter(ag => ag.status !== 'concluido' || !ag.comanda_id)
        .flatMap(ag => {
          const coberto = !!ag.pacote_cliente_id;
          const servicos = [...(ag.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
          if (servicos.length > 0) {
            return servicos.map(s => ({
              uid:             uid(),
              tipo:            'agendamento' as const,
              descricao:       s.servico?.nome ?? 'Serviço',
              profissional:    ag.profissional?.nome,
              valor:           coberto ? 0 : s.valor,
              quantidade:      1,
              agendamento_id:  ag.id,
              ag_servico_id:   s.id,
              servico_id:      s.servico?.id,
              profissional_id: ag.profissional?.id,
            }));
          }
          return [{
            uid:             uid(),
            tipo:            'agendamento' as const,
            descricao:       ag.servico?.nome ?? 'Serviço',
            profissional:    ag.profissional?.nome,
            valor:           coberto ? 0 : ag.valor,
            quantidade:      1,
            agendamento_id:  ag.id,
            servico_id:      ag.servico?.id,
            profissional_id: ag.profissional?.id,
          }];
        })
    );

    // Pacotes "a cobrar" da cliente (vendidos com "Cobrar na comanda", 096) entram como itens
    // "Pacote X — a cobrar", removíveis. Sem a 096 a lista vem vazia. Só na comanda NOVA: na edição
    // de comanda fechada os pacotes ficam congelados (abrirComandaFechada não passa por aqui).
    // Resposta de uma abertura antiga (outra cliente/dia) é ignorada pelo contador.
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
          setErro(`${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar os pacotes a cobrar')} ${AVISO_PENDENTES_NAO_CARREGADOS}`);
        });
    }
  }

  // ── Abrir comanda já fechada para edição
  /**
   * 110: dia e hora editáveis de cada atendimento, histórico e "Fechada em" da comanda fechada.
   * Sem a 110 o histórico vem vazio e o select de fechada_original_at falha (o rótulo só não aparece).
   */
  function carregarDadosDaComandaFechada(comandaId: string, agsDaComanda: AgDia[], abertura: number) {
    const datas: Record<string, { dia: string; hora: string }> = {};
    for (const ag of agsDaComanda) datas[ag.id] = { dia: chaveDiaBRT(ag.data_hora_inicio), hora: horaBRT(ag.data_hora_inicio) };
    setDatasOriginais(datas); setDatasEditadas(datas); setResumoAlteracao(null); setAlteracoes([]);
    setFechadaEm({ at: null, original: null });
    carregarAlteracoesComanda(supabase, comandaId)
      .then(l => { if (abertura === aberturaRef.current) setAlteracoes(l); })
      .catch(() => { /* histórico é só leitura: a falha não impede a edição */ });
    supabase.from('comandas').select('fechada_at, fechada_original_at').eq('id', comandaId).maybeSingle()
      .then(({ data }: { data: { fechada_at: string | null; fechada_original_at: string | null } | null }) => {
        if (abertura === aberturaRef.current && data) setFechadaEm({ at: data.fechada_at, original: data.fechada_original_at });
      });
  }

  async function abrirComandaFechada(cliente: ClienteComanda) {
    if (sucesso) voltarParaLista();
    const abertura = ++aberturaRef.current;
    const comandaId = cliente.comandaId;
    if (!comandaId) { abrirComanda(cliente); return; }

    prepararPacotes(cliente);
    setClienteSel(cliente);
    setComandaExistenteId(comandaId);
    setErro(''); setDescontoEntrada(''); setDescontoModo('valor'); setSplits([]); setItens([]); setItensOriginais([]); setCargaFalhou(false);
    // Edição: o split de saldo reabre como foi gravado (não recalcula sozinho ao abrir).
    setSaldoEditado(true); setSaldoDestaComanda(0); setTrocoParaSaldo(false);
    carregarSaldo(cliente.id, abertura);
    // 109: o troco desta comanda ficou como saldo? (sem a 109 a coluna não existe: fica false)
    supabase.from('saldo_movimentos').select('id').eq('comanda_origem_id', comandaId).eq('tipo', 'credito').limit(1)
      .then(({ data }: { data: unknown[] | null }) => { if (abertura === aberturaRef.current) setTrocoParaSaldo((data ?? []).length > 0); });
    // Só os atendimentos DESTA comanda: a mesma cliente pode ter mais de uma
    // comanda no dia, e misturá-las regravaria valores/pagamentos da outra.
    const agsDaComanda = cliente.agendamentos.filter(ag => ag.comanda_id === comandaId);
    carregarDadosDaComandaFechada(comandaId, agsDaComanda, abertura);
    // Semeia a partir do vínculo gravado no banco (senão o selo "Sessão de pacote" some ao reabrir).
    // 105: a edição pode vincular/desvincular; os originais guardam o gravado para mandar só a diferença.
    const linksExistentes: Record<string, string> = {};
    for (const ag of agsDaComanda) {
      if (ag.pacote_cliente_id) linksExistentes[ag.id] = ag.pacote_cliente_id;
    }
    setPacoteLinks(linksExistentes);
    setPacoteLinksOriginais(linksExistentes);

    const agItems: ComandaItem[] = agsDaComanda.flatMap(ag => {
      const servicos = [...(ag.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem);
      // M7: linhas que não somam o valor gravado do atendimento (linha tirada da comanda num
      // fechamento antigo, que ficou com o valor de tabela) reabrem como UMA linha com o valor
      // gravado — senão a linha tirada voltaria e a edição a somaria no atendimento.
      if (servicos.length > 0 && !linhasConferemComValor(ag)) {
        return [{
          uid: uid(), tipo: 'agendamento' as const,
          descricao: descricaoLinhasAgrupadas(servicos, ag.servico),
          profissional: ag.profissional?.nome,
          valor: Number(ag.valor), quantidade: 1,
          agendamento_id: ag.id,
          servico_id: ag.servico?.id,
          profissional_id: ag.profissional?.id,
        }];
      }
      if (servicos.length > 0) {
        return servicos.map(s => ({
          uid: uid(), tipo: 'agendamento' as const,
          descricao: s.servico?.nome ?? 'Serviço',
          profissional: ag.profissional?.nome,
          valor: s.valor, quantidade: 1,
          agendamento_id: ag.id,
          ag_servico_id: s.id,
          servico_id: s.servico?.id,
          profissional_id: ag.profissional?.id,
        }));
      }
      return [{
        uid: uid(), tipo: 'agendamento' as const,
        descricao: ag.servico?.nome ?? 'Serviço',
        profissional: ag.profissional?.nome,
        valor: ag.valor, quantidade: 1,
        agendamento_id: ag.id,
        servico_id: ag.servico?.id,
        profissional_id: ag.profissional?.id,
      }];
    });

    const [rCmd, rItens, rPags] = await Promise.all([
      supabase.from('comandas').select('desconto, desconto_reserva').eq('id', comandaId).single(),
      supabase.from('comanda_itens').select('id,tipo,descricao,servico_id,produto_id,pacote_id,profissional_id,quantidade,valor_unit').eq('comanda_id', comandaId).order('created_at'),
      // taxa_perc, maquininha_id e created_at: o pagamento reaberto mantém a taxa e a data de quando foi lançado
      lerPagamentosDaComanda(comandaId),
    ]);
    // Sem os dados gravados não dá para editar com segurança (salvar zeraria desconto/itens/
    // pagamentos): mostra o erro e deixa a comanda sem itens (botão Salvar desabilitado).
    if (abertura !== aberturaRef.current) return;
    const errCarga = rCmd.error ?? rItens.error ?? rPags.error;
    if (errCarga) {
      setItens([]); setItensOriginais([]); setCargaFalhou(true);
      setErro(mensagemErroBanco(errCarga, 'abrir a comanda'));
      return;
    }
    const cmd = rCmd.data as { desconto: number | null; desconto_reserva: number | null } | null;
    const extraItems: ExtraGravado[] = rItens.data ?? [];
    const pags: PagamentoGravado[] = rPags.data ?? [];

    // `comandas.desconto` guarda manual + taxa de reserva; reabre só a parte manual, em R$.
    const descontoManual = Math.max(Number(cmd?.desconto ?? 0) - Number(cmd?.desconto_reserva ?? 0), 0);
    setDescontoEntrada(descontoManual > 0 ? descontoManual.toFixed(2).replace('.', ',') : '');

    const extras: ComandaItem[] = extraItems.map(item => ({
      uid: uid(), tipo: item.tipo,
      item_id: item.id,
      descricao: item.descricao ?? '—',
      valor: item.valor_unit, quantidade: item.quantidade,
      servico_id: item.servico_id ?? undefined,
      produto_id: item.produto_id ?? undefined,
      pacote_id: item.pacote_id ?? undefined,
      profissional_id: item.profissional_id ?? undefined,
    }));

    // Extras com comissão já paga ficam travados (profissional e remoção) — o banco recusaria (085).
    // Falha na leitura (fora "sem a 085") = carga falha: sem saber o que está pago, salvar
    // destravaria itens pagos e o trigger recusaria no meio do salvamento.
    let pagas: Set<string>;
    try {
      pagas = await carregarComissoesPagasDosItens(supabase, extras.map(e => e.item_id!));
    } catch (e) {
      if (abertura !== aberturaRef.current) return;
      setItens([]); setItensOriginais([]); setSplits([]); setDescontoEntrada(''); setCargaFalhou(true);
      setErro(mensagemErroBanco(e as { code?: string; message?: string }, 'abrir a comanda'));
      return;
    }
    if (abertura !== aberturaRef.current) return;
    for (const e of extras) e.comissao_paga = pagas.has(e.item_id!);
    setItensOriginais(extras.map(e => ({
      item_id: e.item_id!, valor: e.valor, quantidade: e.quantidade, profissional_id: e.profissional_id ?? null,
    })));

    setItens([...agItems, ...extras]);
    // O saldo que esta comanda já usou volta ao disponível na edição (editar_comanda_v2 devolve e reconsome).
    setSaldoDestaComanda(Math.round(pags.filter(p => p.metodo === 'saldo')
      .reduce((s, p) => s + Number(p.valor), 0) * 100) / 100);
    setSplits(pags.map(p => ({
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
  }

  /**
   * Saldo disponível da cliente (RPC saldo_disponivel_cliente). Sem cliente cadastrada: 0. Falha na
   * leitura = 0 (a comanda segue sem saldo). Resposta de uma abertura antiga é ignorada.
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
   * relê sem ela (todos ficam como "gravados antes da 086", maquininha null).
   */
  async function lerPagamentosDaComanda(comandaId: string) {
    // `id`: vai como `pagamento_id` para editar_comanda (090) reconhecer o pagamento reaberto.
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

  /**
   * Grava, de volta no próprio atendimento, o valor editado dos procedimentos
   * da comanda: cada `agendamento_servicos.valor` (multi-serviço) e o
   * `agendamentos.valor` total. O UPDATE do total dispara o trigger
   * `trg_sincronizar_comissao_valor` (migration 075), que acerta a comissão.
   *
   * `extraUpdate` entra no mesmo UPDATE de `agendamentos` — no fechamento novo
   * é `{ status: 'concluido', comanda_id }`, para o `trg_gerar_comissao` já
   * nascer com o valor certo. Espelha o novo valor no estado local para a
   * comanda reabrir correta. Retorna string de erro (aborta) ou null.
   *
   * Ordem por atendimento: PRIMEIRO o UPDATE de `agendamentos` (valor, status, comanda_id e
   * vínculo de pacote), DEPOIS as linhas de `agendamento_servicos`. Ao contrário, uma falha no
   * UPDATE do atendimento deixava as linhas zeradas pelo pacote sem o vínculo gravado — o item
   * reabria R$ 0 sem pacote (receita perdida). Os triggers (065/075/078) não leem
   * `agendamento_servicos`, então gravá-las depois não muda comissão nem uso de pacote.
   */
  async function persistirValoresAgendamento(
    extraUpdate: Record<string, unknown> = {},
    pacoteLinksPorAgendamento: Record<string, string | null> = {},
  ): Promise<string | null> {
    const grupos = agruparValoresPorAgendamento(itens, pacoteLinksPorAgendamento);
    const ehFechamento = 'comanda_id' in extraUpdate;
    const erroLinhas = ehFechamento
      ? 'O atendimento foi fechado, mas os valores dos serviços não foram salvos — abra a comanda fechada e confira os valores.'
      : 'O valor do atendimento foi salvo, mas os valores dos serviços não — abra a comanda de novo e confira os valores.';
    for (const g of grupos) {
      const { data, error } = await supabase.from('agendamentos')
        .update({
          valor: g.novoValorTotal,
          ...extraUpdate,
          // `undefined` = agendamento nem estava no mapa de vinculos, nao mexe na coluna.
          // `null` (desvinculado explicitamente) ou string (novo vinculo) SAO gravados —
          // por isso o teste eh presenca (!== undefined), nao truthiness.
          ...(g.pacoteClienteId !== undefined ? { pacote_cliente_id: g.pacoteClienteId } : {}),
        })
        .eq('id', g.agendamentoId).select('id');
      if (error) return error.message;
      if (!data || data.length === 0) return 'Não foi possível salvar o valor do atendimento.';
      for (const linha of g.linhasServico) {
        const { data: dLinha, error: eLinha } = await supabase.from('agendamento_servicos')
          .update({ valor: linha.valor }).eq('id', linha.agServicoId).select('id');
        if (eLinha || !dLinha || dLinha.length === 0) return erroLinhas;
      }
    }
    setAgDia(prev => prev.map(ag => {
      const g = grupos.find(x => x.agendamentoId === ag.id);
      if (!g) return ag;
      return {
        ...ag,
        valor: g.novoValorTotal,
        // Mesmo criterio de presenca do UPDATE acima: `??` trataria null e
        // undefined igual e manteria o vinculo antigo em memoria mesmo apos
        // um desvincular explicito.
        pacote_cliente_id: g.pacoteClienteId !== undefined ? g.pacoteClienteId : ag.pacote_cliente_id,
        agendamento_servicos: (ag.agendamento_servicos ?? []).map(s => {
          const linha = g.linhasServico.find(x => x.agServicoId === s.id);
          return linha ? { ...s, valor: linha.valor } : s;
        }),
      };
    }));
    return null;
  }

  /**
   * Confere que um DELETE por `comanda_id` realmente removeu tudo. Sem a
   * policy da migration 075 o DELETE de `pagamentos` falha em silêncio (0
   * linhas, sem erro) e os splits duplicam a cada "Salvar edição". Retorna
   * string de erro ou null.
   */
  async function conferirDeleteVazio(tabela: 'pagamentos', comandaId: string): Promise<string | null> {
    const { count, error } = await supabase.from(tabela)
      .select('id', { count: 'exact', head: true }).eq('comanda_id', comandaId);
    if (error) return error.message;
    if ((count ?? 0) > 0) {
      return 'Não foi possível substituir os pagamentos (permissão). Aplique a migration 075 no banco.';
    }
    return null;
  }

  // ── Editar comanda já fechada (UPDATE ao invés de INSERT)
  async function editarComanda(comandaId: string, confirmado = false) {
    if (cargaFalhou) { setErro('Não foi possível ler a comanda — reabra-a antes de salvar'); return; }
    if (bloqueioTaxaReserva) { setErro(bloqueioTaxaReserva); return; }
    if (!empresaId) return;
    setFechando(true); setErro('');

    // 0. Tudo ou nada pela função `editar_comanda` (090): o estado COMPLETO da comanda; o banco
    //    compara com o gravado. Extra novo vai com o `uid` da tela como `item_id` (estável no estado:
    //    a nova tentativa depois de "sem resposta" não duplica). Erro = nada gravado (transação):
    //    mostra a mensagem e deixa tentar de novo. Sem a 090 (`via: 'antigo'`) segue em passos.
    //    110: antes de gravar, simula no banco e mostra o resumo (datas, valores, comissão de cada
    //    profissional no mês atual); "Confirmar" chama de novo com `confirmado`.
    try {
      const payload = montarPayloadEdicao({
        comandaId, empresaId, desconto: descontoN,
        itens: itens.map(i => (i.tipo === 'agendamento' ? i : { ...i, item_id: i.item_id ?? i.uid })),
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
      const r = await editarComandaNoBanco(supabase, payload);
      setResumoAlteracao(null);
      if (r.via === 'funcao') { concluirEdicao(); recarregarDia(); return; }
    } catch (e) {
      setResumoAlteracao(null);
      setErro(mensagemFalhaGravacao(e, 'salvar a comanda'));
      setFechando(false);
      recarregarSaldoAposErro(e);
      return;
    }

    // Caminho antigo (sem a 090) não usa saldo: nada foi gravado; tira o split e pede outra forma.
    if (splitsNumericos.some(sp => sp.metodo === 'saldo' && sp.valor > 0)) {
      setSemFuncaoSaldo(true);
      setErro(MSG_SALDO_SEM_FUNCAO);
      setFechando(false);
      return;
    }

    // Qualquer falha trava o Salvar (cargaFalhou), igual ao `falhar` do app: parte pode já ter
    // sido gravada e `itensOriginais` (base do diff) ficou velho — um segundo "Salvar" reinseriria
    // extras e comissões. É preciso reabrir a comanda.
    const falhar = (msg: string) => {
      setCargaFalhou(true);
      setErro(`${msg} Feche e abra a comanda de novo para conferir.`);
      setFechando(false);
    };

    // Ordem:
    // 1) itens extras por diferença — PRIMEIRO, porque é a etapa que o trigger da 085 pode
    //    recusar ('Comissão deste serviço já foi paga'): a recusa aborta antes de mexer no
    //    total/desconto da comanda e nos valores dos atendimentos;
    // 2) UPDATE da comanda (com .select: RLS barrando devolve 0 linhas sem erro);
    // 3) valores dos atendimentos; 4) apagar + reinserir pagamentos (sempre por último).
    // Cada DELETE é conferido (conferirDeleteVazio) — sem a policy da migration 075 o DELETE
    // de `pagamentos` falha em silêncio e os splits duplicariam a cada save.

    // 1. Itens extras por diferença: a comissão do serviço extra mora no item (085), então
    //    apagar e reinserir recriaria a comissão (ou falharia se já paga).
    const { inserir, atualizar, apagar } = diffItensComanda(itensOriginais, itens
      .filter(i => i.tipo !== 'agendamento')
      .map(i => ({ item_id: i.item_id, tipo: i.tipo as 'servico' | 'produto' | 'pacote', descricao: i.descricao,
        servico_id: i.servico_id, produto_id: i.produto_id, pacote_id: i.pacote_id,
        profissional_id: i.profissional_id ?? null, quantidade: i.quantidade, valor: i.valor })));

    for (const id of apagar) {
      const { data, error } = await supabase.from('comanda_itens').delete().eq('id', id).select('id');
      if (error || !data || data.length === 0) { falhar(mensagemErroBanco(error, 'remover o item da comanda')); return; }
    }
    for (const u of atualizar) {
      const { data, error } = await supabase.from('comanda_itens')
        .update({ valor_unit: u.valor_unit, quantidade: u.quantidade, profissional_id: u.profissional_id })
        .eq('id', u.item_id).select('id');
      if (error || !data || data.length === 0) { falhar(mensagemErroBanco(error, 'salvar o item da comanda')); return; }
    }
    if (inserir.length > 0) {
      const { error } = await supabase.from('comanda_itens').insert(inserir.map(i => ({
        comanda_id: comandaId, empresa_id: empresaId, tipo: i.tipo, descricao: i.descricao,
        servico_id: i.servico_id ?? null, produto_id: i.produto_id ?? null, pacote_id: i.pacote_id ?? null,
        profissional_id: i.profissional_id ?? null, quantidade: i.quantidade, valor_unit: i.valor,
      })));
      if (error) { falhar(mensagemErroBanco(error, 'salvar os itens da comanda')); return; }
    }

    // 2. Comanda
    const { data: cmdAtualizada, error: errCmd } = await supabase.from('comandas')
      .update({ valor_total: subtotal, desconto: descontoN + descontoReservaAplicado, desconto_reserva: descontoReservaAplicado })
      .eq('id', comandaId).select('id');
    if (errCmd || !cmdAtualizada || cmdAtualizada.length === 0) {
      falhar(mensagemErroBanco(errCmd, 'salvar a comanda')); return;
    }

    // 3. Persiste o valor editado dos procedimentos no próprio atendimento
    //    (dispara o trigger de sincronização da comissão — migration 075).
    const errValor = await persistirValoresAgendamento();
    if (errValor) { falhar(errValor); return; }

    // 4. Troca os pagamentos: apaga, confere que apagou, reinsere pela regra única
    //    (total R$0 sem pagamento → Cortesia R$0; reabertos mantêm taxa e data — montarPagamentos)
    await supabase.from('pagamentos').delete().eq('comanda_id', comandaId);
    const errPagDel = await conferirDeleteVazio('pagamentos', comandaId);
    if (errPagDel) { falhar(errPagDel); return; }

    if (empresaId) {
      const linhasPag = montarPagamentos(splitsNumericos, { empresaId, comandaId, config, total: resumo.total });
      if (linhasPag.length > 0) {
        const { error: errPag } = await supabase.from('pagamentos').insert(linhasPag);
        if (errPag) { falhar(`${mensagemErroBanco(errPag, 'salvar a comanda')} A comanda ficou sem pagamento — lance o pagamento de novo.`); return; }
      }
    }

    concluirEdicao();
  }

  /** Cartão do fechamento para a tentativa pendente: dia exibido + cartão (`cliente|aberta` se repete entre dias). */
  function cartaoDoFechamento(c: ClienteComanda): string {
    return `${chaveDiaExibido(dataComanda)}|${c.chave}`;
  }

  /** Tira a tentativa pendente do cartão (resolvida: gravou, erro definitivo ou conferida). */
  function resolverPendente(cartao: string) {
    setPendentes(prev => {
      if (!(cartao in prev)) return prev;
      const resto = { ...prev };
      delete resto[cartao];
      return resto;
    });
  }

  /**
   * "Recarregar" da tentativa que ficou sem resposta: confere no banco (só leitura) se a comanda
   * daquela chave existe. Gravou → relê o dia, fecha o painel e avisa; não gravou → libera (a
   * próxima tentativa usa chave nova). Erro na conferência mantém a pendência.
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
      setErro('');
      if (gravou) {
        setClienteSel(null);
        setComandaExistenteId(null);
        setToast(AVISO_COMANDA_JA_GRAVADA);
        recarregarDia();
        fetchBacklog();
      }
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível conferir a comanda.');
    } finally {
      setConferindoPendente(false);
    }
  }

  /** Pós-sucesso da edição (função 090 ou caminho antigo): tela de sucesso com o recibo e backlog. */
  function concluirEdicao() {
    setFechando(false);
    const nomeCliente = clienteSel?.nome ?? '—';
    const telefoneCliente = clienteSel?.telefone;
    const reciboItens = [...itens];
    const reciboSplits = splitsParaRecibo();
    const reciboDesconto = descontoN;
    const reciboDescontoReserva = descontoReservaAplicado;
    setClienteSel(null);
    setComandaExistenteId(null);
    setSucesso({ nome: nomeCliente, valor: total, telefone: telefoneCliente, itens: reciboItens, splits: reciboSplits, desconto: reciboDesconto, descontoReserva: reciboDescontoReserva, data: new Date() });
    fetchBacklog();
  }

  // ── Itens: adicionar/remover
  function adicionarServico(servicoId: string) {
    const s = servicos.find(x => x.id === servicoId);
    if (!s) return;
    setItens(prev => [...prev, {
      uid: uidNovo(), tipo: 'servico', descricao: s.nome, valor: s.preco, quantidade: 1, servico_id: s.id,
    }]);
  }
  function adicionarPacote(pacoteId: string) {
    const p = pacotesCat.find(x => x.id === pacoteId);
    if (!p) return;
    setItens(prev => [...prev, {
      uid: uidNovo(), tipo: 'pacote', descricao: p.nome, valor: p.preco, quantidade: 1, pacote_id: p.id,
    }]);
  }
  function adicionarProduto(prodId: string) {
    const p = produtos.find(x => x.id === prodId);
    if (!p) return;
    setItens(prev => [...prev, {
      uid: uidNovo(), tipo: 'produto', descricao: p.nome, valor: p.preco_venda, quantidade: 1, produto_id: p.id,
    }]);
  }
  /**
   * Remove o item depois da saída da linha (180ms): a linha fecha a própria altura em vez de
   * sumir de uma vez. Durante a saída ela não recebe clique (`.bm-linha-sai`).
   */
  function removerItem(u: string) {
    if (saindoUids.includes(u)) return;
    setSaindoUids(prev => [...prev, u]);
    window.setTimeout(() => {
      setItens(prev => prev.filter(i => i.uid !== u));
      setSaindoUids(prev => prev.filter(x => x !== u));
    }, DURACAO.saida);
  }
  /** Vincula um atendimento a uma sessão de um pacote já ativo do cliente — zera o(s) item(ns) daquele atendimento. */
  function vincularPacote(agendamentoId: string, pacoteClienteId: string) {
    setPacoteLinks(prev => ({ ...prev, [agendamentoId]: pacoteClienteId }));
    setItens(prev => prev.map(i => i.agendamento_id === agendamentoId ? { ...i, valor: 0 } : i));
  }

  /**
   * Desfaz o vínculo — restaura o valor de tabela do atendimento. Quando o agendamento já
   * chegou na comanda com `pacote_cliente_id` gravado no banco (vínculo feito lá na Agenda),
   * simplesmente REMOVER a chave de `pacoteLinks` não basta: `agruparValoresPorAgendamento`
   * trataria como "nunca mencionado" e não escreveria nada no UPDATE, deixando o vínculo
   * antigo — e o trigger de consumo de sessão — intactos no banco. Por isso grava `null`
   * explícito, que persistirValoresAgendamento agora sabe distinguir de "ausente" e grava
   * como limpeza real da coluna.
   */
  function desvincularPacote(agendamentoId: string) {
    setPacoteLinks(prev => ({ ...prev, [agendamentoId]: null }));
    // Na edição o valor gravado do atendimento coberto é R$ 0,00: volta ao preço de tabela do serviço.
    setItens(prev => comandaExistenteId
      ? restaurarValoresPeloCatalogo(prev, [agendamentoId], id => servicos.find(s => s.id === id)?.preco)
      : restaurarValoresAtendimentos(prev, [agendamentoId]));
  }

  /** Volta as linhas dos atendimentos `ids` ao valor de tabela (por linha no multi-serviço, total no legado). */
  function restaurarValoresAtendimentos(prev: ComandaItem[], ids: string[]): ComandaItem[] {
    return prev.map(i => {
      if (!i.agendamento_id || !ids.includes(i.agendamento_id)) return i;
      const ag = agDia.find(a => a.id === i.agendamento_id);
      if (!ag) return i;
      if (i.ag_servico_id) {
        const s = (ag.agendamento_servicos ?? []).find(x => x.id === i.ag_servico_id);
        return s && i.valor !== s.valor ? { ...i, valor: s.valor } : i;
      }
      return i.valor !== ag.valor ? { ...i, valor: ag.valor } : i;
    });
  }

  // A7: atendimento que chegou vinculado (banco/Agenda) a um pacote que NÃO cobre todos os serviços
  // (ou com linha sem servico_id) não é zerado: as linhas ficam com o valor normal, o selo mostra o
  // aviso e o fechamento fica bloqueado até "Desvincular". Só na comanda nova (edição: vínculo só
  // leitura) e só com o pacote na lista carregada — fora dela não dá para saber a cobertura.
  const atendimentosPacoteParcial = comandaExistenteId
    ? []
    : vinculosPacoteSemCobertura(itensLancados, pacoteLinks, pacotesClienteAtivos);
  const itens = atendimentosPacoteParcial.length
    ? restaurarValoresAtendimentos(itensLancados, atendimentosPacoteParcial)
    : itensLancados;
  // Lista de pacotes ainda carregando (ou com erro) e atendimento vinculado: não dá para saber a
  // cobertura — bloqueia também, para nunca fechar um atendimento zerado às cegas.
  const bloqueioCargaPacote = comandaExistenteId ? null : bloqueioCargaPacotes(estadoPacotes, itens, pacoteLinks);
  const bloqueioPacoteParcial = bloqueioCargaPacote
    ?? (atendimentosPacoteParcial.length > 0 ? MOTIVO_FECHAR_PACOTE_PARCIAL : null);

  // Mesma leitura de valor dos pagamentos (parseValorBR): '1.234,56' não vira 1,234.
  // Texto sem nenhum dígito mantém o valor anterior; '0' zera de propósito.
  function atualizarValor(u: string, v: string) {
    if (!/\d/.test(v)) return;
    const n = parseValorBR(v);
    setItens(prev => prev.map(i => i.uid === u ? { ...i, valor: n } : i));
  }
  /** Quantidade digitada; pacote é vendido por unidade (inteiro, mínimo 1 — o banco recusa fração). */
  function atualizarQtd(u: string, v: string) {
    const n = parseValorBR(v);
    setItens(prev => prev.map(i => {
      if (i.uid !== u) return i;
      if (i.tipo === 'pacote') return { ...i, quantidade: Math.max(1, Math.round(n) || 1) };
      return { ...i, quantidade: n > 0 ? n : 1 };
    }));
  }
  /**
   * "Profissional (opcional)" no seletor vem como '' — vira `undefined` (gravado como null),
   * igual ao app. '' numa coluna uuid quebraria o INSERT/UPDATE do item.
   */
  function atualizarProfissional(u: string, profId: string) {
    const m = membros.find(x => x.id === profId);
    setItens(prev => prev.map(i =>
      i.uid === u ? { ...i, profissional_id: profId || undefined, profissional: m?.nome } : i
    ));
  }

  // ── Totais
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
  // Ajusta o saldo antes de exibir o novo total. Registra os limites da última conferência
  // para não desfazer valores digitados nem aumentar um saldo manual já limitado antes.
  const [limitesConferidos, setLimitesConferidos] = useState({ tetoSaldo, totalAntesDoSaldo, saldoEditado, podeUsarSaldo });
  if (!Object.is(limitesConferidos.tetoSaldo, tetoSaldo) ||
    !Object.is(limitesConferidos.totalAntesDoSaldo, totalAntesDoSaldo) ||
    limitesConferidos.saldoEditado !== saldoEditado || limitesConferidos.podeUsarSaldo !== podeUsarSaldo) {
    setLimitesConferidos({ tetoSaldo, totalAntesDoSaldo, saldoEditado, podeUsarSaldo });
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
  }

  // Splits já convertidos em número (aceita '10,50', '10.50', '1.234,56', 'R$ 10,00')
  const splitsNumericos = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({
    subtotal, desconto: descontoN, erroDesconto, descontoReserva: descontoReservaAplicado, splits: splitsNumericos,
  });
  const { total, recebido, falta, troco } = resumo;
  // 109: troco como saldo e repasse da taxa
  const podeGuardarTroco = regrasSaldo.disponivel && regrasSaldo.aceitaTroco && !!clienteSel && clienteSel.id !== '__sem__' && troco > 0.01;
  const guardarTroco = podeGuardarTroco && trocoParaSaldo;
  const acrescimoTotal = Math.round(splitsNumericos.reduce((s, x) => {
    const cartao = x.metodo === 'credito' || x.metodo === 'debito';
    return s + (cartao && x.repassarTaxa && regrasSaldo.repassePermitido ? acrescimoRepasse(x.valor, taxaDoSplit(x, config)) : 0);
  }, 0) * 100) / 100;
  // Taxas de reserva não lidas + comanda com atendimento: o desconto da reserva sairia R$ 0
  // (cobrança a mais). Bloqueia fechar/salvar até recarregar — mesma regra do app.
  const bloqueioTaxaReserva = erroTaxasReserva && agendamentoIdsNaComanda.length > 0
    ? `Não foi possível ler as taxas de reserva pagas — sem elas o desconto da reserva sairia R$ 0. Tente de novo antes de fechar. (${erroTaxasReserva})`
    : null;

  /**
   * Pagamentos do recibo/tela de sucesso: os lançados; com a Cortesia automática (total R$ 0
   * sem pagamento — a mesma linha que montarPagamentos grava) mostra "Cortesia R$ 0,00".
   */
  function splitsParaRecibo(): Split[] {
    const lancados = splits.filter(s => parseValorBR(s.valor) > 0);
    if (lancados.length === 0 && resumo.cortesiaAutomatica) return [{ metodo: 'cortesia', valor: '0,00' }];
    return [...splits];
  }

  // ── Splits de pagamento
  function adicionarSplit(metodo: string) {
    const valorPre = falta;
    const cartao = metodo === 'credito' || metodo === 'debito';
    setSplits(prev => [...prev, {
      metodo,
      valor: valorPre > 0 ? valorPre.toFixed(2).replace('.', ',') : '',
      ...(cartao ? {
        maquininhaId: maquininhaPadrao(config)?.id ?? null,
        ...(regrasSaldo.repassePermitido && regrasSaldo.repassePadrao ? { repassarTaxa: true } : {}),
      } : {}),
    }]);
  }
  function atualizarSplitRepasse(idx: number, repassarTaxa: boolean) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, repassarTaxa } : s));
  }
  function atualizarSplit(idx: number, valor: string) {
    setSplits(prev => prev.map((s, i) => {
      if (i !== idx) return s;
      if (s.metodo !== 'saldo') return { ...s, valor };
      // Saldo: limitado ao disponível e ao total a pagar
      return { ...s, valor: parseValorBR(valor) > tetoSaldo + 0.005 ? valorParaCampo(tetoSaldo) : valor };
    }));
    if (splits[idx]?.metodo === 'saldo') setSaldoEditado(true);
  }
  function removerSplit(idx: number) {
    if (splits[idx]?.metodo === 'saldo') setSaldoEditado(true);
    setSplits(prev => prev.filter((_, i) => i !== idx));
  }
  /** "Não usar saldo": tira o split de saldo e para de recriá-lo. */
  function naoUsarSaldo() {
    setSaldoEditado(true);
    setSplits(prev => prev.filter(s => s.metodo !== 'saldo'));
  }
  /** "Usar saldo": volta o split de saldo automático. */
  function usarSaldo() { setSaldoEditado(false); }
  /** Depois de um erro do banco (ex.: "Saldo da cliente insuficiente"), relê o saldo. */
  function recarregarSaldoAposErro(e: unknown) {
    // Sem resposta: pode ter gravado; reler mudaria o split e a chave da nova tentativa (gravaria em dobro).
    if (e instanceof ErroGravacaoComanda && e.semResposta) return;
    if (clienteSel && clienteSel.id !== '__sem__') carregarSaldo(clienteSel.id, aberturaRef.current, true);
  }
  function atualizarSplitBandeira(idx: number, bandeira: string) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, bandeira } : s));
  }
  function atualizarSplitParcelas(idx: number, parcelas: number) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, parcelas } : s));
  }
  /** Troca a maquininha; se ela aceita menos parcelas que as escolhidas, ajusta para o máximo dela. */
  function atualizarSplitMaquininha(idx: number, maquininhaId: string) {
    const maq = config.maquininhas.find(m => m.id === maquininhaId);
    setSplits(prev => prev.map((s, i) => {
      if (i !== idx) return s;
      const parcelas = maq && (s.parcelas ?? 1) > maq.maxParcelas ? maq.maxParcelas : s.parcelas;
      return { ...s, maquininhaId, parcelas };
    }));
  }
  /** Maquininha efetiva do split: a escolhida (se existir na configuração) ou a padrão. */
  function maquininhaDoSplit(s: Split) {
    return config.maquininhas.find(m => m.id === s.maquininhaId) ?? maquininhaPadrao(config);
  }

  // ── Fechar / salvar comanda
  async function fecharComanda() {
    if (!clienteSel || !empresaId || fechando) return;
    // Mesma regra do botão: total coberto (troco permitido; R$0 = cortesia) e desconto ≤ subtotal.
    if (!resumo.podeFechar) { setErro(resumo.motivo ?? 'Não foi possível fechar a comanda.'); return; }
    if (bloqueioTaxaReserva) { setErro(bloqueioTaxaReserva); return; }
    if (!configPronta) { setErro('Aguarde: carregando as taxas dos cartões.'); return; }
    if (comandaExistenteId) { await editarComanda(comandaExistenteId); return; }
    // A7: pacote vinculado que não cobre o atendimento inteiro — desvincular antes de fechar.
    if (bloqueioPacoteParcial) { setErro(bloqueioPacoteParcial); return; }
    // Comanda desta cliente criada e não terminada nesta tela: nada de um segundo INSERT.
    if (comandasParciais[clienteSel.id]) { setErro(AVISO_COMANDA_PARCIAL); return; }
    // Sem `pacotes.vender` o banco recusaria o INSERT em pacote_clientes depois de a
    // comanda já ter sido criada — barra antes de gravar qualquer coisa.
    // O pacote "a cobrar" (já vendido) exige só comanda.fechar.
    if (!podeVenderPacote && exigeVenderPacote(itens)) {
      setErro('Você não tem permissão para vender pacotes. Remova o pacote da comanda para fechar.');
      return;
    }
    setFechando(true); setErro('');

    // 0. Tudo ou nada pela função `fechar_comanda` (090): comanda, atendimentos, extras, pacotes,
    //    estoque, vendas e pagamentos numa transação. Chave (`comanda_id`) nova a cada tentativa;
    //    só depois de "sem resposta" e com o MESMO conteúdo reaproveita a da tentativa pendente (se a
    //    1ª gravou, a função devolve a mesma comanda). Conteúdo alterado com pendente: bloqueia e
    //    manda conferir (Recarregar) — a mesma chave devolveria a gravação antiga como sucesso.
    //    Duplicidade (outra aba/aparelho) é recusada pelo banco ("já teve a comanda fechada"). Linha
    //    de multi-serviço tirada da comanda vai com R$ 0 (M7). Sem a 090 → caminho antigo abaixo.
    const c = clienteSel;
    const cartao = cartaoDoFechamento(c);
    const payload = montarPayloadFechamento({
      comandaId: '',
      empresaId, clienteId: c.id, desconto: descontoN,
      itens: completarLinhasTiradas(itens, c.agendamentos),
      pacoteLinks, splits: splitsNumericos, config,
      trocoParaSaldo: guardarTroco,
    });
    const assinatura = assinaturaGravacao(payload);
    const chave = chaveDaTentativa(pendentes[cartao] ?? null, cartao, assinatura);
    if (!chave) { setErro(AVISO_REPETIR_ALTERADO); setFechando(false); return; }
    try {
      const r = await fecharComandaNoBanco(supabase, { ...payload, comanda_id: chave });
      resolverPendente(cartao);
      if (r.via === 'funcao') {
        concluirFechamento(chave, itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!));
        recarregarDia();
        return;
      }
    } catch (e) {
      // "Sem resposta": pode ter gravado — guarda a tentativa (a próxima, igual, repete a chave).
      // Erro definitivo: nada foi gravado com esta chave — a próxima usa chave nova.
      if (e instanceof ErroGravacaoComanda && e.semResposta) {
        setPendentes(prev => ({ ...prev, [cartao]: { chave, assinatura, cartao } }));
      } else {
        resolverPendente(cartao);
      }
      setErro(mensagemFalhaGravacao(e, 'fechar a comanda'));
      setFechando(false);
      // Outra aba/aparelho já fechou: a lista local está velha — relê o dia.
      if (ehComandaJaFechada(e)) recarregarDia();
      // Ex.: "Saldo da cliente insuficiente" (o saldo mudou em outro lugar): relê o disponível.
      recarregarSaldoAposErro(e);
      return;
    }

    // Caminho antigo (sem a 090) não usa saldo: nada foi gravado; tira o split e pede outra forma.
    if (splitsNumericos.some(sp => sp.metodo === 'saldo' && sp.valor > 0)) {
      setSemFuncaoSaldo(true); setErro(MSG_SALDO_SEM_FUNCAO); setFechando(false); return;
    }

    // Caminho antigo (sem a 090): ele venderia um pacote NOVO no lugar do "a cobrar". Pendente só
    // existe com a 096 (que vem depois da 090), então isto não acontece — mas nunca grava em dobro.
    if (itens.some(i => i.pacote_cliente_id)) {
      setErro(MSG_A_COBRAR_SEM_090);
      setFechando(false);
      return;
    }

    // 0. Barra fechamento duplicado: se algum atendimento desta comanda já
    //    ganhou comanda (outra aba, outro aparelho, lista desatualizada),
    //    criar outra geraria pagamento em dobro. Confere no banco, não na
    //    lista local.
    const agIdsNaComanda = itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!);
    if (agIdsNaComanda.length > 0) {
      const { data: jaFechados, error: errCheck } = await supabase.from('agendamentos')
        .select('id').in('id', agIdsNaComanda).not('comanda_id', 'is', null);
      if (errCheck) { setErro(errCheck.message); setFechando(false); return; }
      if (jaFechados && jaFechados.length > 0) {
        setErro(AVISO_COMANDA_JA_FECHADA);
        setFechando(false);
        recarregarDia();
        return;
      }
    }

    // 1. Criar comanda no banco. Id gerado aqui e SEM RETURNING (.select): a policy de SELECT de
    //    comandas só mostra à profissional as comandas ligadas a atendimentos dela, e a comanda
    //    recém-criada ainda não está ligada a nenhum — o RETURNING era recusado (42501, "Você não
    //    tem permissão para fechar a comanda") mesmo com comanda.fechar. profissional_id = quem
    //    fechou deixa a comanda visível para ela (inclusive a comanda só com extras, na edição).
    const comandaId = novoUuid();
    const { error: errComanda } = await supabase
      .from('comandas').insert({
        id:          comandaId,
        profissional_id: meuUserId || null,
        empresa_id:  empresaId,
        clientes_id: clienteSel.id === '__sem__' ? null : clienteSel.id,
        valor_total: subtotal,
        desconto:    descontoN + descontoReservaAplicado,
        desconto_reserva: descontoReservaAplicado,
        status:      'fechada',
        fechada_at:  new Date().toISOString(),
      });

    if (errComanda) {
      setErro(mensagemErroBanco(errComanda, 'fechar a comanda'));
      setFechando(false); return;
    }

    // Ids dos atendimentos que ainda estão na comanda agora.
    const agIds = itens.filter(i => i.agendamento_id).map(i => i.agendamento_id!);
    const pacoteLinksFinal: Record<string, string | null> = { ...pacoteLinks };

    // Falha depois de a comanda já existir. Comanda só com extras não tem atendimento que a
    // "trave" (a checagem de duplicado acima só olha atendimentos): guarda o id e bloqueia
    // um novo fechamento nesta tela, senão venda/estoque/receita seriam lançados de novo.
    const clienteId = clienteSel.id;
    const falharAposCriar = (msg: string) => {
      if (agIds.length === 0) setComandasParciais(prev => ({ ...prev, [clienteId]: comandaId }));
      setErro(msg); setFechando(false);
    };

    // 2. Marcar agendamentos como concluídos + gravar o valor cobrado (e o
    //    vínculo de pacote, se houver) no mesmo UPDATE do status — pra o
    //    trigger trg_gerar_comissao (e o trg_uso_pacote, que também só
    //    dispara nessa transição) já nascerem com o valor e o vínculo
    //    certos. Gravar o vínculo NUM SEGUNDO UPDATE, depois do status já
    //    ter virado 'concluido', faria o trigger de uso de pacote rodar sem
    //    enxergar o vínculo (ele só dispara na transição, não de novo).
    if (agIds.length > 0) {
      const errValor = await persistirValoresAgendamento({ status: 'concluido', comanda_id: comandaId }, pacoteLinksFinal);
      if (errValor) { setErro(errValor); setFechando(false); return; }
    }

    // 3. Inserir itens extras (serviços e produtos manuais)
    const extras = itens.filter(i => i.tipo !== 'agendamento');
    if (extras.length > 0) {
      const { error: errItens } = await supabase.from('comanda_itens').insert(
        extras.map(i => ({
          comanda_id:      comandaId,
          empresa_id:      empresaId,
          tipo:            i.tipo,
          descricao:       i.descricao,
          servico_id:      i.servico_id ?? null,
          produto_id:      i.produto_id ?? null,
          pacote_id:       i.pacote_id ?? null,
          profissional_id: i.profissional_id ?? null,
          quantidade:      i.quantidade,
          valor_unit:      i.valor,
        }))
      );
      if (errItens) { falharAposCriar(mensagemErroBanco(errItens, 'gravar os itens da comanda')); return; }
    }

    // 3d. Vender pacotes adicionados na comanda (gera pacote_clientes para o cliente)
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
        if (errPac) { falharAposCriar(mensagemErroBanco(errPac, 'vender o pacote')); return; }

        // Registra a venda do pacote como faturamento (uma vez, no ato).
        // As sessões consumidas depois NÃO contam como receita.
        const totalPacotes = novasVendas.reduce((s, v) => s + Number(v.valor_pago ?? 0), 0);
        if (totalPacotes > 0) {
          const { error: errVendaPac } = await supabase.from('vendas').insert({
            empresa_id:  empresaId,
            cliente_id:  clienteSel.id,
            valor_total: totalPacotes,
            desconto:    0,
            observacao:  `Pacote(s) via comanda`,
          });
          if (errVendaPac) { falharAposCriar(mensagemErroBanco(errVendaPac, 'registrar a venda do pacote')); return; }
        }
      }
    }

    // 3b. Descontar estoque dos produtos extras
    const extrasProdutos = extras.filter(i => i.tipo === 'produto' && i.produto_id);
    if (extrasProdutos.length > 0) {
      const { error: errEst } = await supabase.from('estoque_movimentos').insert(
        extrasProdutos.map(i => ({
          produto_id: i.produto_id!,
          empresa_id: empresaId,
          tipo:       'saida',
          quantidade: i.quantidade,
          motivo:     `Produto via comanda — ${i.descricao}`,
          // Liga a baixa ao atendimento: é o ramo de RLS que deixa a profissional baixar estoque.
          agendamento_id: agIds[0] ?? null,
        }))
      );
      // Igual ao app: a baixa de estoque só avisa e o fechamento segue — abortar aqui deixaria
      // a comanda pela metade, e a edição não permite refazer produto.
      if (errEst) alert(`Estoque: ${mensagemErroBanco(errEst, 'baixar o estoque dos produtos')}`);
    }

    // 3c. Registrar venda avulsa dos produtos (para histórico do cliente e módulo de vendas)
    if (extrasProdutos.length > 0) {
      const totalProdutos = extrasProdutos.reduce((s, i) => s + i.valor * i.quantidade, 0);
      // Id gerado aqui e INSERT sem .select(): o RETURNING exige o SELECT de vendas, que a
      // profissional sem vendas.acessar não tem — falharia depois da comanda e do estoque gravados.
      const vendaId = novoUuid();
      const { error: errVenda } = await supabase.from('vendas').insert({
        id:          vendaId,
        empresa_id:  empresaId,
        cliente_id:  clienteSel.id === '__sem__' ? null : clienteSel.id,
        valor_total: totalProdutos,
        desconto:    0,
        observacao:  `Via comanda`,
      });
      if (errVenda) { falharAposCriar(mensagemErroBanco(errVenda, 'registrar a venda dos produtos')); return; }

      const { error: errVendaItens } = await supabase.from('venda_itens').insert(
        extrasProdutos.map(i => ({
          empresa_id:     empresaId,
          venda_id:       vendaId,
          produto_id:     i.produto_id!,
          quantidade:     i.quantidade,
          preco_unitario: i.valor,
        }))
      );
      if (errVendaItens) { falharAposCriar(mensagemErroBanco(errVendaItens, 'registrar os itens da venda dos produtos')); return; }
    }

    // 4. Inserir pagamentos pela regra única (montarPagamentos): cartão com
    //    bandeira/parcelas/taxa/líquido; se nenhum split foi lançado e o total
    //    fechou em R$ 0 (sessão de pacote ou desconto de 100%), grava uma
    //    "Cortesia" de R$ 0 — fica claro no relatório de formas de pagamento
    //    que esse fechamento não gerou cobrança nova, sem somar na receita.
    const linhasPag = montarPagamentos(splitsNumericos, { empresaId, comandaId, config, total: resumo.total });
    if (linhasPag.length > 0) {
      const { error: errPag } = await supabase.from('pagamentos').insert(linhasPag);
      if (errPag) { falharAposCriar(mensagemErroBanco(errPag, 'lançar o pagamento')); return; }
    }

    concluirFechamento(comandaId, agIds);
  }

  /** Pós-sucesso do fechamento (função 090 ou caminho antigo): lista local, recibo, próximo e backlog. */
  function concluirFechamento(comandaId: string, agIds: string[]) {
    if (!clienteSel) return;
    setFechando(false);

    // Atualiza lista local — status E comanda_id, senão o atendimento
    // continua aparecendo como comanda aberta (ver marcarAgendamentosFechados).
    setAgDia(prev => marcarAgendamentosFechados(prev, agIds, comandaId));

    // Mostra tela de sucesso com checkmark animado (design Bellamore)
    const nomeCliente = clienteSel.nome;
    const telefoneCliente = clienteSel.telefone;
    const reciboItens = [...itens];
    const reciboSplits = splitsParaRecibo();
    const reciboDesconto = descontoN;
    const reciboDescontoReserva = descontoReservaAplicado;
    setProximoCliente(proximoClienteAberto(clienteSel.chave)?.chave ?? null);
    setClienteSel(null);
    setSucesso({ nome: nomeCliente, valor: total, telefone: telefoneCliente, itens: reciboItens, splits: reciboSplits, desconto: reciboDesconto, descontoReserva: reciboDescontoReserva, data: new Date() });
    fetchBacklog();
  }

  // ── Render ────────────────────────────────────────────────────

  // Confere de novo a fila e o acesso no momento de avançar, inclusive se a permissão mudou.
  const proximoCliente = sucesso && chaveProximoCliente && !loading
    ? clientesDia.find(c => c.chave === chaveProximoCliente && c.comandaId === null && !bloqueioCartao(c))
    : null;
  const mostrarDetalhe = !!(clienteSel || sucesso);
  const teclado = useTecladoComanda({
    chave: clienteSel?.chave, recibo: !!sucesso, ocupada: fechando || conferindoPendente,
    semana: view === 'semana', mostrarSemana: setView, limparBusca: () => setBuscaCliente(''),
    quantidadePagamentos: splits.length,
  });
  return (
    <div ref={teclado.painel} onKeyDown={teclado.navegar}
      className={`bm-page flex gap-0 -mx-4 lg:-mx-8 overflow-hidden bm-comanda-shell ${clienteSel ? '' : 'bm-comanda-com-faixa'}`}>
      <Suspense fallback={null}>
        <AtalhoAtendimento pronto={!loading && !!meuUserId && !!empresaId} abrir={abrirAtendimento} />
      </Suspense>
      {toast && (
        <div role="status" className="bm-entra-aviso-topo fixed top-4 left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] bg-primary text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2 pointer-events-none">
          <Info size={15}/>{toast}
        </div>
      )}

      {/* ════ PAINEL ESQUERDO — clientes do dia ════ */}
      <div className={`${mostrarDetalhe ? 'hidden lg:flex' : 'flex'} lg:w-[20rem] xl:w-[21rem] w-full flex-shrink-0 border-r border-border flex-col bg-bg`}>
        {/* Header — título + toggle + week strip */}
        <div className="px-3 pt-3 pb-2 border-b border-border flex-shrink-0">
          {/* Linha 1: título + olho no canto (padrão do dono, 2026-12) */}
          <div className="bm-faixa-comanda flex items-start justify-between gap-3 mb-2">
            <div className="min-w-0">
              <MigalhaSetor rotulo={format(dataComanda, "EEE, d 'de' MMMM", { locale: ptBR })} />
              <h1 className="bm-faixa-titulo text-[22px] lg:text-[24px]" style={{ fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.15 }}>Comandas</h1>
            </div>
            <span className="bm-faixa-acoes"><PrivacyToggle /></span>
          </div>
          {/* Linha 2: Semana/Mês no seletor segmentado padrão */}
          <div className="bm-comanda-view-toggle mb-2">
            <SmoothTabs
              variant="pill"
              tabs={[{ key: 'semana', label: 'Semana' }, { key: 'mes', label: 'Mês' }]}
              fundo="neutro"
              active={view}
              onChange={key => setView(key as 'semana' | 'mes')}
            />
          </div>

          {/* Week strip — só visível no modo Semana */}
          {view === 'semana' && <div className="overflow-x-auto">
            <div className="flex items-center gap-0.5">
              <button type="button" aria-label="Dia anterior" onClick={() => navDia(-1)}
                className="w-7 h-7 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-surface flex-shrink-0 transition">
                <ChevronLeft size={14}/>
              </button>
              <div className="flex gap-0.5 flex-1 justify-between">
                {semana.map(d => {
                  const sel = isSameDay(d, dataComanda);
                  const hj  = chaveDiaExibido(d) === hojeBRT();
                  return (
                    <button key={d.toISOString()} type="button" onClick={() => selecionarDia(d)}
                      aria-label={format(d, "EEEE, d 'de' MMMM", { locale: ptBR })} aria-pressed={sel}
                      className="flex flex-col items-center rounded-lg py-1.5 flex-1 transition"
                      style={{ background: sel ? 'var(--color-primary)' : 'transparent' }}>
                      <span style={{ fontSize: 10, fontWeight: 500, color: sel ? 'rgba(255,255,255,0.75)' : 'var(--color-ink3)', marginBottom: 1 }}>{DIAS[d.getDay()]}</span>
                      <span className="tabular-nums" style={{ fontSize: 13.5, fontWeight: 600, color: sel ? '#fff' : hj ? 'var(--color-rose)' : 'var(--color-ink)' }}>{format(d, 'd')}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" aria-label="Próximo dia" onClick={() => navDia(1)}
                className="w-7 h-7 rounded-[10px] flex items-center justify-center text-text-3 hover:bg-surface flex-shrink-0 transition">
                <ChevronRight size={14}/>
              </button>
            </div>
          </div>}

          {/* Alerta — comandas não fechadas (qualquer dia, não só o selecionado) */}
          {verTodas && membros.length > 0 && (
            <div className="mt-2">
              <SearchSelect
                options={[{ value: '', label: 'Todas as profissionais' }, ...membros.map(m => ({ value: m.id, label: m.nome }))]}
                value={profFiltro}
                onChange={escolherProfFiltro}
                placeholder="Profissional: Todas"
                variante="filtro"
              />
            </div>
          )}
          {/* Total do dia: segue a profissional do filtro, com o total do salão ao lado. */}
          {!loading && (
            <div className="mt-2 rounded-[10px] bg-surface border border-border px-3.5 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[12.5px] font-medium text-text-3 break-words">
                  Total do dia{totalDiaProf !== null && nomeProfFiltro ? ` · ${nomeProfFiltro}` : ''}
                </p>
                <p className="text-[17px] font-bold whitespace-nowrap" style={{ color: (totalDiaProf ?? totalDia) > 0 ? 'var(--color-ink)' : 'var(--color-ink4)', letterSpacing: '-0.01em' }}>
                  <Secret>{fmtBRL(totalDiaProf ?? totalDia)}</Secret>
                </p>
              </div>
              {totalDiaProf !== null && (
                <>
                  <div className="h-1.5 rounded-full mt-2 overflow-hidden" style={{ background: 'var(--color-bg2)' }}>
                    <div className="h-full rounded-full" style={{ width: `${totalDia > 0 ? Math.min(100, Math.round((totalDiaProf / totalDia) * 100)) : 0}%`, background: 'var(--color-green)' }}/>
                  </div>
                  <p className="text-[11.5px] text-text-3 mt-1.5">
                    <Secret>{totalDia > 0 ? Math.round((totalDiaProf / totalDia) * 100) : 0}% do dia</Secret> · Total do salão{' '}
                    <strong className="text-text"><Secret>{fmtBRL(totalDia)}</Secret></strong>
                  </p>
                </>
              )}
            </div>
          )}
          {view !== 'mes' && (
            <div data-busca-comanda title="Alt+Shift+B · Use as setas para escolher uma cliente e Enter para abrir">
              <BarraBusca valor={buscaCliente} onChange={setBuscaCliente} placeholder="Buscar cliente ou serviço"
                ariaLabel="Buscar cliente na comanda" className="mt-2"/>
              <span role="status" className="sr-only">
                {!loading && `${clientesVisiveis.length} resultados. Use as setas para escolher uma cliente e Enter para abrir.`}
              </span>
            </div>
          )}
          {backlogVisivel.length > 0 && (
            <button
              onClick={() => selecionarDia(backlogVisivel[0].data)}
              className="press w-full flex items-center gap-2 mt-2 px-3 py-2 rounded-lg text-left"
              style={{ background: 'var(--color-rose-soft)', border: '1px solid rgba(212,96,138,0.25)' }}>
              <AlertCircle size={14} style={{ color: 'var(--color-rose)', flexShrink: 0 }} strokeWidth={2.5}/>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-rose)', lineHeight: 1.3 }}>
                {backlogVisivel.length === 1 ? '1 comanda não fechada' : `${backlogVisivel.length} comandas não fechadas`}
                {' · mais antiga '}{format(backlogVisivel[0].data, 'dd/MM')}
              </span>
            </button>
          )}
        </div>

        {/* Conteúdo: lista de clientes ou calendário mensal */}
        <div className="flex-1 overflow-y-auto">
          {view === 'mes' ? (
            /* ── Visão mensal ── */
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <button type="button" aria-label="Mês anterior" onClick={() => navMes(-1)} className="w-7 h-7 rounded-lg flex items-center justify-center text-text-3 hover:bg-surface transition"><ChevronLeft size={14}/></button>
                <p className="text-xs font-bold text-text-2 capitalize">{format(dataComanda, 'MMMM yyyy', { locale: ptBR })}</p>
                <button type="button" aria-label="Próximo mês" onClick={() => navMes(1)} className="w-7 h-7 rounded-lg flex items-center justify-center text-text-3 hover:bg-surface transition"><ChevronRight size={14}/></button>
              </div>
              <div className="grid grid-cols-7 gap-0.5 mb-1">
                {DIAS.map(d => <div key={d} className="text-center text-[9px] font-semibold text-text-4 py-1">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {eachDayOfInterval({
                  start: startOfWeek(startOfMonth(dataComanda), { weekStartsOn: 0 }),
                  end: (() => { const e = new Date(startOfWeek(startOfMonth(dataComanda), { weekStartsOn: 0 })); e.setDate(e.getDate() + 41); return e; })(),
                }).map(d => {
                  const key    = format(d, 'yyyy-MM-dd');
                  const count  = agsMes.get(key) ?? 0;
                  const sel    = isSameDay(d, dataComanda);
                  const hj     = chaveDiaExibido(d) === hojeBRT();
                  const dMes   = isSameMonth(d, dataComanda);
                  return (
                    <div key={key} className="relative">
                      <button type="button" onClick={() => selecionarDia(d)} aria-pressed={sel}
                        aria-label={format(d, "EEEE, d 'de' MMMM", { locale: ptBR })}
                        className={`w-full aspect-square flex items-center justify-center rounded-lg text-xs font-bold transition
                          ${sel ? 'bg-primary text-white' : hj ? 'bg-primary-soft text-primary' : dMes ? 'hover:bg-surface text-text-2' : 'text-text-4 hover:bg-surface'}`}>
                        {format(d, 'd')}
                      </button>
                      {count > 0 && !sel && (
                        <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent pointer-events-none"/>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : loading ? (
            <div className="p-3 flex flex-col gap-2">
              {[1, 2, 3, 4].map(i => <Sk key={i} className="h-16 rounded-[10px]" />)}
            </div>
          ) : clientesVisiveis.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6 py-8">
              <Receipt size={28} className="text-text-4 mb-2" />
              <p className="text-sm text-text-3">
                {buscaCliente.trim() ? `Nenhuma cliente encontrada para “${buscaCliente.trim()}”`
                  : diaComanda === hojeBRT() ? 'Nenhum atendimento hoje' : 'Nenhum atendimento neste dia'}
              </p>
            </div>
          ) : (
            <div className="p-2.5 flex flex-col gap-1.5">
              {[...clientesVisiveis.filter(c => c.comandaId === null), ...clientesVisiveis.filter(c => c.comandaId !== null)].map((cliente, idx, lista) => {
                const ativo  = clienteSel?.chave === cliente.chave;
                const jaFeita = cliente.comandaId !== null;
                // Comanda já fechada só reabre para quem pode editá-la; senão o card fica sem ação.
                const bloqueio = bloqueioCartao(cliente);
                const primeiroAg = cliente.agendamentos[0];
                // Abertas primeiro, como cartões; fechadas depois, em cinza, sob um rótulo próprio.
                const nAbertas = lista.filter(c => c.comandaId === null).length;
                const rotuloGrupo = idx === 0 && !jaFeita
                  ? `A fechar · ${nAbertas}`
                  : jaFeita && (idx === 0 || lista[idx - 1].comandaId === null)
                  ? `Fechadas · ${lista.length - nAbertas}`
                  : null;
                return (
                  <Fragment key={cliente.chave}>
                  {rotuloGrupo && (
                    <p className={`px-1 text-[11.5px] font-semibold text-text-3 ${idx > 0 ? 'mt-3' : ''} mb-0.5`}>{rotuloGrupo}</p>
                  )}
                  <button type="button" data-cliente-comanda={cliente.chave} aria-current={ativo ? 'true' : undefined}
                    onClick={evento => {
                      // Retomar a mesma cliente pela busca conserva os valores já digitados.
                      if (ativo && evento.detail === 0) return teclado.focarEditor('itens');
                      if (jaFeita) abrirComandaFechada(cliente);
                      else abrirComanda(cliente);
                    }}
                    disabled={!!bloqueio || fechando || conferindoPendente}
                    title={bloqueio}
                    className={`w-full text-left transition-colors ${
                      jaFeita
                        ? `rounded-lg px-2.5 py-1.5 ${ativo ? 'bg-surface ring-1 ring-[var(--color-border)]' : 'hover:bg-surface'}`
                        : `rounded-[10px] px-3 py-2.5 bg-surface border shadow-[0_1px_2px_rgba(20,16,26,0.04)] ${
                            ativo ? 'border-[var(--color-primary)] ring-1 ring-[var(--color-primary)]' : 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
                          }`
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`${jaFeita ? 'w-7 h-7 text-[11px]' : 'w-9 h-9 text-xs'} rounded-full flex items-center justify-center font-semibold flex-shrink-0`}
                        style={jaFeita
                          ? { background: 'var(--color-bg2)', color: 'var(--color-text-4)' }
                          : { background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                        <Retrato nome={cliente.nome}/>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`break-words ${jaFeita ? 'text-[13px] font-medium text-text-3' : 'text-[14px] font-semibold text-text'}`}>{cliente.nome}</p>
                        <p className={`text-[12px] break-words ${jaFeita ? 'text-text-4' : 'text-text-2'}`}>
                          {!primeiroAg ? 'Só produtos/serviços extras' : <>
                            {fmtHora(primeiroAg.data_hora_inicio)} · {
                              (primeiroAg.agendamento_servicos ?? []).length > 0
                                ? [...(primeiroAg.agendamento_servicos ?? [])].sort((a, b) => a.ordem - b.ordem).map(s => s.servico?.nome).filter(Boolean).join(' + ')
                                : primeiroAg.servico?.nome ?? '—'
                            }
                          </>}
                        </p>
                      </div>
                      {jaFeita ? (
                        <div className="flex items-center gap-1 flex-shrink-0 text-text-4">
                          <Check size={12} strokeWidth={2.5}/>
                          <span className="text-[11px] font-medium">Fechada</span>
                        </div>
                      ) : (
                        <ChevronRight size={15} className="text-primary flex-shrink-0"/>
                      )}
                    </div>
                    {/* Badges de agendamentos */}
                    {cliente.agendamentos.length > 1 && (
                      <div className="flex gap-1 mt-2 flex-wrap">
                        {cliente.agendamentos.map(ag => (
                          <span key={ag.id}
                            className={`text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded-[5px] ${STATUS_COR[ag.status] ?? 'bg-bg text-text-3'}`}>
                            {fmtHora(ag.data_hora_inicio)}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                  </Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ════ PAINEL DIREITO — comanda ════ */}
      <div className={`${mostrarDetalhe ? 'flex' : 'hidden lg:flex'} flex-1 flex-col overflow-hidden bg-surface relative`}>

        {/* Tela de sucesso — inspirada em cards de transferência, adaptada para o fechamento de comanda */}
        {sucesso && (
          <div className="recibo absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-surface px-6 py-6 overflow-y-auto"
            role="region" aria-labelledby="titulo-recibo"
            onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); voltarParaLista(); } }}
            style={{ animation: 'bm-fade var(--bm-dur-estado) ease backwards' }}>

            <button type="button" autoFocus className="fechar-recibo" aria-label="Voltar à lista de comandas" onClick={voltarParaLista}>
              <X size={18}/>
            </button>
            <div className="absolute left-3 top-3 lg:hidden"><PrivacyToggle /></div>
            {/* Check que se desenha uma vez */}
            <SucessoCheck icone={32} cor="var(--color-green)" fundo="var(--color-green-soft)" />

            <div className="text-center">
              <h2 id="titulo-recibo" className="text-[19px] font-semibold text-text">Comanda fechada</h2>
              <p className="text-text-2 text-[14px] font-semibold tabular-nums mt-0.5">
                <Secret>{fmtBRL(sucesso.valor)}</Secret>
              </p>
            </div>

            {/* Cards conectados: Cliente → Pagamento */}
            <div className="w-full max-w-xs flex flex-col" style={{ gap: 0 }}>
              <div className="bm-stagger rounded-xl rounded-b-none border border-b-0 border-border bg-bg px-3.5 py-2.5"
                style={{ '--bm-i': 0, '--bm-step': '80ms' } as React.CSSProperties}>
                <span className="flex items-center gap-1.5 text-[12px] font-medium text-text-3 mb-1">
                  <User size={11} strokeWidth={2.5}/> Cliente
                </span>
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold flex-shrink-0" style={{ background: 'var(--color-bg2)', color: 'var(--color-ink2)' }}>
                    <Retrato nome={sucesso.nome}/>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text break-words">{sucesso.nome}</p>
                    {sucesso.telefone && <p className="text-xs text-text-4">{sucesso.telefone}</p>}
                  </div>
                </div>
              </div>
              <div className="bm-stagger rounded-xl rounded-t-none border border-t-0 border-border bg-bg px-3.5 py-2.5"
                style={{ '--bm-i': 1, '--bm-step': '80ms' } as React.CSSProperties}>
                <span className="flex items-center gap-1.5 text-[12px] font-medium text-text-3 mb-1">
                  <ArrowRight size={11} strokeWidth={2.5}/> Pagamento
                </span>
                <div className="flex flex-col gap-1">
                  {sucesso.splits.map((s, i) => {
                    const m = infoMetodo(s.metodo);
                    const MIcon = m.icon;
                    return (
                      <div key={i} className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: m.bg }}>
                          <MIcon size={13} style={{ color: m.cor }}/>
                        </div>
                        <span className="text-sm font-semibold text-text">
                          {m.label}{s.bandeira ? ` ${nomeBandeira(config, s.bandeira)}` : ''}
                          {s.metodo === 'credito' && (s.parcelas ?? 1) > 1 ? ` ${s.parcelas}x` : ''}
                        </span>
                        <span className="text-xs text-text-4 ml-auto">
                          <Secret>{fmtBRL(parseValorBR(s.valor))}</Secret>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Rodapé: itens + desconto, com tooltip nativo */}
            <div className="flex items-center gap-1.5 text-xs text-text-3">
              <span>
                {sucesso.itens.length} {sucesso.itens.length === 1 ? 'item' : 'itens'}
                {sucesso.descontoReserva > 0 && <> · Taxa de reserva paga <Secret>{fmtBRL(sucesso.descontoReserva)}</Secret></>}
                {sucesso.desconto > 0 && <> · Desconto <Secret>{fmtBRL(sucesso.desconto)}</Secret></>}
              </span>
              <span title={`Fechada em ${format(sucesso.data, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`}>
                <Info size={12} className="text-text-4"/>
              </span>
            </div>

            {proximoCliente && empresaId && (
              <AvancoRecibo key={proximoCliente.chave} empresa={empresaId} usuario={meuUserId}
                avancar={() => abrirComanda(proximoCliente)} />
            )}
            <div className="flex flex-col items-center gap-2 w-full max-w-xs">
              {sucesso.telefone && (
                <button
                  onClick={() => {
                    const texto = gerarTextoRecibo({
                      nome: sucesso.nome, valor: sucesso.valor, dataIso: sucesso.data.toISOString(),
                      itens: sucesso.itens.map(i => ({ descricao: i.descricao, quantidade: i.quantidade, valor: i.valor })),
                      splits: sucesso.splits.map(sp => {
                        const v = parseValorBR(sp.valor);
                        const cartao = sp.metodo === 'credito' || sp.metodo === 'debito';
                        const acrescimo = cartao && sp.repassarTaxa ? acrescimoRepasse(v, taxaDoSplit(sp, config)) : 0;
                        return { metodo: sp.metodo, valor: v, bandeira: sp.bandeira, parcelas: sp.parcelas, acrescimo };
                      }),
                      desconto: sucesso.desconto, descontoReserva: sucesso.descontoReserva,
                      nomeBandeira: chave => nomeBandeira(config, chave),
                    });
                    window.open(linkWhatsAppRecibo(sucesso.telefone!, texto), '_blank');
                  }}
                  className="press w-full h-11 px-6 rounded-lg text-white text-[14px] font-semibold flex items-center justify-center gap-2"
                  style={{ background: 'var(--color-green)' }}>
                  <Share2 size={16}/>
                  Compartilhar recibo
                </button>
              )}
              {proximoCliente ? (
                <button
                  onClick={() => abrirComanda(proximoCliente)}
                  className="press w-full h-11 px-6 rounded-lg text-[14px] font-semibold border border-border text-text-2">
                  Ir agora para {proximoCliente.nome}
                </button>
              ) : (
                <button onClick={voltarParaLista}
                  className="press w-full h-11 px-6 rounded-lg text-[14px] font-semibold border border-border text-text-2">
                  Voltar
                </button>
              )}
            </div>
          </div>
        )}

        {sucesso ? null : !clienteSel ? (
          /* Estado vazio */
          <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
            <div className="w-14 h-14 rounded-xl bg-bg flex items-center justify-center mb-4">
              <Receipt size={28} className="text-text-4"/>
            </div>
            <h2 className="text-[17px] font-semibold text-text mb-1.5">Nenhuma comanda aberta</h2>
            <p className="text-sm text-text-3 max-w-xs">
              Selecione um cliente na lista ao lado para abrir a comanda do atendimento.
            </p>
          </div>
        ) : (
          /* Comanda aberta */
          <>
            {/* Header da comanda */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-border flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold" style={{ background: 'var(--color-bg2)', color: 'var(--color-ink2)' }}>
                  <Retrato nome={clienteSel.nome}/>
                </div>
                <div>
                  <h2 tabIndex={-1} data-titulo-comanda className="text-[16px] font-semibold text-text rounded-sm">{clienteSel.nome}</h2>
                  <p className="text-xs text-text-3 break-words">
                    {resumoCabecalhoComanda(clienteSel.agendamentos)}
                  </p>
                  {comandaExistenteId && fechadaEm.at && (
                    <p className="text-xs text-text-3 break-words">
                      Fechada em {rotuloDataHoraBRT(fechadaEm.at)}
                      {fechadaEm.original && fechadaEm.original !== fechadaEm.at ? ` · fechada originalmente em ${rotuloDataHoraBRT(fechadaEm.original)}` : ''}
                    </p>
                  )}
                </div>
              </div>
              <button type="button" data-voltar-comanda aria-label="Voltar à lista sem salvar a comanda"
                disabled={fechando || conferindoPendente} onClick={() => setClienteSel(null)}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg hover:bg-bg text-text-3 transition text-[12.5px] font-medium">
                <X size={14}/>
                <span className="hidden sm:inline">Voltar</span>
              </button>
            </div>

            {/* Corpo: itens e pagamento à esquerda, resumo e fechar à direita (empilha no celular) */}
            <div className="flex-1 min-h-0 flex flex-col xl:flex-row">
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-3xl px-5 py-5 flex flex-col gap-6">

                {/* ── 110: dia e hora dos atendimentos e histórico (comanda fechada) ── */}
                {comandaExistenteId && Object.keys(datasEditadas).length > 0 && (
                  <section>
                    <h3 className="text-[14.5px] font-semibold text-text mb-3">{ROTULO_DIA_HORA}</h3>
                    <div className="rounded-[10px] border border-border divide-y divide-[var(--color-border-soft)] overflow-hidden">
                      {Object.entries(datasEditadas).map(([agId, d]) => {
                        const ag = clienteSel.agendamentos.find(a => a.id === agId);
                        const mudou = !!datasAlteradas[agId];
                        return (
                          <div key={agId} className="px-4 py-3 bg-surface flex flex-wrap items-center gap-2">
                            <span className="flex-1 min-w-[140px] text-[13.5px] font-semibold text-text break-words">
                              {ag?.servico?.nome ?? 'Atendimento'}
                              {mudou && <span className="ml-2 text-[11.5px] font-medium text-amber">alterado</span>}
                            </span>
                            <input type="date" value={d.dia} aria-label="Dia do atendimento"
                              disabled={!podeEditarFechada || fechando}
                              onChange={e => { const v = e.target.value; setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], dia: v } })); }}
                              className="h-9 rounded-lg border border-border bg-bg px-2 text-[13px] text-text disabled:opacity-60" />
                            <input type="time" value={d.hora} aria-label="Hora do atendimento"
                              disabled={!podeEditarFechada || fechando}
                              onChange={e => { const v = e.target.value; setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], hora: v } })); }}
                              className="h-9 rounded-lg border border-border bg-bg px-2 text-[13px] text-text disabled:opacity-60" />
                          </div>
                        );
                      })}
                    </div>
                    <HistoricoAlteracoes alteracoes={alteracoes} />
                  </section>
                )}

                {/* ── Seção: Serviços ── */}
                <section>
                  <h3 className="text-[14.5px] font-semibold text-text mb-3">Itens</h3>
                  <div className="flex flex-col gap-3">
                    <div className="rounded-[10px] border border-border divide-y divide-[var(--color-border-soft)] overflow-hidden empty:hidden">
                    {itens.map(item => {
                      // Edição de comanda fechada: produto/pacote já baixaram estoque ou
                      // foram vendidos no fechamento — valor, quantidade e remoção ficam
                      // só leitura. Atendimento também não sai da comanda (continuaria
                      // concluído com esta comanda_id, contando na receita).
                      const emEdicao = !!comandaExistenteId;
                      const itemSoLeitura = emEdicao && (item.tipo === 'produto' || item.tipo === 'pacote');
                      // Atendimento coberto por sessão de pacote: valor travado em R$ 0 (para cobrar,
                      // desvincule o pacote) — no fechamento novo e na edição.
                      const cobertoPorPacote = item.tipo === 'agendamento' && !!item.agendamento_id && !!pacoteLinks[item.agendamento_id];
                      // Pacote "a cobrar": valor combinado na venda (a função recusa outro valor; desconto
                      // só pelo desconto da comanda) e quantidade 1. Pode sair da comanda (fica pendente).
                      const aCobrar = item.tipo === 'pacote' && !!item.pacote_cliente_id;
                      const valorSoLeitura = itemSoLeitura || cobertoPorPacote || aCobrar;
                      const qtdSoLeitura = emEdicao || aCobrar;
                      const travadoComissao = emEdicao && !!item.comissao_paga;
                      const podeRemover = (!emEdicao || item.tipo === 'servico') && !travadoComissao;
                      return (
                      // Linha que entra (item recém-adicionado) ou sai (removido): abre/fecha a própria altura.
                      <div key={item.uid} className={`bm-linha${uidsNovos.current.has(item.uid) ? ' bm-linha-entra' : ''}${saindoUids.includes(item.uid) ? ' bm-linha-sai' : ''}`}>
                      <div className="px-4 py-3 bg-surface">
                        {/* Linha principal */}
                        <div className="flex items-center gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-[13.5px] font-semibold text-text break-words">{item.descricao}</p>
                            <p className="text-[12px] text-text-3 break-words mt-0.5">
                              {item.tipo === 'agendamento' ? 'Serviço agendado' : item.tipo === 'servico' ? 'Serviço extra' : item.tipo === 'produto' ? 'Produto' : 'Pacote'}
                              {item.profissional ? ` · ${item.profissional}` : ''}
                            </p>
                          </div>
                          {/* Quantidade (só itens extras) */}
                          {item.tipo !== 'agendamento' && (
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <span className="text-xs text-text-3">Qtd</span>
                              <input
                                aria-label={`Quantidade de ${item.descricao}`}
                                defaultValue={item.quantidade}
                                onBlur={e => { if (!qtdSoLeitura) atualizarQtd(item.uid, e.target.value); }}
                                readOnly={qtdSoLeitura}
                                title={emEdicao ? 'Quantidade não muda na edição de comanda fechada' : aCobrar ? 'Pacote a cobrar entra com quantidade 1' : undefined}
                                inputMode="decimal"
                                className={`w-14 h-8 px-2 text-sm text-center font-semibold rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition ${qtdSoLeitura ? 'opacity-60 cursor-not-allowed' : ''}`}
                              />
                            </div>
                          )}
                          {/* Valor editável (produto/pacote só leitura em edição) */}
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <span className="text-xs text-text-3">R$</span>
                            <input
                              // key pelo valor: vincular/desvincular pacote muda o valor e o campo precisa refletir
                              key={item.valor}
                              aria-label={`Valor de ${item.descricao}`}
                              defaultValue={item.valor.toFixed(2).replace('.', ',')}
                              onBlur={e => { if (!valorSoLeitura) atualizarValor(item.uid, e.target.value); }}
                              readOnly={valorSoLeitura}
                              title={cobertoPorPacote ? 'Coberto por sessão de pacote — desvincule para cobrar' : itemSoLeitura ? 'Produtos e pacotes não mudam na edição de comanda fechada' : aCobrar ? TEXTO_ITEM_A_COBRAR : undefined}
                              inputMode="decimal"
                              className={`w-20 h-8 px-2 text-sm text-right font-semibold rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition ${valorSoLeitura ? 'opacity-60 cursor-not-allowed' : ''}`}
                            />
                          </div>
                          {podeRemover ? (
                            <button type="button" aria-label={`Remover ${item.descricao} da comanda`}
                              onClick={evento => {
                                if (evento.detail === 0) teclado.focarEditor('itens');
                                removerItem(item.uid);
                              }}
                              title={item.tipo === 'agendamento' ? 'Remover da comanda (não cancela o agendamento)' : aCobrar ? TITULO_TIRAR_A_COBRAR : 'Remover'}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition flex-shrink-0">
                              <Trash2 size={13}/>
                            </button>
                          ) : (
                            <span className="w-7 h-7 flex-shrink-0" aria-hidden/>
                          )}
                        </div>
                        {/* Pacote "a cobrar": mesma nota do app (texto único em shared) */}
                        {aCobrar && !emEdicao && (
                          <p className="text-[11px] text-text-3 mt-1.5">{TEXTO_ITEM_A_COBRAR}</p>
                        )}
                        {/* Seletor de profissional para serviços extras */}
                        {item.tipo === 'servico' && (
                          <div className="mt-2">
                            <select
                              aria-label={`Profissional para ${item.descricao}`}
                              value={item.profissional_id ?? ''}
                              onChange={e => atualizarProfissional(item.uid, e.target.value)}
                              disabled={travadoComissao}
                              className="w-full h-8 px-2 text-xs rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition text-text-2"
                            >
                              <option value="">Profissional (opcional)</option>
                              {membros.map(m => (
                                <option key={m.id} value={m.id}>{m.nome}</option>
                              ))}
                            </select>
                            {travadoComissao && (
                              <p className="text-[11px] text-text-3 mt-1">Comissão já paga — profissional e remoção travadas</p>
                            )}
                          </div>
                        )}
                        {/* Vínculo com sessão de pacote — uma vez por atendimento, não por linha de serviço */}
                        {item.tipo === 'agendamento' && item.agendamento_id &&
                         item === itens.find(i => i.agendamento_id === item.agendamento_id) && (() => {
                          const agendamentoId = item.agendamento_id!;
                          const idVinculado = pacoteLinks[agendamentoId];
                          // Na edição o pacote vinculado pode ter saído dos ativos (esgotou com esta sessão):
                          // o selo continua, com nome genérico, para dar para desvincular.
                          const pacoteVinculado = pacotesClienteAtivos.find(p => p.id === idVinculado)
                            ?? (comandaExistenteId && idVinculado ? { id: idVinculado, nome: '' } : undefined);
                          if (pacoteVinculado) {
                            const parcial = atendimentosPacoteParcial.includes(agendamentoId);
                            return (
                              <div className={`mt-2 rounded-lg border px-3 py-2 ${parcial ? 'bg-amber-soft border-amber/20' : 'bg-green-soft border-green/20'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-xs font-semibold break-words ${parcial ? 'text-amber' : 'text-green'}`}>
                                  {pacoteVinculado.nome ? `${ROTULO_SESSAO_PACOTE} — ${pacoteVinculado.nome}` : ROTULO_SESSAO_PACOTE}
                                </span>
                                {/* Na edição (105) o desvincular vai para editar_comanda_v2: devolve a sessão e
                                    cria a comissão sobre o valor cobrado. */}
                                <button onClick={() => desvincularPacote(agendamentoId)}
                                  className="text-xs font-semibold text-text-4 hover:text-red flex-shrink-0">
                                  Desvincular
                                </button>
                              </div>
                              {parcial && (
                                <p className="text-[11px] text-amber mt-1">{AVISO_PACOTE_PARCIAL}</p>
                              )}
                              </div>
                            );
                          }
                          // Na edição (105) vincular também vale: editar_comanda_v2 grava o vínculo junto com
                          // o R$ 0,00 (sem a 105 a gravação recusa, nunca zera sem vínculo).
                          // Pacote só vale se cobrir TODOS os serviços do atendimento (A7). Linha do
                          // atendimento sem servico_id = não dá para saber se cobre: não oferece pacote.
                          const servicoIds = servicoIdsDoAtendimento(itens.filter(i => i.agendamento_id === agendamentoId));
                          if (!servicoIds) return null;
                          const { elegiveis, temParcial } = pacotesDoAtendimento(pacotesClienteAtivos, servicoIds);
                          if (elegiveis.length === 0) {
                            return temParcial ? (
                              <p className="text-[11px] text-text-3 mt-2">{AVISO_PACOTE_PARCIAL}</p>
                            ) : null;
                          }
                          return (
                            <div className="mt-2">
                              <SearchSelect
                                options={elegiveis.map(p => ({ value: p.id, label: p.nome, sub: p.saldoTexto }))}
                                value=""
                                onChange={id => vincularPacote(agendamentoId, id)}
                                placeholder="Vincular a sessão de pacote..."
                              />
                            </div>
                          );
                        })()}
                      </div>
                      </div>
                      );
                    })}

                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                    {/* Adicionar serviço extra */}
                    <SearchSelect
                      options={servicos.map(s => ({ value: s.id, label: s.nome, sub: fmtBRL(s.preco) }))}
                      value=""
                      onChange={adicionarServico}
                      placeholder="+ Adicionar serviço extra..."
                    />
                    {/* Adicionar produto — não em edição: editarComanda não baixa estoque nem registra venda */}
                    {!comandaExistenteId && (
                    <SearchSelect
                      options={produtos.map(p => ({ value: p.id, label: p.nome, sub: fmtBRL(p.preco_venda) }))}
                      value=""
                      onChange={adicionarProduto}
                      placeholder="+ Adicionar produto / bebida..."
                    />
                    )}
                    {/* Vender pacote (requer cliente cadastrado) — não em edição: editarComanda não vende pacote */}
                    {!comandaExistenteId && podeVenderPacote && clienteSel && clienteSel.id !== '__sem__' && (
                      <SearchSelect
                        options={pacotesCat.map(p => ({ value: p.id, label: p.nome, sub: fmtBRL(p.preco) }))}
                        value=""
                        onChange={adicionarPacote}
                        placeholder="+ Vender pacote..."
                      />
                    )}
                    </div>
                  </div>
                </section>

                {/* ── Seção: Desconto ── */}
                {podeDesconto && (
                <section>
                  <h3 className="text-[14.5px] font-semibold text-text mb-3">Desconto</h3>
                  <div className="flex items-center gap-3 bg-surface rounded-[10px] px-4 py-3 border border-border">
                    <Tag size={16} className="text-text-3 flex-shrink-0"/>
                    <span className="text-sm text-text-2 flex-1">Desconto</span>
                    {/* Seletor % / R$ — trocar o modo limpa o valor para não reinterpretar o número */}
                    <div className="flex rounded-lg border border-border overflow-hidden flex-shrink-0">
                      {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => (
                        <button key={modo} type="button"
                          onClick={() => { if (descontoModo !== modo) { setDescontoModo(modo); setDescontoEntrada(''); } }}
                          aria-pressed={descontoModo === modo}
                          className={`h-8 px-2.5 text-xs font-bold transition ${descontoModo === modo ? 'bg-primary text-white' : 'bg-surface text-text-3 hover:text-text'}`}>
                          {rotulo}
                        </button>
                      ))}
                    </div>
                    <div className="relative">
                      <input
                        aria-label={descontoModo === 'percentual' ? 'Desconto em porcentagem' : 'Desconto em reais'}
                        value={descontoEntrada}
                        onChange={e => setDescontoEntrada(e.target.value)}
                        inputMode="decimal"
                        placeholder={descontoModo === 'percentual' ? '0' : '0,00'}
                        className={`w-24 h-8 px-2 pr-7 text-sm text-right rounded-lg border bg-surface focus:outline-none focus:border-accent transition font-semibold ${erroDesconto ? 'border-red' : 'border-border'}`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-text-3 font-bold">{descontoModo === 'percentual' ? '%' : 'R$'}</span>
                    </div>
                  </div>
                  {erroDesconto && (
                    <p className="text-xs text-red font-semibold mt-2">{erroDesconto}</p>
                  )}
                </section>
                )}


                {/* ── Seção: Pagamento ── */}
                <section>
                  <h3 className="text-[14.5px] font-semibold text-text mb-3">Pagamento</h3>

                  {/* Saldo da cliente disponível (na edição, inclui o que esta comanda já usou) */}
                  {podeUsarSaldo && saldoUsavel > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3 rounded-[10px] px-4 py-2.5 border border-border" style={{ background: 'var(--color-surface2)' }}>
                      <span className="flex items-center gap-2 text-[13px] text-text-2 break-words">
                        <Wallet size={14} strokeWidth={2} style={{ color: METODO_SALDO.cor }} className="flex-shrink-0"/>
                        <span>{ROTULO_SALDO}: <Secret>{fmtBRL(saldoUsavel)}</Secret> disponível</span>
                      </span>
                      {/* 109: tipos de item desligados limitam o que o saldo paga */}
                      {limiteTiposSaldo < totalAntesDoSaldo - 0.005 && (
                        <span className="w-full text-xs text-text-3">
                          Nesta comanda o saldo paga até <Secret>{fmtBRL(limiteTiposSaldo)}</Secret>. {textoTiposSaldo(regrasSaldo)}
                        </span>
                      )}
                      {!splits.some(s => s.metodo === 'saldo') && tetoSaldo > 0 && (
                        <button type="button" onClick={evento => {
                          if (evento.detail === 0) teclado.focarEditor('pagamento');
                          usarSaldo();
                        }}
                          className="text-xs font-semibold text-primary underline">
                          Usar saldo
                        </button>
                      )}
                    </div>
                  )}

                  {/* Chips de método */}
                  <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Adicionar forma de pagamento"
                    aria-keyshortcuts="Alt+Shift+P" title="Alt+Shift+P · Use as setas para escolher o pagamento">
                    {METODOS_PAG.filter(m => podeDesconto || m.key !== 'cortesia').map(({ key, label, icon: Icon, cor }) => (
                      <button key={key} type="button" data-metodo-comanda={key} disabled={fechando}
                        onClick={evento => {
                          teclado.selecionarValor.current = evento.detail === 0;
                          adicionarSplit(key);
                        }}
                        className="flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface text-[13px] font-medium text-text-2 transition hover:border-[var(--color-ink3)] hover:text-text">
                        <Icon size={14} strokeWidth={2} style={{ color: cor }}/>{label}
                      </button>
                    ))}
                  </div>

                  {/* Splits */}
                  {splits.length > 0 && (
                    <div className="flex flex-col gap-2 mb-3">
                      {splits.map((s, i) => {
                        const m = infoMetodo(s.metodo);
                        const IconM = m.icon;
                        const isCard = s.metodo === 'credito' || s.metodo === 'debito';
                        if (s.metodo === 'saldo') return (
                          <div key={i} className="flex flex-col gap-2 rounded-[10px] px-4 py-3 border border-border bg-surface">
                            <div className="flex flex-wrap items-center gap-3">
                              <IconM size={16} strokeWidth={2} style={{ color: m.cor }} className="flex-shrink-0"/>
                              <span className="text-sm font-semibold flex-1 min-w-[120px] break-words" style={{ color: m.cor }}>{m.label}</span>
                              <span className="text-xs text-text-3">R$</span>
                              <input
                                value={s.valor}
                                onChange={e => atualizarSplit(i, e.target.value)}
                                inputMode="decimal"
                                placeholder="0,00"
                                aria-label="Valor usado do saldo da cliente"
                                className="w-28 h-9 px-3 text-sm text-right tabular-nums rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition font-semibold"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-text-3 break-words">Até <Secret>{fmtBRL(tetoSaldo)}</Secret> nesta comanda</span>
                              <button type="button" onClick={evento => {
                                if (evento.detail === 0) teclado.focarEditor('pagamento');
                                naoUsarSaldo();
                              }}
                                className="text-xs font-semibold text-text-2 underline hover:text-red transition">
                                Não usar saldo
                              </button>
                            </div>
                          </div>
                        );
                        return (
                          <div key={i} className="flex flex-col gap-2 rounded-[10px] px-4 py-3 border border-border bg-surface">
                            <div className="flex items-center gap-3">
                              <IconM size={16} strokeWidth={2} style={{ color: m.cor }} className="flex-shrink-0"/>
                              <span className="text-sm font-semibold flex-1" style={{ color: m.cor }}>{m.label}</span>
                              <span className="text-xs text-text-3">R$</span>
                              <input data-valor-pagamento aria-label={`Valor do pagamento em ${m.label}`}
                                value={s.valor}
                                onChange={e => atualizarSplit(i, e.target.value)}
                                inputMode="decimal"
                                placeholder="0,00"
                                className="w-28 h-9 px-3 text-sm text-right tabular-nums rounded-lg border border-border bg-surface focus:outline-none focus:border-accent transition font-semibold"
                              />
                              <button type="button" aria-label={`Remover pagamento em ${m.label}`}
                                onClick={evento => {
                                  if (evento.detail === 0) teclado.focarEditor('pagamento');
                                  removerSplit(i);
                                }}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-text-4 hover:text-red hover:bg-red/10 transition flex-shrink-0">
                                <X size={13}/>
                              </button>
                            </div>
                            {isCard && opcoesMaquininha(config, maquininhaDoSplit(s)?.id).textoUnica && (
                              <span className="text-xs text-text-3">{opcoesMaquininha(config, maquininhaDoSplit(s)?.id).textoUnica}</span>
                            )}
                            {isCard && opcoesMaquininha(config, maquininhaDoSplit(s)?.id).mostrarSeletor && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-text-3 flex-shrink-0">Maquininha:</span>
                                <select
                                  aria-label={`Maquininha do pagamento em ${m.label}`}
                                  value={maquininhaDoSplit(s)?.id ?? ''}
                                  onChange={e => atualizarSplitMaquininha(i, e.target.value)}
                                  className="h-7 px-2 rounded-lg border border-border/50 bg-surface text-xs font-semibold focus:outline-none focus:border-accent transition"
                                  style={{ color: m.cor }}>
                                  {/* Maquininha gravada que foi desativada continua visível, marcada "(desativada)", no pagamento reaberto */}
                                  {opcoesMaquininha(config, maquininhaDoSplit(s)?.id).opcoes.map(mq => <option key={mq.id} value={mq.id}>{mq.rotulo}</option>)}
                                </select>
                              </div>
                            )}
                            {isCard && (
                              <div className="flex gap-1.5 flex-wrap">
                                {(() => {
                                  // Bandeira gravada que foi desativada continua visível no pagamento reaberto
                                  const ativas = bandeirasAtivas(config);
                                  const extra = s.bandeira && !ativas.some(b => b.chave === s.bandeira)
                                    ? [{ chave: s.bandeira, nome: nomeBandeira(config, s.bandeira) }] : [];
                                  return [...ativas, ...extra].map(b => (
                                    <button key={b.chave} type="button" aria-pressed={s.bandeira === b.chave} onClick={() => atualizarSplitBandeira(i, b.chave)}
                                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                                        s.bandeira === b.chave
                                          ? 'bg-white/60 border-current'
                                          : 'border-border/50 opacity-60 hover:opacity-100 hover:border-current'
                                      }`}
                                      style={{ color: m.cor }}>
                                      {b.nome}
                                    </button>
                                  ));
                                })()}
                              </div>
                            )}
                            {s.metodo === 'credito' && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-text-3 flex-shrink-0">Parcelas:</span>
                                <select
                                  aria-label="Parcelas no crédito"
                                  value={s.parcelas ?? 1}
                                  onChange={e => atualizarSplitParcelas(i, Number(e.target.value))}
                                  className="h-7 px-2 rounded-lg border border-border/50 bg-surface text-xs font-semibold focus:outline-none focus:border-accent transition"
                                  style={{ color: m.cor }}>
                                  {(() => {
                                    const maq = maquininhaDoSplit(s);
                                    const opcoes = maq ? parcelasDisponiveis(maq) : [1];
                                    // Parcelas gravadas acima do máximo atual continuam visíveis no reaberto
                                    const atual = s.parcelas ?? 1;
                                    return (opcoes.includes(atual) ? opcoes : [...opcoes, atual]).map(n => (
                                      <option key={n} value={n}>{n}x{n === 1 ? ' (à vista)' : ''}</option>
                                    ));
                                  })()}
                                </select>
                              </div>
                            )}
                            {isCard && (() => {
                              const valorN = parseValorBR(s.valor);
                              // Pagamento reaberto e não alterado mostra a taxa gravada (a mesma que será salva)
                              const taxa   = taxaDoSplit(s, config);
                              if (taxa === null) {
                                // Taxa nunca inventada: fecha normalmente, gravando o pagamento sem taxa.
                                return (
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber">
                                    <AlertCircle size={12}/>
                                    <span>Taxa não cadastrada para esta combinação</span>
                                  </div>
                                );
                              }
                              // 109: repasse da taxa à cliente (cartão com taxa > 0 e a opção ligada)
                              const podeRepassar = regrasSaldo.repassePermitido && taxa > 0;
                              const repassar = podeRepassar && !!s.repassarTaxa;
                              const acrescimo = repassar ? acrescimoRepasse(valorN, taxa) : 0;
                              const liq    = valorLiquido(valorN, taxa);
                              return (
                                <>
                                  {podeRepassar && (
                                    <label className="flex items-center gap-2.5 rounded-lg px-3 py-2 bg-surface2 cursor-pointer">
                                      <input type="checkbox" checked={repassar}
                                        onChange={e => atualizarSplitRepasse(i, e.target.checked)}
                                        className="w-4 h-4 flex-shrink-0" style={{ accentColor: 'var(--color-primary)' }}/>
                                      <span className="text-[13px] font-semibold text-text">Repassar taxa da maquininha à cliente</span>
                                    </label>
                                  )}
                                  {!valorN ? null : repassar ? (
                                    <div className="rounded-lg px-3 py-2.5 bg-amber-soft flex flex-col gap-1">
                                      <div className="flex items-center justify-between text-[13px] text-text-2">
                                        <span>Taxa {fmtTaxa(taxa)}</span>
                                        <span className="tabular-nums">+ <Secret>{fmtBRL(acrescimo)}</Secret></span>
                                      </div>
                                      <div className="flex items-center justify-between text-sm font-bold text-amber">
                                        <span>Passar na maquininha</span>
                                        <span className="tabular-nums text-base"><Secret>{fmtBRL(valorN + acrescimo)}</Secret></span>
                                      </div>
                                      <p className="text-xs text-text-3">O salão recebe <Secret>{fmtBRL(valorN)}</Secret> líquidos. {TEXTO_REPASSE}</p>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-between text-xs opacity-70" style={{ color: m.cor }}>
                                      <span>Taxa {fmtTaxa(taxa)}</span>
                                      <span>Líquido {fmtBRL(liq)}</span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Resumo de pagamento */}
                  {splits.length > 0 && (
                    <div className={`rounded-[10px] px-4 py-3 border ${
                      falta <= 0.01 && troco <= 0.01
                        ? 'bg-green-soft border-green/20'
                        : falta > 0.01
                        ? 'bg-amber-soft border-amber/20'
                        : 'bg-primary-soft border-primary/20'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-text-2">Recebido</span>
                        <span className="text-sm font-bold text-text"><Secret>{fmtBRL(recebido)}</Secret></span>
                      </div>
                      {falta > 0.01 && (
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm font-semibold text-amber">Falta</span>
                          <span className="text-sm font-bold text-amber"><Secret>{fmtBRL(falta)}</Secret></span>
                        </div>
                      )}
                      {troco > 0.01 && (
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm font-semibold text-primary">Troco</span>
                          <span className="text-sm font-bold text-primary"><Secret>{fmtBRL(troco)}</Secret></span>
                        </div>
                      )}
                      {/* 109: o troco pode ficar como saldo da cliente (só com cliente cadastrada) */}
                      {podeGuardarTroco && (
                        <fieldset className="mt-3 flex flex-col gap-2">
                          <legend className="text-[12.5px] font-semibold text-text-2 mb-2">O que fazer com o troco?</legend>
                          {([
                            [false, 'Devolver em dinheiro', `A cliente leva ${fmtBRL(troco)} agora.`],
                            [true, 'Guardar como saldo da cliente', 'Fica no saldo para a próxima visita.'],
                          ] as const).map(([valor, titulo, desc]) => (
                            <label key={String(valor)} className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 border border-border bg-surface cursor-pointer">
                              <input type="radio" name="destino-troco" checked={trocoParaSaldo === valor}
                                onChange={() => setTrocoParaSaldo(valor)}
                                className="mt-0.5 flex-shrink-0" style={{ accentColor: 'var(--color-primary)' }}/>
                              <span>
                                <span className="block text-[13.5px] font-semibold text-text">{titulo}</span>
                                <span className="text-xs text-text-3">{desc}</span>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                      )}
                      {falta <= 0.01 && troco <= 0.01 && (
                        <div className="flex items-center justify-center gap-1.5 mt-2">
                          <Check size={14} className="text-green" strokeWidth={3}/>
                          <span className="text-green text-sm font-bold">Valor quitado</span>
                        </div>
                      )}
                    </div>
                  )}

                </section>

                {/* Erro */}
                {erro && (
                  <div role="alert" className="flex items-center gap-2 bg-red-soft rounded-lg px-4 py-3 border border-red/20">
                    <AlertCircle size={16} className="text-red flex-shrink-0"/>
                    <p className="text-sm text-red">{erro}</p>
                  </div>
                )}

                {/* Fechamento sem resposta: confere no banco antes de repetir com outro conteúdo */}
                {!comandaExistenteId && clienteSel && pendentes[cartaoDoFechamento(clienteSel)] && (
                  <div className="flex items-center gap-2 bg-amber/10 rounded-lg px-4 py-3 border border-amber/30">
                    <AlertCircle size={16} className="text-amber flex-shrink-0"/>
                    <p className="text-sm text-amber flex-1">
                      A tentativa anterior ficou sem resposta e pode ter fechado a comanda. Repita sem mudar nada, ou confira antes.
                    </p>
                    <button type="button" onClick={conferirTentativaPendente} disabled={conferindoPendente}
                      className="text-xs font-bold text-primary underline flex-shrink-0 disabled:opacity-50">
                      {conferindoPendente ? 'Conferindo...' : 'Recarregar'}
                    </button>
                  </div>
                )}

                {/* Espaço para o footer fixo */}
                <div className="h-4"/>
              </div>
            </div>

            {/* Lateral: resumo + fechar (no celular, rodapé fixo) */}
            <aside tabIndex={-1} data-resumo-comanda aria-label="Conferir pagamento"
              className="flex-shrink-0 xl:w-[300px] border-t xl:border-t-0 xl:border-l border-border flex flex-col" style={{ background: 'var(--color-surface2)' }}>

              {/* Resumo de valores */}
              <section className="hidden xl:flex px-5 pt-5 flex-col gap-1.5 text-[13.5px]">
                <div className={`items-center justify-between ${descontoN > 0 || descontoReservaAplicado > 0 ? 'flex' : 'hidden xl:flex'}`}>
                  <span className="text-text-3">Subtotal</span>
                  <span className="tabular-nums text-text"><Secret>{fmtBRL(subtotal)}</Secret></span>
                </div>
                {descontoN > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-text-3">Desconto {descontoModo === 'percentual' && <span className="text-text-4">{String(descontoEntradaN).replace('.', ',')}%</span>}</span>
                    <span className="tabular-nums text-text">− <Secret>{fmtBRL(descontoN)}</Secret></span>
                  </div>
                )}
                {descontoReservaAplicado > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-text-3">Taxa de reserva paga</span>
                    <span className="tabular-nums text-text">− <Secret>{fmtBRL(descontoReservaAplicado)}</Secret></span>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-border pt-2.5 mt-1">
                  <span className="font-semibold text-text">Total</span>
                  <span className="text-[22px] font-bold text-text" style={{ letterSpacing: '-0.01em' }}><Secret>{fmtBRL(total)}</Secret></span>
                </div>
                {/* 109: taxa repassada (não entra no total da comanda) */}
                {acrescimoTotal > 0 && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-text-3">Taxa repassada</span>
                      <span className="tabular-nums text-text">+ <Secret>{fmtBRL(acrescimoTotal)}</Secret></span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-text">Cliente paga</span>
                      <span className="tabular-nums font-bold text-text"><Secret>{fmtBRL(recebido + acrescimoTotal)}</Secret></span>
                    </div>
                  </>
                )}
                {splits.length > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-text-3">Recebido</span>
                    <span className={`tabular-nums font-medium ${falta > 0.01 ? 'text-amber' : 'text-green'}`}><Secret>{fmtBRL(recebido)}</Secret></span>
                  </div>
                )}
              </section>
            <div className="px-4 xl:px-5 py-3 xl:py-4 xl:mt-auto">
              <div>
                <div className="flex items-center gap-3">
                {/* Celular: só o total ao lado do botão (o resumo completo fica na lateral do desktop) */}
                <div className="xl:hidden flex-shrink-0 leading-tight">
                  <p className="text-[11px] text-text-3">Total{descontoN > 0 ? ` · −${fmtBRL(descontoN)}` : ''}</p>
                  <p className="text-[18px] font-bold text-text" style={{ letterSpacing: '-0.01em' }}><Secret>{fmtBRL(total)}</Secret></p>
                </div>
                <button type="button" data-confirmar-comanda aria-keyshortcuts="Alt+Shift+R"
                  onClick={fecharComanda}
                  disabled={fechando || cargaFalhou || !!bloqueioTaxaReserva || !!bloqueioPacoteParcial || !configPronta || itens.length === 0 || !empresaId || !resumo.podeFechar || (!comandaExistenteId && !podeFechar) || (!comandaExistenteId && !!clienteSel && !!comandasParciais[clienteSel.id])}
                  title={!comandaExistenteId && !podeFechar ? 'Sem permissão para fechar comanda' : undefined}
                  className="flex-1 xl:w-full h-11 rounded-lg text-white font-semibold text-[14.5px] hover:opacity-90 transition disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: 'var(--color-primary)' }}
                >
                  {fechando ? (
                    'Fechando...'
                  ) : (
                    <>
                      {comandaExistenteId ? <Pencil size={16} strokeWidth={2.5}/> : <Check size={18} strokeWidth={2.5}/>}
                      <span className="xl:hidden">{comandaExistenteId ? 'Salvar edição' : 'Fechar comanda'}</span>
                      <span className="hidden xl:inline">{comandaExistenteId ? `Salvar edição · ${fmtBRL(total)}` : `Fechar comanda · ${fmtBRL(total)}`}</span>
                    </>
                  )}
                </button>
                </div>
                {bloqueioPacoteParcial && (
                  <div className="mt-2 text-center">
                    <p className={`text-xs font-semibold ${estadoPacotes === 'carregando' && bloqueioCargaPacote ? 'text-text-3' : 'text-red'}`}>{bloqueioPacoteParcial}</p>
                    {bloqueioCargaPacote && estadoPacotes === 'erro' && (
                      <button type="button" onClick={() => prepararPacotes(clienteSel)}
                        className="mt-1 text-xs font-bold text-primary underline">
                        Tentar de novo
                      </button>
                    )}
                    {bloqueioCargaPacote && estadoPacotes === 'erro' && (
                      <button type="button"
                        onClick={() => atendimentosVinculados(itens, pacoteLinks).forEach(id => desvincularPacote(id))}
                        className="mt-1 ml-3 text-xs font-bold text-primary underline">
                        {ROTULO_DESVINCULAR_TODOS}
                      </button>
                    )}
                  </div>
                )}
                {bloqueioTaxaReserva && (
                  <div className="mt-2 text-center">
                    <p className="text-xs font-semibold text-red">{bloqueioTaxaReserva}</p>
                    <button
                      type="button"
                      onClick={recarregarTaxasReserva}
                      disabled={recarregandoTaxas}
                      className="mt-1 text-xs font-bold text-primary underline disabled:opacity-50"
                    >
                      {recarregandoTaxas ? 'Carregando...' : 'Tentar de novo'}
                    </button>
                  </div>
                )}
                {!configPronta && itens.length > 0 && (
                  <p className="text-xs text-center mt-2 font-semibold text-text-3">Carregando as taxas dos cartões…</p>
                )}
                {!comandaExistenteId && clienteSel && comandasParciais[clienteSel.id] && (
                  <p className="text-xs text-center mt-2 font-semibold text-red">{AVISO_COMANDA_PARCIAL}</p>
                )}
                {itens.length > 0 && resumo.motivo && (
                  <p className={`text-xs text-center mt-2 font-semibold ${erroDesconto ? 'text-red' : 'text-amber'}`}>
                    {resumo.motivo}
                  </p>
                )}
                {itens.length > 0 && resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
                  <p className="text-xs text-text-4 text-center mt-2">
                    Total R$ 0 — será registrado como Cortesia
                  </p>
                )}
              </div>
            </div>
            </aside>
            </div>
          </>
        )}
      </div>
      <ResumoAlteracaoDialog
        resumo={resumoAlteracao}
        gravando={fechando}
        onVoltar={() => setResumoAlteracao(null)}
        onConfirmar={() => { if (comandaExistenteId) editarComanda(comandaExistenteId, true); }}
      />
    </div>
  );
}
