/**
 * Estoque do app — mesma tela do web (`web/app/(app)/estoque/page.tsx`): abas
 * Hoje | Produtos | Dinheiro | Movimentações (Hoje e Dinheiro em `components/estoque`), filtros (os antigos cartões viraram filtros + valor em estoque), histórico por produto, movimentação manual pela função
 * de shared (erro real e saldo novo), movimentações do mês em Brasília com filtros, cartões e
 * exportação, e o ajuste de unidades de medida (`UnidadesEstoqueModal`, só com a migration 088).
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Clock, Package, Pencil, Ruler, Search, X } from 'lucide-react-native';

import { Toque } from '@/components/Toque';
import { useEstoque, useMovimentosMes, type Produto } from '@/hooks/useEstoque';
import SuccessCheck from '@/components/SuccessCheck';
import { BotaoExportar } from '@/components/BotaoExportar';
import { AbasFaixa, CabecalhoTela, BotaoCriar, BotaoTopo, Espacador, FaixaTopo } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { Gaveta } from '@/components/Gaveta';
import { IconeProduto } from '@/components/IconeProduto';
import { Entrada } from '@/components/Formulario';
import { AcaoDaLinha, AcoesDaLinha, Atalho, Botao, BotaoIcone, Campo, F, Filtros, Linha, ListaEmFolha, Numeros, Opcoes, Painel, Vazio } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { UnidadesEstoqueModal } from '@/components/UnidadesEstoqueModal';
import { BarraBusca } from '@/components/BarraBusca';
import { HojeEstoque } from '@/components/estoque/HojeEstoque';
import { DinheiroEstoque } from '@/components/estoque/DinheiroEstoque';
import { CompraEstoqueModal } from '@/components/estoque/CompraEstoqueModal';
import { MedidorEstoque } from '@/components/estoque/MedidorEstoque';
import { EscolherProduto } from '@/components/estoque/EscolherProduto';
import { GRUPOS_MOTIVO, MOTIVOS_SAIDA, erroMotivoSaida, type MotivoSaida } from '@shared/estoque-motivos';
import { useAuthStore } from '@/stores/authStore';
import { usePermissoes } from '@/lib/permissions';
import { definicaoEstoqueProdutos, definicaoEstoqueMovimentacoes } from '@shared/exportacao/estoque';
import {
  rotuloCategoriaProduto, rotuloStatusEstoque, statusEstoque,
  resumoMovimentos, parseQuantidadeBR, formatarQuantidadeBR, unidadePedeQtdPorUnidade,
} from '@shared/estoque';
import type { MovimentoEstoque } from '@shared/estoque-consultas';
import { formatarMoeda } from '@shared/moeda';
import { filtrarPorBusca } from '@shared/busca';
import { chaveMesBRT, somarMeses, rotuloMesAno, rotuloDataHoraBRT } from '@shared/periodos';
import { useTema, comTemaDoUsuario } from '@/lib/tema';
import { Sk, SkLista } from '@/components/Esqueleto';

// ── Constantes ───────────────────────────────────────────────


type Aba = 'hoje' | 'produtos' | 'dinheiro' | 'movimentacoes';
/** Janela de movimentação aberta: `produto` null = escolher na janela (veio da aba Hoje). */
type MovAberta = { produto: Produto | null; tipo: 'entrada' | 'saida'; grupo?: 'uso' | 'perda' };

/** Itens por "página" das listas (sem virtualização dentro do ScrollView). */
const PAGINA = 100;
/** Um filtro só: os 4 cartões de resumo viraram estes filtros (redesign Fichário, 2026-12). */
type FiltroProduto = 'todos' | 'alertas' | 'material' | 'venda';
type FiltroTipoMov = 'todos' | 'entrada' | 'saida';

// ── Banner de erro ───────────────────────────────────────────

function BannerErro({ mensagem, onTentar }: { mensagem: string; onTentar: () => void }) {
  const { C } = useTema();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, paddingLeft: 14, paddingRight: 10, paddingVertical: 8, backgroundColor: C.redSoft, borderRadius: 13 }}>
      <AlertTriangle size={18} color={C.redTexto} strokeWidth={2} />
      <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.redTexto }}>{mensagem}</Text>
      <Botao texto="Tentar de novo" onPress={onTentar} />
    </View>
  );
}

// ── Modal de movimentação ────────────────────────────────────

