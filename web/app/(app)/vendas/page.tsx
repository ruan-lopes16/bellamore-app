'use client';

/**
 * @file vendas/page.tsx
 * Módulo de Vendas Avulsas — PDV para produtos fora de agendamentos.
 *
 * ## Abas
 * - Vender    : catálogo em grade (estoque visível) + carrinho com pagamento e total. No computador o
 *               carrinho fica ao lado; em telas menores abre numa gaveta, pelo botão "Ver carrinho"
 * - Histórico : vendas do dia ou do mês escolhido (em Brasília), com o recibo de cada uma e exportação
 * - Pós-venda : recibo no lugar do carrinho, aviso de estoque e envio por WhatsApp quando a cliente
 *               tem telefone (gerarTextoRecibo com tipo "compra"). Tocar num produto já começa outra
 *
 * ## Teclado
 * `/` busca, setas percorrem os produtos, Enter adiciona, 1 a 5 escolhem o pagamento e F finaliza.
 *
 * ## Regras (as mesmas do app e da comanda)
 * - carrinho com limite de estoque     = shared/venda.ts (adicionarAoCarrinho, alterarQuantidade)
 * - desconto % ou R$ (gravado em R$)   = calcularDesconto (shared/comanda-fechamento.ts)
 * - total, falta, troco, cortesia      = resumoComanda (descontoReserva sempre 0 na venda)
 * - formas com um toque                = tocarForma / acompanharTotal (shared/comanda-pagamento.ts)
 * - cartão: maquininha/bandeira/parcelas/taxa da configuração (shared/taxas-cartao.ts)
 * - gravação vendas → venda_itens → estoque_movimentos → pagamentos = gravarVenda
 *   (estoque_atual decrementado pelo trigger trg_atualizar_estoque)
 *
 * Sem N+1: todos os produtos carregados de uma vez, filtro local.
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { Fragment, useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import {
  Search, Plus, Minus, X, Trash2, Banknote, CreditCard, Gift, Package, ShoppingCart, SearchX,
  AlertCircle, Check, ChevronRight, SplitSquareHorizontal,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoVendas, linhasVendas } from '@shared/exportacao/vendas';
import { createClient } from '@/lib/supabase/client';
import { usePermissoes } from '@/components/PermissoesProvider';
import type { Cliente as ClienteBase } from '@/types';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SearchSelect } from '@/components/SearchSelect';
import { SucessoCheck } from '@/components/SucessoCheck';
import { Gaveta } from '@/components/Gaveta';
import { IconeWhats } from '@/components/IconeWhats';
import { SeletorMes } from '@/components/SeletorMes';
import { SeletorPeriodo } from '@/components/SeletorPeriodo';
import { Vazio } from '@/components/Vazio';
import { fundoNoTema, tintaNoTema } from '@/lib/cores';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { useScrollLock } from '@/lib/useScrollLock';
import { filtrarPorBusca } from '@shared/busca';
import { Embalagem, indicarCarrinho, CarregandoProdutos } from './Vitrine';
import { Recibo } from '../comanda/Recibo';
import { DetalheVenda, nomeDaVenda, veioDaComanda, type VendaHistorico } from './DetalheVenda';
import { statusEstoque, rotuloCategoriaProduto, formatarQuantidadeBR } from '@shared/estoque';
import {
  fmtTaxa, valorLiquido, configIndisponivel, AVISO_CARTOES_SEM_TAXA, maquininhaPadrao, opcoesMaquininha, bandeirasAtivas,
  nomeBandeira, parcelasDisponiveis, type ConfigCartoes,
} from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import { calcularDesconto, resumoComanda, taxaDoSplit, parseValorBR, type ModoDesconto } from '@shared/comanda-fechamento';
import { adicionarAoCarrinho, alterarQuantidade, subtotalVenda, gravarVenda, ErroVenda, assinaturaVenda, mostrarSpinnerHistorico, type ItemVenda } from '@shared/venda';
import {
  chaveDaTentativa, tentativaFoiGravada, AVISO_REPETIR_ALTERADO, AVISO_VENDA_JA_GRAVADA, type TentativaSemResposta,
} from '@shared/comanda-gravacao';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { gerarTextoRecibo, linkWhatsAppRecibo } from '@shared/comanda-recibo';
import { acompanharTotal, dividirEmDuas, podeDividir, tocarForma, type FormaNaTela } from '@shared/comanda-pagamento';
import { chaveDiaBRT, chaveMesBRT, hojeBRT, horaBRT, limitesDias, rotuloDataHoraBRT, rotuloDiaCurto, rotuloDiaExtenso, rotuloMesAno, somarDias, somarMeses, ultimoDiaDoMes } from '@shared/periodos';
import { IconePix } from '@/components/IconePix';

const supabase = createClient();

// ── Tipos ─────────────────────────────────────────────────────

type Produto = {
  id: string;
  nome: string;
  categoria: string | null;
  preco_venda: number;
  estoque_atual: number;
  estoque_minimo: number | null;
  unidade: string;
  icone?: string | null;
  icone_cor?: string | null;
};

/** Pagamento na tela (valor como texto). Métodos podem se repetir (ex.: dois cartões). */
type Split = FormaNaTela & { bandeira?: string; parcelas?: number; maquininhaId?: string | null };

type Cliente = Pick<ClienteBase, 'id' | 'nome' | 'telefone'>;

/** Referência estável: foca uma vez, quando o recibo entra. */
const focarRecibo = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** Venda recém-finalizada (tela de sucesso e recibo por WhatsApp, igual ao app). */
type Sucesso = {
  total: number; subtotal: number; desconto: number; troco: number; dataIso: string;
  cliente: Cliente | null;
  itens: { descricao: string; quantidade: number; valor: number }[];
  splits: Split[];
  avisoEstoque: string | null;
};

// ── Constantes ────────────────────────────────────────────────

/** `cor` e `bg` são as mesmas das formas da comanda. */
const METODOS_PAG = [
  { id: 'pix',      label: 'PIX',      icon: IconePix,   cor: '#4F46E5', bg: '#EEF2FF' },
  { id: 'dinheiro', label: 'Dinheiro', icon: Banknote,   cor: '#16A34A', bg: '#F0FDF4' },
  { id: 'credito',  label: 'Crédito',  icon: CreditCard, cor: '#D97706', bg: '#FEF3C7' },
  { id: 'debito',   label: 'Débito',   icon: CreditCard, cor: '#9D174D', bg: '#FDF2F8' },
  { id: 'cortesia', label: 'Cortesia', icon: Gift,       cor: '#6B7280', bg: '#F9FAFB' },
];

