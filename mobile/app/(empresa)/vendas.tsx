/**
 * @file vendas.tsx
 * Vendas avulsas no app — o mesmo PDV do web (web/app/(app)/vendas/page.tsx).
 *
 * ## Abas
 * - Vender     : produtos de venda em cartões; o carrinho abre numa gaveta com cliente (opcional),
 *                desconto, pagamento e "Finalizar venda"
 * - Histórico  : vendas do dia escolhido (em Brasília), com cliente, itens, pagamentos e total
 *
 * ## Regras (as mesmas do web e da comanda)
 * - carrinho com limite de estoque     = shared/venda.ts (adicionarAoCarrinho, alterarQuantidade)
 * - desconto % ou R$ (gravado em R$)   = calcularDesconto (shared/comanda-fechamento.ts)
 * - total, falta, troco, cortesia      = resumoComanda (descontoReserva sempre 0 na venda)
 * - cartão: maquininha/bandeira/parcelas/taxa da configuração (PagamentosEditor, shared/taxas-cartao.ts)
 * - gravação vendas → venda_itens → estoque_movimentos → pagamentos = gravarVenda
 *   (estoque_atual decrementado pelo trigger trg_atualizar_estoque)
 * - venda gravada pela metade (ErroVenda com vendaId) trava um novo "Finalizar" deste carrinho.
 * - chave da venda (registrar_venda_avulsa_v2, 090): nova a cada tentativa; depois de "sem resposta"
 *   tudo trava (itens, cliente, desconto, pagamentos, "Limpar") e só a MESMA venda repete a chave
 *   (chaveDaTentativa) — "Recarregar" e "Nova venda" conferem no banco antes (tentativaFoiGravada).
 */
import { useState, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle, Check, ChevronLeft, ChevronRight, History, Lock, Minus, Package, Plus, Search, Send, ShoppingBag, Trash2, User, X,
} from 'lucide-react-native';
import { Toque } from '@/components/Toque';
import { entrada } from '@/lib/movimento';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import SuccessCheck from '@/components/SuccessCheck';
import { SecretText } from '@/components/Secret';
import { Gaveta } from '@/components/Gaveta';
import { BarraBusca } from '@/components/BarraBusca';
import { AvisoTela } from '@/components/Formulario';
import { Atalho, Botao, BotaoIcone, Campo, CampoTexto, F, Filtros, Linha, Painel, QuadroIcone, Retrato, TituloPainel, Vazio } from '@/components/Pecas';
import { ArcoCarrinho, useVitrine } from '@/components/Vitrine';
import { IconeProduto } from '@/components/IconeProduto';
import { casaBusca, filtrarPorBusca } from '@shared/busca';
import { dataDoDia } from '@shared/agenda-grade';
import { statusEstoque, formatarQuantidadeBR, rotuloCategoriaProduto } from '@shared/estoque';
import { BotaoExportar } from '@/components/BotaoExportar';
import { AbasFaixa, CabecalhoTela, FaixaTopo, OlhoPadrao } from '@/components/CabecalhoTela';
import { definicaoVendas, linhasVendas } from '@shared/exportacao/vendas';
import PagamentosEditor, { METODOS_PAGAMENTO, type SplitEditavel } from '@/components/comanda/PagamentosEditor';
import { calcularDesconto, resumoComanda, parseValorBR, type ModoDesconto } from '@shared/comanda-fechamento';
import { configIndisponivel, AVISO_CARTOES_SEM_TAXA, nomeBandeira, type ConfigCartoes } from '@shared/taxas-cartao';
import { carregarConfigCartoes } from '@shared/taxas-cartao-consultas';
import {
  adicionarAoCarrinho, alterarQuantidade, subtotalVenda, gravarVenda, ErroVenda, assinaturaVenda, mostrarSpinnerHistorico,
  type ItemVenda, type ProdutoVenda,
} from '@shared/venda';
import {
  chaveDaTentativa, tentativaFoiGravada, AVISO_REPETIR_ALTERADO, AVISO_VENDA_JA_GRAVADA, type TentativaSemResposta,
} from '@shared/comanda-gravacao';
import { gerarTextoRecibo, linkWhatsAppRecibo } from '@shared/comanda-recibo';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { formatarMoeda } from '@shared/moeda';
import { limitesDias, chaveDiaExibido, horaBRT, hojeBRT, rotuloDiaExtenso } from '@shared/periodos';
import { useTema, BarraDeStatus, comTemaDoUsuario } from '@/lib/tema';
import { Sk, SkTela, SkLista } from '@/components/Esqueleto';


// ── Tipos ─────────────────────────────────────────────────────

type Produto = ProdutoVenda & { categoria: string | null; estoque_minimo: number | null; icone?: string | null; icone_cor?: string | null };
type Cliente = { id: string; nome: string; telefone: string | null };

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

type Sucesso = {
  total: number; desconto: number; dataIso: string;
  cliente: Cliente | null;
  itens: { descricao: string; quantidade: number; valor: number }[];
  splits: SplitEditavel[];
  avisoEstoque: string | null;
};