interface ModalMovProps {
  /** null = escolher na janela. */
  produto: Produto | null;
  produtos: Produto[];
  /** Tipo escolhido na linha (Saída/Entrada). */
  tipoInicial?: 'entrada' | 'saida';
  /** "Usei" ou "Perdi ou venceu": já é saída e mostra só os motivos do grupo. */
  grupo?: 'uso' | 'perda';
  podeVender: boolean;
  onVender: () => void;
  /** Troca a entrada simples pela compra com valor (só com a migration 112). */
  onComprar?: (produto: Produto | null) => void;
  onClose: () => void;
  onConfirmar: (produto: Produto, tipo: 'entrada' | 'saida', quantidade: number, motivo: MotivoSaida | null, texto: string) => Promise<{ novoSaldo: number }>;
}

function ModalMovimentacao({ produto: produtoInicial, produtos, tipoInicial = 'entrada', grupo, podeVender, onVender, onComprar, onClose, onConfirmar }: ModalMovProps) {
  const { C } = useTema();
  const [produtoId, setProdutoId] = useState(produtoInicial?.id ?? '');
  const produto = produtoInicial ?? produtos.find(p => p.id === produtoId) ?? null;
  const [motivoTipo, setMotivoTipo] = useState<MotivoSaida | null>(null);
  const [todosMotivos, setTodosMotivos] = useState(!grupo);
  const [tipo, setTipo] = useState<'entrada' | 'saida'>(tipoInicial);
  const [quantidade, setQuantidade] = useState('');
  const [motivo, setMotivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [sucesso, setSucesso] = useState<{ tipo: 'entrada' | 'saida'; qtd: number; novoSaldo: number } | null>(null);
  const gravandoRef = useRef(false);

  const qtdNum = parseQuantidadeBR(quantidade);
  const saldo = produto?.estoque_atual ?? 0;
  const novoEstoque = tipo === 'entrada' ? saldo + qtdNum : saldo - qtdNum;
  const eVenda = tipo === 'saida' && motivoTipo === 'venda';
  const bloqueado = loading || !produto || qtdNum <= 0 || eVenda || (tipo === 'saida' && !motivoTipo);

  function fechar() {
    if (gravandoRef.current) return;
    onClose();
  }

  async function handleConfirmar() {
    if (gravandoRef.current) return;
    if (!produto || qtdNum <= 0) return; // o botão já fica desabilitado
    const erroMotivo = tipo === 'saida' ? erroMotivoSaida(motivoTipo, motivo) : null;
    if (erroMotivo) { Alert.alert('Falta o motivo', erroMotivo); return; }
    if (tipo === 'saida' && qtdNum > produto.estoque_atual) {
      Alert.alert('Não foi possível movimentar',
        `Estoque insuficiente. Disponível: ${formatarQuantidadeBR(produto.estoque_atual)} ${produto.unidade}`);
      return;
    }
    gravandoRef.current = true;
    setLoading(true);
    try {
      const r = await onConfirmar(produto, tipo, qtdNum, tipo === 'saida' ? motivoTipo : null, motivo);
      setSucesso({ tipo, qtd: qtdNum, novoSaldo: r.novoSaldo });
      setTimeout(onClose, 1300);
    } catch (e) {
      // O modal continua aberto: a pessoa corrige e tenta de novo.
      gravandoRef.current = false;
      Alert.alert('Não foi possível movimentar', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  if (sucesso && produto) {
    const isEntrada = sucesso.tipo === 'entrada';
    return (
      <Gaveta aoFechar={onClose}>
        <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 6, paddingVertical: 18 }}>
          <SuccessCheck size={72} />
          <Text style={{ fontFamily: F.forte, fontSize: 19, letterSpacing: -0.3, color: C.text, marginTop: 10 }}>
            {isEntrada ? 'Entrada registrada' : 'Saída registrada'}
          </Text>
          <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text2 }}>{produto.nome}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.text3, textAlign: 'center' }}>
            {isEntrada ? '+' : '−'}{formatarQuantidadeBR(sucesso.qtd)} {produto.unidade}. Novo estoque: {formatarQuantidadeBR(sucesso.novoSaldo)} {produto.unidade}
          </Text>
        </View>
      </Gaveta>
    );
  }

  const minimo = Number(produto?.estoque_minimo) || 0;
  const atual = Number(produto?.estoque_atual) || 0;
  const abaixo = !!produto && produto.estoque_minimo > 0 && novoEstoque <= produto.estoque_minimo;
  const corDepois = novoEstoque < 0 ? C.redTexto : abaixo ? C.amberTexto : tipo === 'entrada' ? C.greenTexto : C.text;
  const fundoDepois = novoEstoque < 0 ? C.redSoft : abaixo ? C.amberSoft : tipo === 'entrada' ? C.greenSoft : C.bg;

  return (
    <Gaveta aoFechar={fechar} apoio={produto?.nome} corpo={{ gap: 18 }}
      titulo={grupo === 'uso' ? 'O que você usou?' : grupo === 'perda' ? 'O que perdeu ou venceu?' : 'Movimentar estoque'}
      pe={eVenda ? undefined : (
        <Botao cheio texto={loading ? 'Registrando…' : tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'} onPress={handleConfirmar} disabled={bloqueado} />
      )}>
      {!produtoInicial && (
        <Campo titulo="Produto *">
          <EscolherProduto produtos={produtos} valor={produtoId} onEscolher={setProdutoId} desligado={loading} />
        </Campo>
      )}

      {/* Tipo ("Usei" e "Perdi" já são saída) */}
      {!grupo && (
        <Campo titulo="Tipo">
          <Opcoes rotulo="Tipo" disabled={loading} opcoes={[{ valor: 'entrada', rotulo: 'Entrada' }, { valor: 'saida', rotulo: 'Saída' }]} marcada={t => tipo === t} aoEscolher={t => setTipo(t as typeof tipo)} />
          {tipo === 'entrada' && onComprar && !loading && (
            <Atalho texto="Foi uma compra? Registre com o valor pago" onPress={() => onComprar(produto)} />
          )}
        </Campo>
      )}

      {/* Motivo da saída: obrigatório */}
      {tipo === 'saida' && (
        <View style={{ gap: 14 }}>
          {GRUPOS_MOTIVO.filter(g => (eVenda ? g.key === 'venda' : todosMotivos || g.key === grupo)).map(g => (
            <Campo key={g.key} titulo={todosMotivos ? g.rotulo : 'Motivo *'}>
              <Opcoes rotulo={g.rotulo} disabled={loading} opcoes={MOTIVOS_SAIDA.filter(m => m.grupo === g.key).map(m => ({ valor: m.key, rotulo: m.rotulo }))}
                marcada={m => motivoTipo === m} aoEscolher={m => setMotivoTipo(m as MotivoSaida)} />
            </Campo>
          ))}
          {(!todosMotivos || eVenda) && (
            <Atalho texto="Foi outro motivo" onPress={() => { setTodosMotivos(true); if (eVenda) setMotivoTipo(null); }} />
          )}
        </View>
      )}

      {eVenda ? (
        <View style={{ borderRadius: 14, padding: 16, backgroundColor: C.primarySoft, gap: 12 }}>
          <Text style={{ fontFamily: F.normal, fontSize: 14.5, lineHeight: 21, color: C.text }}>
            Venda se registra em Vendas ou na comanda da cliente: assim o dinheiro entra no faturamento e o estoque baixa sozinho.
          </Text>
          {podeVender && <Botao cheio texto="Ir para Vendas" onPress={onVender} />}
        </View>
      ) : (
        <>
          {/* Item à vista: categoria, saldo, mínimo e barra até o mínimo (igual ao web) */}
          {produto && (
            <Painel style={{ backgroundColor: C.bg, padding: 14, flexDirection: 'row', gap: 12 }}>
              <IconeProduto produto={produto} largura={46} altura={46} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                  {rotuloCategoriaProduto(produto.categoria)}{produto.tipo === 'venda' ? ', vendido no PDV' : ''}
                </Text>
                <MedidorEstoque atual={atual} minimo={minimo} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                    Tem <Text style={{ fontFamily: F.forte, color: C.text }}>{formatarQuantidadeBR(atual)} {produto.unidade}</Text>
                    {unidadePedeQtdPorUnidade(produto.unidade) && produto.qtd_por_unidade > 1 ? ` (${Math.round(atual * produto.qtd_por_unidade)} un)` : ''}
                  </Text>
                  <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>
                    mínimo {minimo > 0 ? `${formatarQuantidadeBR(minimo)} ${produto.unidade}` : '—'}
                  </Text>
                </View>
              </View>
            </Painel>
          )}

          <View style={{ gap: 10 }}>
            <Entrada titulo="Quantidade" obrigatorio value={quantidade} onChangeText={setQuantidade} keyboardType="decimal-pad" placeholder={`Ex.: 5 ${produto?.unidade ?? ''}`.trim()} editable={!loading} />
            {/* Atalhos: somam à quantidade digitada */}
            <Opcoes rotulo="Somar à quantidade" disabled={loading} opcoes={['+1', '+5', '+10']} marcada={() => false}
              aoEscolher={n => setQuantidade(formatarQuantidadeBR(Math.max(0, qtdNum) + Number(n)))} />
          </View>

          {/* Como fica o estoque depois */}
          {produto && qtdNum > 0 && (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 13, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: fundoDepois }}>
              <Text style={{ fontFamily: F.medio, fontSize: 14, color: C.text2 }}>Fica com</Text>
              <Text style={{ fontFamily: F.forte, fontSize: 16, color: corDepois }}>
                {formatarQuantidadeBR(produto.estoque_atual)} → {formatarQuantidadeBR(novoEstoque)} {produto.unidade}
              </Text>
            </View>
          )}

          <Entrada titulo={tipo === 'saida' ? (motivoTipo === 'outro' ? 'Qual foi o motivo? *' : 'Detalhe (opcional)') : 'Motivo (opcional)'}
            value={motivo} onChangeText={setMotivo} placeholder={tipo === 'saida' ? 'Ex.: sala 2, frasco vazou' : 'Ex.: veio de outra unidade'} maxLength={200} editable={!loading} />
        </>
      )}
    </Gaveta>
  );
}

