'use client';

/**
 * @file vendas/page.tsx
 * Módulo de Vendas Avulsas — PDV para produtos fora de agendamentos.
 *
 * ## Abas
 * - Vender    : catálogo em grade (estoque visível) + carrinho com pagamento e total no rodapé (produtos → pagamento → finalizar)
 * - Histórico : vendas do dia escolhido (em Brasília), com itens, formas de pagamento e exportação
 *               — o mesmo conteúdo do app (mobile/app/(empresa)/vendas.tsx)
 * - Pós-venda : tela de sucesso com itens/pagamentos, aviso de estoque e recibo por WhatsApp
 *               quando a cliente tem telefone (gerarTextoRecibo com tipo "compra")
 *
 * ## Regras (as mesmas do app e da comanda)
 * - carrinho com limite de estoque     = shared/venda.ts (adicionarAoCarrinho, alterarQuantidade)
 * - desconto % ou R$ (gravado em R$)   = calcularDesconto (shared/comanda-fechamento.ts)
 * - total, falta, troco, cortesia      = resumoComanda (descontoReserva sempre 0 na venda)
 * - cartão: maquininha/bandeira/parcelas/taxa da configuração (shared/taxas-cartao.ts)
 * - gravação vendas → venda_itens → estoque_movimentos → pagamentos = gravarVenda
 *   (estoque_atual decrementado pelo trigger trg_atualizar_estoque)
 *
 * Sem N+1: todos os produtos carregados de uma vez, filtro local.
 */

import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search, Plus, Minus, X, Trash2,
  Banknote, Zap, CreditCard, Gift, Package,
  AlertCircle, Check, History, ChevronLeft, ChevronRight, Share2,
} from 'lucide-react';
import { ExportButton } from '@/components/ExportButton';
import { definicaoVendas, linhasVendas } from '@shared/exportacao/vendas';
import { createClient } from '@/lib/supabase/client';
import type { PostgrestResponse } from '@supabase/supabase-js';
import { usePermissoes } from '@/components/PermissoesProvider';
import type { Cliente as ClienteBase } from '@/types';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SearchSelect } from '@/components/SearchSelect';
import { SucessoCheck } from '@/components/SucessoCheck';
import { filtrarPorBusca } from '@shared/busca';
import { Embalagem, indicarCarrinho, CarregandoProdutos, prefereMenosMovimento } from './Vitrine';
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
import { hojeBRT, somarDias, limitesDias, rotuloDiaExtenso, rotuloDataHoraBRT } from '@shared/periodos';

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
type Split = { metodo: string; valor: string; bandeira?: string; parcelas?: number; maquininhaId?: string | null };

type Cliente = Pick<ClienteBase, 'id' | 'nome' | 'telefone'>;

type VendaHistorico = {
  id: string;
  created_at: string;
  cliente: { nome: string } | null;
  valor_total: number;
  desconto: number;
  valor_final: number;
  itens: { produto: { nome: string } | null; quantidade: number; preco_unitario: number }[];
  pagamentos_venda: { metodo: string; valor: number; bandeira: string | null; parcelas: number | null }[];
};

/** Venda recém-finalizada (tela de sucesso e recibo por WhatsApp, igual ao app). */
type Sucesso = {
  total: number; desconto: number; dataIso: string;
  cliente: Cliente | null;
  itens: { descricao: string; quantidade: number; valor: number }[];
  splits: Split[];
  avisoEstoque: string | null;
};

// ── Constantes ────────────────────────────────────────────────