/** Rótulo de um pagamento no histórico: método + bandeira cadastrada + parcelas (igual ao web). */
function rotuloPagamento(config: ConfigCartoes, p: { metodo: string; bandeira?: string | null; parcelas?: number | null }): string {
  const metodo = METODOS_PAGAMENTO.find(m => m.key === p.metodo)?.label ?? p.metodo;
  const bandeira = p.bandeira ? nomeBandeira(config, p.bandeira) : '';
  const parcelas = p.metodo === 'credito' && (p.parcelas ?? 1) > 1 ? ` ${p.parcelas}x` : '';
  return `${metodo}${bandeira ? ` ${bandeira}` : ''}${parcelas}`;
}

const somarDiasData = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// ── Tela ──────────────────────────────────────────────────────

function VendasScreen() {
  const { C } = useTema();
  const insets = useSafeAreaInsets();
  const empresaId = useAuthStore(s => s.empresaAtiva?.id ?? null);
  const { pode, permissoesCarregadas } = usePermissoes();
  const podeVendas = pode('vendas.acessar');
  // Desconto e Cortesia: mesma regra da comanda (comanda.desconto). Sem a permissão, nada de
  // campo de desconto nem chip Cortesia; a cortesia automática de total R$ 0 continua valendo.
  const podeDesconto = pode('comanda.desconto');
  const qc = useQueryClient();
  /** Estoque mudou (produtos vendidos): atualiza a tela de Estoque e os alertas. */
  const invalidarEstoque = () => {
    qc.invalidateQueries({ queryKey: ['estoque'] });
    qc.invalidateQueries({ queryKey: ['estoque-movimentos'] });
    qc.invalidateQueries({ queryKey: ['estoque-baixo'] });
  };

  const [aba, setAba] = useState<'nova' | 'historico'>('nova');
  // Maquininhas, bandeiras e taxas por parcela (migration 086; sem ela, a configuração legada da 084).
  const [config, setConfig] = useState<ConfigCartoes>(() => configIndisponivel());

  const vitrine = useVitrine();

  // Catálogo
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('todos');
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const avisoCartoesRef = useRef(false);
  // Vira true no primeiro sucesso: uma falha passageira na recarga não troca a config boa por configIndisponivel().
  const configCarregadaRef = useRef(false);

  // Venda
  const [cart, setCart] = useState<ItemVenda[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [buscaCliente, setBuscaCliente] = useState('');
  const [descontoEntrada, setDescontoEntrada] = useState('');
  const [descontoModo, setDescontoModo] = useState<ModoDesconto>('percentual');
  const [splits, setSplits] = useState<SplitEditavel[]>([]);
  const [finalizando, setFinalizando] = useState(false);
  const [erro, setErro] = useState('');
  // Venda gravada pela metade: bloqueia um novo "Finalizar" deste carrinho (não registrar duas vezes).
  const [vendaIncompleta, setVendaIncompleta] = useState<string | null>(null);
  // Trava de duplo toque (o estado `finalizando` só vale no próximo render)
  const gravandoRef = useRef(false);
  // Venda que ficou "sem resposta" (registrar_venda_avulsa_v2, migration 090): pode ter sido gravada
  // com aquela chave. Tudo trava; a nova tentativa só reaproveita a chave com o MESMO conteúdo
  // (chaveDaTentativa). Sem pendente, cada tentativa usa chave nova. Igual ao web.
  const [pendente, setPendente] = useState<TentativaSemResposta | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [sucesso, setSucesso] = useState<Sucesso | null>(null);

  // Histórico
  const [dia, setDia] = useState<Date>(() => dataDoDia(hojeBRT()));
  const [vendas, setVendas] = useState<VendaHistorico[]>([]);
  const [loadingVendas, setLoadingVendas] = useState(false);
  const [erroVendas, setErroVendas] = useState<string | null>(null);
  // Contador de requisição: troca rápida de dia nunca mostra as vendas de outro dia
  const reqVendasRef = useRef(0);
  // Último dia carregado com sucesso: recarregar o mesmo dia não mostra o spinner de novo.
  const diaVendasCarregadoRef = useRef<string | null>(null);
  // Contador de requisição do catálogo: só a resposta mais recente atualiza a tela.
  const reqCarregarRef = useRef(0);


  // ── Produtos de venda + clientes + configuração de cartões (mesma consulta do web)
  const carregar = useCallback(async () => {
    if (!empresaId) return;
    const req = ++reqCarregarRef.current;
    const [rProdutos, rClientes, rCartoes] = await Promise.all([
      supabase.from('produtos')
        // `*`: icone e icone_cor só existem com a 114, e pedir coluna que não existe derruba a consulta.
        .select('*')
        .eq('empresa_id', empresaId).eq('ativo', true).eq('tipo', 'venda').order('nome'),
      // Paginada: acima de 1000 clientes o PostgREST cortaria a lista em silêncio.
      buscarTodasOuLancar<Cliente>((de, ate) => supabase.from('clientes')
        .select('id, nome, telefone')
        .eq('empresa_id', empresaId).eq('ativo', true)
        .order('nome').order('id')
        .range(de, ate)).then(
        data => ({ data, error: null as { message: string } | null }),
        (e: unknown) => ({ data: null as Cliente[] | null, error: { message: e instanceof Error ? e.message : String(e) } }),
      ),
      // Erro de leitura não derruba a tela: avisa e usa configIndisponivel (cartão sem taxa) —
      // nunca as taxas antigas da 084 nem o padrão.
      carregarConfigCartoes(supabase, empresaId).then(
        c => ({ config: c, erro: null as string | null }),
        (e: unknown) => ({
          config: configIndisponivel(),
          erro: `${mensagemErroBanco(e as { code?: string; message?: string }, 'carregar as taxas dos cartões')} ${AVISO_CARTOES_SEM_TAXA}` as string | null,
        }),
      ),
    ]);
    if (req !== reqCarregarRef.current) return; // uma carga mais nova já está a caminho
    if (rProdutos.error) setErroCarga(mensagemErroBanco(rProdutos.error, 'carregar os produtos'));
    else if (rClientes.error) setErroCarga(mensagemErroBanco(rClientes.error, 'carregar as clientes'));
    else setErroCarga(null);
    if (!rProdutos.error) setProdutos((rProdutos.data ?? []) as Produto[]);
    if (!rClientes.error) setClientes((rClientes.data ?? []) as Cliente[]);
    if (!rCartoes.erro) { configCarregadaRef.current = true; setConfig(rCartoes.config); }
    else if (!configCarregadaRef.current) setConfig(rCartoes.config);
    if (rCartoes.erro && !avisoCartoesRef.current) {
      avisoCartoesRef.current = true;
      Alert.alert('Cartões', rCartoes.erro);
    }
    setLoading(false);
  }, [empresaId]);

  // Ao abrir e ao VOLTAR para a tela (ela fica montada na pilha): estoque dos cards sempre atual.
  useFocusEffect(useCallback(() => { if (podeVendas) carregar(); }, [carregar, podeVendas]));

  // ── Vendas do dia escolhido (limites do dia em Brasília)
  const carregarVendas = useCallback(async () => {
    if (!empresaId) return;
    const req = ++reqVendasRef.current;
    const chave = chaveDiaExibido(dia);
    const { startIso, endIso } = limitesDias(chave, chave);
    if (mostrarSpinnerHistorico(diaVendasCarregadoRef.current, chave)) setLoadingVendas(true);
    const { data, error } = await supabase
      .from('vendas')
      .select(`
        id, created_at, valor_total, desconto, valor_final,
        cliente:clientes(nome),
        itens:venda_itens(quantidade, preco_unitario, produto:produtos(nome)),
        pagamentos_venda:pagamentos!pagamentos_venda_id_fkey(metodo, valor, bandeira, parcelas)
      `)
      .eq('empresa_id', empresaId)
      .gte('created_at', startIso).lte('created_at', endIso)
      .order('created_at', { ascending: false });
    if (req !== reqVendasRef.current) return; // resposta de um dia que já não está na tela
    if (error) { setErroVendas(mensagemErroBanco(error, 'carregar as vendas')); setVendas([]); diaVendasCarregadoRef.current = null; }
    else { setErroVendas(null); setVendas((data ?? []) as unknown as VendaHistorico[]); diaVendasCarregadoRef.current = chave; }
    setLoadingVendas(false);
  }, [empresaId, dia]);

  // Histórico do dia: ao abrir a aba, ao trocar o dia e ao voltar para a tela.
  useFocusEffect(useCallback(() => {
    if (aba === 'historico' && podeVendas) carregarVendas();
  }, [aba, carregarVendas, podeVendas]));

  // ── Filtros locais
  const categorias = useMemo(
    () => [...new Set(produtos.map(p => p.categoria).filter((c): c is string => !!c))]
      .sort((a, b) => rotuloCategoriaProduto(a).localeCompare(rotuloCategoriaProduto(b), 'pt-BR')),
    [produtos],
  );
  const produtosFiltrados = useMemo(() => {
    const daCategoria = categoria === 'todos' ? produtos : produtos.filter(p => p.categoria === categoria);
    return filtrarPorBusca(daCategoria, busca, p => [p.nome, p.categoria, rotuloCategoriaProduto(p.categoria ?? '')]);
  }, [produtos, busca, categoria]);
  const clienteSel = clientes.find(c => c.id === clienteId) ?? null;
  const clientesFiltrados = useMemo(() => {
    const q = buscaCliente.trim().toLowerCase();
    if (!q) return [];
    const digitos = q.replace(/\D/g, '');
    return clientes.filter(c => casaBusca(q, c.nome) || (!!digitos && (c.telefone ?? '').replace(/\D/g, '').includes(digitos))).slice(0, 6);
  }, [clientes, buscaCliente]);

  // ── Totais (mesma regra da comanda e do web)
  const subtotal = subtotalVenda(cart);
  const descontoEntradaN = parseValorBR(descontoEntrada);
  const { valor: descontoN, erro: erroDesconto } = calcularDesconto(subtotal, descontoEntradaN, descontoModo);
  const splitsNumericos = splits.map(s => ({ ...s, valor: parseValorBR(s.valor) }));
  const resumo = resumoComanda({ subtotal, desconto: descontoN, erroDesconto, descontoReserva: 0, splits: splitsNumericos });
  const { total, recebido, falta, troco } = resumo;
  // Trava completa (itens, cliente, desconto, pagamentos, "Limpar"): venda pela metade ou sem resposta.
  const travada = !!vendaIncompleta || !!pendente;
  // Com pendente o Finalizar continua liberado: repetir a MESMA venda reenvia a mesma chave.
  const botaoDesabilitado = finalizando || conferindo || cart.length === 0 || !empresaId || !resumo.podeFechar || !!vendaIncompleta;

  function limparVenda() {
    setCart([]); setClienteId(''); setBuscaCliente(''); setDescontoEntrada(''); setSplits([]);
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
        invalidarFinanceiro(qc);
        invalidarEstoque();
        carregar();
        carregarVendas();
        Alert.alert('Venda', `${AVISO_VENDA_JA_GRAVADA} Confira no Histórico.`);
      }
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não foi possível conferir a venda.');
    } finally {
      setConferindo(false);
    }
  }

  /** "Nova venda": com venda sem resposta, confere antes de limpar. */
  function novaVenda() {
    if (pendente) { conferirPendente(true); return; }
    limparVenda();
  }

  // ── Finalizar venda
  async function finalizar() {
    if (!empresaId || gravandoRef.current) return;
    if (vendaIncompleta) { setErro('Esta venda já foi registrada. Confira em Financeiro e toque em "Nova venda".'); return; }
    if (cart.length === 0) { setErro('Carrinho vazio'); return; }
    // Mesma regra do botão: total coberto (troco permitido; R$0 = cortesia) e desconto ≤ subtotal.
    if (!resumo.podeFechar) { setErro(resumo.motivo ?? 'Não foi possível finalizar a venda.'); return; }

    const dados = { empresaId, clienteId: clienteId || null, itens: cart, desconto: descontoN, splits: splitsNumericos, config };
    const assinatura = assinaturaVenda(dados);
    const chave = chaveDaTentativa(pendente, 'venda', assinatura);
    if (!chave) { setErro(AVISO_REPETIR_ALTERADO); return; }

    gravandoRef.current = true;
    setFinalizando(true); setErro('');
    try {
      const r = await gravarVenda(supabase, { ...dados, vendaId: chave });
      const lancados = splits.filter(s => parseValorBR(s.valor) > 0);
      setSucesso({
        total, desconto: descontoN, dataIso: new Date().toISOString(),
        cliente: clienteSel,
        itens: cart.map(i => ({ descricao: i.nome, quantidade: i.quantidade, valor: i.precoUnitario })),
        splits: lancados.length === 0 && resumo.cortesiaAutomatica ? [{ metodo: 'cortesia', valor: '0,00' }] : lancados,
        avisoEstoque: r.avisoEstoque,
      });
      limparVenda();
      setCarrinhoAberto(false);
      invalidarFinanceiro(qc);
      invalidarEstoque();
      carregar(); // atualiza o estoque nos cards
    } catch (e) {
      if (e instanceof ErroVenda) {
        // Qualquer erro da gravação (estoque insuficiente, produto indisponível, sem resposta do
        // servidor...) recarrega o catálogo: saldo dos cards e limite do carrinho voltam a ser reais.
        if (e.vendaId) {
          setVendaIncompleta(e.vendaId);
          invalidarFinanceiro(qc); // a venda existe e já conta no faturamento
          invalidarEstoque();
        }
        // Sem resposta: pode ter gravado com esta chave — trava e guarda a tentativa. Erro
        // definitivo: nada foi gravado com ela — a próxima tentativa usa chave nova.
        setPendente(e.semResposta ? { chave, assinatura, cartao: 'venda' } : null);
        carregar();
        setErro(e.message);
      } else {
        setErro(e instanceof Error ? e.message : 'Não foi possível finalizar a venda.');
      }
    } finally {
      gravandoRef.current = false;
      setFinalizando(false);
    }
  }


  // Permissões ainda carregando: não mostrar "Sem permissão" por um instante.
  if (!permissoesCarregadas) {
    return (
      <SkTela rotulo="Caixa" titulo="Vendas" abas={['Vender', 'Histórico']}>
        <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
          <Sk h={44} r={10} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} w="48.5%" h={96} r={10} />)}
          </View>
        </View>
      </SkTela>
    );
  }

  // ── Sem permissão (ex.: deep link)
  if (!podeVendas) {
    return (
      <AvisoTela titulo="Vendas" icone={Lock} texto="Sem permissão para registrar e ver vendas avulsas" voltar={() => router.back()} />
    );
  }

  // ── Sucesso
  if (sucesso) {
    const s = sucesso;
    return (
      <View style={{ flex: 1, backgroundColor: C.surface, paddingTop: insets.top }}>
        <BarraDeStatus />
        <View style={{ position: 'absolute', top: insets.top + 8, right: 16, zIndex: 2 }}><OlhoPadrao /></View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 24 }}>
          <SuccessCheck size={84} />
          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(200)} style={{ marginTop: 16 }}>
            <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 22, letterSpacing: -0.4, color: C.text, textAlign: 'center' }}>Venda finalizada</Text>
            <SecretText style={{ fontFamily: F.forte, fontSize: 34, letterSpacing: -1, color: C.text, textAlign: 'center', marginTop: 4 }}>{formatarMoeda(s.total)}</SecretText>
          </MotiView>

          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(260)} style={{ width: '100%', gap: 14, marginTop: 22 }}>
            <Painel>
              <Linha primeira antes={s.cliente ? <Retrato nome={s.cliente.nome} /> : <QuadroIcone icone={ShoppingBag} />}
                titulo={s.cliente ? s.cliente.nome : 'Venda avulsa'} apoio={s.cliente?.telefone ?? undefined} />
              {s.itens.map((i, idx) => (
                <Linha key={idx} titulo={`${i.descricao} × ${i.quantidade}`} depois={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(i.valor * i.quantidade)}</SecretText>} />
              ))}
              {s.desconto > 0 && (
                <Linha titulo="Desconto" depois={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.greenTexto }}>− {formatarMoeda(s.desconto)}</SecretText>} />
              )}
            </Painel>
            <Painel>
              <TituloPainel titulo="Pagamento" />
              {s.splits.map((sp, idx) => (
                <Linha key={idx} primeira={idx === 0} antes={<QuadroIcone icone={(METODOS_PAGAMENTO.find(x => x.key === sp.metodo) ?? METODOS_PAGAMENTO[1]).icone} />}
                  titulo={rotuloPagamento(config, sp)} depois={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(parseValorBR(sp.valor))}</SecretText>} />
              ))}
            </Painel>
            {s.avisoEstoque && <Aviso texto={s.avisoEstoque} />}
          </MotiView>

          <View style={{ width: '100%', gap: 10, marginTop: 22 }}>
            <Botao cheio icone={Plus} texto="Nova venda" onPress={() => setSucesso(null)} />
            {!!s.cliente?.telefone && (
              <Botao icone={Send} texto="Enviar recibo por WhatsApp" onPress={() => {
                const texto = gerarTextoRecibo({
                  tipo: 'compra',
                  nome: s.cliente!.nome, valor: s.total, dataIso: s.dataIso, itens: s.itens,
                  splits: s.splits.map(sp => ({ metodo: sp.metodo, valor: parseValorBR(sp.valor), bandeira: sp.bandeira, parcelas: sp.parcelas })),
                  desconto: s.desconto, descontoReserva: 0,
                  nomeBandeira: chave => nomeBandeira(config, chave),
                });
                Linking.openURL(linkWhatsAppRecibo(s.cliente!.telefone!, texto))
                  .catch(() => Alert.alert('WhatsApp', 'Não foi possível abrir o WhatsApp.'));
              }} />
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  const chaveDia = chaveDiaExibido(dia);
  const qtdItens = cart.reduce((acc, i) => acc + i.quantidade, 0);
  const rotuloItens = `${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}`;
  const ehHoje = chaveDia === hojeBRT();

  const totalDoDia = vendas.reduce((soma, v) => soma + Math.round(Number(v.valor_final) * 100), 0) / 100;
  const historicoPronto = !loadingVendas && !erroVendas;
  const passo = (rotulo: string, Icone: typeof Plus, onPress: () => void, off: boolean) => (
    <Toque onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={rotulo}
      style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1 }}>
      <Icone size={15} color={C.text2} strokeWidth={2.2} />
    </Toque>
  );

  return (
    <View ref={vitrine.tela} collapsable={false} style={{ flex: 1, backgroundColor: C.bg }}>
      <FaixaTopo marginBottom={0}>
        {/* Com voltar: Vendas abre por cima do menu */}
        <CabecalhoTela rotulo="Caixa" titulo="Vendas" voltar={() => router.back()}
          acoesTopo={aba === 'historico' ? (
            // Mesma exportação do web (shared/exportacao/vendas.ts), com as vendas do dia
            <BotaoExportar
              redondo
              disabled={!historicoPronto || vendas.length === 0}
              definicao={definicaoVendas()}
              getLinhas={() => linhasVendas(vendas, m => METODOS_PAGAMENTO.find(x => x.key === m)?.label ?? m)}
            />
          ) : undefined}>
          {aba === 'nova' && <BarraBusca valor={busca} onChange={setBusca} placeholder="Buscar produto" style={{ width: '100%' }} />}
        </CabecalhoTela>
        <AbasFaixa tabs={[{ key: 'nova', label: 'Vender', icone: ShoppingBag }, { key: 'historico', label: 'Histórico', icone: History }]}
          active={aba} onChange={k => setAba(k as typeof aba)} />
      </FaixaTopo>

      {aba === 'nova' ? (
        <>
          <ScrollView contentContainerStyle={{ paddingVertical: 14, gap: 12 }} keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={false} onRefresh={carregar} tintColor={C.accent} />}>
            {erroCarga && (
              <Toque onPress={carregar} accessibilityRole="button" style={{ marginHorizontal: 16, backgroundColor: C.redSoft, borderRadius: 13, padding: 14 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.redTexto }}>{erroCarga} Toque para tentar de novo.</Text>
              </Toque>
            )}
            {categorias.length > 1 && (
              <Filtros ativo={categoria} onChange={setCategoria}
                itens={[{ key: 'todos', label: 'Todos' }, ...categorias.map(c => ({ key: c, label: rotuloCategoriaProduto(c) }))]} />
            )}
            {loading ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
                {[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} w="48.4%" h={148} r={16} />)}
              </View>
            ) : produtosFiltrados.length === 0 ? (
              <Painel style={{ marginHorizontal: 16 }}>
                <Vazio icone={busca || categoria !== 'todos' ? Search : Package}
                  titulo={busca || categoria !== 'todos' ? 'Nenhum produto encontrado' : 'Nenhum produto de venda cadastrado'}
                  acao={busca || categoria !== 'todos' ? <Botao texto="Ver todos" onPress={() => { setBusca(''); setCategoria('todos'); }} /> : undefined} />
              </Painel>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
                {produtosFiltrados.map(p => {
                  const noCart = cart.find(i => i.produtoId === p.id);
                  const semEstoque = p.estoque_atual <= 0;
                  const acabando = statusEstoque(p.estoque_atual, p.estoque_minimo ?? 0) !== 'ok';
                  const saldo = `${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}`;
                  return (
                    <Toque key={p.id} onPress={e => {
                      setCart(prev => adicionarAoCarrinho(prev, p));
                      vitrine.enviar(e, p);
                    }}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.nome}, ${formatarMoeda(p.preco_venda)}, ${semEstoque ? 'sem estoque' : noCart ? `${noCart.quantidade} no carrinho` : 'adicionar ao carrinho'}`}
                      disabled={semEstoque || travada || (noCart?.quantidade ?? 0) >= p.estoque_atual}
                      style={{
                        width: '48.4%', flexGrow: 1, maxWidth: '50%', padding: 12, gap: 8, borderRadius: 16, backgroundColor: C.surface,
                        borderWidth: noCart ? 1.5 : 1, borderColor: noCart ? C.accent : C.border, opacity: semEstoque ? 0.55 : 1,
                      }}>
                      <View style={{ alignItems: 'center' }}><IconeProduto produto={p} largura={76} altura={70} /></View>
                      <Text style={{ fontFamily: F.semi, fontSize: 14.5, lineHeight: 19, color: C.text }}>{p.nome}</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8, marginTop: 'auto' }}>
                        <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(p.preco_venda)}</SecretText>
                        <Text style={{ fontFamily: acabando ? F.semi : F.normal, fontSize: 13, color: semEstoque ? C.rose : acabando ? C.amberTexto : C.text3 }}>
                          {semEstoque ? 'Sem estoque' : acabando ? `Restam ${saldo}` : saldo}
                        </Text>
                      </View>
                      {noCart && (
                        <View style={{ position: 'absolute', top: 8, right: 8, minWidth: 28, height: 28, paddingHorizontal: 7, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary }}>
                          <Text style={{ fontFamily: F.forte, fontSize: 14, color: C.sobre }}>{noCart.quantidade}</Text>
                        </View>
                      )}
                    </Toque>
                  );
                })}
              </View>
            )}
          </ScrollView>

          {/* Pé: o carrinho e o total, sempre à vista */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.border }}>
            <View ref={vitrine.destino} collapsable={false} style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
              <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text3 }}>{qtdItens === 0 ? 'Carrinho vazio' : `Carrinho, ${rotuloItens}`}</Text>
              <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.forte, fontSize: 21, color: C.text, letterSpacing: -0.4 }}>{formatarMoeda(total)}</SecretText>
            </View>
            <Botao cheio icone={ShoppingBag} texto={travada ? 'Conferir venda' : 'Ver carrinho'} rotulo={`Ver carrinho, ${rotuloItens}`}
              onPress={() => setCarrinhoAberto(true)} disabled={cart.length === 0 && !travada} />
          </View>
          {vitrine.trajeto && <ArcoCarrinho key={vitrine.trajeto.id} trajeto={vitrine.trajeto} />}

          <Gaveta visivel={carrinhoAberto} aoFechar={() => setCarrinhoAberto(false)} titulo="Carrinho" apoio={qtdItens === 0 ? 'Vazio' : rotuloItens} corpo={{ padding: 16, gap: 14 }}
            pe={
              <>
                {cart.length > 0 && !travada && resumo.motivo && (
                  <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.semi, fontSize: 13.5, color: erroDesconto ? C.redTexto : C.amberTexto, textAlign: 'center' }}>
                    {resumo.motivo}
                  </Text>
                )}
                {cart.length > 0 && !travada && resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
                  <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3, textAlign: 'center' }}>
                    Total R$ 0: será registrado como Cortesia
                  </Text>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{ flexShrink: 1 }}>
                    <Text style={{ fontFamily: F.medio, fontSize: 13, color: C.text3 }}>Total</Text>
                    <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.forte, fontSize: 21, letterSpacing: -0.4, color: C.text }}>{formatarMoeda(total)}</SecretText>
                  </View>
                  <Botao cheio flex={1} icone={finalizando ? undefined : Check} texto={finalizando ? 'Finalizando…' : 'Finalizar venda'} onPress={finalizar} disabled={botaoDesabilitado} />
                </View>
              </>
            }>
            {/* ── Itens ── */}
            <Painel>
              <TituloPainel titulo="Itens" acao={cart.length > 0 && !travada ? <Atalho icone={Trash2} texto="Limpar" onPress={() => setCart([])} /> : undefined} />
              {cart.length === 0 ? (
                <Vazio icone={ShoppingBag} titulo="Carrinho vazio" texto="Toque nos produtos para adicionar" acao={<Botao texto="Escolher produtos" onPress={() => setCarrinhoAberto(false)} />} />
              ) : cart.map((item, idx) => (
                <View key={item.produtoId} style={{ paddingLeft: 16, paddingRight: 6, paddingTop: 10, paddingBottom: 8, gap: 4, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: C.linha }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{item.nome}</Text>
                      <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{formatarMoeda(item.precoUnitario)} por {item.unidade}</SecretText>
                    </View>
                    <BotaoIcone icone={X} rotulo={`Tirar ${item.nome}`} onPress={() => setCart(prev => alterarQuantidade(prev, item.produtoId, 0))} disabled={travada} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 11 }}>
                      {passo(item.quantidade > 1 ? 'Menos um' : `Tirar ${item.nome}`, item.quantidade > 1 ? Minus : Trash2, () => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade - 1)), travada)}
                      <Text accessibilityLiveRegion="polite" style={{ minWidth: 26, textAlign: 'center', fontFamily: F.forte, fontSize: 15, color: C.text }}>{item.quantidade}</Text>
                      {passo('Mais um', Plus, () => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade + 1)), travada || item.quantidade >= item.estoqueAtual)}
                    </View>
                    <SecretText style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text }}>{formatarMoeda(item.precoUnitario * item.quantidade)}</SecretText>
                  </View>
                </View>
              ))}
            </Painel>

            {/* ── Cliente (opcional) ── */}
            <View pointerEvents={travada ? 'none' : 'auto'} style={{ opacity: travada ? 0.6 : 1 }}>
              <Campo titulo="Cliente (opcional)">
                {clienteSel ? (
                  <Painel>
                    <Linha primeira antes={<Retrato nome={clienteSel.nome} />} titulo={clienteSel.nome} apoio={clienteSel.telefone ?? undefined}
                      depois={travada ? undefined : <BotaoIcone icone={X} rotulo="Tirar a cliente" onPress={() => { setClienteId(''); setBuscaCliente(''); }} />} />
                  </Painel>
                ) : (
                  <>
                    <BarraBusca valor={buscaCliente} onChange={setBuscaCliente} placeholder="Nome ou telefone" />
                    {clientesFiltrados.length > 0 && (
                      <Painel>
                        {clientesFiltrados.map((c, idx) => (
                          <Linha key={c.id} primeira={idx === 0} antes={<Retrato nome={c.nome} />} titulo={c.nome} apoio={c.telefone ?? undefined}
                            onPress={() => { setClienteId(c.id); setBuscaCliente(''); }} />
                        ))}
                      </Painel>
                    )}
                    {!!buscaCliente.trim() && clientesFiltrados.length === 0 && (
                      <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>Nenhuma cliente encontrada. A venda sai sem cliente.</Text>
                    )}
                  </>
                )}
              </Campo>
            </View>

            {/* ── Desconto (mesma permissão da comanda: comanda.desconto) ── */}
            {podeDesconto && (
              <View pointerEvents={travada ? 'none' : 'auto'} style={{ opacity: travada ? 0.6 : 1 }}>
                <Campo titulo="Desconto">
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {/* Trocar o modo limpa o valor para não reinterpretar o número */}
                    <View style={{ flexDirection: 'row', borderRadius: 11, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                      {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => {
                        const ativo = descontoModo === modo;
                        return (
                          <Toque key={modo}
                            onPress={() => { if (!ativo) { setDescontoModo(modo); setDescontoEntrada(''); } }}
                            accessibilityRole="button" accessibilityState={{ selected: ativo }} accessibilityLabel={modo === 'percentual' ? 'Desconto em porcentagem' : 'Desconto em reais'}
                            style={{ minWidth: 48, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: ativo ? C.primarySoft : C.surface }}>
                            <Text style={{ fontFamily: F.forte, fontSize: 14, color: ativo ? C.primaryTexto : C.text3 }}>{rotulo}</Text>
                          </Toque>
                        );
                      })}
                    </View>
                    <CampoTexto flex={1} accessibilityLabel="Desconto" value={descontoEntrada} onChangeText={setDescontoEntrada}
                      keyboardType="decimal-pad" placeholder={descontoModo === 'percentual' ? '0' : '0,00'} />
                  </View>
                  {erroDesconto && <Text accessibilityRole="alert" style={{ fontFamily: F.semi, fontSize: 13.5, color: C.redTexto }}>{erroDesconto}</Text>}
                </Campo>
              </View>
            )}

            {/* ── Resumo ── */}
            {descontoN > 0 && (
              <Painel>
                <Linha primeira titulo="Subtotal" depois={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{formatarMoeda(subtotal)}</SecretText>} />
                <Linha titulo={`Desconto${descontoModo === 'percentual' ? ` ${String(descontoEntradaN).replace('.', ',')}%` : ''}`}
                  depois={<SecretText style={{ fontFamily: F.semi, fontSize: 15, color: C.greenTexto }}>− {formatarMoeda(descontoN)}</SecretText>} />
              </Painel>
            )}

            {/* ── Pagamento (mesmo bloco da comanda; chip Cortesia só com comanda.desconto, igual à comanda) ── */}
            <PagamentosEditor
              splits={splits} setSplits={setSplits} config={config}
              resumo={{ recebido, falta, troco }}
              permitirCortesia={podeDesconto} desabilitado={travada}
            />

            {!!erro && (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.redSoft, borderRadius: 13, padding: 14 }}>
                <AlertCircle size={18} color={C.redTexto} />
                <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.redTexto }}>{erro}</Text>
              </View>
            )}

            {/* Carrinho travado: venda sem resposta (confere antes) ou gravada pela metade — igual ao web */}
            {travada && (
              <Aviso texto={pendente
                ? 'A venda anterior ficou sem resposta e pode ter sido registrada. Repita sem mudar nada, ou confira antes.'
                : 'Esta venda já foi registrada. Confira em Financeiro.'}>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                  {pendente && <Botao texto={conferindo ? 'Conferindo...' : 'Recarregar'} onPress={() => conferirPendente(false)} disabled={conferindo} />}
                  <Botao texto="Nova venda" onPress={novaVenda} disabled={conferindo} />
                </View>
              </Aviso>
            )}
          </Gaveta>
        </>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 14 }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={carregarVendas} tintColor={C.accent} />}>
          <Painel style={{ flexDirection: 'row', alignItems: 'center', padding: 4 }}>
            <BotaoIcone icone={ChevronLeft} rotulo="Dia anterior" onPress={() => setDia(d => somarDiasData(d, -1))} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{ehHoje ? `Hoje, ${rotuloDiaExtenso(chaveDia)}` : rotuloDiaExtenso(chaveDia)}</Text>
              {historicoPronto && vendas.length > 0 && (
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                  {vendas.length} {vendas.length === 1 ? 'venda' : 'vendas'}, <SecretText style={{ fontFamily: F.semi, color: C.text2 }}>{formatarMoeda(totalDoDia)}</SecretText>
                </Text>
              )}
            </View>
            <BotaoIcone icone={ChevronRight} rotulo="Dia seguinte" onPress={() => setDia(d => somarDiasData(d, 1))} disabled={ehHoje} />
          </Painel>

          {loadingVendas ? (
            <SkLista linhas={5} style={{ marginHorizontal: 0 }} />
          ) : erroVendas ? (
            <Toque onPress={carregarVendas} accessibilityRole="button" style={{ backgroundColor: C.redSoft, borderRadius: 13, padding: 14 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.redTexto }}>{erroVendas} Toque para tentar de novo.</Text>
            </Toque>
          ) : vendas.length === 0 ? (
            <Painel><Vazio icone={History} titulo="Nenhuma venda neste dia." acao={<Botao cheio icone={Plus} texto="Nova venda" onPress={() => setAba('nova')} />} /></Painel>
          ) : (
            <Painel>
              {vendas.map((v, idx) => (
                <Linha key={v.id} primeira={idx === 0} antes={v.cliente ? <Retrato nome={v.cliente.nome} /> : <QuadroIcone icone={User} tom="neutro" />}
                  titulo={v.cliente ? v.cliente.nome : 'Venda avulsa'}
                  apoio={`${horaBRT(v.created_at)}, ${v.itens.map(i => `${i.produto?.nome ?? '?'} × ${i.quantidade}`).join(', ')}`}
                  depois={
                    <View style={{ alignItems: 'flex-end' }}>
                      <SecretText style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{formatarMoeda(v.valor_final)}</SecretText>
                      {Number(v.desconto) > 0 && (
                        <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3, textDecorationLine: 'line-through' }}>{formatarMoeda(v.valor_total)}</SecretText>
                      )}
                    </View>
                  }>
                  <SecretText style={{ fontFamily: F.normal, fontSize: 13, color: C.text3, marginTop: 2 }}>
                    {v.pagamentos_venda.map(p => `${rotuloPagamento(config, p)} ${formatarMoeda(p.valor)}`).join(', ')}
                  </SecretText>
                </Linha>
              ))}
            </Painel>
          )}
        </ScrollView>
      )}
    </View>
  );
}

/** Aviso que pede conferência, em âmbar. */
function Aviso({ texto, children }: { texto: string; children?: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', gap: 10, backgroundColor: C.amberSoft, borderRadius: 13, padding: 14 }}>
      <AlertCircle size={18} color={C.amberTexto} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.amberTexto }}>{texto}</Text>
        {children}
      </View>
    </View>
  );
}

export default comTemaDoUsuario(VendasScreen);
