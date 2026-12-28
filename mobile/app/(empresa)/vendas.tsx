/**
 * @file vendas.tsx
 * Vendas avulsas no app — o mesmo PDV do web (web/app/(app)/vendas/page.tsx).
 *
 * ## Abas
 * - Nova venda : produtos de venda → carrinho → cliente (opcional) → desconto → pagamento → finalizar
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
import { useState, useMemo, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert,
  StatusBar, KeyboardAvoidingView, Platform, Linking,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView } from 'moti';
import { entrada } from '@/lib/movimento';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft, ChevronRight, Check, X, Trash2, Plus, Minus, Search, Package,
  AlertCircle, Send, History, User,
} from 'lucide-react-native';
import {
  useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';

import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { invalidarFinanceiro } from '@/lib/invalidarFinanceiro';
import SuccessCheck from '@/components/SuccessCheck';
import { SecretText, PrivacyToggle } from '@/components/Secret';
import { ArcoCarrinho, useVitrine } from '@/components/Vitrine';
import { IconeProduto } from '@/components/IconeProduto';
import { casaBusca } from '@shared/busca';
import { dataDoDia } from '@shared/agenda-grade';
import { statusEstoque, formatarQuantidadeBR } from '@shared/estoque';
import { BotaoExportar } from '@/components/BotaoExportar';
import { CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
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

const fonte = (peso: '400' | '500' | '600' | '700') => ({
  '400': 'PlusJakartaSans_400Regular', '500': 'PlusJakartaSans_500Medium',
  '600': 'PlusJakartaSans_600SemiBold', '700': 'PlusJakartaSans_700Bold',
}[peso]);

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
  const rolagem = useRef<ScrollView>(null);
  const topoCarrinho = useRef(0);

  // Catálogo
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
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

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
  });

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
  const produtosFiltrados = useMemo(() => {
    if (!busca.trim()) return produtos;
    return produtos.filter(p => casaBusca(busca, p.nome, p.categoria));
  }, [produtos, busca]);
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

  if (!fontsLoaded) return null;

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
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ fontFamily: fonte('600'), fontSize: 20, color: C.text3, textAlign: 'center' }}>
          Sem permissão para registrar e ver vendas avulsas
        </Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Text style={{ fontFamily: fonte('700'), fontSize: 13, color: '#fff' }}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Sucesso
  if (sucesso) {
    const s = sucesso;
    return (
      <View style={{ flex: 1, backgroundColor: C.surface, paddingTop: insets.top }}>
        <BarraDeStatus />
        <ScrollView contentContainerStyle={{ alignItems: 'center', padding: 24, paddingBottom: insets.bottom + 32 }}>
          <View style={{ alignSelf: 'flex-end' }}>
            <PrivacyToggle color={C.text2} bg={C.bg} borderColor={C.border} size={44} redondo />
          </View>
          <SuccessCheck size={84} />
          <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={entrada(200)}>
            <Text style={{ fontFamily: fonte('600'), fontSize: 22, color: C.text, textAlign: 'center', marginTop: 16 }}>Venda finalizada</Text>
            <SecretText style={{ fontFamily: fonte('600'), fontSize: 22, color: C.text, textAlign: 'center', marginTop: 4 }}>{formatarMoeda(s.total)}</SecretText>
            <Text style={{ fontFamily: fonte('400'), fontSize: 12, color: C.text3, textAlign: 'center', marginTop: 2 }}>
              {s.cliente ? s.cliente.nome : 'Venda avulsa'}
            </Text>
          </MotiView>

          <View style={{ width: '100%', maxWidth: 340, marginTop: 20, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 14, gap: 6 }}>
            <Text style={{ fontFamily: fonte('500'), fontSize: 12, color: C.text3 }}>Itens</Text>
            {s.itens.map((i, idx) => (
              <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.text, flex: 1 }}>{i.descricao} × {i.quantidade}</Text>
                <SecretText style={{ fontFamily: fonte('600'), fontSize: 13, color: C.text }}>{formatarMoeda(i.valor * i.quantidade)}</SecretText>
              </View>
            ))}
            {s.desconto > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.greenTexto }}>Desconto</Text>
                <SecretText style={{ fontFamily: fonte('600'), fontSize: 13, color: C.greenTexto }}>− {formatarMoeda(s.desconto)}</SecretText>
              </View>
            )}
            <Text style={{ fontFamily: fonte('500'), fontSize: 12, color: C.text3, marginTop: 8 }}>Pagamento</Text>
            {s.splits.map((sp, idx) => {
              const m = METODOS_PAGAMENTO.find(x => x.key === sp.metodo) ?? METODOS_PAGAMENTO[0];
              return (
                <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: m.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, gap: 8 }}>
                  <Text style={{ fontFamily: fonte('600'), fontSize: 13, color: m.cor, flex: 1 }}>{rotuloPagamento(config, sp)}</Text>
                  <SecretText style={{ fontFamily: fonte('500'), fontSize: 12, color: m.cor }}>{formatarMoeda(parseValorBR(sp.valor))}</SecretText>
                </View>
              );
            })}
          </View>

          {s.avisoEstoque && (
            <View style={{ width: '100%', maxWidth: 340, marginTop: 12, flexDirection: 'row', gap: 8, backgroundColor: C.amberSoft, borderRadius: 12, padding: 12 }}>
              <AlertCircle size={16} color={C.amberTexto} />
              <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.amberTexto, flex: 1 }}>{s.avisoEstoque}</Text>
            </View>
          )}

          {!!s.cliente?.telefone && (
            <TouchableOpacity
              onPress={() => {
                const texto = gerarTextoRecibo({
                  tipo: 'compra',
                  nome: s.cliente!.nome, valor: s.total, dataIso: s.dataIso, itens: s.itens,
                  splits: s.splits.map(sp => ({ metodo: sp.metodo, valor: parseValorBR(sp.valor), bandeira: sp.bandeira, parcelas: sp.parcelas })),
                  desconto: s.desconto, descontoReserva: 0,
                  nomeBandeira: chave => nomeBandeira(config, chave),
                });
                Linking.openURL(linkWhatsAppRecibo(s.cliente!.telefone!, texto))
                  .catch(() => Alert.alert('WhatsApp', 'Não foi possível abrir o WhatsApp.'));
              }}
              activeOpacity={0.8}
              style={{ marginTop: 24, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 12, minWidth: 240, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Send size={15} color={C.text2} />
              <Text style={{ fontFamily: fonte('600'), fontSize: 14, color: C.text2 }}>Enviar recibo por WhatsApp</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity onPress={() => setSucesso(null)} activeOpacity={0.8}
            style={{ marginTop: 12, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 32, paddingVertical: 13, minWidth: 240, alignItems: 'center' }}>
            <Text style={{ fontFamily: fonte('700'), fontSize: 14, color: '#fff' }}>Nova venda</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  const chaveDia = chaveDiaExibido(dia);
  const qtdItens = cart.reduce((acc, i) => acc + i.quantidade, 0);
  const rotuloItens = `${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}`;
  const ehHoje = chaveDia === hojeBRT();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View ref={vitrine.tela} collapsable={false} style={{ flex: 1, backgroundColor: C.bg }}>
        <BarraDeStatus />
        {/* Header padrão na faixa roxa (com voltar, pois Vendas abre por cima do menu) */}
        <FaixaTopo marginBottom={10}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Voltar"
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
              <ChevronLeft size={20} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <CabecalhoTela rotulo="Caixa" titulo="Vendas" />
            </View>
          </View>
        </FaixaTopo>
        <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 3 }}>
            {([['nova', 'Vender'], ['historico', 'Histórico']] as const).map(([k, rot]) => (
              <TouchableOpacity key={k} onPress={() => setAba(k)} accessibilityRole="tab" accessibilityState={{ selected: aba === k }}
                style={{ flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: aba === k ? C.primary : 'transparent' }}>
                <Text style={{ fontFamily: fonte('500'), fontSize: 13.5, color: aba === k ? '#fff' : C.text3 }}>{rot}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {aba === 'nova' ? (
          <>
            {/* Folga só do tamanho do rodapé fixo (Finalizar + aviso), sem rolagem à toa. */}
            <ScrollView ref={rolagem} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120, gap: 16 }} keyboardShouldPersistTaps="handled">
              {erroCarga && (
                <TouchableOpacity onPress={carregar} style={{ backgroundColor: C.redSoft, borderRadius: 12, padding: 12 }}>
                  <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.redTexto }}>{erroCarga} — toque para tentar de novo.</Text>
                </TouchableOpacity>
              )}

              {/* ── Produtos: busca + lista num painel; estoque em rosa quando está acabando ── */}
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: C.border }}>
                  <Search size={15} color={C.text4} />
                  <TextInput value={busca} onChangeText={setBusca} placeholder="Buscar produto" placeholderTextColor={C.text4}
                    style={{ flex: 1, marginLeft: 8, fontFamily: fonte('500'), fontSize: 15, color: C.text }} />
                </View>
                {loading ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {[1, 2, 3, 4, 5, 6].map(i => <Sk key={i} w="48.5%" h={96} r={10} />)}
                  </View>
                ) : produtosFiltrados.length === 0 ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border }}>
                    <Package size={22} color={C.text4} />
                    <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.text3, marginTop: 6 }}>
                      {busca ? 'Nenhum produto encontrado' : 'Nenhum produto de venda cadastrado'}
                    </Text>
                  </View>
                ) : (
                  <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                    {produtosFiltrados.map((p, idx) => {
                      const noCart = cart.find(i => i.produtoId === p.id);
                      const semEstoque = p.estoque_atual <= 0;
                      const acabando = statusEstoque(p.estoque_atual, p.estoque_minimo ?? 0) !== 'ok';
                      return (
                        <TouchableOpacity key={p.id} onPress={e => {
                          setCart(prev => adicionarAoCarrinho(prev, p));
                          vitrine.enviar(e, p);
                        }}
                          accessibilityRole="button"
                          accessibilityLabel={p.nome + (semEstoque ? ', sem estoque' : (noCart ? ', ' + noCart.quantidade + ' no carrinho' : ', adicionar ao carrinho'))}
                          disabled={semEstoque || travada || (noCart?.quantidade ?? 0) >= p.estoque_atual} activeOpacity={0.7}
                          style={{
                            flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11,
                            borderTopWidth: idx === 0 ? 0 : 1, borderColor: C.bg, opacity: semEstoque ? 0.5 : 1,
                          }}>
                          <IconeProduto produto={p} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontFamily: fonte('600'), fontSize: 13.5, color: C.text }}>{p.nome}</Text>
                            <Text style={{ fontFamily: fonte(acabando ? '500' : '400'), fontSize: 12, color: acabando ? C.rose : C.text3 }}>
                              {semEstoque ? 'Sem estoque' : `${formatarQuantidadeBR(p.estoque_atual)} em estoque`}
                            </Text>
                          </View>
                          <SecretText style={{ fontFamily: fonte('600'), fontSize: 13.5, color: C.text }}>{formatarMoeda(p.preco_venda)}</SecretText>
                          <View style={{
                            width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
                            backgroundColor: noCart ? C.primary : C.surface, borderWidth: noCart ? 0 : 1, borderColor: C.border,
                          }}>
                            {noCart
                              ? <Text style={{ fontFamily: fonte('600'), fontSize: 13, color: '#fff' }}>{noCart.quantidade}</Text>
                              : <Plus size={14} color={C.text2} />}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* ── Carrinho ── */}
              <View onLayout={e => { topoCarrinho.current = e.nativeEvent.layout.y; }} style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontFamily: fonte('600'), fontSize: 14.5, color: C.text }}>
                    Carrinho<Text style={{ fontFamily: fonte('400'), fontSize: 12.5, color: C.text3 }}>  {rotuloItens}</Text>
                  </Text>
                  {cart.length > 0 && !travada && (
                    <TouchableOpacity onPress={() => setCart([])}>
                      <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.text4 }}>Limpar</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {cart.length === 0 ? (
                  <Text style={{ fontFamily: fonte('400'), fontSize: 13, color: C.text4, textAlign: 'center', paddingVertical: 12 }}>
                    Toque nos produtos para adicionar
                  </Text>
                ) : cart.map((item, idx) => (
                  <View key={item.produtoId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, borderTopWidth: idx === 0 ? 0 : 1, borderColor: C.border }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: fonte('600'), fontSize: 13, color: C.text }}>{item.nome}</Text>
                      <SecretText style={{ fontFamily: fonte('400'), fontSize: 11, color: C.text3 }}>{formatarMoeda(item.precoUnitario)} / {item.unidade}</SecretText>
                    </View>
                    <TouchableOpacity onPress={() => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade - 1))}
                      disabled={travada}
                      style={{ width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', opacity: travada ? 0.3 : 1 }}>
                      {item.quantidade > 1 ? <Minus size={12} color={C.text2} /> : <Trash2 size={12} color={C.text2} />}
                    </TouchableOpacity>
                    <Text style={{ width: 24, textAlign: 'center', fontFamily: fonte('700'), fontSize: 14, color: C.text }}>{item.quantidade}</Text>
                    <TouchableOpacity onPress={() => setCart(prev => alterarQuantidade(prev, item.produtoId, item.quantidade + 1))}
                      disabled={travada || item.quantidade >= item.estoqueAtual}
                      style={{ width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', opacity: travada || item.quantidade >= item.estoqueAtual ? 0.3 : 1 }}>
                      <Plus size={12} color={C.text2} />
                    </TouchableOpacity>
                    <SecretText style={{ width: 76, textAlign: 'right', fontFamily: fonte('700'), fontSize: 13, color: C.text }} numberOfLines={1} adjustsFontSizeToFit>
                      {formatarMoeda(item.precoUnitario * item.quantidade)}
                    </SecretText>
                    <TouchableOpacity onPress={() => setCart(prev => alterarQuantidade(prev, item.produtoId, 0))} disabled={travada}
                      style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center', opacity: travada ? 0.3 : 1 }}>
                      <X size={13} color={C.text4} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              {/* ── Cliente (opcional) ── */}
              <View>
                <Text style={{ fontFamily: fonte('500'), fontSize: 12.5, color: C.text3, marginBottom: 6 }}>Cliente (opcional)</Text>
                <View pointerEvents={travada ? 'none' : 'auto'} style={{ opacity: travada ? 0.6 : 1 }}>
                {clienteSel ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, height: 46 }}>
                    <User size={16} color={C.text3} />
                    <Text style={{ flex: 1, fontFamily: fonte('600'), fontSize: 14, color: C.text }}>{clienteSel.nome}</Text>
                    {!travada && (
                      <TouchableOpacity onPress={() => { setClienteId(''); setBuscaCliente(''); }}>
                        <X size={16} color={C.text4} />
                      </TouchableOpacity>
                    )}
                  </View>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, height: 46 }}>
                      <Search size={15} color={C.text4} />
                      <TextInput value={buscaCliente} onChangeText={setBuscaCliente} editable={!travada}
                        placeholder="Sem cliente — buscar por nome ou telefone" placeholderTextColor={C.text4}
                        style={{ flex: 1, marginLeft: 8, fontFamily: fonte('500'), fontSize: 14, color: C.text }} />
                    </View>
                    {clientesFiltrados.length > 0 && (
                      <View style={{ marginTop: 6, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                        {clientesFiltrados.map((c, idx) => (
                          <TouchableOpacity key={c.id} onPress={() => { setClienteId(c.id); setBuscaCliente(''); }}
                            style={{ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: idx === 0 ? 0 : 1, borderColor: C.border }}>
                            <Text style={{ fontFamily: fonte('600'), fontSize: 13, color: C.text }}>{c.nome}</Text>
                            {!!c.telefone && <Text style={{ fontFamily: fonte('400'), fontSize: 11, color: C.text4 }}>{c.telefone}</Text>}
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </>
                )}
                </View>
              </View>

              {/* ── Desconto (mesma permissão da comanda: comanda.desconto) ── */}
              {podeDesconto && (
              <View pointerEvents={travada ? 'none' : 'auto'} style={{ opacity: travada ? 0.6 : 1 }}>
                <Text style={{ fontFamily: fonte('500'), fontSize: 12.5, color: C.text3, marginBottom: 6 }}>Desconto</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 14, height: 46, borderWidth: 1, borderColor: erroDesconto ? C.redTexto : C.border }}>
                  <Text style={{ flex: 1, fontFamily: fonte('400'), fontSize: 14, color: C.text2 }}>Valor</Text>
                  {/* Seletor % / R$ — trocar o modo limpa o valor para não reinterpretar o número */}
                  <View style={{ flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: C.border, overflow: 'hidden', marginRight: 8 }}>
                    {([['percentual', '%'], ['valor', 'R$']] as const).map(([modo, rotulo]) => {
                      const ativo = descontoModo === modo;
                      return (
                        <TouchableOpacity key={modo}
                          onPress={() => { if (!ativo) { setDescontoModo(modo); setDescontoEntrada(''); } }}
                          accessibilityRole="button" accessibilityState={{ selected: ativo }}
                          style={{ paddingHorizontal: 10, paddingVertical: 6, backgroundColor: ativo ? C.primary : C.surface }}>
                          <Text style={{ fontFamily: fonte('700'), fontSize: 12, color: ativo ? '#fff' : C.text3 }}>{rotulo}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput value={descontoEntrada} onChangeText={setDescontoEntrada}
                    keyboardType="decimal-pad" placeholder={descontoModo === 'percentual' ? '0' : '0,00'} placeholderTextColor={C.text4}
                    style={{ width: 64, fontFamily: fonte('600'), fontSize: 14, color: C.text, textAlign: 'right' }} />
                  <Text style={{ fontFamily: fonte('700'), fontSize: 12, color: C.text3, marginLeft: 4 }}>{descontoModo === 'percentual' ? '%' : 'R$'}</Text>
                </View>
                {erroDesconto && (
                  <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.redTexto, marginTop: 6 }}>{erroDesconto}</Text>
                )}
              </View>
              )}

              {/* ── Resumo ── */}
              {descontoN > 0 && (
              <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                {descontoN > 0 && (
                  <>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.border }}>
                      <Text style={{ fontFamily: fonte('400'), fontSize: 14, color: C.text2 }}>Subtotal</Text>
                      <SecretText style={{ fontFamily: fonte('600'), fontSize: 14, color: C.text }}>{formatarMoeda(subtotal)}</SecretText>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 }}>
                      <Text style={{ fontFamily: fonte('400'), fontSize: 14, color: C.text2 }}>
                        Desconto{descontoModo === 'percentual' ? ` ${String(descontoEntradaN).replace('.', ',')}%` : ''}
                      </Text>
                      <SecretText style={{ fontFamily: fonte('600'), fontSize: 14, color: C.redTexto }}>− {formatarMoeda(descontoN)}</SecretText>
                    </View>
                  </>
                )}
              </View>
              )}

              {/* ── Pagamento (mesmo bloco da comanda; chip Cortesia só com comanda.desconto, igual à comanda) ── */}
              <PagamentosEditor
                splits={splits} setSplits={setSplits} config={config}
                resumo={{ recebido, falta, troco }}
                permitirCortesia={podeDesconto} desabilitado={travada}
              />

              {!!erro && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.redSoft, borderRadius: 12, padding: 12 }}>
                  <AlertCircle size={15} color={C.redTexto} />
                  <Text style={{ flex: 1, fontFamily: fonte('500'), fontSize: 13, color: C.redTexto }}>{erro}</Text>
                </View>
              )}

              {/* Carrinho travado: venda sem resposta (confere antes) ou gravada pela metade — igual ao web */}
              {travada && (
                <View style={{ backgroundColor: C.amberSoft, borderRadius: 12, padding: 12, gap: 8 }}>
                  <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.amberTexto }}>
                    {pendente
                      ? 'A venda anterior ficou sem resposta e pode ter sido registrada. Repita sem mudar nada, ou confira antes.'
                      : 'Esta venda já foi registrada. Confira em Financeiro.'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 16 }}>
                    {pendente && (
                      <TouchableOpacity onPress={() => conferirPendente(false)} disabled={conferindo} style={{ opacity: conferindo ? 0.5 : 1 }}>
                        <Text style={{ fontFamily: fonte('700'), fontSize: 12, color: C.primaryTexto, textDecorationLine: 'underline' }}>
                          {conferindo ? 'Conferindo...' : 'Recarregar'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={novaVenda} disabled={conferindo} style={{ opacity: conferindo ? 0.5 : 1 }}>
                      <Text style={{ fontFamily: fonte('700'), fontSize: 12, color: C.primaryTexto, textDecorationLine: 'underline' }}>Nova venda</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Footer — Finalizar venda */}
            <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 12, backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.border }}>
              {cart.length > 0 && !travada && resumo.motivo && (
                <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: erroDesconto ? C.redTexto : C.amberTexto, textAlign: 'center', marginBottom: 8 }}>
                  {resumo.motivo}
                </Text>
              )}
              {cart.length > 0 && !travada && resumo.podeFechar && resumo.cortesiaAutomatica && splits.length === 0 && (
                <Text style={{ fontFamily: fonte('400'), fontSize: 12, color: C.text4, textAlign: 'center', marginBottom: 8 }}>
                  Total R$ 0 — será registrado como Cortesia
                </Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View ref={vitrine.destino} collapsable={false} style={{ minWidth: 0, flexShrink: 1 }}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Ver carrinho, ' + rotuloItens}
                    onPress={() => rolagem.current?.scrollTo({ y: Math.max(0, topoCarrinho.current - 12), animated: !vitrine.reduzir })}
                    style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ fontFamily: fonte('500'), fontSize: 12, color: C.primaryTexto }}>Carrinho · {rotuloItens}</Text>
                    <SecretText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: fonte('600'), fontSize: 20, color: C.text, letterSpacing: -0.3 }}>{formatarMoeda(total)}</SecretText>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={finalizar} disabled={botaoDesabilitado} activeOpacity={0.8}
                  style={{ flex: 1, height: 48, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, opacity: botaoDesabilitado ? 0.45 : 1 }}>
                  {finalizando ? <ActivityIndicator color="#fff" /> : (
                    <>
                      <Check size={17} color="#fff" strokeWidth={2.5} />
                      <Text style={{ fontFamily: fonte('600'), fontSize: 15, color: '#fff' }}>Finalizar venda</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
            {vitrine.trajeto && <ArcoCarrinho key={vitrine.trajeto.id} trajeto={vitrine.trajeto} />}
          </>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 10 }}>
            {/* Seletor de dia */}
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, padding: 4 }}>
              <TouchableOpacity onPress={() => setDia(d => somarDiasData(d, -1))} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <ChevronLeft size={18} color={C.text2} />
              </TouchableOpacity>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontFamily: fonte('500'), fontSize: 13.5, color: C.text }}>{ehHoje ? `Hoje, ${rotuloDiaExtenso(chaveDia)}` : rotuloDiaExtenso(chaveDia)}</Text>
              </View>
              <TouchableOpacity onPress={() => setDia(d => somarDiasData(d, 1))} disabled={ehHoje}
                style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: ehHoje ? 0.3 : 1 }}>
                <ChevronRight size={18} color={C.text2} />
              </TouchableOpacity>
            </View>

            {!loadingVendas && !erroVendas && vendas.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.text3, textAlign: 'right' }}>
                  {vendas.length} {vendas.length === 1 ? 'venda' : 'vendas'} · <SecretText>{formatarMoeda(vendas.reduce((s, v) => s + Math.round(Number(v.valor_final) * 100), 0) / 100)}</SecretText>
                </Text>
                {/* Mesma exportação do web (shared/exportacao/vendas.ts), com as vendas do dia */}
                <BotaoExportar
                  disabled={loadingVendas || !!erroVendas}
                  definicao={definicaoVendas()}
                  getLinhas={() => linhasVendas(vendas, m => METODOS_PAGAMENTO.find(x => x.key === m)?.label ?? m)}
                  cor={C.text2}
                />
              </View>
            )}

            {loadingVendas ? (
              <SkLista linhas={5} style={{ marginHorizontal: 0 }} />
            ) : erroVendas ? (
              <TouchableOpacity onPress={carregarVendas} style={{ backgroundColor: C.redSoft, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontFamily: fonte('600'), fontSize: 12, color: C.redTexto }}>{erroVendas} — toque para tentar de novo.</Text>
              </TouchableOpacity>
            ) : vendas.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                <History size={24} color={C.text4} />
                <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.text3, marginTop: 8 }}>Nenhuma venda neste dia.</Text>
                <TouchableOpacity onPress={() => setAba('nova')} style={{ marginTop: 14, backgroundColor: C.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }}>
                  <Text style={{ fontFamily: fonte('700'), fontSize: 13, color: '#fff' }}>Nova venda</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
                {vendas.map((v, idx) => (
                  <View key={v.id} style={{ paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', gap: 12, borderTopWidth: idx === 0 ? 0 : 1, borderColor: C.bg }}>
                    <Text style={{ fontFamily: fonte('500'), fontSize: 13, color: C.text2, width: 42 }}>{horaBRT(v.created_at)}</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: fonte('600'), fontSize: 13.5, color: C.text }}>
                        {v.cliente ? v.cliente.nome : 'Venda avulsa'}
                      </Text>
                      <Text style={{ fontFamily: fonte('400'), fontSize: 12, color: C.text3, marginTop: 1 }} numberOfLines={2}>
                        {v.itens.map(i => `${i.produto?.nome ?? '?'} × ${i.quantidade}`).join(' · ')}
                      </Text>
                      <Text style={{ fontFamily: fonte('400'), fontSize: 11.5, color: C.text3, marginTop: 2 }}>
                        <SecretText>{v.pagamentos_venda.map(p => `${rotuloPagamento(config, p)} ${formatarMoeda(p.valor)}`).join(' · ')}</SecretText>
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <SecretText style={{ fontFamily: fonte('600'), fontSize: 14, color: C.text }}>{formatarMoeda(v.valor_final)}</SecretText>
                      {Number(v.desconto) > 0 && (
                        <SecretText style={{ fontFamily: fonte('400'), fontSize: 11.5, color: C.text4, textDecorationLine: 'line-through' }}>{formatarMoeda(v.valor_total)}</SecretText>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

export default comTemaDoUsuario(VendasScreen);