const METODOS_PAG = [
  { id: 'pix',      label: 'PIX',      icon: Zap        },
  { id: 'dinheiro', label: 'Dinheiro', icon: Banknote   },
  { id: 'credito',  label: 'Crédito',  icon: CreditCard },
  { id: 'debito',   label: 'Débito',   icon: CreditCard },
  { id: 'cortesia', label: 'Cortesia', icon: Gift       },
];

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
  // Celular: "Ver carrinho" rola até o painel do carrinho.
  const carrinhoRef = useRef<HTMLElement>(null);

  // Carrinho
  const [cart,       setCart]       = useState<ItemVenda[]>([]);
  const [clienteId,  setClienteId]  = useState('');
  // Desconto: o que a pessoa digitou + se é % ou R$ (grava-se sempre o valor em reais)
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoModo,    setDescontoModo]    = useState<ModoDesconto>('percentual');
  const [splits,     setSplits]     = useState<Split[]>([]);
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

  // Histórico: vendas do dia escolhido (chave 'yyyy-MM-dd' em Brasília)
  const [diaHist,       setDiaHist]       = useState<string>(() => hojeBRT());
  const [vendas, setVendas] = useState<VendaHistorico[]>([]);
  const [erroVendas, setErroVendas] = useState<string | null>(null);
  const [diaConsultado, setDiaConsultado] = useState<string | null>(null);
  // Trocar a data oculta o resultado antigo de imediato. Reabrir o mesmo dia preserva a lista.
  const loadingVendas = mostrarSpinnerHistorico(diaConsultado, diaHist);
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

  // A sessão válida libera as duas consultas em paralelo para a empresa resolvida no servidor.
  useEffect(() => {
    let ativo = true;
    const id = empresaAtiva.empresaId;
    async function iniciar() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      setEmpresaId(id);
      void carregar(id);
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
  }, [empresaAtiva.empresaId, carregar]);

  // ── Vendas do dia escolhido (limites do dia em Brasília, igual ao app)
  const carregarVendas = useCallback(async (empId: string, dia: string) => {
    const req = ++reqVendasRef.current;
    const { startIso, endIso } = limitesDias(dia, dia);
    const { data, error }: PostgrestResponse<VendaHistorico> = await supabase
      .from('vendas')
      .select(`
        id, created_at, valor_total, desconto, valor_final,
        cliente:clientes(nome),
        itens:venda_itens(quantidade, preco_unitario, produto:produtos(nome)),
        pagamentos_venda:pagamentos!pagamentos_venda_id_fkey(metodo, valor, bandeira, parcelas)
      `)
      .eq('empresa_id', empId)
      .gte('created_at', startIso).lte('created_at', endIso)
      .order('created_at', { ascending: false });
    if (req !== reqVendasRef.current) return; // resposta de um dia que já não está na tela
    setVendas(data ?? []);
    setErroVendas(error ? mensagemErroBanco(error, 'carregar as vendas') : null);
    setDiaConsultado(dia);
  }, [setDiaConsultado]);

  useEffect(() => {
    if (aba === 'historico' && empresaId) carregarVendas(empresaId, diaHist);
  }, [aba, empresaId, diaHist, carregarVendas]);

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
  const splitsNumericos = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({ subtotal, desconto: descontoN, erroDesconto, descontoReserva: 0, splits: splitsNumericos });
  const { total, recebido, falta, troco } = resumo;

  // ── Pagamento (métodos podem se repetir)
  function adicionarSplit(metodo: string) {
    const cartao = metodo === 'credito' || metodo === 'debito';
    setSplits(prev => [...prev, {
      metodo,
      valor: falta > 0 ? falta.toFixed(2).replace('.', ',') : '',
      ...(cartao ? { maquininhaId: maquininhaPadrao(config)?.id ?? null } : {}),
    }]);
  }
  function atualizarSplit(idx: number, valor: string) {
    setSplits(prev => prev.map((s, i) => i === idx ? { ...s, valor } : s));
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
    setCart([]); setClienteId(''); setDescontoEntrada(''); setDescontoAberto(false); setSplits([]);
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
        if (empresaId) { carregar(empresaId); carregarVendas(empresaId, diaHist); }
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
        total, desconto: descontoN, dataIso: new Date().toISOString(),
        cliente: clientes.find(c => c.id === clienteId) ?? null,
        itens: cart.map(i => ({ descricao: i.nome, quantidade: i.quantidade, valor: i.precoUnitario })),
        splits: lancados.length === 0 && resumo.cortesiaAutomatica ? [{ metodo: 'cortesia', valor: '0,00' }] : lancados,
        avisoEstoque: r.avisoEstoque,
      });
      limparVenda();
      carregar(empresaId); // atualiza o estoque nos cards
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

  // ── Render ────────────────────────────────────────────────────
  const qtdItens = cart.reduce((acc, i) => acc + i.quantidade, 0);
  const rotuloItens = `${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}`;
  const panel = 'rounded-[10px] border border-border bg-surface';

  return (
    <div className="bm-page">
      {/* Cabeçalho: a tela já abre vendendo; o histórico fica no seletor ao lado do título. */}
      <CabecalhoTela
        titulo="Vendas"
        apoio={aba === 'pdv' ? 'Venda de produtos fora do atendimento' : undefined}
        acoesTopo={
          <div role="tablist" aria-label="Vendas" className="inline-flex h-10 p-1 rounded-lg border border-border bg-surface">
            {([['pdv', 'Vender'], ['historico', 'Histórico']] as const).map(([k, rot]) => (
              <button key={k} type="button" role="tab" aria-selected={aba === k} tabIndex={aba === k ? 0 : -1}
                onClick={() => {
                  if (k !== aba && erroVendas) setDiaConsultado(null);
                  setAba(k);
                }}
                className={`px-3 rounded-md text-[13px] font-medium transition ${aba === k ? 'text-white' : 'text-text-3 hover:text-text'}`}
                style={aba === k ? { background: 'var(--color-primary)' } : undefined}>
                {rot}
              </button>
            ))}
          </div>
        }
      />

      {/* ══════════ PÓS-VENDA (igual ao app) ══════════ */}
      {aba === 'pdv' && sucesso && (
        <div className={`max-w-md mx-auto ${panel} p-6 flex flex-col items-center gap-4`}>
          <SucessoCheck tamanho={48} icone={24} />
          <div className="text-center" role="status">
            <p className="text-[18px] font-semibold text-text">Venda finalizada</p>
            <p className="text-[22px] font-semibold text-text mt-1 whitespace-nowrap"><Secret>{fmtBRL(sucesso.total)}</Secret></p>
            <p className="text-[12.5px] text-text-3 mt-0.5">{sucesso.cliente ? sucesso.cliente.nome : 'Venda avulsa'} · {rotuloDataHoraBRT(sucesso.dataIso)}</p>
          </div>

          <div className="w-full rounded-lg border border-border divide-y divide-[var(--color-border-soft)]">
            {sucesso.itens.map((i, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 px-3 py-2 text-[13.5px]">
                <span className="text-text break-words">{i.descricao} × {i.quantidade}</span>
                <span className="font-medium text-text flex-shrink-0 whitespace-nowrap"><Secret>{fmtBRL(i.valor * i.quantidade)}</Secret></span>
              </div>
            ))}
            {sucesso.desconto > 0 && (
              <div className="flex items-center justify-between px-3 py-2 text-[13.5px] text-green font-medium">
                <span>Desconto</span><span className="whitespace-nowrap"><Secret>− {fmtBRL(sucesso.desconto)}</Secret></span>
              </div>
            )}
            {sucesso.splits.map((sp, idx) => (
              <div key={`p${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                <span className="text-text-2">{rotuloPagamento(config, { metodo: sp.metodo, valor: 0, bandeira: sp.bandeira ?? null, parcelas: sp.parcelas ?? null })}</span>
                <span className="text-text-3 whitespace-nowrap"><Secret>{fmtBRL(parseValorBR(sp.valor))}</Secret></span>
              </div>
            ))}
          </div>

          {sucesso.avisoEstoque && (
            <div className="w-full flex items-start gap-2 rounded-lg px-3 py-2.5" style={{ background: 'var(--color-amber-soft)' }}>
              <AlertCircle size={14} className="text-amber flex-shrink-0 mt-0.5"/>
              <p className="text-[12.5px] font-medium text-amber">{sucesso.avisoEstoque}</p>
            </div>
          )}

          <div className="w-full flex flex-col gap-2">
            {!!sucesso.cliente?.telefone && (
              <button
                onClick={() => {
                  const texto = gerarTextoRecibo({
                    tipo: 'compra',
                    nome: sucesso.cliente!.nome, valor: sucesso.total, dataIso: sucesso.dataIso, itens: sucesso.itens,
                    splits: sucesso.splits.map(sp => ({ metodo: sp.metodo, valor: parseValorBR(sp.valor), bandeira: sp.bandeira, parcelas: sp.parcelas })),
                    desconto: sucesso.desconto, descontoReserva: 0,
                    nomeBandeira: chave => nomeBandeira(config, chave),
                  });
                  window.open(linkWhatsAppRecibo(sucesso.cliente!.telefone!, texto), '_blank');
                }}
                className="w-full h-11 rounded-lg border border-border bg-surface text-[13.5px] font-medium text-text-2 flex items-center justify-center gap-2 hover:border-[var(--color-ink4)] transition">
                <Share2 size={15}/> Enviar recibo por WhatsApp
              </button>
            )}
            <button onClick={() => { setSucesso(null); setAviso(''); }}
              className="press w-full h-11 rounded-lg text-white text-[14px] font-semibold"
              style={{ background: 'var(--color-primary)' }}>
              Nova venda
            </button>
          </div>
        </div>
      )}

      {/* ══════════ VENDER ══════════ */}
      {aba === 'pdv' && !sucesso && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">

          {/* ── Produtos ── */}
          <section className="flex flex-col gap-3 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-4 pointer-events-none"/>
                <input
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  aria-label="Buscar produto"
                  placeholder="Buscar produto"
                  className="w-full h-10 pl-9 pr-3.5 rounded-lg border border-border bg-surface text-text text-[16px] sm:text-sm placeholder:text-text-4 focus:outline-none focus:border-[var(--color-primary)] transition"
                />
              </div>
              {categorias.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                  {[null, ...categorias].map(c => (
                    <button key={c ?? 'todos'} type="button" aria-pressed={categoriaFiltro === c} onClick={() => setCategoriaFiltro(c)}
                      className={`h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap border transition ${
                        categoriaFiltro === c ? 'text-white border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'
                      }`}
                      style={categoriaFiltro === c ? { background: 'var(--color-primary)' } : undefined}>
                      {c ? rotuloCategoriaProduto(c) : 'Todos'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {erroCarga && (
              <div role="alert" className="flex items-center gap-2 rounded-lg px-3 py-2.5" style={{ background: 'var(--color-red-soft)' }}>
                <AlertCircle size={14} className="text-red flex-shrink-0"/>
                <p className="text-[13px] text-red flex-1">{erroCarga}</p>
              </div>
            )}

            {loading ? (
              <CarregandoProdutos />
            ) : produtosFiltrados.length === 0 ? (
              <div className={`${panel} text-center py-12`}>
                <Package size={24} className="mx-auto mb-2 text-text-4"/>
                <p className="text-[13.5px] text-text-3">
                  {busca || categoriaFiltro ? 'Nenhum produto encontrado' : 'Nenhum produto de venda cadastrado'}
                </p>
              </div>
            ) : (
              <div className={`${panel} divide-y divide-[var(--color-border-soft)] sm:divide-y-0 sm:border-0 sm:bg-transparent sm:grid sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 sm:gap-2.5`}>
                {produtosFiltrados.map(p => {
                  const noCart = cart.find(i => i.produtoId === p.id);
                  const status = statusEstoque(p.estoque_atual, p.estoque_minimo ?? 0);
                  const semEstoque = p.estoque_atual <= 0;
                  const limite = !!noCart && noCart.quantidade >= p.estoque_atual;
                  const acabando = status !== 'ok';
                  return (
                    <button key={p.id} type="button" onClick={evento => {
                        setCart(prev => adicionarAoCarrinho(prev, p));
                        if (evento.detail) indicarCarrinho(evento.currentTarget);
                      }}
                      disabled={semEstoque || carrinhoTravado || limite}
                      className={`w-full text-left transition flex items-center gap-3 px-4 py-3 sm:flex-col sm:items-start sm:gap-0.5 sm:min-h-[104px] sm:rounded-[10px] sm:border sm:bg-surface ${
                        semEstoque ? 'opacity-50 cursor-not-allowed' : limite || carrinhoTravado ? 'cursor-not-allowed' : 'hover:bg-bg sm:hover:border-[var(--color-ink4)]'
                      } ${noCart ? 'sm:border-[var(--color-primary)] sm:shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'sm:border-border'}`}>
                      <Embalagem produto={p}/>
                      <div className="flex-1 min-w-0 sm:flex-none sm:w-full">
                        <p className="text-[13.5px] font-semibold text-text [overflow-wrap:anywhere] sm:whitespace-normal sm:line-clamp-2">{p.nome}</p>
                        <p className={`text-[12px] ${acabando ? 'font-medium' : 'text-text-3'}`} style={acabando ? { color: 'var(--color-rose)' } : undefined}>
                          {semEstoque ? 'Sem estoque' : limite ? 'Limite do estoque' : `${acabando ? 'Acabando: ' : ''}${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`}
                        </p>
                      </div>
                      <p className="text-[14px] font-semibold text-text whitespace-nowrap sm:mt-auto sm:pt-2">{fmtBRL(p.preco_venda)}</p>
                      {noCart && (
                        <span className="sm:hidden w-7 h-7 rounded-lg flex items-center justify-center text-[12.5px] font-semibold text-white flex-shrink-0"
                          style={{ background: 'var(--color-primary)' }}>{noCart.quantidade}</span>
                      )}
                      {noCart && (
                        <span className="hidden sm:block text-[11.5px] font-medium text-primary">{noCart.quantidade} no carrinho</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Carrinho: itens, cliente, pagamento e total num painel só (igual à comanda) ── */}
          <section ref={carrinhoRef} className={`${panel} flex flex-col lg:sticky lg:top-6 lg:max-h-[calc(100dvh-48px)] min-w-0 scroll-mt-4`}>
            <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
              <h2 data-carrinho className="text-[14.5px] font-semibold text-text">Carrinho</h2>
              <div className="flex items-center gap-3">
                <span className="text-[12.5px] text-text-3" role="status">{rotuloItens}<span className="sr-only"> no carrinho</span></span>
                {cart.length > 0 && !carrinhoTravado && (
                  <button onClick={() => setCart([])} className="text-[12.5px] text-text-3 hover:text-red transition">Limpar</button>
                )}
              </div>
            </div>

            <div className="lg:overflow-y-auto lg:min-h-0 flex-1">
              {/* Cliente (opcional), travado com o carrinho */}
              <fieldset disabled={carrinhoTravado} className={`min-w-0 m-0 px-4 pb-3 border-0 ${carrinhoTravado ? 'opacity-60' : ''}`}>
                <label className="block text-[12px] text-text-3 mb-1">Cliente (opcional)</label>
                <SearchSelect
                  options={clientes.map(c => ({ value: c.id, label: c.nome }))}
                  value={clienteId} onChange={setClienteId}
                  placeholder="Sem cliente"
                />
              </fieldset>

              {cart.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-text-4 border-t border-[var(--color-border-soft)]">
                  Toque nos produtos para adicionar
                </p>
              ) : (
                <div className="border-t border-[var(--color-border-soft)] divide-y divide-[var(--color-border-soft)]">
                  {cart.map(item => (
                    <div key={item.produtoId} className="px-4 py-2.5">
                      <div className="flex items-start gap-2">
                        <p className="flex-1 min-w-0 text-[13.5px] font-medium text-text leading-snug line-clamp-2 break-words">{item.nome}</p>
                        <p className="text-[13.5px] font-semibold text-text whitespace-nowrap">{fmtBRL(item.precoUnitario * item.quantidade)}</p>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="flex-1 min-w-0 text-[12px] text-text-3 break-words">{item.quantidade} × {fmtBRL(item.precoUnitario)}</p>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button type="button"
                            onClick={() => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade - 1))}
                            disabled={carrinhoTravado} aria-label={item.quantidade > 1 ? 'Diminuir quantidade' : `Remover ${item.nome}`}
                            className="w-7 h-7 rounded-md border border-border text-text-2 flex items-center justify-center hover:bg-bg transition disabled:opacity-30">
                            {item.quantidade > 1 ? <Minus size={12}/> : <Trash2 size={12}/>}
                          </button>
                          <span className="w-6 text-center text-[13px] font-semibold text-text tabular-nums">{item.quantidade}</span>
                          <button type="button"
                            onClick={() => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade + 1))}
                            disabled={item.quantidade >= item.estoqueAtual || carrinhoTravado} aria-label="Aumentar quantidade"
                            className="w-7 h-7 rounded-md border border-border text-text-2 flex items-center justify-center hover:bg-bg transition disabled:opacity-30">
                            <Plus size={12}/>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Rodapé: pagamento, desconto, total e Finalizar (travado com o carrinho) */}
            <div className="border-t border-border px-4 py-3 flex flex-col gap-2.5 rounded-b-[10px]" style={{ background: 'var(--color-bg)' }}>
              <fieldset disabled={carrinhoTravado} className="min-w-0 m-0 p-0 border-0 flex flex-col gap-2.5">
                {/* Cada toque adiciona um pagamento (pode repetir). Cortesia só com comanda.desconto. */}
                <div className="flex gap-1.5 flex-wrap">
                  {METODOS_PAG.filter(m => podeDesconto || m.id !== 'cortesia').map(({ id, label }) => (
                    <button key={id} type="button" onClick={() => adicionarSplit(id)}
                      disabled={carrinhoTravado}
                      className="h-8 px-3 rounded-full text-[12.5px] font-medium border transition bg-surface border-border text-text-2 hover:border-[var(--color-ink4)] disabled:opacity-40">
                      {label}
                    </button>
                  ))}
                </div>

                {splits.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {splits.map((sp, i) => {
                      const m      = METODOS_PAG.find(x => x.id === sp.metodo) ?? METODOS_PAG[0];
                      const isCard = sp.metodo === 'credito' || sp.metodo === 'debito';
                      return (
                        <div key={i} className="flex flex-col gap-2 rounded-lg px-3 py-2 border border-border bg-surface">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-text flex-1">{m.label}</span>
                            <span className="text-[12px] text-text-3">R$</span>
                            <input
                              value={sp.valor}
                              onChange={e => atualizarSplit(i, e.target.value)}
                              inputMode="decimal" placeholder="0,00"
                              className="w-24 h-8 px-2 text-[16px] sm:text-sm text-right rounded-md border border-border bg-surface text-text focus:outline-none focus:border-[var(--color-primary)] transition font-medium"
                            />
                            <button type="button" onClick={() => removerSplit(i)} aria-label={`Remover ${m.label}`}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-text-4 hover:text-red transition flex-shrink-0">
                              <X size={12}/>
                            </button>
                          </div>
                          {isCard && opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).textoUnica && (
                            <span className="text-[12px] text-text-3">{opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).textoUnica}</span>
                          )}
                          {isCard && opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).mostrarSeletor && (
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] text-text-3 flex-shrink-0">Maquininha:</span>
                              <select
                                value={maquininhaDoSplit(sp)?.id ?? ''}
                                onChange={e => atualizarSplitMaquininha(i, e.target.value)}
                                className="h-7 px-2 rounded-md border border-border bg-surface text-[12px] font-medium text-text-2 focus:outline-none">
                                {opcoesMaquininha(config, maquininhaDoSplit(sp)?.id).opcoes.map(mq => <option key={mq.id} value={mq.id}>{mq.rotulo}</option>)}
                              </select>
                            </div>
                          )}
                          {isCard && (
                            <div className="flex gap-1.5 flex-wrap">
                              {bandeirasAtivas(config).map(b => (
                                <button key={b.chave} type="button" onClick={() => atualizarSplitBandeira(i, b.chave)}
                                  className={`px-2 py-0.5 rounded-[5px] text-[11.5px] font-medium border transition ${
                                    sp.bandeira === b.chave
                                      ? 'border-[var(--color-primary)] text-primary bg-[var(--color-primary-soft)]'
                                      : 'border-border text-text-3 hover:text-text-2'
                                  }`}>
                                  {b.nome}
                                </button>
                              ))}
                            </div>
                          )}
                          {sp.metodo === 'credito' && (
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] text-text-3 flex-shrink-0">Parcelas:</span>
                              <select
                                value={sp.parcelas ?? 1}
                                onChange={e => atualizarSplitParcelas(i, Number(e.target.value))}
                                className="h-7 px-2 rounded-md border border-border bg-surface text-[12px] font-medium text-text-2 focus:outline-none">
                                {(() => {
                                  const maq = maquininhaDoSplit(sp);
                                  return (maq ? parcelasDisponiveis(maq) : [1]).map(n => (
                                    <option key={n} value={n}>{n}x{n === 1 ? ' (à vista)' : ''}</option>
                                  ));
                                })()}
                              </select>
                            </div>
                          )}
                          {isCard && (() => {
                            const valorN = parseValorBR(sp.valor);
                            const taxa   = taxaDoSplit(sp, config);
                            if (taxa === null) {
                              // Taxa nunca inventada: a venda fecha normalmente, gravando o pagamento sem taxa.
                              return (
                                <div className="flex items-center gap-1.5 text-[12px] font-medium text-amber">
                                  <AlertCircle size={12}/>
                                  <span>Taxa não cadastrada para esta combinação</span>
                                </div>
                              );
                            }
                            if (!valorN) return null;
                            return (
                              <div className="flex items-center justify-between text-[12px] text-text-3">
                                <span>Taxa {fmtTaxa(taxa)}</span>
                                <span>Líquido {fmtBRL(valorLiquido(valorN, taxa))}</span>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Desconto (só com comanda.desconto, igual à comanda): fica recolhido até "Adicionar". */}
                {podeDesconto && (
                  descontoAberto || descontoEntrada ? (
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] text-text-2 flex-1">Desconto</span>
                        {/* Seletor % / R$ — trocar o modo limpa o valor para não reinterpretar o número */}
                        <div className="flex rounded-md border border-border overflow-hidden flex-shrink-0">
                          {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => (
                            <button key={modo} type="button"
                              onClick={() => { if (descontoModo !== modo) { setDescontoModo(modo); setDescontoEntrada(''); } }}
                              aria-pressed={descontoModo === modo}
                              className={`h-8 px-2.5 text-[12px] font-semibold transition ${descontoModo === modo ? 'text-white' : 'bg-surface text-text-3 hover:text-text'}`}
                              style={descontoModo === modo ? { background: 'var(--color-primary)' } : undefined}>
                              {rotulo}
                            </button>
                          ))}
                        </div>
                        <input value={descontoEntrada} onChange={e => setDescontoEntrada(e.target.value)}
                          inputMode="decimal" placeholder={descontoModo === 'percentual' ? '0' : '0,00'} aria-label="Desconto"
                          className={`w-20 h-8 px-2 text-[16px] sm:text-sm text-right rounded-md border bg-surface text-text focus:outline-none focus:border-[var(--color-primary)] transition ${erroDesconto ? 'border-red' : 'border-border'}`}/>
                      </div>
                      {erroDesconto && <p className="text-[12px] text-red font-medium mt-1.5">{erroDesconto}</p>}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] text-text-2">Desconto</span>
                      <button type="button" onClick={() => setDescontoAberto(true)} className="text-[13px] font-medium text-primary hover:underline">Adicionar</button>
                    </div>
                  )
                )}
              </fieldset>

              {/* Totais */}
              <div className="flex flex-col gap-1">
                {descontoN > 0 && (
                  <>
                    <div className="flex items-center justify-between text-[12.5px] text-text-3">
                      <span>Subtotal</span><span className="whitespace-nowrap"><Secret>{fmtBRL(subtotal)}</Secret></span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px] text-green font-medium">
                      <span>Desconto{descontoModo === 'percentual' && <> (<Secret>{String(descontoEntradaN).replace('.', ',')}%</Secret>)</>}</span>
                      <span className="whitespace-nowrap">− <Secret>{fmtBRL(descontoN)}</Secret></span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-text">Total</span>
                  <span className="text-[22px] font-semibold text-text whitespace-nowrap" style={{ letterSpacing: '-0.01em' }}><Secret>{fmtBRL(total)}</Secret></span>
                </div>
                {splits.length > 0 && (
                  <>
                    <div className="flex items-center justify-between text-[12.5px] text-text-2">
                      <span>Recebido</span><span className="whitespace-nowrap"><Secret>{fmtBRL(recebido)}</Secret></span>
                    </div>
                    {falta > 0.01 && (
                      <div className="flex items-center justify-between text-[12.5px] font-medium text-amber">
                        <span>Falta</span><span className="whitespace-nowrap"><Secret>{fmtBRL(falta)}</Secret></span>
                      </div>
                    )}
                    {troco > 0.01 && (
                      <div className="flex items-center justify-between text-[12.5px] font-medium text-primary">
                        <span>Troco</span><span className="whitespace-nowrap"><Secret>{fmtBRL(troco)}</Secret></span>
                      </div>
                    )}
                    {falta <= 0.01 && troco <= 0.01 && (
                      <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-green">
                        <Check size={13} strokeWidth={2.6}/> Valor quitado
                      </p>
                    )}
                  </>
                )}
              </div>

              {erro && (
                <p role="alert" className="flex items-start gap-1.5 text-[12.5px] text-red">
                  <AlertCircle size={13} className="flex-shrink-0 mt-0.5"/>{erro}
                </p>
              )}

              {/* Venda já registrada (conferida no "Recarregar"/"Nova venda") */}
              {aviso && (
                <p className="flex items-start gap-1.5 text-[12.5px] text-green">
                  <Check size={13} className="flex-shrink-0 mt-0.5"/>{aviso} Confira no Histórico.
                </p>
              )}

              {/* Carrinho travado: venda sem resposta (confere antes) ou gravada pela metade */}
              {carrinhoTravado && (
                <div className="flex flex-col gap-1.5 rounded-lg px-3 py-2.5" style={{ background: 'var(--color-amber-soft)' }}>
                  <p className="text-[12.5px] text-amber">
                    {pendente
                      ? 'A venda anterior ficou sem resposta e pode ter sido registrada. Repita sem mudar nada, ou confira antes.'
                      : 'Esta venda já foi registrada. Confira em Financeiro.'}
                  </p>
                  <div className="flex gap-3">
                    {pendente && (
                      <button onClick={() => conferirPendente(false)} disabled={conferindo}
                        className="text-[12.5px] font-semibold text-primary underline disabled:opacity-50">
                        {conferindo ? 'Conferindo...' : 'Recarregar'}
                      </button>
                    )}
                    <button onClick={novaVenda} disabled={conferindo}
                      className="text-[12.5px] font-semibold text-primary underline disabled:opacity-50">
                      Nova venda
                    </button>
                  </div>
                </div>
              )}

              <button
                onClick={finalizar}
                disabled={finalizando || !configPronta || cart.length === 0 || !empresaId || !resumo.podeFechar || !!vendaIncompleta}
                className="press w-full h-11 rounded-lg text-white text-[14px] font-semibold disabled:opacity-40 whitespace-nowrap"
                style={{ background: 'var(--color-primary)' }}>
                {finalizando ? 'Finalizando...' : <>Finalizar venda · <Secret>{fmtBRL(total)}</Secret></>}
              </button>
              {cart.length > 0 && !configPronta && (
                <p className="text-[12px] text-center text-text-3">Carregando as taxas dos cartões…</p>
              )}
              {cart.length > 0 && !vendaIncompleta && resumo.motivo && (
                <p className={`text-[12px] text-center font-medium ${erroDesconto ? 'text-red' : 'text-amber'}`}>
                  {resumo.motivo}
                </p>
              )}
              {cart.length > 0 && !vendaIncompleta && resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
                <p className="text-[12px] text-text-4 text-center">
                  Total R$ 0 — será registrado como Cortesia
                </p>
              )}
            </div>
          </section>

          {/* Celular: barra fixa acima do menu com itens, total e "Ver carrinho" */}
          {cart.length > 0 && (
            <>
              <div className="lg:hidden h-16" aria-hidden/>
              <div className="lg:hidden fixed inset-x-0 z-30 px-4 pb-2" style={{ bottom: 'var(--bm-mobile-nav-space)' }}>
                <div className="flex items-center gap-3 rounded-[12px] border border-border bg-surface px-4 py-2.5 shadow-[0_6px_24px_rgba(44,23,80,0.12)]">
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] text-text-3">{rotuloItens}</p>
                    <p className="text-[18px] font-semibold text-text whitespace-nowrap leading-tight"><Secret>{fmtBRL(total)}</Secret></p>
                  </div>
                  <button type="button" data-carrinho onClick={() => carrinhoRef.current?.scrollIntoView({ behavior: prefereMenosMovimento() ? 'instant' : 'smooth', block: 'start' })}
                    className="press h-10 px-4 rounded-lg text-white text-[13.5px] font-semibold"
                    style={{ background: 'var(--color-primary)' }}>
                    Ver carrinho
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ══════════ HISTÓRICO ══════════ */}
      {aba === 'historico' && (
        <div className="flex flex-col gap-3">
          {/* Seletor de dia (Brasília), igual ao app */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center h-10 rounded-lg border border-border bg-surface">
              <button onClick={() => setDiaHist(d => somarDias(d, -1))} aria-label="Dia anterior"
                className="w-10 h-full flex items-center justify-center text-text-2 hover:text-text transition">
                <ChevronLeft size={16}/>
              </button>
              <p className="w-[210px] text-center text-[13.5px] font-medium text-text">
                {diaHist === hojeBRT() ? `Hoje, ${rotuloDiaExtenso(diaHist)}` : rotuloDiaExtenso(diaHist)}
              </p>
              <button onClick={() => setDiaHist(d => somarDias(d, 1))} disabled={diaHist >= hojeBRT()} aria-label="Próximo dia"
                className="w-10 h-full flex items-center justify-center text-text-2 hover:text-text transition disabled:opacity-30">
                <ChevronRight size={16}/>
              </button>
            </div>
            {!loadingVendas && !erroVendas && vendas.length > 0 && (
              <div className="flex items-center gap-3 ml-auto">
                <p className="text-[13px] text-text-3">
                  {vendas.length} {vendas.length === 1 ? 'venda' : 'vendas'} · <span className="font-semibold text-text whitespace-nowrap"><Secret>{fmtBRL(vendas.reduce((acc, v) => acc + Math.round(Number(v.valor_final) * 100), 0) / 100)}</Secret></span>
                </p>
                <ExportButton
                  disabled={loadingVendas || !!erroVendas}
                  variant="icone"
                  definicao={definicaoVendas()}
                  getLinhas={() => linhasVendas(vendas, m => METODOS_PAG.find(x => x.id === m)?.label ?? m)}
                />
              </div>
            )}
          </div>
          {loadingVendas ? (
            <div className={`${panel} p-4 flex flex-col gap-3`}>
              {[1,2,3,4].map(i => <Sk key={i} className="h-10"/>)}
            </div>
          ) : erroVendas ? (
            <div role="alert" className="flex items-center gap-2 rounded-lg px-3 py-2.5" style={{ background: 'var(--color-red-soft)' }}>
              <AlertCircle size={14} className="text-red flex-shrink-0"/>
              <p className="text-[13px] text-red flex-1">{erroVendas}</p>
              <button onClick={() => {
                if (!empresaId) return;
                setDiaConsultado(null);
                void carregarVendas(empresaId, diaHist);
              }}
                className="text-[12.5px] font-semibold text-primary underline flex-shrink-0">
                Tentar de novo
              </button>
            </div>
          ) : vendas.length === 0 ? (
            <div className={`${panel} text-center py-14`}>
              <History size={24} className="mx-auto mb-2 text-text-4"/>
              <p className="text-[13.5px] text-text-3">Nenhuma venda neste dia.</p>
              <button onClick={() => setAba('pdv')}
                className="press mt-4 h-10 px-4 rounded-lg text-white text-[13.5px] font-semibold"
                style={{ background: 'var(--color-primary)' }}>
                Nova venda
              </button>
            </div>
          ) : (
            <div className={`${panel} divide-y divide-[var(--color-border-soft)]`}>
              {vendas.map(v => (
                <div key={v.id} className="px-4 py-3 flex items-start gap-4">
                  <p className="text-[13px] font-medium text-text-2 w-12 flex-shrink-0 pt-px">{rotuloDataHoraBRT(v.created_at).slice(-5)}</p>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-semibold text-text break-words">{v.cliente ? v.cliente.nome : 'Venda avulsa'}</p>
                    <p className="text-[12.5px] text-text-3 break-words">
                      {v.itens.map(i => `${i.produto?.nome ?? '?'} × ${i.quantidade}`).join(' · ')}
                    </p>
                    {/* Formas de pagamento (métodos podem se repetir) */}
                    <p className="text-[12px] text-text-3 mt-0.5">
                      {v.pagamentos_venda.map(p => `${rotuloPagamento(config, p)} ${fmtBRL(p.valor)}`).join(' · ')}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[14px] font-semibold text-text whitespace-nowrap"><Secret>{fmtBRL(v.valor_final)}</Secret></p>
                    {v.desconto > 0 && (
                      <p className="text-[12px] text-text-4 line-through whitespace-nowrap"><Secret>{fmtBRL(v.valor_total)}</Secret></p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
