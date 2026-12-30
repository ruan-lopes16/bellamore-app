'use client';

/**
 * @file comanda/page.tsx
 * Frente de caixa — Comanda de atendimento.
 *
 * ## Fluxo
 * 1. A página carrega os atendimentos do dia (exceto cancelados e faltas). Em Semana e Mês, uma
 *    consulta própria traz o período, e abrir uma linha de outro dia leva a tela até aquele dia.
 * 2. À esquerda, a lista em duas abas: "A fechar" e "Fechadas" (ListaComandas)
 * 3. Ao abrir uma cliente, o centro mostra itens, desconto e pagamento, e à direita o recibo se
 *    monta junto (Recibo). As formas de pagamento seguem `shared/comanda-pagamento.ts`.
 * 4. Comanda já fechada abre só para leitura; "Corrigir comanda" libera a edição.
 * 5. "Sem horário" abre uma comanda vazia, no dia de hoje, para uma cliente ou sem cadastro.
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

import { EntradaData } from '@/components/EntradaData';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Suspense, useState, useEffect, useEffectEvent, useMemo, useRef, type MouseEvent } from 'react';
import { Retrato } from '@/components/Retrato';
import { AtalhoAtendimento } from './FluxoAtendimento';
import { ComandaConcluida, nomeDoPagamento } from './ComandaConcluida';
import { ComandaFechada } from './ComandaFechada';
import { ListaComandas, type AbaComandas } from './ListaComandas';
import { Recibo, type LinhaRecibo } from './Recibo';
import { SemHorario, type ClienteEscolhida } from './SemHorario';
import {
  METODOS_PAG, METODO_SALDO, ehCartao, infoMetodo,
  type AgDia, type ClienteComanda, type ComandaItem, type LinhaLista, type Split, type SucessoRecibo, type VisaoComanda,
} from './tipos';
import { useTecladoComanda } from './useTecladoComanda';
import { useAtalhosAgenda } from '../agenda/teclado';
import { AvaliacaoDetalhe } from '../agenda/DetalheAtendimento';
import {
  AlertCircle, ArrowLeft, Check, Info, Layers, Minus, Package, Pencil, Plus, Receipt, Scissors, SplitSquareHorizontal, Trash2, Wallet, X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SearchSelect } from '@/components/SearchSelect';
import { filtrarPorBusca } from '@shared/busca';
import { useAgora } from '@/lib/useAgora';
import { startOfDay, endOfDay, parseISO, addDays, addMonths } from 'date-fns';
import {
  fmtTaxa, valorLiquido, acrescimoRepasse, configIndisponivel, AVISO_CARTOES_SEM_TAXA, maquininhaPadrao, opcoesMaquininha, bandeirasAtivas, nomeBandeira, parcelasDisponiveis,
  type ConfigCartoes,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import { tocarForma, acompanharTotal, podeDividir, dividirEmDuas, valorNoCampo } from '@shared/comanda-pagamento';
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
import { limitesDias, limitesMes, chaveDiaExibido, hojeBRT, chaveDiaBRT, horaBRT, rotuloDataHoraBRT, rotuloDiaCurto, rotuloMesAno } from '@shared/periodos';
import { limitesSemanaDe } from '@shared/clientes-agendadas';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { carregarExtrasRecentes, chaveItem, itensMaisLancados, type ExtraLancado } from '@shared/comanda-sugestoes';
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
import {
  saldoParaUsar, ROTULO_SALDO, REGRAS_SALDO_SEM_109, limiteSaldoComanda, textoTiposSaldo, TEXTO_REPASSE, type RegrasSaldo,
} from '@shared/saldo-cliente';
import { carregarSaldoDisponivel, carregarRegrasSaldo } from '@shared/saldo-cliente-consultas';
import { DURACAO } from '@shared/movimento';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { LembreteDaComanda } from '@/components/observacoes/NaComanda';

const supabase = createClient();

/** Colunas de um atendimento na Comanda: cliente, profissional e serviços. */
const COLUNAS_ATENDIMENTO = `*,
        cliente:clientes!agendamentos_cliente_id_fkey(id, nome, telefone),
        profissional:users!agendamentos_profissional_id_fkey(id, nome),
        servico:servicos(id, nome, preco),
        agendamento_servicos(id,servico_id,valor,duracao_minutos,ordem,servico:servicos(id,nome))`;

type ExtraGravado = ItemComandaCru & {
  servico_id: string | null; produto_id: string | null; pacote_id: string | null; profissional_id: string | null;
};
type PagamentoGravado = PagamentoCru & {
  created_at: string | null; maquininha_id?: string | null; acrescimo_taxa?: number | null;
};

/** Caminho antigo (sem a 090) não usa saldo: nada foi gravado, a pessoa escolhe outra forma. */
const MSG_SALDO_SEM_FUNCAO = 'O saldo da cliente não pode ser usado: o banco precisa de atualização. Escolha outra forma de pagamento e tente de novo.';

function uid() { return crypto.randomUUID(); }

/** Comanda a abrir assim que o dia dela carregar (linha de outro dia, link da Agenda ou sem horário). */
type Abrindo = { dia: string; chave?: string; agendamentoId?: string; avulsa?: ClienteComanda };