// ── Escolher produto (filtro das movimentações) ──────────────

function ModalEscolherProduto({ produtos, valor, onEscolher, onClose }: {
  produtos: Produto[]; valor: string; onEscolher: (id: string) => void; onClose: () => void;
}) {
  return (
    <ListaEmFolha titulo="Filtrar por produto" busca="Buscar produto" aoEscolher={onEscolher} aoFechar={onClose}
      itens={[{ chave: '', rotulo: 'Todos os produtos', marcado: !valor }, ...produtos.map(p => ({ chave: p.id, rotulo: p.nome, valor: p.unidade, marcado: p.id === valor }))]} />
  );
}

// ── Linha de produto (redesign Fichário, 2026-12) ────────────
// Nome, categoria e mínimo; quantidade à direita (rosa quando abaixo do mínimo).
// Tocar abre Entrada, Saída, Histórico e Editar logo abaixo.

function LinhaProduto({ produto, primeira, aberto, onAbrir, onMovimentar, onHistorico, onEdit }: {
  produto: Produto; primeira: boolean; aberto: boolean; onAbrir: () => void;
  onMovimentar: (tipo: 'entrada' | 'saida') => void; onHistorico: () => void; onEdit: () => void;
}) {
  const { C } = useTema();
  const baixo = produto.status !== 'ok';
  const mostraDentro = unidadePedeQtdPorUnidade(produto.unidade) && produto.qtd_por_unidade > 1;
  return (
    <View style={{ borderTopWidth: primeira ? 0 : 1, borderTopColor: C.linha, backgroundColor: aberto ? C.surface2 : undefined }}>
      <Toque onPress={onAbrir} accessibilityRole="button" accessibilityState={{ expanded: aberto }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 }}>
        <IconeProduto produto={produto} largura={42} altura={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{produto.nome}</Text>
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, lineHeight: 18, color: C.text3, marginTop: 1 }}>
            {rotuloCategoriaProduto(produto.categoria)}{produto.tipo === 'venda' ? ', PDV' : ''}, mínimo {produto.estoque_minimo > 0 ? formatarQuantidadeBR(produto.estoque_minimo) : '—'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: F.forte, fontSize: 15, color: baixo ? C.rose : C.text }}>
            {formatarQuantidadeBR(produto.estoque_atual)}
            <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}> {produto.unidade}</Text>
          </Text>
          {mostraDentro && (
            <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>
              {Math.round(produto.estoque_atual * produto.qtd_por_unidade)} un
            </Text>
          )}
        </View>
        <View style={{ transform: [{ rotate: aberto ? '180deg' : '0deg' }] }}><ChevronDown size={17} color={C.text3} strokeWidth={2} /></View>
      </Toque>
      {aberto && (
        <AcoesDaLinha>
          <AcaoDaLinha icone={ArrowUp} texto="Entrada" cor={C.greenTexto} onPress={() => onMovimentar('entrada')} rotulo={`Registrar entrada de ${produto.nome}`} />
          <AcaoDaLinha icone={ArrowDown} texto="Saída" cor={C.rose} onPress={() => onMovimentar('saida')} rotulo={`Registrar saída de ${produto.nome}`} />
          <AcaoDaLinha icone={Clock} texto="Histórico" onPress={onHistorico} rotulo={`Histórico de ${produto.nome}`} />
          <AcaoDaLinha icone={Pencil} texto="Editar" onPress={onEdit} rotulo={`Editar ${produto.nome}`} />
        </AcoesDaLinha>
      )}
    </View>
  );
}