/** A partir daqui o carrinho cabe ao lado dos produtos (o `lg` do Tailwind). */
const LADO_A_LADO = '(min-width: 1024px)';
const ouvirLargura = (avisar: () => void) => {
  const m = window.matchMedia(LADO_A_LADO);
  m.addEventListener('change', avisar);
  return () => m.removeEventListener('change', avisar);
};

// ── Helpers ───────────────────────────────────────────────────

/** Rótulo de um pagamento no histórico: método + bandeira cadastrada + parcelas. */
function rotuloPagamento(config: ConfigCartoes, p: VendaHistorico['pagamentos_venda'][number]): string {
  const metodo = METODOS_PAG.find(m => m.id === p.metodo)?.label ?? p.metodo;
  const bandeira = nomeBandeira(config, p.bandeira);
  const parcelas = p.metodo === 'credito' && (p.parcelas ?? 1) > 1 ? ` ${p.parcelas}x` : '';
  return `${metodo}${bandeira ? ` ${bandeira}` : ''}${parcelas}`;
}

// ── Página principal ──────────────────────────────────────────

export default function VendasPage() {
  const empresaAtiva = useEmpresaAtiva();
  // Desconto e Cortesia: mesma regra da comanda (comanda.desconto). Sem a permissão, nada de
  // campo de desconto nem chip Cortesia; a cortesia automática de total R$ 0 continua valendo.
  const { pode } = usePermissoes();
  const podeDesconto = pode('comanda.desconto');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  // Maquininhas, bandeiras e taxas por parcela (migration 086; sem ela, a configuração legada da 084).
  const [config, setConfig] = useState<ConfigCartoes>(() => configIndisponivel());
  // Finalizar fica desligado até a configuração terminar de carregar (igual à comanda).
  const [configPronta, setConfigPronta] = useState(false);
  const [aba, setAba]             = useState<'pdv' | 'historico'>('pdv');

  // Catálogo
  const [produtos,  setProdutos]  = useState<Produto[]>([]);
  const [clientes,  setClientes]  = useState<Cliente[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [busca,     setBusca]     = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string | null>(null);
  // Desconto recolhido no rodapé do carrinho até "Adicionar" (igual ao protótipo).
  const [descontoAberto, setDescontoAberto] = useState(false);
  const campoBusca = useRef<HTMLInputElement>(null);
  // Em telas menores o carrinho abre numa gaveta, pelo "Ver carrinho".
  const aoLado = useSyncExternalStore(ouvirLargura, () => window.matchMedia(LADO_A_LADO).matches, () => true);
  const [gaveta, setGaveta] = useState(false);
  const gavetaAberta = gaveta && !aoLado;
  useScrollLock(gavetaAberta);

  // Carrinho
  const [cart,       setCart]       = useState<ItemVenda[]>([]);
  const [clienteId,  setClienteId]  = useState('');
  // Desconto: o que a pessoa digitou + se é % ou R$ (grava-se sempre o valor em reais)
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoModo,    setDescontoModo]    = useState<ModoDesconto>('percentual');
  const [formas,     setFormas]     = useState<Split[]>([]);
  /** O próximo pagamento posto entra com o valor selecionado, pronto para digitar o recebido. */
  const focarValor = useRef(false);
  const [finalizando,setFinalizando]= useState(false);
  const [erro,       setErro]       = useState('');
  // Falha ao carregar produtos/clientes: separada de `erro` para não apagar (nem ser apagada por) a mensagem de finalização.
  const [erroCarga,  setErroCarga]  = useState<string | null>(null);
  const [sucesso,    setSucesso]    = useState<Sucesso | null>(null);
  // Venda gravada pela metade (ex.: pagamentos falharam depois de a venda existir): bloqueia
  // um novo "Finalizar" deste carrinho para não registrar a mesma venda duas vezes.
  const [vendaIncompleta, setVendaIncompleta] = useState<string | null>(null);
  // Trava de duplo clique (o estado `finalizando` só vale no próximo render)
  const gravandoRef = useRef(false);
  // Venda que ficou "sem resposta" (registrar_venda_avulsa_v2, migration 090): pode ter sido gravada
  // com aquela chave. Tudo trava (itens, cliente, desconto, pagamentos, "Limpar"): a nova tentativa
  // só reaproveita a chave com o MESMO conteúdo (chaveDaTentativa). "Recarregar" e "Nova venda"
  // conferem no banco (tentativaFoiGravada) antes de liberar. Sem pendente, cada tentativa usa chave nova.
  const [pendente, setPendente] = useState<TentativaSemResposta | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [aviso, setAviso] = useState('');
  const carrinhoTravado = !!vendaIncompleta || !!pendente;

  // Histórico: vendas do dia escolhido (chave 'yyyy-MM-dd' em Brasília) ou do mês dele
  const [visaoHist,     setVisaoHist]     = useState<'dia' | 'mes'>('dia');
  const [diaHist,       setDiaHist]       = useState<string>(() => hojeBRT());
  const [abrirVenda,    setAbrirVenda]    = useState<VendaHistorico | null>(null);
  // Vendas de hoje, na linha de apoio do título. Sem ela (erro de carga), fica o texto de sempre.
  const [hoje,          setHoje]          = useState<{ n: number; total: number } | null>(null);
  const [vendas,        setVendas]        = useState<VendaHistorico[]>([]);
  const [erroVendas,    setErroVendas]    = useState<string | null>(null);
  /** Período ('de|até') da última consulta que voltou, com vendas ou com erro. */
  const [periodoConsultado, setPeriodoConsultado] = useState<string | null>(null);
  // Contador de requisição: troca rápida de dia nunca mostra as vendas de outro dia
  const reqVendasRef = useRef(0);

  // ── Carregar produtos + clientes
  const carregar = useCallback(async (empId: string) => {
    setLoading(true);
    const [rProdutos, rClientes] = await Promise.all([
      supabase.from('produtos')
        // `*`: icone e icone_cor só existem com a 114, e pedir coluna que não existe derruba a consulta.
        .select('*')
        .eq('empresa_id', empId).eq('ativo', true).eq('tipo', 'venda').order('nome'),
      // Paginada: acima de 1000 clientes o PostgREST cortaria a lista em silêncio.
      buscarTodasOuLancar<Cliente>((de, ate) => supabase.from('clientes')
        .select('id, nome, telefone')
        .eq('empresa_id', empId).eq('ativo', true)
        .order('nome').order('id')
        .range(de, ate)).then(
        data => ({ data, error: null as { message: string } | null }),
        (e: unknown) => ({ data: null as Cliente[] | null, error: { message: e instanceof Error ? e.message : String(e) } }),
      ),
    ]);
    if (rProdutos.error) setErroCarga(mensagemErroBanco(rProdutos.error, 'carregar os produtos'));
    else if (rClientes.error) setErroCarga(mensagemErroBanco(rClientes.error, 'carregar as clientes'));
    else setErroCarga(null);
    if (!rProdutos.error) setProdutos((rProdutos.data ?? []) as Produto[]);
    if (!rClientes.error) setClientes((rClientes.data ?? []) as Cliente[]);
    setLoading(false);
  }, []);

  /** Quantas vendas e quanto entrou hoje. É só apoio: com erro, o cabeçalho fica sem os números. */
  const carregarHoje = useCallback(async (empId: string) => {
    const { startIso, endIso } = limitesDias(hojeBRT(), hojeBRT());
    const { data, error } = await supabase.from('vendas').select('valor_final')
      .eq('empresa_id', empId).gte('created_at', startIso).lte('created_at', endIso);
    const valores = (data ?? []) as { valor_final: number }[];
    setHoje(error ? null : { n: valores.length, total: valores.reduce((s, v) => s + Math.round(Number(v.valor_final) * 100), 0) / 100 });
  }, []);

  // A sessão válida libera as consultas em paralelo para a empresa resolvida no servidor.
  useEffect(() => {
    let ativo = true;
    const id = empresaAtiva.empresaId;
    async function iniciar() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      setEmpresaId(id);
      void carregar(id);
      void carregarHoje(id);
      try {
        const taxas = await carregarConfigCartoes(supabase, id);
        if (ativo) setConfig(taxas);
      } catch (e) {
        if (!ativo) return;
        // Taxa nunca inventada: sem configuração, todo cartão é gravado sem taxa (com aviso).
        setErro(`${mensagemErroBanco(e instanceof Error ? e : null, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}`);
        setConfig(configIndisponivel());
      } finally {
        if (ativo) setConfigPronta(true);
      }
    }
    void iniciar();
    return () => { ativo = false; };
  }, [empresaAtiva.empresaId, carregar, carregarHoje]);

  // ── Vendas do período escolhido (limites do dia em Brasília, igual ao app)
  const mesHist = diaHist.slice(0, 7);
  const [de, ate] = visaoHist === 'dia' ? [diaHist, diaHist] : [`${mesHist}-01`, ultimoDiaDoMes(diaHist)];
  // Trocar o período oculta o resultado antigo de imediato. Reabrir o mesmo período preserva a lista.
  const loadingVendas = mostrarSpinnerHistorico(periodoConsultado, `${de}|${ate}`);
  const carregarVendas = useCallback(async (empId: string, primeiro: string, ultimo: string) => {
    const req = ++reqVendasRef.current;
    const { startIso, endIso } = limitesDias(primeiro, ultimo);
    let lista: VendaHistorico[] = [];
    let falha: string | null = null;
    try {
      // Paginada: um mês cheio passa do limite de linhas do PostgREST.
      lista = await buscarTodasOuLancar<VendaHistorico>((i, f) => supabase
        .from('vendas')
        .select(`
          id, created_at, observacao, valor_total, desconto, valor_final,
          cliente:clientes(id, nome, telefone),
          itens:venda_itens(quantidade, preco_unitario, produto:produtos(nome)),
          pagamentos_venda:pagamentos!pagamentos_venda_id_fkey(metodo, valor, bandeira, parcelas)
        `)
        .eq('empresa_id', empId)
        .gte('created_at', startIso).lte('created_at', endIso)
        .order('created_at', { ascending: false }).order('id')
        .range(i, f) as unknown as PromiseLike<{ data: VendaHistorico[] | null; error: { message: string } | null }>);
    } catch (e) {
      falha = mensagemErroBanco(e as { message?: string }, 'carregar as vendas');
    }
    if (req !== reqVendasRef.current) return; // resposta de um período que já não está na tela
    setVendas(lista);
    setErroVendas(falha);
    setPeriodoConsultado(`${primeiro}|${ultimo}`);
  }, [setPeriodoConsultado]);

  useEffect(() => {
    if (aba === 'historico' && empresaId) carregarVendas(empresaId, de, ate);
  }, [aba, empresaId, de, ate, carregarVendas]);

  function passarPeriodo(passo: 1 | -1) {
    if (visaoHist === 'dia') setDiaHist(d => (passo > 0 && d >= hojeBRT() ? d : somarDias(d, passo)));
    else setDiaHist(d => (passo > 0 && d.slice(0, 7) >= chaveMesBRT(new Date()) ? d : `${somarMeses(d.slice(0, 7), passo)}-01`));
  }

  // ── Filtro de produtos (local)
  const categorias = useMemo(
    () => [...new Set(produtos.map(p => p.categoria).filter((c): c is string => !!c))]
      .sort((a, b) => rotuloCategoriaProduto(a).localeCompare(rotuloCategoriaProduto(b), 'pt-BR')),
    [produtos],
  );
  const produtosFiltrados = useMemo(() => {
    const porCategoria = categoriaFiltro ? produtos.filter(p => p.categoria === categoriaFiltro) : produtos;
    return filtrarPorBusca(porCategoria, busca, p => [p.nome, p.categoria, rotuloCategoriaProduto(p.categoria ?? '')]);
  }, [produtos, busca, categoriaFiltro]);

  // ── Totais (mesma regra da comanda)
  const subtotal = subtotalVenda(cart);
  const descontoEntradaN = parseValorBR(descontoEntrada);
  const { valor: descontoN, erro: erroDesconto } = calcularDesconto(subtotal, descontoEntradaN, descontoModo);
  // O pagamento posto com um toque acompanha o total enquanto a venda muda; o digitado não.
  const aPagar = Math.max(0, Math.round((subtotal - descontoN) * 100) / 100);
  const splits = useMemo(() => acompanharTotal(formas, aPagar), [formas, aPagar]);
  /** Mexe nos pagamentos a partir do que está na tela. */
  const setSplits = (mudar: (lista: Split[]) => Split[]) => { setErro(''); setFormas(mudar(splits)); };
  const splitsNumericos = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({ subtotal, desconto: descontoN, erroDesconto, descontoReserva: 0, splits: splitsNumericos });
  const { total, recebido, falta, troco } = resumo;

  // ── Pagamento (métodos podem se repetir): um toque põe o que falta, outro na mesma forma tira
  function escolherForma(metodo: string) {
    if (carrinhoTravado || cart.length === 0) return;
    const cartao = metodo === 'credito' || metodo === 'debito';
    // Em dinheiro quase sempre se digita o valor recebido. No toque não, para o teclado não cobrir a tela.
    focarValor.current = metodo === 'dinheiro' && total >= 0.01 && !splits.some(s => s.metodo === metodo) && !!window.matchMedia?.('(pointer: fine)').matches;
    setSplits(prev => tocarForma<Split>(prev, metodo, total, valor => ({
      metodo, valor, ...(cartao ? { maquininhaId: maquininhaPadrao(config)?.id ?? null } : {}),
    })));
  }
  useEffect(() => {
    if (!focarValor.current) return;
    focarValor.current = false;
    const campos = document.querySelectorAll<HTMLInputElement>('[data-valor-pagamento]');
    campos[campos.length - 1]?.select();
  }, [splits]);
  function atualizarSplit(idx: number, valor: string) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, valor, auto: false } : s));
  }
  function removerSplit(idx: number) {
    setSplits(prev => prev.filter((_, i) => i !== idx));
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

  function limparVenda() {
    setCart([]); setClienteId(''); setDescontoEntrada(''); setDescontoAberto(false); setFormas([]);
    setVendaIncompleta(null); setPendente(null); setErro('');
  }

  /**
   * Confere no banco (só leitura) a venda que ficou sem resposta. Gravou → limpa, avisa e recarrega
   * estoque e histórico; não gravou → `limparSeNaoGravou` decide: "Nova venda" limpa, "Recarregar"
   * só libera o carrinho (a próxima tentativa usa chave nova). Erro na conferência mantém a trava.
   */
  async function conferirPendente(limparSeNaoGravou: boolean) {
    if (!pendente || conferindo) return;
    setConferindo(true);
    try {
      const gravou = await tentativaFoiGravada(supabase, 'vendas', pendente.chave);
      if (gravou || limparSeNaoGravou) limparVenda();
      else { setPendente(null); setErro(''); }
      if (gravou) {
        setAviso(AVISO_VENDA_JA_GRAVADA);
        if (empresaId) { carregar(empresaId); carregarHoje(empresaId); carregarVendas(empresaId, de, ate); }
      }
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível conferir a venda.');
    } finally {
      setConferindo(false);
    }
  }

  /** "Nova venda": com venda sem resposta, confere antes de limpar. */
  function novaVenda() {
    setAviso('');
    if (pendente) { conferirPendente(true); return; }
    limparVenda();
  }

  // ── Finalizar venda
  async function finalizar() {
    if (!empresaId || gravandoRef.current) return;
    if (vendaIncompleta) { setErro('Esta venda já foi registrada. Confira em Financeiro e clique em "Nova venda".'); return; }
    if (cart.length === 0) { setErro('Carrinho vazio'); return; }
    // Mesma regra do botão: total coberto (troco permitido; R$0 = cortesia) e desconto ≤ subtotal.
    if (!resumo.podeFechar) { setErro(resumo.motivo ?? 'Não foi possível finalizar a venda.'); return; }
    if (!configPronta) { setErro('Aguarde: carregando as taxas dos cartões.'); return; }

    const dados = { empresaId, clienteId: clienteId || null, itens: cart, desconto: descontoN, splits: splitsNumericos, config };
    const assinatura = assinaturaVenda(dados);
    const chave = chaveDaTentativa(pendente, 'venda', assinatura);
    if (!chave) { setErro(AVISO_REPETIR_ALTERADO); return; }

    gravandoRef.current = true;
    setFinalizando(true); setErro(''); setAviso('');
    try {
      const r = await gravarVenda(supabase, { ...dados, vendaId: chave });
      const lancados = splits.filter(sp => parseValorBR(sp.valor) > 0);
      setSucesso({
        total, subtotal, desconto: descontoN, troco: troco > 0.01 ? troco : 0, dataIso: new Date().toISOString(),
        cliente: clientes.find(c => c.id === clienteId) ?? null,
        itens: cart.map(i => ({ descricao: i.nome, quantidade: i.quantidade, valor: i.precoUnitario })),
        splits: lancados.length === 0 && resumo.cortesiaAutomatica ? [{ metodo: 'cortesia', valor: '0,00' }] : lancados,
        avisoEstoque: r.avisoEstoque,
      });
      limparVenda();
      carregar(empresaId); // atualiza o estoque nos cards
      carregarHoje(empresaId);
    } catch (e) {
      if (e instanceof ErroVenda) {
        // Qualquer erro da gravação (estoque insuficiente, produto indisponível, sem resposta do
        // servidor...) recarrega o catálogo: saldo dos cards e limite do carrinho voltam a ser reais.
        if (e.vendaId) {
          setVendaIncompleta(e.vendaId);
        }
        // Sem resposta: pode ter gravado com esta chave — trava e guarda a tentativa. Erro
        // definitivo: nada foi gravado com ela — a próxima tentativa usa chave nova.
        setPendente(e.semResposta ? { chave, assinatura, cartao: 'venda' } : null);
        carregar(empresaId);
        setErro(e.message);
      } else {
        setErro(e instanceof Error ? e.message : 'Não foi possível finalizar a venda.');
      }
    } finally {
      gravandoRef.current = false;
      setFinalizando(false);
    }
  }

  // ── Teclado: fora dos campos e sem janela aberta (lib/useAtalhos)
  const formasPag = METODOS_PAG.filter(m => podeDesconto || m.id !== 'cortesia');
  const vendendo = aba === 'pdv';
  useAtalhos({
    '/': vendendo && (() => campoBusca.current?.focus()),
    // Só leva ao botão: quem registra a venda é o Enter, como na Comanda.
    f: vendendo && cart.length > 0 && (() => document.querySelector<HTMLElement>('[data-finalizar]:not(:disabled)')?.focus()),
    n: vendendo ? !!sucesso && comecarOutra : () => setAba('pdv'),
    '[': !vendendo && (() => passarPeriodo(-1)),
    ']': !vendendo && (() => passarPeriodo(1)),
    ...(vendendo && cart.length > 0 ? Object.fromEntries(formasPag.map((m, i) => [String(i + 1), () => escolherForma(m.id)])) : {}),
  });

  /** Sai do recibo e volta para a vitrine. */
  function comecarOutra() {
    setSucesso(null); setAviso(''); setGaveta(false);
    if (aoLado) campoBusca.current?.focus();
  }

  function por(p: Produto, botao?: HTMLElement) {
    if (carrinhoTravado || p.estoque_atual <= 0) return;
    setSucesso(null); setAviso(''); setErro('');
    setCart(prev => adicionarAoCarrinho(prev, p));
    if (botao) indicarCarrinho(botao);
  }
  function mudarQuantidade(produtoId: string, quantidade: number) {
    setErro('');
    setCart(prev => alterarQuantidade(prev, produtoId, quantidade));
  }

  function enviarRecibo(telefone: string, dados: Omit<Parameters<typeof gerarTextoRecibo>[0], 'tipo' | 'descontoReserva' | 'nomeBandeira'>) {
    const texto = gerarTextoRecibo({ tipo: 'compra', ...dados, descontoReserva: 0, nomeBandeira: chave => nomeBandeira(config, chave) });
    window.open(linkWhatsAppRecibo(telefone, texto), '_blank');
  }

  // ── Render ────────────────────────────────────────────────────
  const qtdItens = cart.reduce((acc, i) => acc + i.quantidade, 0);
  const rotuloItens = `${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}`;
  const desenhoDe = (nome: string, id?: string) => produtos.find(p => (id ? p.id === id : p.nome === nome)) ?? { nome };
  const totalHist = vendas.reduce((acc, v) => acc + Math.round(Number(v.valor_final) * 100), 0) / 100;
  const temBusca = !!(busca.trim() || categoriaFiltro);

  /* Recibo no lugar do carrinho */
  const concluida = sucesso && (
    <div className="vd-pronta">
      <SucessoCheck tamanho={76} icone={38} cor="var(--color-on-solid)" fundo="var(--color-green)" />
      {/* O botão que tinha o foco saiu da tela: o recibo assume, e Tab segue para as ações. */}
      <h2 tabIndex={-1} ref={focarRecibo}>Venda finalizada</h2>
      <Recibo
        quando={rotuloDataHoraBRT(sucesso.dataIso)} cliente={sucesso.cliente ? sucesso.cliente.nome : 'Venda avulsa'}
        itens={sucesso.itens.map((i, k) => ({ id: String(k), nome: `${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${i.descricao}`, valor: i.valor * i.quantidade }))}
        subtotal={sucesso.subtotal} desconto={sucesso.desconto} reserva={0} total={sucesso.total} troco={sucesso.troco}
        pagamentos={sucesso.splits.map((sp, k) => ({
          id: String(k), valor: parseValorBR(sp.valor),
          nome: rotuloPagamento(config, { metodo: sp.metodo, valor: 0, bandeira: sp.bandeira ?? null, parcelas: sp.parcelas ?? null }),
        }))}
      />
      {sucesso.avisoEstoque && <p className="pc-nota ambar"><AlertCircle size={17}/><span>{sucesso.avisoEstoque}</span></p>}
      <div className="vd-pronta-acoes">
        {!!sucesso.cliente?.telefone && (
          <button type="button" className="cmd-botao" onClick={() => enviarRecibo(sucesso.cliente!.telefone!, {
            nome: sucesso.cliente!.nome, valor: sucesso.total, dataIso: sucesso.dataIso, itens: sucesso.itens, desconto: sucesso.desconto,
            splits: sucesso.splits.map(sp => ({ metodo: sp.metodo, valor: parseValorBR(sp.valor), bandeira: sp.bandeira, parcelas: sp.parcelas })),
          })}>
            <IconeWhats tam={18}/>Enviar recibo
          </button>
        )}
        <button type="button" className="cmd-botao cheio" onClick={comecarOutra}>Nova venda</button>
      </div>
    </div>
  );

  /* Itens, cliente, desconto e pagamento (rolam); total e Finalizar ficam presos embaixo */
  const conta = (
    <>
      <div className="vd-conta">
        {cart.length === 0 ? (
          <Vazio icone={ShoppingCart} titulo="Toque em um produto">Ele vem para cá e o total aparece na hora.</Vazio>
        ) : (
          <ul className="vd-itens">
            {cart.map(item => (
              <li key={item.produtoId}>
                <Embalagem produto={desenhoDe(item.nome, item.produtoId)}/>
                <span className="vd-item-nome">
                  <b>{item.nome}</b>
                  <small>{fmtBRL(item.precoUnitario * item.quantidade)}{item.quantidade > 1 && `, ${item.quantidade} × ${fmtBRL(item.precoUnitario)}`}</small>
                </span>
                <span className="vd-qtd">
                  <button type="button" onClick={() => mudarQuantidade(item.produtoId, item.quantidade - 1)} disabled={carrinhoTravado}
                    aria-label={item.quantidade > 1 ? `Diminuir ${item.nome}` : `Remover ${item.nome}`}>
                    {item.quantidade > 1 ? <Minus size={15}/> : <Trash2 size={15}/>}
                  </button>
                  <b aria-label={`Quantidade ${item.quantidade}`}>{item.quantidade}</b>
                  <button type="button" onClick={() => mudarQuantidade(item.produtoId, item.quantidade + 1)}
                    disabled={item.quantidade >= item.estoqueAtual || carrinhoTravado} aria-label={`Aumentar ${item.nome}`}
                    title={item.quantidade >= item.estoqueAtual ? 'Limite do estoque' : undefined}>
                    <Plus size={15}/>
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {cart.length > 0 && (
          <fieldset disabled={carrinhoTravado} className="vd-dados">
            <div className="pc-campo" role="group" aria-label="Cliente"><span>Cliente <i>(opcional)</i></span>
              <SearchSelect
                options={clientes.map(c => ({ value: c.id, label: c.nome, sub: c.telefone ?? undefined }))}
                value={clienteId} onChange={setClienteId} aria-label="Cliente"
                placeholder="Sem cliente"
              />
            </div>

            {/* Desconto (só com comanda.desconto, igual à comanda): fica recolhido até "Adicionar". */}
            {podeDesconto && (
              descontoAberto || descontoEntrada ? (
                <div className="vd-desconto">
                  <span>Desconto</span>
                  {/* Seletor % / R$ — trocar o modo limpa o valor para não reinterpretar o número */}
                  <div className="ag-visao" role="group" aria-label="Tipo de desconto">
                    {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => (
                      <button key={modo} type="button" aria-pressed={descontoModo === modo}
                        onClick={() => { if (descontoModo !== modo) { setDescontoModo(modo); setDescontoEntrada(''); } }}>{rotulo}</button>
                    ))}
                  </div>
                  <input value={descontoEntrada} onChange={e => setDescontoEntrada(e.target.value)} autoFocus={descontoAberto}
                    inputMode="decimal" placeholder={descontoModo === 'percentual' ? '0' : '0,00'} aria-label="Desconto"
                    aria-invalid={!!erroDesconto} className="pc-entrada"/>
                  {erroDesconto && <p role="alert">{erroDesconto}</p>}
                </div>
              ) : (
                <button type="button" onClick={() => setDescontoAberto(true)} className="pc-link vd-mais"><Plus size={15}/>Adicionar desconto</button>
              )
            )}

            {/* Um toque põe tudo o que falta na forma (pode repetir). Cortesia só com comanda.desconto. */}
            {total >= 0.01 && (
              <div className="cmd-formas" role="group" aria-label="Forma de pagamento" title="Teclas 1 a 5" style={{ '--n': formasPag.length } as CSSProperties}>
                {METODOS_PAG.filter(m => podeDesconto || m.id !== 'cortesia').map(({ id, label, icon: Icon, cor }, i) => (
                  <button key={id} type="button" aria-label={label} aria-keyshortcuts={String(i + 1)}
                    aria-pressed={splits.some(s => s.metodo === id)} onClick={() => escolherForma(id)}>
                    <Icon size={21} strokeWidth={1.9} style={{ color: tintaNoTema(cor) }}/>
                    <b>{label}</b>
                  </button>
                ))}
              </div>
            )}

            {splits.length > 0 && (
              <ul className="cmd-pagos">
                {splits.map((sp, i) => {
                  const m      = METODOS_PAG.find(x => x.id === sp.metodo) ?? METODOS_PAG[0];
                  const isCard = sp.metodo === 'credito' || sp.metodo === 'debito';
                  return (
                    <li key={i}>
                      <div className="cmd-pago">
                        <span className="cmd-pago-icone" style={{ background: fundoNoTema(m.cor, m.bg), color: tintaNoTema(m.cor) }}><m.icon size={17}/></span>
                        <b>{m.label}</b>
                        <label className="cmd-dinheiro"><span aria-hidden>R$</span>
                          <input data-valor-pagamento aria-label={`Valor do pagamento em ${m.label}`} value={sp.valor}
                            onChange={e => atualizarSplit(i, e.target.value)} inputMode="decimal" placeholder="0,00"
                            onKeyDown={e => {
                              // Enter leva ao botão de finalizar; o segundo Enter conclui.
                              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                              e.preventDefault();
                              document.querySelector<HTMLElement>('[data-finalizar]:not(:disabled)')?.focus();
                            }}/>
                        </label>
                        <button type="button" className="cmd-icone tirar" onClick={() => removerSplit(i)} aria-label={`Remover ${m.label}`}><X size={16}/></button>
                      </div>
                      {isCard && (
                        <div className="cmd-cartao">
                          {opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).textoUnica && <p>{opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).textoUnica}</p>}
                          <div className="cmd-bandeiras" role="group" aria-label={`Bandeira do pagamento em ${m.label}`}>
                            {bandeirasAtivas(config).map(b => (
                              <button key={b.chave} type="button" aria-pressed={sp.bandeira === b.chave} onClick={() => atualizarSplitBandeira(i, b.chave)}>{b.nome}</button>
                            ))}
                          </div>
                          <div className="cmd-cartao-campos">
                            {opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).mostrarSeletor && (
                              <label>Maquininha
                                <select className="pc-entrada" aria-label={`Maquininha do pagamento em ${m.label}`} value={maquininhaDoSplit(sp)?.id ?? ''} onChange={e => atualizarSplitMaquininha(i, e.target.value)}>
                                  {opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).opcoes.map(mq => <option key={mq.id} value={mq.id}>{mq.rotulo}</option>)}
                                </select>
                              </label>
                            )}
                            {sp.metodo === 'credito' && (
                              <label>Parcelas
                                <select className="pc-entrada" aria-label="Parcelas no crédito" value={sp.parcelas ?? 1} onChange={e => atualizarSplitParcelas(i, Number(e.target.value))}>
                                  {(() => {
                                    const maq = maquininhaDoSplit(sp);
                                    return (maq ? parcelasDisponiveis(maq) : [1]).map(n => (
                                      <option key={n} value={n}>{n}x{n === 1 ? ' (à vista)' : ` de ${fmtBRL(parseValorBR(sp.valor) / n)}`}</option>
                                    ));
                                  })()}
                                </select>
                              </label>
                            )}
                          </div>
                          {(() => {
                            const valorN = parseValorBR(sp.valor);
                            const taxa   = taxaDoSplit(sp, config);
                            // Taxa nunca inventada: a venda fecha normalmente, gravando o pagamento sem taxa.
                            if (taxa === null) return <p className="ambar"><AlertCircle size={13}/>Taxa não cadastrada para esta combinação</p>;
                            if (!valorN) return null;
                            return <p>Taxa {fmtTaxa(taxa)}. O salão recebe <b><Secret>{fmtBRL(valorLiquido(valorN, taxa))}</Secret></b>.</p>;
                          })()}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {podeDividir(splits, total) && (
              <button type="button" className="cmd-dividir" onClick={() => setSplits(prev => dividirEmDuas(prev, total))}>
                <SplitSquareHorizontal size={16}/>Dividir em duas formas
              </button>
            )}
          </fieldset>
        )}
      </div>

      {/* Total e Finalizar */}
      {(cart.length > 0 || erro || aviso || carrinhoTravado) && (
        <div className="vd-fecho">
          {cart.length > 0 && (
            <>
              {descontoN > 0 && (
                <>
                  <p className="vd-linha"><span>Subtotal</span><b><Secret>{fmtBRL(subtotal)}</Secret></b></p>
                  <p className="vd-linha verde">
                    <span>Desconto{descontoModo === 'percentual' && <> (<Secret>{String(descontoEntradaN).replace('.', ',')}%</Secret>)</>}</span>
                    <b>− <Secret>{fmtBRL(descontoN)}</Secret></b>
                  </p>
                </>
              )}
              <p className="vd-total"><span>Total</span><b><Secret>{fmtBRL(total)}</Secret></b></p>
              {splits.length > 0 && Math.abs(recebido - total) > 0.01 && (
                <p className="vd-linha"><span>Recebido</span><b><Secret>{fmtBRL(recebido)}</Secret></b></p>
              )}
              {troco > 0.01 && <p className="vd-linha marca"><span>Troco</span><b><Secret>{fmtBRL(troco)}</Secret></b></p>}
              {resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
                <p className="vd-dica">Total R$ 0: será registrado como Cortesia</p>
              )}
            </>
          )}

          {erro && <p role="alert" className="pc-nota rosa"><AlertCircle size={17}/><span>{erro}</span></p>}

          {/* Venda já registrada (conferida no "Recarregar"/"Nova venda") */}
          {aviso && <p role="status" className="pc-nota marca"><Check size={17}/><span>{aviso} Confira no Histórico.</span></p>}

          {/* Carrinho travado: venda sem resposta (confere antes) ou gravada pela metade */}
          {carrinhoTravado && (
            <div className="pc-nota ambar">
              <AlertCircle size={17}/>
              <span>
                {pendente
                  ? 'A venda anterior ficou sem resposta e pode ter sido registrada. Repita sem mudar nada, ou confira antes.'
                  : 'Esta venda já foi registrada. Confira em Financeiro.'}
                <span className="vd-saidas">
                  {pendente && <button type="button" onClick={() => conferirPendente(false)} disabled={conferindo}>{conferindo ? 'Conferindo...' : 'Recarregar'}</button>}
                  <button type="button" onClick={novaVenda} disabled={conferindo}>Nova venda</button>
                </span>
              </span>
            </div>
          )}

          {cart.length > 0 && (
            <button type="button" data-finalizar className="cmd-fechar press" aria-keyshortcuts="F" onClick={finalizar}
              disabled={finalizando || !configPronta || cart.length === 0 || !empresaId || !resumo.podeFechar || !!vendaIncompleta}>
              {finalizando ? 'Finalizando...'
                : !configPronta ? 'Carregando as taxas dos cartões'
                : erroDesconto ? 'Confira o desconto'
                : splits.length === 0 && falta > 0.01 ? 'Escolha a forma de pagamento'
                : falta > 0.01 ? <>Falta <Secret>{fmtBRL(falta)}</Secret></>
                : <><Check size={18} strokeWidth={2.4}/>Finalizar venda<kbd aria-hidden>F</kbd></>}
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e, vendendo)}>
      {/* Cabeçalho: a tela já abre vendendo; o histórico fica no seletor, junto da busca ou do período. */}
      <CabecalhoTela
        titulo="Vendas"
        apoio={hoje ? <>{hoje.n} {hoje.n === 1 ? 'venda' : 'vendas'} hoje{hoje.n > 0 && <>, <Secret>{fmtBRL(hoje.total)}</Secret></>}</> : 'Venda de produtos fora do atendimento'}
        acoesTopo={!vendendo && (
          <ExportButton
            disabled={loadingVendas || !!erroVendas || vendas.length === 0}
            variant="icone"
            definicao={definicaoVendas()}
            getLinhas={() => linhasVendas(vendas, m => METODOS_PAG.find(x => x.id === m)?.label ?? m)}
          />
        )}>
        <div className="ag-visao vd-abas" role="group" aria-label="Vendas">
          {([['pdv', 'Vender'], ['historico', 'Histórico']] as const).map(([k, rot]) => (
            <button key={k} type="button" aria-pressed={aba === k}
              onClick={() => {
                if (k !== aba && erroVendas) setPeriodoConsultado(null);
                setAba(k);
              }}>{rot}</button>
          ))}
        </div>
        {vendendo ? (
          <div className="ag-busca pc-busca relative sm:max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 pointer-events-none" strokeWidth={2}/>
            <input ref={campoBusca} data-busca type="search" value={busca} onChange={e => setBusca(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(''); }
                // Enter põe no carrinho o primeiro produto disponível da busca.
                else if (e.key === 'Enter' && busca.trim() && !e.nativeEvent.isComposing) {
                  const p = produtosFiltrados.find(x => x.estoque_atual > 0);
                  if (p) { por(p); e.currentTarget.select(); }
                }
              }}
              aria-label="Buscar produto" placeholder="Buscar produto"
              className="w-full pl-9 pr-3 border border-border bg-surface text-[16px] sm:text-[14px] text-text placeholder:text-text-3 focus:outline-none focus:border-accent transition"/>
            <kbd aria-hidden>/</kbd>
          </div>
        ) : (
          <>
            <div className="ag-visao vd-abas" role="group" aria-label="Período do histórico">
              {([['dia', 'Dia'], ['mes', 'Mês']] as const).map(([k, rot]) => (
                <button key={k} type="button" aria-pressed={visaoHist === k} onClick={() => setVisaoHist(k)}>{rot}</button>
              ))}
            </div>
            {visaoHist === 'dia' ? (
              <SeletorPeriodo dia={diaHist} periodo="dia" rotulo={diaHist === hojeBRT() ? `Hoje, ${rotuloDiaExtenso(diaHist)}` : rotuloDiaExtenso(diaHist)}
                aoPassar={passarPeriodo} aoEscolher={d => setDiaHist(d > hojeBRT() ? hojeBRT() : d)}/>
            ) : (
              <SeletorMes rotulo={rotuloMesAno(mesHist)} onAnterior={() => passarPeriodo(-1)} ocupado={loadingVendas}
                onSeguinte={mesHist >= chaveMesBRT(new Date()) ? null : () => passarPeriodo(1)}/>
            )}
          </>
        )}
      </CabecalhoTela>

      {/* ══════════ VENDER ══════════ */}
      {vendendo && (
        <div className="vd">
          <section className="min-w-0">
            {categorias.length > 1 && (
              <div className="pc-filtros" role="group" aria-label="Categoria">
                {[null, ...categorias].map(c => (
                  <button key={c ?? 'todos'} type="button" aria-pressed={categoriaFiltro === c} onClick={() => setCategoriaFiltro(c)}>
                    {c ? rotuloCategoriaProduto(c) : 'Todos'}
                  </button>
                ))}
              </div>
            )}

            {erroCarga && (
              <div role="alert" className="cmd-aviso erro">
                <AlertCircle size={18}/><p>{erroCarga}</p>
                {empresaId && <button type="button" className="cmd-botao" onClick={() => carregar(empresaId)}>Tentar de novo</button>}
              </div>
            )}

            {loading && produtos.length === 0 ? (
              <CarregandoProdutos />
            ) : produtosFiltrados.length === 0 ? (
              <div className="pc-painel">
                {temBusca ? (
                  <Vazio icone={SearchX} titulo="Nenhum produto encontrado" acao={
                    <button type="button" className="cmd-botao" onClick={() => { setBusca(''); setCategoriaFiltro(null); }}>Ver todos</button>
                  }>Tente outro nome ou categoria.</Vazio>
                ) : !erroCarga && (
                  <Vazio icone={Package} titulo="Nenhum produto de venda cadastrado">Marque um produto do Estoque como venda e ele aparece aqui.</Vazio>
                )}
              </div>
            ) : (
              <div className="vd-vitrine">
                {produtosFiltrados.map(p => {
                  const noCart = cart.find(i => i.produtoId === p.id)?.quantidade ?? 0;
                  const semEstoque = p.estoque_atual <= 0;
                  const limite = noCart > 0 && noCart >= p.estoque_atual;
                  const restam = p.estoque_atual - noCart;
                  const acabando = statusEstoque(restam, p.estoque_minimo ?? 0) !== 'ok';
                  return (
                    // `aria-disabled` no limite: o botão continua com o foco de quem usa as setas.
                    <button key={p.id} type="button" data-item className="vd-produto" aria-pressed={noCart > 0}
                      disabled={semEstoque || carrinhoTravado} aria-disabled={limite || undefined}
                      onClick={evento => { if (!limite) por(p, evento.detail ? evento.currentTarget : undefined); }}>
                      <Embalagem produto={p}/>
                      {noCart > 0 && <span key={noCart} className="vd-conta-item">{noCart}<span className="sr-only"> no carrinho</span></span>}
                      <b>{p.nome}</b>
                      <span className="vd-preco">
                        <b>{fmtBRL(p.preco_venda)}</b>
                        <small className={semEstoque ? 'rosa' : limite || acabando ? 'ambar' : undefined}>
                          {semEstoque ? 'Sem estoque' : limite ? 'Limite do estoque' : `${acabando ? (restam === 1 ? 'Resta ' : 'Restam ') : ''}${formatarQuantidadeBR(restam)} ${p.unidade}`}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Carrinho ao lado (computador) ── */}
          {aoLado && (
            <aside aria-label="Carrinho" className="pc-painel vd-carrinho ao-lado">
              {concluida || (
                <>
                  <div className="pc-topo">
                    <h2 data-carrinho>Carrinho{qtdItens > 0 && <span className="sr-only" role="status">, {rotuloItens}</span>}</h2>
                    {cart.length > 0 && !carrinhoTravado && <button type="button" className="pc-link" onClick={limparVenda}>Limpar</button>}
                  </div>
                  {conta}
                </>
              )}
            </aside>
          )}

          {/* Telas menores: botão fixo acima do menu, que abre o carrinho */}
          {!aoLado && qtdItens > 0 && (
            <>
              <div className="lg:hidden h-20" aria-hidden/>
              <button type="button" data-carrinho className="vd-ver lg:hidden press" onClick={() => setGaveta(true)}>
                <ShoppingCart size={19}/>{rotuloItens}<span className="sr-only">. Ver carrinho</span>
                <b><Secret>{fmtBRL(total)}</Secret></b><ChevronRight size={18}/>
              </button>
            </>
          )}
          {gavetaAberta && (
            <Gaveta titulo={sucesso ? 'Recibo' : 'Carrinho'} apoio={sucesso ? undefined : rotuloItens} rotulo="Carrinho" focoNoFechar
              aoFechar={() => { if (sucesso) comecarOutra(); else setGaveta(false); }}>
              <div className="vd-carrinho na-gaveta">{concluida || conta}</div>
            </Gaveta>
          )}
        </div>
      )}

      {/* ══════════ HISTÓRICO ══════════ */}
      {!vendendo && (
        loadingVendas ? (
          <div className="pc-painel">
            {[1,2,3,4,5].map(i => (
              <div key={i} className="pc-linha"><Sk className="w-[42px] h-[42px] rounded-xl"/><div className="flex-1 flex flex-col gap-1.5"><Sk className="h-3.5 w-48 max-w-full"/><Sk className="h-3 w-28"/></div><Sk className="h-4 w-16"/></div>
            ))}
          </div>
        ) : erroVendas ? (
          <div role="alert" className="cmd-aviso erro">
            <AlertCircle size={18}/><p>{erroVendas}</p>
            <button type="button" className="cmd-botao" onClick={() => {
              if (!empresaId) return;
              setPeriodoConsultado(null);
              void carregarVendas(empresaId, de, ate);
            }}>Tentar de novo</button>
          </div>
        ) : vendas.length === 0 ? (
          <div className="pc-painel">
            <Vazio icone={ShoppingCart} titulo={visaoHist === 'dia' ? 'Nenhuma venda neste dia' : 'Nenhuma venda neste mês'} acao={
              <button type="button" className="cmd-botao cheio" onClick={() => setAba('pdv')}>Nova venda</button>
            }>As vendas de produtos aparecem aqui.</Vazio>
          </div>
        ) : (
          <section className="pc-painel">
            {vendas.map((v, i) => {
              const dia = chaveDiaBRT(v.created_at);
              const pagamento = v.pagamentos_venda.length ? v.pagamentos_venda.map(p => rotuloPagamento(config, p)).join(' + ') : veioDaComanda(v) ? 'Na comanda' : '';
              return (
                <Fragment key={v.id}>
                  {visaoHist === 'mes' && dia !== (vendas[i - 1] && chaveDiaBRT(vendas[i - 1].created_at)) && (
                    <h2 className="pc-dia">{dia === hojeBRT() ? 'Hoje' : rotuloDiaCurto(dia)}</h2>
                  )}
                  <button type="button" className="pc-linha" data-item onClick={() => setAbrirVenda(v)}>
                    <Embalagem produto={desenhoDe(v.itens[0]?.produto?.nome ?? '')}/>
                    <span className="pc-meio">
                      <b>{nomeDaVenda(v)}</b>
                      <small>{horaBRT(v.created_at)}, {v.cliente ? v.cliente.nome : 'venda avulsa'}<span className="sm:hidden">{pagamento && `, ${pagamento}`}</span></small>
                    </span>
                    {pagamento && <span className="pc-selo max-sm:!hidden">{pagamento}</span>}
                    <span className="pc-valor">
                      <Secret>{fmtBRL(v.valor_final)}</Secret>
                      {v.desconto > 0 && <s><span className="sr-only">Sem desconto: </span><Secret>{fmtBRL(v.valor_total)}</Secret></s>}
                    </span>
                    <ChevronRight size={17} className="text-text-3 flex-shrink-0"/>
                  </button>
                </Fragment>
              );
            })}
            <div className="pc-rodape">
              <span>{vendas.length} {vendas.length === 1 ? 'venda' : 'vendas'}</span>
              <b className="text-text"><Secret>{fmtBRL(totalHist)}</Secret></b>
            </div>
          </section>
        )
      )}

      {abrirVenda && (
        <DetalheVenda venda={abrirVenda} rotuloPagamento={p => rotuloPagamento(config, p)} aoFechar={() => setAbrirVenda(null)}
          aoEnviar={v => enviarRecibo(v.cliente!.telefone!, {
            nome: v.cliente!.nome, valor: Number(v.valor_final), dataIso: v.created_at, desconto: Number(v.desconto),
            itens: v.itens.map(i => ({ descricao: i.produto?.nome ?? 'Produto', quantidade: i.quantidade, valor: Number(i.preco_unitario) })),
            splits: v.pagamentos_venda.map(p => ({ metodo: p.metodo, valor: Number(p.valor), bandeira: p.bandeira ?? undefined, parcelas: p.parcelas ?? undefined })),
          })}/>
      )}
    </div>
  );
}