const MSG_FORA_DA_LISTA = 'Este atendimento não está disponível na sua lista de comandas.';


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
  // Dia a que `agDia` se refere ('' enquanto carrega): evita casar a lista velha com o dia novo.
  const [diaCarregado,      setDiaCarregado]      = useState('');
  const [erroDia,           setErroDia]           = useState('');
  const [view,              setView]              = useState<VisaoComanda>('dia');
  const [aba,               setAba]               = useState<AbaComandas>('abertas');
  // Semana e Mês: atendimentos do período inteiro. O dia aberto continua vindo de `agDia`.
  const [periodo,           setPeriodo]           = useState<{ chave: string; ags: AgDia[]; extras: ComandaSoExtras[]; erro: string } | null>(null);
  const [recargaPeriodo,    setRecargaPeriodo]    = useState(0);
  const [abrindo,           setAbrindo]           = useState<Abrindo | null>(null);
  const [escolhendoCliente, setEscolhendoCliente] = useState(false);
  const [comandaExistenteId, setComandaExistenteId] = useState<string | null>(null);
  // Comanda fechada abre só para leitura; "Corrigir comanda" libera a edição.
  const [corrigindo, setCorrigindo] = useState(false);
  const [lendoFechada, setLendoFechada] = useState(false);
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
  const [extrasRecentes, setExtrasRecentes] = useState<ExtraLancado[]>([]);

  // Comanda em aberto
  const [clienteSel, setClienteSel] = useState<ClienteComanda | null>(null);
  const [itensLancados, setItens] = useState<ComandaItem[]>([]);
  // Itens que a pessoa acabou de adicionar entram abrindo a linha; os removidos saem fechando.
  const [uidsNovos, setUidsNovos] = useState<string[]>([]);
  const [saindoUids, setSaindoUids] = useState<string[]>([]);
  const uidNovo = () => { const u = uid(); setUidsNovos(prev => [...prev, u]); return u; };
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
        void carregarExtrasRecentes(supabase, empresaAtivaId).then(extras => {
          if (ativo) setExtrasRecentes(extras);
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
    setDiaCarregado('');
    setErroDia('');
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
      if (rAgs.error) setErroDia(mensagemErroBanco(rAgs.error, 'carregar as comandas do dia'));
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
      setDiaCarregado(chaveDiaExibido(dataComanda));
      setLoading(false);
    });
    return () => {
      if (reqDiaRef.current === req) reqDiaRef.current = req + 1;
    };
  }, [empresaId, dataComanda]);

  /** Agendamentos de um dia (exceto cancelados/faltas), com cliente, profissional e serviços. */
  function consultarAgendamentosDoDia(empId: string, dia: Date) {
    return supabase.from('agendamentos')
      .select(COLUNAS_ATENDIMENTO)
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
    setRecargaPeriodo(n => n + 1);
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

  // ── Semana e Mês: o período inteiro, em páginas (o PostgREST corta em 1000 linhas sem avisar)
  const chavePeriodo = useMemo(() => {
    if (view === 'dia') return '';
    const l = view === 'semana' ? limitesSemanaDe(diaComanda) : limitesMes(diaComanda.slice(0, 7));
    return `${l.startDate}|${l.endDate}`;
  }, [view, diaComanda]);

  useEffect(() => {
    if (!empresaId || !chavePeriodo) return;
    let vivo = true;
    const [inicio, fim] = chavePeriodo.split('|');
    const l = limitesDias(inicio, fim);
    Promise.all([
      buscarTodasOuLancar<AgDia>((de, ate) => supabase.from('agendamentos').select(COLUNAS_ATENDIMENTO)
        .eq('empresa_id', empresaId).gte('data_hora_inicio', l.startIso).lte('data_hora_inicio', l.endIso)
        .not('status', 'in', '("cancelado","faltou")').order('data_hora_inicio').order('id').range(de, ate)),
      carregarComandasSoExtrasDoDia(supabase, empresaId, l),
    ])
      .then(([ags, extras]) => { if (vivo) setPeriodo({ chave: chavePeriodo, ags, extras, erro: '' }); })
      .catch(e => {
        if (vivo) setPeriodo({ chave: chavePeriodo, ags: [], extras: [], erro: mensagemErroBanco({ message: e instanceof Error ? e.message : '' }, 'carregar as comandas do período') });
      });
    return () => { vivo = false; };
  }, [empresaId, chavePeriodo, recargaPeriodo]);
  const carregandoPeriodo = !!chavePeriodo && periodo?.chave !== chavePeriodo;

  // ── Navegação
  /** Vai para um dia. Uma abertura que esperava outro dia deixa de valer. */
  function irParaDia(dia: string) {
    setAbrindo(null);
    if (dia !== diaComanda) mudarDia(dataDoDia(dia));
  }
  /** Período anterior ou próximo, no tamanho da visão. */
  function passarPeriodo(passo: 1 | -1) {
    const d = view === 'mes' ? addMonths(dataComanda, passo) : addDays(dataComanda, view === 'semana' ? passo * 7 : passo);
    irParaDia(chaveDiaExibido(d));
  }

  // ── Clientes do dia (agrupados)
  const clientesDia = useMemo<ClienteComanda[]>(() =>
    cartoesComandaDoDia(agDia, soExtrasDia).map(c => ({
      id: c.clienteId, chave: c.chave, nome: c.nome, telefone: c.telefone,
      agendamentos: c.agendamentos, comandaId: c.comandaId,
    })), [agDia, soExtrasDia]);

  /** Linhas da visão aberta. No dia aberto vale sempre `clientesDia`, que já reflete o que foi fechado aqui. */
  const linhasPeriodo = useMemo<LinhaLista[]>(() => {
    const doDia = (dia: string, cartoes: ClienteComanda[]) => cartoes.map(cartao => ({ id: `${dia}|${cartao.chave}`, dia, cartao }));
    if (!chavePeriodo) return doDia(diaComanda, clientesDia);
    if (periodo?.chave !== chavePeriodo) return [];
    const porDia = new Map<string, { ags: AgDia[]; extras: ComandaSoExtras[] }>();
    const caixa = (dia: string) => porDia.get(dia) ?? porDia.set(dia, { ags: [], extras: [] }).get(dia)!;
    for (const a of periodo.ags) caixa(chaveDiaBRT(a.data_hora_inicio)).ags.push(a);
    for (const c of periodo.extras) caixa(chaveDiaBRT(c.fechada_at)).extras.push(c);
    if (diaCarregado === diaComanda) caixa(diaComanda);
    return [...porDia].sort(([a], [b]) => a.localeCompare(b)).flatMap(([dia, { ags, extras }]) => doDia(dia,
      dia === diaCarregado ? clientesDia : cartoesComandaDoDia(ags, extras).map(c => ({
        id: c.clienteId, chave: c.chave, nome: c.nome, telefone: c.telefone, agendamentos: c.agendamentos, comandaId: c.comandaId,
      }))));
  }, [chavePeriodo, periodo, clientesDia, diaCarregado, diaComanda]);

  const [buscaCliente, setBuscaCliente] = useState('');
  const linhasDaProfissional = useMemo(() => {
    const visiveis = new Set(filtrarCartoesPorProfissional(linhasPeriodo.map(l => l.cartao), filtroAtivo));
    return linhasPeriodo.filter(l => visiveis.has(l.cartao));
  }, [linhasPeriodo, filtroAtivo]);
  /** Busca por cliente, telefone ou serviço. Fechadas: o dia mais recente primeiro. */
  const { abertas, fechadas } = useMemo(() => {
    const achadas = filtrarPorBusca(linhasDaProfissional, buscaCliente, ({ cartao: c }) => [
      c.nome, c.telefone,
      ...c.agendamentos.flatMap(a => [a.servico?.nome, ...(a.agendamento_servicos ?? []).map(s => s.servico?.nome)]),
    ]);
    return {
      abertas: achadas.filter(l => l.cartao.comandaId === null),
      fechadas: achadas.filter(l => l.cartao.comandaId !== null).sort((a, b) => b.dia.localeCompare(a.dia)),
    };
  }, [linhasDaProfissional, buscaCliente]);
  const backlogVisivel = useMemo(
    () => filtrarBacklogPorProfissional(backlog, filtroAtivo), [backlog, filtroAtivo]);

  /** Atendimentos da visão aberta, para os totais do pé da lista. */
  const agsPeriodo = useMemo(() => linhasPeriodo.flatMap(l => l.cartao.agendamentos), [linhasPeriodo]);
  /** Soma o valor de todos os atendimentos já concluídos (comandas fechadas) no período. */
  const totalDia = useMemo(
    () => agsPeriodo.filter(ag => ag.status === 'concluido').reduce((s, ag) => s + valorCobradoAtendimento(ag), 0),
    [agsPeriodo],
  );
  /** O já fechado mais o que falta fechar. Sessão de pacote não cobra de novo. */
  const previstoDia = useMemo(
    () => totalDia + agsPeriodo.filter(ag => ag.status !== 'concluido' && !ag.pacote_cliente_id).reduce((s, ag) => s + Number(ag.valor), 0),
    [agsPeriodo, totalDia],
  );
  /**
   * Total da profissional escolhida no filtro (padrão do dono, 2026-12): o número grande segue o
   * filtro e o total do salão fica ao lado. Com "Todas", só o total do salão. Mesma regra de valor.
   */
  const totalDiaProf = useMemo(
    () => filtroAtivo
      ? agsPeriodo.filter(ag => ag.status === 'concluido' && ag.profissional?.id === filtroAtivo)
          .reduce((s, ag) => s + valorCobradoAtendimento(ag), 0)
      : null,
    [agsPeriodo, filtroAtivo],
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

  /** Aberta vai direto para a cobrança; fechada abre para leitura. */
  function abrirCartao(c: ClienteComanda) {
    if (c.comandaId) void abrirComandaFechada(c);
    else abrirComanda(c);
  }

  /** Leva a tela até o dia e abre a comanda quando ele carregar (ver `aoCarregarDia`). */
  function abrirEmOutroDia(alvo: Abrindo) {
    setAbrindo(alvo);
    mudarDia(dataDoDia(alvo.dia));
  }

  /** O painel envia só o ID. Abertura limitada aos atendimentos da empresa ativa; de outro dia, vai até lá. */
  async function abrirAtendimento(id: string) {
    if (clienteSel || fechando || sucesso || !empresaId) return;
    const cartao = clientesDia.find(c => c.agendamentos.some(a => a.id === id));
    if (cartao) {
      if (bloqueioCartao(cartao)) { setToast(MSG_FORA_DA_LISTA); return; }
      setAba(cartao.comandaId ? 'fechadas' : 'abertas');
      abrirCartao(cartao);
      return;
    }
    const { data } = await supabase.from('agendamentos').select('data_hora_inicio').eq('empresa_id', empresaId).eq('id', id).maybeSingle();
    const dia = data ? chaveDiaBRT((data as { data_hora_inicio: string }).data_hora_inicio) : '';
    if (!dia || dia === diaComanda) { setToast(MSG_FORA_DA_LISTA); return; }
    abrirEmOutroDia({ dia, agendamentoId: id });
  }

  /** Clique na lista. A comanda que já está aberta continua como está, com o que foi digitado. */
  function abrirLinha(l: LinhaLista, evento: MouseEvent) {
    if (l.id === linhaAberta) {
      if (evento.detail === 0) teclado.focarEditor('itens');
      return;
    }
    if (l.dia === diaCarregado) abrirCartao(l.cartao);
    else abrirEmOutroDia({ dia: l.dia, chave: l.cartao.chave });
  }

  /** Comanda sem horário marcado: sempre no dia de hoje, que é quando ela será fechada. */
  function abrirSemHorario(c: ClienteEscolhida) {
    setEscolhendoCliente(false);
    const avulsa: ClienteComanda = { ...c, telefone: c.telefone || undefined, chave: `${c.id}|avulsa`, comandaId: null, agendamentos: [], avulsa: true };
    if (diaCarregado === hojeBRT()) abrirAvulsa(avulsa);
    else abrirEmOutroDia({ dia: hojeBRT(), avulsa });
  }

  /** Quem já tem atendimento a fechar hoje usa a comanda dele: não abre uma segunda. */
  function abrirAvulsa(avulsa: ClienteComanda) {
    const doDia = avulsa.id === '__sem__' ? undefined
      : clientesDia.find(c => c.id === avulsa.id && c.comandaId === null && !bloqueioCartao(c));
    if (doDia) setToast(`${avulsa.nome} já tem uma comanda a fechar hoje. Abri a dela.`);
    setAba('abertas');
    abrirComanda(doDia ?? avulsa);
  }

  const aoCarregarDia = useEffectEvent((dia: string) => {
    if (abrindo?.dia !== dia) return;
    setAbrindo(null);
    if (abrindo.avulsa) { abrirAvulsa(abrindo.avulsa); return; }
    const c = clientesDia.find(x => abrindo.chave ? x.chave === abrindo.chave : x.agendamentos.some(a => a.id === abrindo.agendamentoId));
    if (!c || bloqueioCartao(c)) { setToast(MSG_FORA_DA_LISTA); return; }
    setAba(c.comandaId ? 'fechadas' : 'abertas');
    abrirCartao(c);
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- abre a comanda pedida só quando a lista do dia chega
  useEffect(() => { if (diaCarregado) aoCarregarDia(diaCarregado); }, [diaCarregado]);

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
    setCorrigindo(false);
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
    setCorrigindo(false);
    setLendoFechada(true);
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
      setItens([]); setItensOriginais([]); setCargaFalhou(true); setLendoFechada(false);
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
      setItens([]); setItensOriginais([]); setSplits([]); setDescontoEntrada(''); setCargaFalhou(true); setLendoFechada(false);
      setErro(mensagemErroBanco(e as { code?: string; message?: string }, 'abrir a comanda'));
      return;
    }
    if (abertura !== aberturaRef.current) return;
    for (const e of extras) e.comissao_paga = pagas.has(e.item_id!);
    setItensOriginais(extras.map(e => ({
      item_id: e.item_id!, valor: e.valor, quantidade: e.quantidade, profissional_id: e.profissional_id ?? null,
    })));

    setItens([...agItems, ...extras]);
    setLendoFechada(false);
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
    setSucesso({ nome: nomeCliente, valor: total, telefone: telefoneCliente, itens: reciboItens, splits: reciboSplits, desconto: reciboDesconto, descontoReserva: reciboDescontoReserva, data: new Date(), ...extrasDoRecibo(), correcao: true });
    setRecargaPeriodo(n => n + 1);
    fetchBacklog();
  }

  // ── Itens: adicionar/remover
  /** Opção do campo único "Adicionar" (`servico:ID`, `produto:ID` ou `pacote:ID`). */
  function adicionarItem(chave: string) {
    const [tipo, id] = chave.split(':');
    if (tipo === 'servico') adicionarServico(id);
    else if (tipo === 'produto') adicionarProduto(id);
    else adicionarPacote(id);
  }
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
    // O mesmo produto de novo, com o mesmo preço, soma na quantidade em vez de repetir a linha.
    const igual = itens.find(i => i.tipo === 'produto' && i.produto_id === p.id && !i.item_id && i.valor === p.preco_venda && !saindoUids.includes(i.uid));
    if (igual) { atualizarQtd(igual.uid, String(igual.quantidade + 1).replace('.', ',')); return; }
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
  // Ajusta os pagamentos antes de exibir o novo total: primeiro o saldo, depois o pagamento posto
  // pela tela, que cobre o que sobrar (o digitado não muda). Registra os limites da última
  // conferência para não desfazer valores digitados nem aumentar um saldo manual já limitado antes.
  const [limitesConferidos, setLimitesConferidos] = useState({ tetoSaldo, totalAntesDoSaldo, saldoEditado, podeUsarSaldo });
  if (!Object.is(limitesConferidos.tetoSaldo, tetoSaldo) ||
    !Object.is(limitesConferidos.totalAntesDoSaldo, totalAntesDoSaldo) ||
    limitesConferidos.saldoEditado !== saldoEditado || limitesConferidos.podeUsarSaldo !== podeUsarSaldo) {
    setLimitesConferidos({ tetoSaldo, totalAntesDoSaldo, saldoEditado, podeUsarSaldo });
    const ajustarSaldo = (atual: Split[]): Split[] => {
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
        // Pagamento posto pela tela (`auto`) não conta: ele se ajusta logo abaixo ao que o saldo deixar.
        const outros = semSaldo.filter(x => !x.auto).reduce((t, x) => t + Math.max(parseValorBR(x.valor), 0), 0);
        valor = Math.round(Math.min(tetoSaldo, Math.max(totalAntesDoSaldo - outros, 0)) * 100) / 100;
      }
      if (valor <= 0) return idx < 0 ? atual : semSaldo;
      const campo = valorNoCampo(valor);
      if (existente && existente.valor === campo && idx === 0) return atual;
      return [{ ...(existente ?? {}), metodo: 'saldo', valor: campo }, ...semSaldo];
    };
    setSplits(atual => acompanharTotal(ajustarSaldo(atual), Math.round(totalAntesDoSaldo * 100) / 100));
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

  /** O que a tela final precisa além dos valores: pacote usado, troco guardado e de quem é a avaliação. */
  function extrasDoRecibo(): Pick<SucessoRecibo, 'usouPacote' | 'trocoGuardado' | 'clienteId' | 'atendimentoId'> {
    return {
      usouPacote: itens.some(i => !!i.agendamento_id && !!pacoteLinks[i.agendamento_id]),
      trocoGuardado: guardarTroco,
      clienteId: clienteSel && clienteSel.id !== '__sem__' ? clienteSel.id : undefined,
      atendimentoId: itens.find(i => i.agendamento_id)?.agendamento_id,
    };
  }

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
  /** Toque numa forma: põe o que falta nela, troca de forma ou tira (regras em `shared/comanda-pagamento`). */
  function adicionarSplit(metodo: string) {
    const novos = tocarForma<Split>(splits, metodo, total, valor => ({
      metodo, valor,
      ...(ehCartao(metodo) ? {
        maquininhaId: maquininhaPadrao(config)?.id ?? null,
        ...(regrasSaldo.repassePermitido && regrasSaldo.repassePadrao ? { repassarTaxa: true } : {}),
      } : {}),
    }));
    // Outra forma entrou no lugar do saldo: ele não volta sozinho.
    if (splits.some(s => s.metodo === 'saldo') && !novos.some(s => s.metodo === 'saldo')) setSaldoEditado(true);
    setSplits(novos);
  }
  function atualizarSplitRepasse(idx: number, repassarTaxa: boolean) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, repassarTaxa } : s));
  }
  function atualizarSplit(idx: number, valor: string) {
    setSplits(prev => acompanharTotal(prev.map((s, i) => {
      if (i !== idx) return s;
      if (s.metodo !== 'saldo') return { ...s, valor, auto: false };
      // Saldo: limitado ao disponível e ao total a pagar
      return { ...s, valor: parseValorBR(valor) > tetoSaldo + 0.005 ? valorNoCampo(tetoSaldo) : valor };
    }), total));
    if (splits[idx]?.metodo === 'saldo') setSaldoEditado(true);
  }
  function removerSplit(idx: number) {
    if (splits[idx]?.metodo === 'saldo') setSaldoEditado(true);
    setSplits(prev => acompanharTotal(prev.filter((_, i) => i !== idx), total));
  }
  /** "Não usar saldo": tira o split de saldo e para de recriá-lo. */
  function naoUsarSaldo() {
    setSaldoEditado(true);
    setSplits(prev => acompanharTotal(prev.filter(s => s.metodo !== 'saldo'), total));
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
    setSucesso({ nome: nomeCliente, valor: total, telefone: telefoneCliente, itens: reciboItens, splits: reciboSplits, desconto: reciboDesconto, descontoReserva: reciboDescontoReserva, data: new Date(), ...extrasDoRecibo() });
    setRecargaPeriodo(n => n + 1);
    fetchBacklog();
  }

  // ── Render ────────────────────────────────────────────────────

  // Confere de novo a fila e o acesso no momento de avançar, inclusive se a permissão mudou.
  const proximoCliente = sucesso && chaveProximoCliente && !loading
    ? clientesDia.find(c => c.chave === chaveProximoCliente && c.comandaId === null && !bloqueioCartao(c))
    : null;
  const mostrarDetalhe = !!(clienteSel || sucesso || abrindo);
  const soLeitura = !!comandaExistenteId && !corrigindo;
  const cadastrada = !!clienteSel && clienteSel.id !== '__sem__';
  const linhaAberta = clienteSel ? cartaoDoFechamento(clienteSel) : abrindo?.chave ? `${abrindo.dia}|${abrindo.chave}` : undefined;
  const formas = METODOS_PAG.filter(m => podeDesconto || m.key !== 'cortesia');
  const escolherForma = (posicao: number) => {
    const forma = formas[posicao - 1];
    if (forma && !soLeitura && !fechando) adicionarSplit(forma.key);
  };
  const teclado = useTecladoComanda({
    chave: linhaAberta, recibo: !!sucesso, ocupada: fechando || conferindoPendente,
    escolherForma, limparBusca: () => setBuscaCliente(''), formasNaTela: splits.map(s => s.metodo).join('+'),
  });
  // Com uma comanda aberta, trocar de período por uma tecla perderia o que foi digitado.
  const livre = (acao: () => void) => () => { if (!mostrarDetalhe) acao(); };
  useAtalhosAgenda({
    visao: v => livre(() => setView(v === 'timeline' ? 'dia' : v))(),
    periodo: passo => livre(() => passarPeriodo(passo))(),
    hoje: livre(() => irParaDia(hojeBRT())),
    buscar: teclado.buscar,
  });

  const agora = new Date(useAgora()).getTime();
  const hoje = hojeBRT();
  const semana = limitesSemanaDe(diaComanda);
  const rotuloPeriodo = view === 'mes' ? rotuloMesAno(diaComanda)
    : view === 'semana' ? `${semana.startDate.slice(8, 10)}/${semana.startDate.slice(5, 7)} a ${semana.endDate.slice(8, 10)}/${semana.endDate.slice(5, 7)}`
    : diaComanda === hoje ? 'Hoje' : rotuloDiaCurto(diaComanda);
  // Comandas esquecidas em outro período: as do período aberto já aparecem na lista, em âmbar.
  const [inicioPeriodo, fimPeriodo] = chavePeriodo ? chavePeriodo.split('|') : [diaComanda, diaComanda];
  const esquecidas = backlogVisivel.map(b => chaveDiaBRT(b.data)).filter(d => d < inicioPeriodo || d > fimPeriodo);
  const carregandoLista = view === 'dia' ? loading : carregandoPeriodo;
  const nAbertas = linhasDaProfissional.filter(l => l.cartao.comandaId === null).length;
  const nFechadas = linhasDaProfissional.length - nAbertas;

  // Campo único "Adicionar". Em comanda fechada só entra serviço extra: a edição não baixa estoque
  // nem vende pacote. Pacote exige cliente cadastrada e a permissão de vender.
  const opcoesItem = [
    ...servicos.map(s => ({ value: chaveItem('servico', s.id), label: s.nome, sub: `Serviço, ${fmtBRL(s.preco)}` })),
    ...(!comandaExistenteId ? produtos.map(p => ({ value: chaveItem('produto', p.id), label: p.nome, sub: `Produto, ${fmtBRL(p.preco_venda)}` })) : []),
    ...(!comandaExistenteId && podeVenderPacote && cadastrada ? pacotesCat.map(p => ({ value: chaveItem('pacote', p.id), label: p.nome, sub: `Pacote, ${fmtBRL(p.preco)}` })) : []),
  ];
  const jaNaComanda = new Set(itens.map(i => (i.servico_id ? chaveItem('servico', i.servico_id) : i.produto_id ? chaveItem('produto', i.produto_id) : '')));
  const sugestoes = itensMaisLancados(extrasRecentes, new Set(opcoesItem.map(o => o.value).filter(v => !jaNaComanda.has(v))));
  const primeiroNome = cadastrada ? clienteSel!.nome.trim().split(/\s+/)[0] : 'a cliente';

  // Recibo ao lado: a mesma conta da tela, item por item.
  const itensDoRecibo = (lista: ComandaItem[], vinculos: Record<string, string | null>): LinhaRecibo[] => lista.map(i => ({
    id: i.uid, nome: `${i.quantidade !== 1 ? `${String(i.quantidade).replace('.', ',')}× ` : ''}${i.descricao}`, valor: i.valor * i.quantidade,
    texto: i.agendamento_id && vinculos[i.agendamento_id] && i.valor === 0 ? 'pacote' : undefined,
    entrando: uidsNovos.includes(i.uid), saindo: saindoUids.includes(i.uid),
  }));
  const pagamentosDoRecibo = (lista: Split[]) => lista.filter(s => parseValorBR(s.valor) > 0 || s.metodo === 'cortesia')
    .map((s, i) => ({ id: `${s.metodo}-${i}`, nome: nomeDoPagamento(s, config), valor: parseValorBR(s.valor) }));
  /** Taxa da maquininha descontada dos cartões e o que cai para o salão. */
  const taxaMaquininha = Math.round(splitsNumericos.reduce((soma, x) => {
    const taxa = ehCartao(x.metodo) ? taxaDoSplit(x, config) : null;
    if (!taxa) return soma;
    const passado = x.valor + (x.repassarTaxa ? acrescimoRepasse(x.valor, taxa) : 0);
    return soma + passado - valorLiquido(passado, taxa);
  }, 0) * 100) / 100;

  /** Recibo por WhatsApp, com o texto único do web e do app. */
  function enviarRecibo(r: SucessoRecibo) {
    const texto = gerarTextoRecibo({
      nome: r.nome, valor: r.valor, dataIso: r.data.toISOString(),
      itens: r.itens.map(i => ({ descricao: i.descricao, quantidade: i.quantidade, valor: i.valor })),
      splits: r.splits.map(sp => {
        const v = parseValorBR(sp.valor);
        const acrescimo = ehCartao(sp.metodo) && sp.repassarTaxa ? acrescimoRepasse(v, taxaDoSplit(sp, config)) : 0;
        return { metodo: sp.metodo, valor: v, bandeira: sp.bandeira, parcelas: sp.parcelas, acrescimo };
      }),
      desconto: r.desconto, descontoReserva: r.descontoReserva,
      nomeBandeira: chave => nomeBandeira(config, chave),
    });
    window.open(linkWhatsAppRecibo(r.telefone!, texto), '_blank');
  }
  const avaliacaoDe = (agendamentoId?: string, clienteId?: string, nome = '') => agendamentoId && clienteId && empresaId && (
    <AvaliacaoDetalhe key={agendamentoId} agendamentoId={agendamentoId} empresaId={empresaId} clienteId={clienteId} compacta
      titulo={`Como ${nome.trim().split(/\s+/)[0]} avalia o atendimento?`} />
  );
  const semPermissaoFechar = !comandaExistenteId && !podeFechar;

  return (
    <div ref={teclado.painel} onKeyDown={teclado.navegar} className={`bm-page bm-comanda-shell${mostrarDetalhe ? ' com-comanda' : ''}`}>
      <Suspense fallback={null}>
        <AtalhoAtendimento pronto={!loading && !!meuUserId && !!empresaId} abrir={abrirAtendimento} />
      </Suspense>
      {toast && (
        <div role="status" className="bm-entra-aviso-topo fixed top-[calc(16px+var(--bm-topo-seguro))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] bg-primary text-on-solid text-sm font-semibold px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2 pointer-events-none">
          <Info size={15}/>{toast}
        </div>
      )}

      <CabecalhoTela titulo="Comandas" className="bm-cab-linha" apoio={carregandoLista ? 'Carregando as comandas' : (
        `${nAbertas === 0 ? 'Nenhuma comanda a fechar' : nAbertas === 1 ? '1 comanda a fechar' : `${nAbertas} comandas a fechar`}, ${nFechadas === 1 ? '1 fechada' : `${nFechadas} fechadas`}`
      )} acoesTopo={<>
        {(hoje < inicioPeriodo || hoje > fimPeriodo) && (
          <button type="button" className="ag-botao" aria-keyshortcuts="H" onClick={() => irParaDia(hoje)}>Hoje</button>
        )}
        {podeFechar && (
          <button type="button" className="ag-botao cmd-sem-horario" onClick={() => setEscolhendoCliente(true)} disabled={!empresaId || fechando || conferindoPendente}>
            <Plus size={16} />Sem horário
          </button>
        )}
      </>}/>

      {esquecidas.length > 0 && (
        <div className="cmd-aviso">
          <AlertCircle size={18} />
          <p>
            {esquecidas.length === 1 ? 'Uma comanda de outro dia não foi fechada, em ' : `${esquecidas.length} comandas de outros dias não foram fechadas. A mais antiga é de `}
            {esquecidas[0].slice(8, 10)}/{esquecidas[0].slice(5, 7)}.
          </p>
          <button type="button" className="cmd-botao" onClick={() => { setView('dia'); setAba('abertas'); irParaDia(esquecidas[0]); }}>Ver esse dia</button>
        </div>
      )}
      {erro && !clienteSel && <div role="alert" className="cmd-aviso erro"><AlertCircle size={18} /><p>{erro}</p></div>}

      <div className="cmd-grade">
        <ListaComandas
          visao={view} dia={diaComanda} rotulo={rotuloPeriodo} aoMudarVisao={setView} aoPassar={passarPeriodo} aoEscolherDia={irParaDia}
          busca={buscaCliente} aoBuscar={setBuscaCliente}
          filtro={verTodas && membros.length > 0 && (
            <SearchSelect
              options={[{ value: '', label: 'Todas as profissionais' }, ...membros.map(m => ({ value: m.id, label: m.nome }))]}
              value={profFiltro}
              onChange={escolherProfFiltro}
              placeholder="Profissional: Todas"
              variante="filtro"
            />
          )}
          abertas={abertas} fechadas={fechadas} aba={aba} aoMudarAba={setAba}
          ativa={linhaAberta} carregando={carregandoLista} erro={view === 'dia' ? erroDia : periodo?.erro}
          aoRepetir={() => (view === 'dia' ? mudarDia(new Date(dataComanda)) : (setPeriodo(null), setRecargaPeriodo(n => n + 1)))}
          agora={agora} ocupada={fechando || conferindoPendente} bloqueio={bloqueioCartao} aoAbrir={abrirLinha}
          totais={{
            fechado: totalDiaProf ?? totalDia, previsto: previstoDia,
            profissional: totalDiaProf === null ? undefined : { nome: nomeProfFiltro, salao: totalDia },
          }}
        />

        {sucesso ? (
          <div className="cmd-mesa">
            <ComandaConcluida sucesso={sucesso} config={config} proximo={proximoCliente} empresaId={empresaId} usuario={meuUserId}
              avaliacao={avaliacaoDe(sucesso.atendimentoId, sucesso.clienteId, sucesso.nome)}
              aoAbrir={abrirCartao} aoVoltar={voltarParaLista} aoEnviar={() => enviarRecibo(sucesso)} />
            <aside className="cmd-conta-lado parada" aria-label="Recibo">
              <Recibo quando={rotuloDataHoraBRT(sucesso.data.toISOString())} cliente={sucesso.nome}
                itens={itensDoRecibo(sucesso.itens, sucesso.usouPacote ? pacoteLinks : {})}
                subtotal={sucesso.itens.reduce((t, i) => t + i.valor * i.quantidade, 0)} desconto={sucesso.desconto} reserva={sucesso.descontoReserva}
                total={sucesso.valor} pagamentos={pagamentosDoRecibo(sucesso.splits)} />
            </aside>
          </div>
        ) : !clienteSel ? (
          abrindo ? (
            <div className="cmd-mesa"><section className="cmd-painel" role="status" aria-label="Abrindo a comanda">
              <div className="cmd-topo"><Sk className="w-12 h-12 rounded-full" /><div className="flex flex-col gap-2"><Sk className="h-5 w-40" /><Sk className="h-3.5 w-56 max-w-full" /></div></div>
              <div className="cmd-corpo">{[1, 2, 3].map(i => <Sk key={i} className="h-14 w-full rounded-xl mb-3" />)}</div>
            </section></div>
          ) : (
            <div className="cmd-mesa cmd-nada">
              <Receipt size={30} />
              <h2>Nenhuma comanda aberta</h2>
              <p>Escolha uma cliente na lista para receber o atendimento. No teclado, use as setas e Enter.</p>
            </div>
          )
        ) : (
          <div className="cmd-mesa">
            <section className="cmd-painel" aria-label={`Comanda de ${clienteSel.nome}`}>
              <header className="cmd-topo">
                <Retrato nome={clienteSel.nome} tam={48} />
                <div className="cmd-topo-nome">
                  <h2 tabIndex={-1} data-titulo-comanda>{clienteSel.nome}</h2>
                  <p>{clienteSel.avulsa ? 'Sem horário marcado' : resumoCabecalhoComanda(clienteSel.agendamentos)}</p>
                  {comandaExistenteId && fechadaEm.at && (
                    <p>
                      Fechada em {rotuloDataHoraBRT(fechadaEm.at)}
                      {fechadaEm.original && fechadaEm.original !== fechadaEm.at ? `, fechada originalmente em ${rotuloDataHoraBRT(fechadaEm.original)}` : ''}
                    </p>
                  )}
                </div>
                {comandaExistenteId && <span className={`cmd-selo ${corrigindo ? 'ambar' : 'verde'}`}>{corrigindo ? 'Corrigindo' : 'Fechada'}</span>}
                <button type="button" data-voltar-comanda aria-label={soLeitura ? 'Voltar à lista de comandas' : 'Voltar à lista sem salvar a comanda'}
                  className="cmd-voltar" disabled={fechando || conferindoPendente} onClick={() => setClienteSel(null)}>
                  <ArrowLeft size={20} /><X size={18} />
                </button>
              </header>

              {soLeitura ? (
                <>
                  {erro && <div className="cmd-corpo"><div role="alert" className="cmd-aviso erro"><AlertCircle size={18} /><p>{erro}</p></div></div>}
                  <ComandaFechada lendo={lendoFechada} falhou={cargaFalhou} taxa={taxaMaquininha} recebe={recebido + acrescimoTotal - troco - taxaMaquininha}
                    retorno={cadastrada && clienteSel.agendamentos[0] ? `/agenda?repetir=${encodeURIComponent(clienteSel.agendamentos[0].id)}` : undefined}
                    avaliacao={cadastrada && avaliacaoDe(clienteSel.agendamentos[0]?.id, clienteSel.id, clienteSel.nome)}
                    historico={<HistoricoAlteracoes alteracoes={alteracoes} />}
                    aoRepetir={() => void abrirComandaFechada(clienteSel)}
                    aoCorrigir={() => { setCorrigindo(true); teclado.focarEditor('itens'); }}
                    aoEnviar={clienteSel.telefone ? () => enviarRecibo({
                      nome: clienteSel.nome, valor: total, telefone: clienteSel.telefone, itens, splits: splitsParaRecibo(),
                      desconto: descontoN, descontoReserva: descontoReservaAplicado, data: fechadaEm.at ? new Date(fechadaEm.at) : new Date(),
                    }) : undefined} />
                </>
              ) : (
                <div className="cmd-corpo">
                  {cadastrada && !comandaExistenteId && clienteSel.agendamentos.length > 0 && (
                    <LembreteDaComanda cliente={clienteSel} recado={clienteSel.agendamentos.map(a => a.observacao?.trim()).filter(Boolean).join('. ')}
                      servicoIds={clienteSel.agendamentos.flatMap(a => (a.agendamento_servicos?.length ? a.agendamento_servicos : [a]).map(s => s.servico?.id)).filter((id): id is string => !!id)} />
                  )}
                  {/* ── 110: dia e hora dos atendimentos da comanda fechada ── */}
                  {comandaExistenteId && Object.keys(datasEditadas).length > 0 && (
                    <section className="cmd-datas">
                      <h3>{ROTULO_DIA_HORA}</h3>
                      {Object.entries(datasEditadas).map(([agId, d]) => {
                        const ag = clienteSel.agendamentos.find(a => a.id === agId);
                        return (
                          <div key={agId}>
                            <span>{ag?.servico?.nome ?? 'Atendimento'}{datasAlteradas[agId] && <i>alterado</i>}</span>
                            <EntradaData value={d.dia} aria-label="Dia do atendimento" disabled={!podeEditarFechada || fechando}
                              onChange={e => { const v = e.target.value; setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], dia: v } })); }} />
                            <input type="time" value={d.hora} aria-label="Hora do atendimento" disabled={!podeEditarFechada || fechando}
                              onChange={e => { const v = e.target.value; setDatasEditadas(p => ({ ...p, [agId]: { ...p[agId], hora: v } })); }} />
                          </div>
                        );
                      })}
                    </section>
                  )}

                  {/* ── Itens ── */}
                  <h3 className="sr-only">Itens</h3>
                  <ul className="cmd-itens">
                    {itens.map(item => {
                      // Edição de comanda fechada: produto/pacote já baixaram estoque ou foram vendidos no
                      // fechamento: valor, quantidade e remoção ficam só leitura. Atendimento também não sai da
                      // comanda (continuaria concluído com esta comanda_id, contando na receita).
                      const emEdicao = !!comandaExistenteId;
                      const itemSoLeitura = emEdicao && (item.tipo === 'produto' || item.tipo === 'pacote');
                      // Atendimento coberto por sessão de pacote: valor travado em R$ 0 (para cobrar,
                      // desvincule o pacote), no fechamento novo e na edição.
                      const cobertoPorPacote = item.tipo === 'agendamento' && !!item.agendamento_id && !!pacoteLinks[item.agendamento_id];
                      // Pacote "a cobrar": valor combinado na venda (a função recusa outro valor; desconto
                      // só pelo desconto da comanda) e quantidade 1. Pode sair da comanda (fica pendente).
                      const aCobrar = item.tipo === 'pacote' && !!item.pacote_cliente_id;
                      const valorSoLeitura = itemSoLeitura || cobertoPorPacote || aCobrar;
                      const qtdSoLeitura = emEdicao || aCobrar;
                      const travadoComissao = emEdicao && !!item.comissao_paga;
                      const podeRemover = (!emEdicao || item.tipo === 'servico') && !travadoComissao;
                      const Icone = item.tipo === 'produto' ? Package : item.tipo === 'pacote' ? Layers : Scissors;
                      return (
                        // Linha que entra (item recém-adicionado) ou sai (removido): abre/fecha a própria altura.
                        <li key={item.uid} className={`bm-linha${uidsNovos.includes(item.uid) ? ' bm-linha-entra' : ''}${saindoUids.includes(item.uid) ? ' bm-linha-sai' : ''}`}>
                          <div>
                            <div className="cmd-item">
                              <span className={`cmd-item-icone ${item.tipo}`}><Icone size={18} /></span>
                              <span className="cmd-item-nome">
                                <b>{item.descricao}</b>
                                <small>
                                  {item.tipo === 'agendamento' ? 'Agendado' : item.tipo === 'servico' ? 'Serviço extra' : item.tipo === 'produto' ? 'Produto' : 'Pacote'}
                                  {item.profissional ? `, com ${item.profissional.split(' ')[0]}` : ''}
                                </small>
                              </span>
                              {/* Quantidade (só itens extras) */}
                              {item.tipo !== 'agendamento' && (
                                <span className={`cmd-qtd${qtdSoLeitura ? ' travada' : ''}`} title={emEdicao ? 'Quantidade não muda na edição de comanda fechada' : aCobrar ? 'Pacote a cobrar entra com quantidade 1' : undefined}>
                                  {!qtdSoLeitura && <button type="button" aria-label={`Tirar um ${item.descricao}`} disabled={item.quantidade <= 1} onClick={() => atualizarQtd(item.uid, String(item.quantidade - 1).replace('.', ','))}><Minus size={15} /></button>}
                                  <input
                                    key={item.quantidade}
                                    aria-label={`Quantidade de ${item.descricao}`}
                                    defaultValue={String(item.quantidade).replace('.', ',')}
                                    onBlur={e => { if (!qtdSoLeitura) atualizarQtd(item.uid, e.target.value); }}
                                    readOnly={qtdSoLeitura}
                                    inputMode="decimal"
                                  />
                                  {!qtdSoLeitura && <button type="button" aria-label={`Mais um ${item.descricao}`} onClick={() => atualizarQtd(item.uid, String(item.quantidade + 1).replace('.', ','))}><Plus size={15} /></button>}
                                </span>
                              )}
                              {/* Valor editável (produto/pacote só leitura em edição) */}
                              {cobertoPorPacote && item.valor === 0 ? <b className="cmd-incluso">Incluso</b> : (
                                <label className={`cmd-dinheiro${valorSoLeitura ? ' travada' : ''}`}
                                  title={cobertoPorPacote ? 'Coberto por sessão de pacote: desvincule para cobrar' : itemSoLeitura ? 'Produtos e pacotes não mudam na edição de comanda fechada' : aCobrar ? TEXTO_ITEM_A_COBRAR : undefined}>
                                  <span aria-hidden>R$</span>
                                  <input
                                    // key pelo valor: vincular/desvincular pacote muda o valor e o campo precisa refletir
                                    key={item.valor}
                                    aria-label={`Valor de ${item.descricao}`}
                                    defaultValue={valorNoCampo(item.valor)}
                                    onBlur={e => { if (!valorSoLeitura) atualizarValor(item.uid, e.target.value); }}
                                    readOnly={valorSoLeitura}
                                    inputMode="decimal"
                                  />
                                </label>
                              )}
                              {podeRemover ? (
                                <button type="button" className="cmd-icone tirar" aria-label={`Remover ${item.descricao} da comanda`}
                                  title={item.tipo === 'agendamento' ? 'Remover da comanda (não cancela o agendamento)' : aCobrar ? TITULO_TIRAR_A_COBRAR : 'Remover'}
                                  onClick={evento => {
                                    if (evento.detail === 0) teclado.focarEditor('itens');
                                    removerItem(item.uid);
                                  }}><Trash2 size={16} /></button>
                              ) : <span className="cmd-icone" aria-hidden />}
                            </div>
                            {/* Pacote "a cobrar": mesma nota do app (texto único em shared) */}
                            {aCobrar && !emEdicao && (<p className="cmd-item-nota">{TEXTO_ITEM_A_COBRAR}</p>)}
                            {/* Seletor de profissional para serviços extras */}
                            {item.tipo === 'servico' && (
                              <div className="cmd-item-nota">
                                <select aria-label={`Profissional para ${item.descricao}`} value={item.profissional_id ?? ''} disabled={travadoComissao}
                                  onChange={e => atualizarProfissional(item.uid, e.target.value)}>
                                  <option value="">Profissional (opcional)</option>
                                  {membros.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                                </select>
                                {travadoComissao && <span>Comissão já paga: profissional e remoção travadas</span>}
                              </div>
                            )}
                            {/* Vínculo com sessão de pacote: uma vez por atendimento, não por linha de serviço */}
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
                                  <div className={`cmd-pacote ${parcial ? 'ambar' : 'verde'}`}>
                                    <Layers size={17} />
                                    <span>
                                      <b>{pacoteVinculado.nome ? `${ROTULO_SESSAO_PACOTE}: ${pacoteVinculado.nome}` : ROTULO_SESSAO_PACOTE}</b>
                                      {parcial && <small>{AVISO_PACOTE_PARCIAL}</small>}
                                    </span>
                                    {/* Na edição (105) o desvincular vai para editar_comanda_v2: devolve a sessão e
                                        cria a comissão sobre o valor cobrado. */}
                                    <button type="button" className="cmd-botao pequeno" onClick={() => desvincularPacote(agendamentoId)}>Desvincular</button>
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
                              if (elegiveis.length === 0) return temParcial ? <p className="cmd-item-nota">{AVISO_PACOTE_PARCIAL}</p> : null;
                              return elegiveis.map(p => (
                                <div key={p.id} className="cmd-pacote">
                                  <Layers size={17} />
                                  <span><b>{p.nome}</b><small>{p.saldoTexto}</small></span>
                                  <button type="button" className="cmd-botao pequeno cheio" onClick={() => vincularPacote(agendamentoId, p.id)}>Usar 1 sessão</button>
                                </div>
                              ));
                            })()}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {itens.length === 0 && !cargaFalhou && <p className="cmd-dica">Adicione o que foi feito ou vendido.</p>}

                  <div className="cmd-adicionar">
                    <SearchSelect options={opcoesItem} value="" onChange={adicionarItem}
                      placeholder={comandaExistenteId ? 'Adicionar serviço extra' : podeVenderPacote && cadastrada ? 'Adicionar serviço, produto ou pacote' : 'Adicionar serviço ou produto'} />
                    {sugestoes.length > 0 && (
                      <div className="cmd-sugestoes" role="group" aria-label="Mais lançados">
                        {sugestoes.map(chave => {
                          const o = opcoesItem.find(x => x.value === chave)!;
                          return <button key={chave} type="button" onClick={() => adicionarItem(chave)}><Plus size={14} />{o.label}</button>;
                        })}
                      </div>
                    )}
                  </div>

                  {/* ── Desconto ── */}
                  {podeDesconto && (
                    <div className="cmd-desconto">
                      <h3>Desconto</h3>
                      {/* Seletor % / R$: trocar o modo limpa o valor para não reinterpretar o número */}
                      <div className="ag-visao" role="group" aria-label="Tipo de desconto">
                        {([['valor', 'R$'], ['percentual', '%']] as const).map(([modo, rotulo]) => (
                          <button key={modo} type="button" aria-pressed={descontoModo === modo}
                            onClick={() => { if (descontoModo !== modo) { setDescontoModo(modo); setDescontoEntrada(''); } }}>{rotulo}</button>
                        ))}
                      </div>
                      <label className={`cmd-dinheiro${erroDesconto ? ' com-erro' : ''}`}>
                        <span aria-hidden>{descontoModo === 'percentual' ? '%' : 'R$'}</span>
                        <input
                          aria-label={descontoModo === 'percentual' ? 'Desconto em porcentagem' : 'Desconto em reais'}
                          value={descontoEntrada}
                          onChange={e => setDescontoEntrada(e.target.value)}
                          inputMode="decimal"
                          placeholder={descontoModo === 'percentual' ? '0' : '0,00'}
                        />
                      </label>
                      {erroDesconto && <p role="alert">{erroDesconto}</p>}
                    </div>
                  )}

                  {/* ── Pagamento ── */}
                  <section className="cmd-pagar">
                    <h3>{total > 0.01 || itens.length === 0 ? `Como ${primeiroNome} vai pagar?` : 'Nada a cobrar'}</h3>
                    {itens.length > 0 && total < 0.01 && (
                      <p className="cmd-dica">
                        {descontoReservaAplicado > 0 && descontoN === 0 ? 'A taxa de reserva já paga cobre o total.'
                          : atendimentosVinculados(itens, pacoteLinks).length > 0 ? 'O pacote cobre o atendimento.'
                          : 'O total está zerado.'}
                        {resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && ' Será registrado como Cortesia.'}
                      </p>
                    )}

                    {/* Saldo da cliente disponível (na edição, inclui o que esta comanda já usou) */}
                    {podeUsarSaldo && saldoUsavel > 0 && (
                      <div className="cmd-saldo">
                        <Wallet size={17} style={{ color: tintaNoTema(METODO_SALDO.cor) }} />
                        <span>
                          {ROTULO_SALDO}: <Secret>{fmtBRL(saldoUsavel)}</Secret> disponível
                          {/* 109: tipos de item desligados limitam o que o saldo paga */}
                          {limiteTiposSaldo < totalAntesDoSaldo - 0.005 && (
                            <small>Nesta comanda o saldo paga até <Secret>{fmtBRL(limiteTiposSaldo)}</Secret>. {textoTiposSaldo(regrasSaldo)}</small>
                          )}
                        </span>
                        {!splits.some(s => s.metodo === 'saldo') && tetoSaldo > 0 && (
                          <button type="button" className="cmd-botao pequeno" onClick={evento => {
                            if (evento.detail === 0) teclado.focarEditor('pagamento');
                            usarSaldo();
                          }}>Usar saldo</button>
                        )}
                      </div>
                    )}

                    {/* Um toque põe tudo o que falta na forma; o número é a tecla dela */}
                    {(total >= 0.01 || itens.length === 0) && <div className="cmd-formas" role="group" aria-label="Adicionar forma de pagamento" style={{ '--n': formas.length } as React.CSSProperties}
                      aria-keyshortcuts="Alt+Shift+P" title="Teclas 1 a 5, ou Alt+Shift+P e as setas">
                      {formas.map(({ key, label, icon: Icon, cor }, i) => {
                        const posto = splits.filter(s => s.metodo === key).reduce((t, s) => t + parseValorBR(s.valor), 0);
                        return (
                          <button key={key} type="button" data-metodo-comanda={key} aria-label={label} aria-keyshortcuts={String(i + 1)}
                            aria-pressed={splits.some(s => s.metodo === key)} disabled={fechando || total < 0.01}
                            onClick={evento => {
                              // Em dinheiro, quase sempre se digita o valor recebido: com mouse, o campo já vem
                              // pronto. No toque não, para o teclado virtual não cobrir a tela.
                              teclado.selecionarValor.current = evento.detail === 0
                                || (key === 'dinheiro' && !!window.matchMedia?.('(pointer: fine)').matches);
                              adicionarSplit(key);
                            }}>
                            <Icon size={22} strokeWidth={2} style={{ color: tintaNoTema(cor) }} />
                            <b>{label}</b>
                            {posto > 0 && <small><Secret>{fmtBRL(posto)}</Secret></small>}
                            <kbd aria-hidden>{i + 1}</kbd>
                          </button>
                        );
                      })}
                    </div>}

                    {splits.length > 0 && (
                      <ul className="cmd-pagos">
                        {splits.map((s, i) => {
                          const m = infoMetodo(s.metodo);
                          const isCard = ehCartao(s.metodo);
                          const icone = <span className="cmd-pago-icone" style={{ background: fundoNoTema(m.cor, m.bg), color: tintaNoTema(m.cor) }}><m.icon size={17} /></span>;
                          if (s.metodo === 'saldo') return (
                            <li key={i}>
                              <div className="cmd-pago">
                                {icone}
                                <b>{m.label}<small>Até <Secret>{fmtBRL(tetoSaldo)}</Secret> nesta comanda</small></b>
                                <label className="cmd-dinheiro"><span aria-hidden>R$</span>
                                  <input value={s.valor} onChange={e => atualizarSplit(i, e.target.value)} inputMode="decimal" placeholder="0,00" aria-label="Valor usado do saldo da cliente" />
                                </label>
                                <button type="button" className="cmd-botao pequeno" onClick={evento => {
                                  if (evento.detail === 0) teclado.focarEditor('pagamento');
                                  naoUsarSaldo();
                                }}>Não usar saldo</button>
                              </div>
                            </li>
                          );
                          return (
                            <li key={i}>
                              <div className="cmd-pago">
                                {icone}
                                <b>{m.label}</b>
                                <label className="cmd-dinheiro"><span aria-hidden>R$</span>
                                  <input data-valor-pagamento aria-label={`Valor do pagamento em ${m.label}`} value={s.valor}
                                    onChange={e => atualizarSplit(i, e.target.value)} inputMode="decimal" placeholder="0,00" />
                                </label>
                                <button type="button" className="cmd-icone tirar" aria-label={`Remover pagamento em ${m.label}`}
                                  onClick={evento => {
                                    if (evento.detail === 0) teclado.focarEditor('pagamento');
                                    removerSplit(i);
                                  }}><X size={16} /></button>
                              </div>
                              {isCard && (
                                <div className="cmd-cartao">
                                  {opcoesMaquininha(config, maquininhaDoSplit(s)?.id).textoUnica && <p>{opcoesMaquininha(config, maquininhaDoSplit(s)?.id).textoUnica}</p>}
                                  {/* Bandeira gravada que foi desativada continua visível no pagamento reaberto */}
                                  <div className="cmd-bandeiras" role="group" aria-label={`Bandeira do pagamento em ${m.label}`}>
                                    {[...bandeirasAtivas(config), ...(s.bandeira && !bandeirasAtivas(config).some(b => b.chave === s.bandeira)
                                      ? [{ chave: s.bandeira, nome: nomeBandeira(config, s.bandeira) }] : [])].map(b => (
                                      <button key={b.chave} type="button" aria-pressed={s.bandeira === b.chave} onClick={() => atualizarSplitBandeira(i, b.chave)}>{b.nome}</button>
                                    ))}
                                  </div>
                                  <div className="cmd-cartao-campos">
                                    {opcoesMaquininha(config, maquininhaDoSplit(s)?.id).mostrarSeletor && (
                                      <label>Maquininha
                                        <select aria-label={`Maquininha do pagamento em ${m.label}`} value={maquininhaDoSplit(s)?.id ?? ''} onChange={e => atualizarSplitMaquininha(i, e.target.value)}>
                                          {/* Maquininha gravada que foi desativada continua visível, marcada "(desativada)", no pagamento reaberto */}
                                          {opcoesMaquininha(config, maquininhaDoSplit(s)?.id).opcoes.map(mq => <option key={mq.id} value={mq.id}>{mq.rotulo}</option>)}
                                        </select>
                                      </label>
                                    )}
                                    {s.metodo === 'credito' && (
                                      <label>Parcelas
                                        <select aria-label="Parcelas no crédito" value={s.parcelas ?? 1} onChange={e => atualizarSplitParcelas(i, Number(e.target.value))}>
                                          {(() => {
                                            const maq = maquininhaDoSplit(s);
                                            const opcoes = maq ? parcelasDisponiveis(maq) : [1];
                                            // Parcelas gravadas acima do máximo atual continuam visíveis no reaberto
                                            const atual = s.parcelas ?? 1;
                                            return (opcoes.includes(atual) ? opcoes : [...opcoes, atual]).map(n => (
                                              <option key={n} value={n}>{n}x{n === 1 ? ' (à vista)' : ` de ${fmtBRL(parseValorBR(s.valor) / n)}`}</option>
                                            ));
                                          })()}
                                        </select>
                                      </label>
                                    )}
                                  </div>
                                  {(() => {
                                    const valorN = parseValorBR(s.valor);
                                    // Pagamento reaberto e não alterado mostra a taxa gravada (a mesma que será salva)
                                    const taxa = taxaDoSplit(s, config);
                                    // Taxa nunca inventada: fecha normalmente, gravando o pagamento sem taxa.
                                    if (taxa === null) return <p className="ambar"><AlertCircle size={13} />Taxa não cadastrada para esta combinação</p>;
                                    // 109: repasse da taxa à cliente (cartão com taxa > 0 e a opção ligada)
                                    const podeRepassar = regrasSaldo.repassePermitido && taxa > 0;
                                    const repassar = podeRepassar && !!s.repassarTaxa;
                                    const acrescimo = repassar ? acrescimoRepasse(valorN, taxa) : 0;
                                    return (
                                      <>
                                        {podeRepassar && (
                                          <label className="cmd-repasse">
                                            <input type="checkbox" checked={repassar} onChange={e => atualizarSplitRepasse(i, e.target.checked)} />
                                            Repassar taxa da maquininha à cliente
                                          </label>
                                        )}
                                        {!valorN ? null : repassar ? (
                                          <div className="cmd-passar">
                                            <p><span>Passar na maquininha</span><b><Secret>{fmtBRL(valorN + acrescimo)}</Secret></b></p>
                                            <small>Taxa {fmtTaxa(taxa)}: + <Secret>{fmtBRL(acrescimo)}</Secret>. O salão recebe <Secret>{fmtBRL(valorN)}</Secret> líquidos. {TEXTO_REPASSE}</small>
                                          </div>
                                        ) : <p>Taxa {fmtTaxa(taxa)}. O salão recebe <b><Secret>{fmtBRL(valorLiquido(valorN, taxa))}</Secret></b>.</p>}
                                      </>
                                    );
                                  })()}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {podeDividir(splits, total) && (
                      <button type="button" className="cmd-dividir" onClick={() => {
                        setSplits(prev => dividirEmDuas(prev, total));
                        teclado.focarEditor('pagamento');
                      }}><SplitSquareHorizontal size={16} />Dividir em duas formas</button>
                    )}

                    {splits.length > 0 && falta > 0.01 && (
                      <p className="cmd-situacao ambar"><span>Falta</span><b><Secret>{fmtBRL(falta)}</Secret></b><small>Toque na outra forma para completar.</small></p>
                    )}
                    {troco > 0.01 && (
                      <div className="cmd-troco">
                        <p className="cmd-situacao"><span>Troco</span><b><Secret>{fmtBRL(troco)}</Secret></b></p>
                        {/* 109: o troco pode ficar como saldo da cliente (só com cliente cadastrada) */}
                        {podeGuardarTroco && (
                          <fieldset>
                            <legend>O que fazer com o troco?</legend>
                            {([
                              [false, 'Devolver em dinheiro', `${primeiroNome} leva ${fmtBRL(troco)} agora.`],
                              [true, 'Guardar como saldo da cliente', 'Fica no saldo para a próxima visita.'],
                            ] as const).map(([valor, titulo, desc]) => (
                              <label key={String(valor)}>
                                <input type="radio" name="destino-troco" checked={trocoParaSaldo === valor} onChange={() => setTrocoParaSaldo(valor)} />
                                <span><b>{titulo}</b><small>{desc}</small></span>
                              </label>
                            ))}
                          </fieldset>
                        )}
                      </div>
                    )}
                  </section>

                  {erro && <div role="alert" className="cmd-aviso erro"><AlertCircle size={18} /><p>{erro}</p></div>}

                  {/* Fechamento sem resposta: confere no banco antes de repetir com outro conteúdo */}
                  {!comandaExistenteId && pendentes[cartaoDoFechamento(clienteSel)] && (
                    <div className="cmd-aviso ambar">
                      <AlertCircle size={18} />
                      <p>A tentativa anterior ficou sem resposta e pode ter fechado a comanda. Repita sem mudar nada, ou confira antes.</p>
                      <button type="button" className="cmd-botao" onClick={conferirTentativaPendente} disabled={conferindoPendente}>
                        {conferindoPendente ? 'Conferindo...' : 'Recarregar'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Recibo e fechar: ao lado no computador; em telas menores, só o total e o botão, presos ao rodapé */}
            <aside tabIndex={-1} data-resumo-comanda aria-label="Conferir pagamento" className={`cmd-conta-lado${soLeitura ? ' parada' : ''}`}>
              {lendoFechada ? <Sk className="h-64 w-full rounded-2xl" /> : (
                <Recibo
                  quando={fechadaEm.at ? rotuloDataHoraBRT(fechadaEm.at) : diaComanda === hoje ? 'Hoje' : rotuloDiaCurto(diaComanda)}
                  cliente={clienteSel.nome} itens={itensDoRecibo(itens, pacoteLinks)} subtotal={subtotal}
                  desconto={descontoN} rotuloDesconto={descontoModo === 'percentual' ? `${String(descontoEntradaN).replace('.', ',')}%` : undefined}
                  reserva={descontoReservaAplicado} total={total}
                  acrescimo={acrescimoTotal} clientePaga={recebido + acrescimoTotal}
                  pagamentos={pagamentosDoRecibo(splits)} falta={splits.length > 0 ? falta : 0} troco={troco} trocoGuardado={guardarTroco} />
              )}
              {!soLeitura && (
                <>
                  <button type="button" data-confirmar-comanda aria-keyshortcuts="F Alt+Shift+R" className="cmd-fechar press" onClick={fecharComanda}
                    disabled={fechando || cargaFalhou || !!bloqueioTaxaReserva || !!bloqueioPacoteParcial || !configPronta || itens.length === 0 || !empresaId || !resumo.podeFechar || semPermissaoFechar || (!comandaExistenteId && !!comandasParciais[clienteSel.id])}
                    title={semPermissaoFechar ? 'Sem permissão para fechar comanda' : undefined}>
                    {fechando ? (comandaExistenteId ? 'Salvando...' : 'Fechando...')
                      : itens.length === 0 ? 'Adicione um item'
                      : falta > 0 && !resumo.podeFechar && !erroDesconto ? <>Falta <Secret>{fmtBRL(falta)}</Secret></>
                      : <>{comandaExistenteId ? <Pencil size={16} strokeWidth={2} /> : <Check size={18} strokeWidth={2.4} />}{comandaExistenteId ? 'Salvar correção' : 'Fechar comanda'}<kbd aria-hidden>F</kbd></>}
                  </button>
                  {comandaExistenteId && (
                    <button type="button" className="cmd-botao largo" disabled={fechando} onClick={() => void abrirComandaFechada(clienteSel)}>Descartar correção</button>
                  )}
                  {bloqueioPacoteParcial && (
                    <div className={`cmd-motivo${estadoPacotes === 'carregando' && bloqueioCargaPacote ? '' : ' erro'}`}>
                      <p>{bloqueioPacoteParcial}</p>
                      {bloqueioCargaPacote && estadoPacotes === 'erro' && (
                        <>
                          <button type="button" onClick={() => prepararPacotes(clienteSel)}>Tentar de novo</button>
                          <button type="button" onClick={() => atendimentosVinculados(itens, pacoteLinks).forEach(id => desvincularPacote(id))}>{ROTULO_DESVINCULAR_TODOS}</button>
                        </>
                      )}
                    </div>
                  )}
                  {bloqueioTaxaReserva && (
                    <div className="cmd-motivo erro">
                      <p>{bloqueioTaxaReserva}</p>
                      <button type="button" onClick={recarregarTaxasReserva} disabled={recarregandoTaxas}>{recarregandoTaxas ? 'Carregando...' : 'Tentar de novo'}</button>
                    </div>
                  )}
                  {!configPronta && itens.length > 0 && <p className="cmd-motivo">Carregando as taxas dos cartões…</p>}
                  {!comandaExistenteId && comandasParciais[clienteSel.id] && <p className="cmd-motivo erro">{AVISO_COMANDA_PARCIAL}</p>}
                  {/* O botão já diz quanto falta; aqui fica o motivo completo para quem usa leitor de tela. */}
                  {itens.length > 0 && resumo.motivo && <p className={erroDesconto ? 'cmd-motivo erro' : 'sr-only'}>{resumo.motivo}</p>}
                </>
              )}
            </aside>
          </div>
        )}
      </div>

      {escolhendoCliente && empresaId && <SemHorario empresaId={empresaId} aoEscolher={abrirSemHorario} aoFechar={() => setEscolhendoCliente(false)} />}
      <ResumoAlteracaoDialog
        resumo={resumoAlteracao}
        gravando={fechando}
        onVoltar={() => setResumoAlteracao(null)}
        onConfirmar={() => { if (comandaExistenteId) editarComanda(comandaExistenteId, true); }}
      />
    </div>
  );
}