// ── Mostrar mais (paginação local) ───────────────────────────

function BotaoMostrarMais({ restantes, onPress }: { restantes: number; onPress: () => void }) {
  const { C } = useTema();
  return (
    <Toque onPress={onPress} accessibilityRole="button" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: C.linha }}>
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.accent }}>
        Mostrar mais ({restantes} restantes)
      </Text>
    </Toque>
  );
}

// ── Linha de movimentação ────────────────────────────────────

function MovimentoRow({ m, primeira }: { m: MovimentoEstoque; primeira: boolean }) {
  const { C } = useTema();
  const isEntrada = m.tipo === 'entrada';
  const isAjuste = m.tipo === 'ajuste';
  const cor = isEntrada ? C.greenTexto : isAjuste ? C.primaryTexto : C.rose;
  return (
    <Linha primeira={primeira} antes={<IconeProduto produto={{ nome: m.produto?.nome ?? '' }} largura={38} altura={38} />} titulo={m.produto?.nome ?? '—'}
      apoio={`${m.agendamento_id ? 'Via comanda' : (m.motivo || 'Registro manual')}, ${rotuloDataHoraBRT(m.created_at)}`}
      depois={
        <Text style={{ fontFamily: F.forte, fontSize: 15, color: cor }}>
          {isEntrada ? '+' : isAjuste ? '=' : '−'}{formatarQuantidadeBR(m.quantidade)}
          <Text style={{ fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}> {m.produto?.unidade ?? ''}</Text>
        </Text>
      } />
  );
}

// ── Tela principal ───────────────────────────────────────────

function EstoqueScreen() {
  const { C } = useTema();
  const { pode } = usePermissoes();

  const [aba, setAba] = useState<Aba>('hoje');
  const empresaId = useAuthStore(s => s.empresaAtiva?.id);
  const podeDinheiro = pode('financeiro.ver');
  const podeVender = pode('vendas.acessar');

  // Produtos
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroProduto>('todos');
  // Linha aberta com Entrada, Saída, Histórico e Editar.
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [movAberta, setMovAberta] = useState<MovAberta | null>(null);
  // Compra aberta: os produtos que já entram na lista.
  const [compraAberta, setCompraAberta] = useState<Produto[] | null>(null);
  const [modalUnidades, setModalUnidades] = useState(false);

  // Movimentações
  const [mes, setMes] = useState(() => chaveMesBRT(new Date()));
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipoMov>('todos');
  const [filtroProdId, setFiltroProdId] = useState('');
  const [escolhendoProduto, setEscolhendoProduto] = useState(false);

  const {
    produtos, resumo, isLoading, isError, erro, refetch,
    unidadesVisiveis, unidadesDisponivel, comprasDisponiveis, movimentar, comprar, salvarUnidades,
  } = useEstoque();

  // A aba Hoje mostra sempre o mês atual; Movimentações, o mês escolhido.
  const movQuery = useMovimentosMes(aba === 'hoje' ? chaveMesBRT(new Date()) : mes, aba === 'movimentacoes' || aba === 'hoje');
  // keepPreviousData: enquanto o mês novo carrega, nunca mostrar os números do mês anterior.
  const carregandoMov = movQuery.isLoading || movQuery.isPlaceholderData || (movQuery.isFetching && !movQuery.data);
  const erroMov = movQuery.isError
    ? (movQuery.error instanceof Error ? movQuery.error.message : 'Não foi possível carregar as movimentações.')
    : null;
  const movimentos: MovimentoEstoque[] = useMemo(
    () => (movQuery.isPlaceholderData ? [] : movQuery.data ?? []),
    [movQuery.data, movQuery.isPlaceholderData],
  );

  const mesAtual = chaveMesBRT(new Date());
  const podeAvancar = mes < mesAtual;


  const [refreshing, setRefreshing] = useState(false);
  const qc = useQueryClient();
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refetch(),
      aba === 'movimentacoes' || aba === 'hoje' ? movQuery.refetch() : Promise.resolve(),
      aba === 'dinheiro' ? qc.invalidateQueries({ queryKey: ['estoque-dinheiro'] }) : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [refetch, aba, movQuery, qc]);

  // ── Produtos filtrados ────────────────────────────────────
  const alertas = useMemo(() => produtos.filter(p => p.status !== 'ok'), [produtos]);

  const listaFiltrada = useMemo(() => {
    let r = filtrarPorBusca(produtos, busca, p => [p.nome, p.categoria, rotuloCategoriaProduto(p.categoria)]);
    if (filtro === 'alertas') r = r.filter(p => p.status !== 'ok');
    if (filtro === 'material' || filtro === 'venda') r = r.filter(p => p.tipo === filtro);
    return r;
  }, [produtos, busca, filtro]);

  // ── Movimentos filtrados ──────────────────────────────────
  const movFiltrados = useMemo(() => {
    let r = movimentos;
    if (filtroTipo !== 'todos') r = r.filter(m => m.tipo === filtroTipo);
    if (filtroProdId) r = r.filter(m => m.produto_id === filtroProdId);
    return r;
  }, [movimentos, filtroTipo, filtroProdId]);

  const produtoFiltradoNome = useMemo(
    () => produtos.find(p => p.id === filtroProdId)?.nome ?? '',
    [produtos, filtroProdId],
  );

  // Cartões do mês recortados só pelo produto (independem do filtro de tipo), como no web.
  const movDoProduto = useMemo(
    () => (filtroProdId ? movimentos.filter(m => m.produto_id === filtroProdId) : movimentos),
    [movimentos, filtroProdId],
  );
  const resumoMov = useMemo(() => resumoMovimentos(movDoProduto), [movDoProduto]);

  // Paginação local (lista dentro de ScrollView, sem virtualização): volta a PAGINA ao trocar mês/filtro.
  const [limiteMov, setLimiteMov] = useState(PAGINA);
  const [limiteProd, setLimiteProd] = useState(PAGINA);
  useEffect(() => { setLimiteMov(PAGINA); }, [mes, filtroTipo, filtroProdId]);
  useEffect(() => { setLimiteProd(PAGINA); }, [busca, filtro]);


  function abrirHistoricoProduto(p: Produto) {
    setFiltroProdId(p.id);
    setFiltroTipo('todos');
    setAba('movimentacoes');
  }

  function navMes(dir: 1 | -1) {
    const novo = somarMeses(mes, dir);
    if (novo > mesAtual) return;
    setMes(novo);
  }

  const semValor = isLoading || isError;
  // Os cartões de resumo viraram estes filtros (e a linha do valor em estoque) no redesign Fichário.
  const FILTROS: { key: FiltroProduto; label: string; n: number }[] = [
    { key: 'todos', label: 'Todos', n: produtos.length },
    { key: 'alertas', label: 'Precisam de reposição', n: resumo.alertas },
    { key: 'material', label: 'Materiais / Insumos', n: resumo.materiais },
    { key: 'venda', label: 'Para venda (PDV)', n: resumo.venda },
  ];

  const definicaoExport = aba !== 'movimentacoes'
    ? null
    : (carregandoMov || erroMov ? null : definicaoEstoqueMovimentacoes(mes));

  const TIPOS_MOV: { key: FiltroTipoMov; label: string; n?: number }[] = [
    { key: 'todos', label: 'Todas' },
    { key: 'entrada', label: 'Entradas', n: carregandoMov ? undefined : resumoMov.entradas },
    { key: 'saida', label: 'Saídas', n: carregandoMov ? undefined : resumoMov.saidas },
  ];

  const vazioProdutos = busca || filtro !== 'todos'
    ? <Vazio icone={Search} titulo="Nenhum produto encontrado com esses filtros." acao={<Botao texto="Limpar filtros" onPress={() => { setBusca(''); setFiltro('todos'); }} />} />
    : <Vazio icone={Package} titulo="Nenhum produto cadastrado ainda." acao={<Botao cheio texto="Cadastrar primeiro produto" onPress={() => router.push('/(empresa)/novo-produto')} />} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} />}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Gestão" titulo="Estoque" voltar={() => router.back()}
            apoio={semValor ? undefined : (
              <Text style={{ fontFamily: F.normal, fontSize: 14, color: '#CFC1E6', marginTop: 2 }}>
                {produtos.length} {produtos.length === 1 ? 'produto' : 'produtos'}, <SecretText>{formatarMoeda(resumo.valorTotal)}</SecretText> em estoque
              </Text>
            )}
            acoesTopo={aba === 'produtos' ? (
              <>
                {pode('estoque.acessar') && unidadesDisponivel && <BotaoTopo icone={Ruler} rotulo="Unidades de medida" onPress={() => setModalUnidades(true)} />}
                <BotaoExportar
                  redondo
                  definicao={isLoading || isError ? null : definicaoEstoqueProdutos()}
                  getLinhas={() => listaFiltrada.map((p) => ({ nome: p.nome, categoria: rotuloCategoriaProduto(p.categoria), unidade: p.unidade, estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo, precoCusto: p.preco_custo, status: rotuloStatusEstoque(statusEstoque(p.estoque_atual, p.estoque_minimo)) }))}
                  cor={C.text2}
                />
              </>
            ) : aba === 'movimentacoes' ? (
              <BotaoExportar
                redondo
                definicao={definicaoExport}
                getLinhas={() => movFiltrados.map((m) => ({ criadoEm: m.created_at, produto: m.produto?.nome ?? '—', tipo: m.tipo, quantidade: m.quantidade, unidade: m.produto?.unidade ?? '', motivo: m.motivo }))}
                cor={C.text2}
              />
            ) : undefined}>
            {aba === 'produtos' ? (
              <>
                <BarraBusca valor={busca} onChange={setBusca} placeholder="Produto ou categoria" style={{ flex: 1 }} />
                <BotaoCriar rotulo="Produto" onPress={() => router.push('/(empresa)/novo-produto')} />
              </>
            ) : aba === 'movimentacoes' ? (
              <>
                <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => navMes(-1)} onSeguinte={podeAvancar ? () => navMes(1) : null} />
                <Espacador />
              </>
            ) : undefined}
          </CabecalhoTela>
          <AbasFaixa
            tabs={[
              { key: 'hoje', label: 'Hoje', n: semValor ? undefined : alertas.length },
              { key: 'produtos', label: 'Produtos' },
              { key: 'movimentacoes', label: 'Movimentações' },
              ...(podeDinheiro ? [{ key: 'dinheiro', label: 'Dinheiro' }] : []),
            ]}
            active={aba}
            onChange={(k) => setAba(k as Aba)}
          />
        </FaixaTopo>

        {/* ══ HOJE ══ */}
        {aba === 'hoje' && (
          isError ? (
            <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
          ) : (
            <HojeEstoque
              carregando={isLoading} alertas={alertas} semProdutos={produtos.length === 0}
              compras={comprasDisponiveis} podeVender={podeVender}
              onComprar={lista => setCompraAberta(lista as Produto[])}
              onEntrada={() => setMovAberta({ produto: null, tipo: 'entrada' })}
              onSaida={grupo => setMovAberta({ produto: null, tipo: 'saida', grupo })}
              onVender={() => router.push('/(empresa)/vendas')}
              onVerMovimentos={() => { setMes(mesAtual); setFiltroProdId(''); setFiltroTipo('todos'); setAba('movimentacoes'); }}
              ultimas={erroMov ? (
                <View style={{ paddingBottom: 14 }}><BannerErro mensagem={erroMov} onTentar={() => { movQuery.refetch(); }} /></View>
              ) : carregandoMov ? (
                <View style={{ padding: 16, gap: 10 }}><Sk h={16} /><Sk h={16} w="70%" /><Sk h={16} w="85%" /></View>
              ) : movimentos.length === 0 ? (
                <Vazio icone={Clock} titulo="Nenhuma movimentação neste mês." />
              ) : movimentos.slice(0, 5).map((m, i) => <MovimentoRow key={m.id} m={m} primeira={i === 0} />)}
            />
          )
        )}

        {/* ══ DINHEIRO ══ */}
        {aba === 'dinheiro' && podeDinheiro && (
          <DinheiroEstoque valorParado={semValor ? null : resumo.valorTotal} onFinanceiro={() => router.push('/(empresa)/financeiro')} />
        )}

        {/* ══ PRODUTOS ══ */}
        {aba === 'produtos' && (
          isError ? (
            <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
          ) : (
            <View style={{ gap: 14 }}>
              {!isLoading && produtos.length > 0 && (
                <Filtros itens={FILTROS.filter(f => f.key !== 'alertas' || f.n > 0 || filtro === 'alertas')} ativo={filtro} onChange={k => setFiltro(k as FiltroProduto)} />
              )}
              {isLoading ? <SkLista linhas={7} /> : (
                <Painel style={{ marginHorizontal: 16 }}>
                  {listaFiltrada.length === 0 ? vazioProdutos : listaFiltrada.slice(0, limiteProd).map((produto, i) => (
                    <LinhaProduto
                      key={produto.id}
                      produto={produto}
                      primeira={i === 0}
                      aberto={abertoId === produto.id}
                      onAbrir={() => setAbertoId(abertoId === produto.id ? null : produto.id)}
                      onMovimentar={(tipo) => setMovAberta({ produto, tipo })}
                      onHistorico={() => abrirHistoricoProduto(produto)}
                      onEdit={() => router.push(`/(empresa)/editar-produto/${produto.id}` as any)}
                    />
                  ))}
                  {listaFiltrada.length > limiteProd && (
                    <BotaoMostrarMais restantes={listaFiltrada.length - limiteProd} onPress={() => setLimiteProd(l => l + PAGINA)} />
                  )}
                </Painel>
              )}
            </View>
          )
        )}

        {/* ══ MOVIMENTAÇÕES ══ */}
        {aba === 'movimentacoes' && (
          <View style={{ gap: 14 }}>
            {/* Erro dos produtos: o filtro de produto e os nomes dependem deles */}
            {isError && (
              <BannerErro mensagem={erro ?? 'Não foi possível carregar o estoque.'} onTentar={() => { refetch(); }} />
            )}
            {erroMov ? (
              <BannerErro mensagem={erroMov} onTentar={() => { movQuery.refetch(); }} />
            ) : (
              <>
                {/* Números do mês, recortados só pelo produto (como no web) */}
                <Numeros style={{ marginHorizontal: 16 }} itens={[
                  { rotulo: 'Entradas', valor: carregandoMov ? '—' : String(resumoMov.entradas), tom: 'verde', apoio: carregandoMov ? undefined : `${formatarQuantidadeBR(resumoMov.qtdEntradas)} unidades` },
                  { rotulo: 'Saídas', valor: carregandoMov ? '—' : String(resumoMov.saidas), tom: 'rosa', apoio: carregandoMov ? undefined : `${formatarQuantidadeBR(resumoMov.qtdSaidas)} unidades` },
                ]} />
                <Filtros itens={TIPOS_MOV} ativo={filtroTipo} onChange={k => setFiltroTipo(k as FiltroTipoMov)} />
                <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: filtroProdId ? C.accent : C.border }}>
                  <Toque onPress={() => setEscolhendoProduto(true)} accessibilityRole="button" accessibilityLabel={produtoFiltradoNome ? `Produto: ${produtoFiltradoNome}. Trocar` : 'Filtrar por produto'}
                    style={{ flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 13 }}>
                    <Package size={17} color={C.text3} strokeWidth={2} />
                    <Text style={{ flex: 1, fontFamily: filtroProdId ? F.semi : F.normal, fontSize: 15, color: filtroProdId ? C.text : C.text3 }}>
                      {produtoFiltradoNome || 'Todos os produtos'}
                    </Text>
                    {!filtroProdId && <ChevronDown size={17} color={C.text3} style={{ marginRight: 13 }} />}
                  </Toque>
                  {!!filtroProdId && <BotaoIcone icone={X} rotulo="Limpar filtro de produto" onPress={() => setFiltroProdId('')} />}
                </View>

                {carregandoMov ? <SkLista linhas={6} /> : (
                  <Painel style={{ marginHorizontal: 16 }}>
                    {movFiltrados.length === 0 ? (
                      <Vazio icone={Clock}
                        titulo={movimentos.length === 0 ? 'Nenhuma movimentação registrada neste mês.' : 'Nenhuma movimentação encontrada com esses filtros.'}
                        acao={movimentos.length > 0 ? <Botao texto="Limpar filtros" onPress={() => { setFiltroTipo('todos'); setFiltroProdId(''); }} /> : undefined} />
                    ) : movFiltrados.slice(0, limiteMov).map((m, i) => <MovimentoRow key={m.id} m={m} primeira={i === 0} />)}
                    {movFiltrados.length > limiteMov && (
                      <BotaoMostrarMais restantes={movFiltrados.length - limiteMov} onPress={() => setLimiteMov(l => l + PAGINA)} />
                    )}
                  </Painel>
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>

      {/* Modal de movimentação */}
      {movAberta && (
        <ModalMovimentacao
          produto={movAberta.produto}
          produtos={produtos}
          tipoInicial={movAberta.tipo}
          grupo={movAberta.grupo}
          podeVender={podeVender}
          onVender={() => { setMovAberta(null); router.push('/(empresa)/vendas'); }}
          // O iOS não abre uma janela enquanto a outra ainda está fechando: espera a animação.
          onComprar={comprasDisponiveis ? p => { setMovAberta(null); setTimeout(() => setCompraAberta(p ? [p] : []), 350); } : undefined}
          onClose={() => setMovAberta(null)}
          onConfirmar={movimentar}
        />
      )}

      {/* Compra com valor e despesa */}
      {compraAberta && empresaId && (
        <CompraEstoqueModal
          empresaId={empresaId}
          produtos={produtos}
          visiveis={unidadesVisiveis}
          iniciais={compraAberta}
          podeLancarDespesa={pode('despesas.gerenciar')}
          onClose={() => setCompraAberta(null)}
          onGravar={comprar}
          onSalvo={mensagem => { setCompraAberta(null); Alert.alert('Tudo certo', mensagem); }}
        />
      )}

      {/* Filtro de produto das movimentações */}
      {escolhendoProduto && (
        <ModalEscolherProduto
          produtos={produtos}
          valor={filtroProdId}
          onEscolher={(id) => { setFiltroProdId(id); setEscolhendoProduto(false); }}
          onClose={() => setEscolhendoProduto(false)}
        />
      )}

      {/* Ajuste de unidades */}
      {modalUnidades && (
        <UnidadesEstoqueModal
          visiveis={unidadesVisiveis}
          onClose={() => setModalUnidades(false)}
          onSalvar={salvarUnidades}
          onSalvo={() => { setModalUnidades(false); Alert.alert('Unidades atualizadas'); }}
        />
      )}
    </View>
  );
}

export default comTemaDoUsuario(EstoqueScreen);
