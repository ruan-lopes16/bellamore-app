/**
 * @file (empresa)/relatorios.tsx
 * Relatórios do app: as mesmas 7 abas, contas e textos do web (`web/app/(app)/relatorios`).
 */
import { useState, useMemo, useEffect, type ReactNode } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  ArrowRight, ChevronDown, ChevronRight, Package, Percent, PieChart, Receipt, ShoppingBag, Sparkles, Star, UserCheck, Users, type LucideIcon,
} from 'lucide-react-native';

import { useRelatorios, useInicioDosRegistros, type SerieDoPeriodo } from '@/hooks/useRelatorios';
import { pontoNoTema } from '@/lib/cores';
import { usePermissoes } from '@/lib/permissions';
import { comTemaDoUsuario, useTema } from '@/lib/tema';
import { BotaoExportar } from '@/components/BotaoExportar';
import { AbasFaixa, CabecalhoTela, FaixaTopo } from '@/components/CabecalhoTela';
import { Sk, SkLista, SkNumeros } from '@/components/Esqueleto';
import { IconeProduto } from '@/components/IconeProduto';
import { Atalho, Botao, CampoTexto, Erro, F, Linha, Numeros, Painel, Retrato, Selo, TituloPainel, Vazio, type Numero } from '@/components/Pecas';
import { SecretText } from '@/components/Secret';
import { SeletorMes } from '@/components/SeletorMes';
import { SmoothTabs } from '@/components/SmoothTabs';
import { Toque } from '@/components/Toque';
import { FormasPagamento } from '@/components/financeiro/FormasPagamento';
import { GraficoBarras, type Barra } from '@/components/relatorios/GraficoBarras';
import { MapaHorarios } from '@/components/relatorios/MapaHorarios';
import { Delta, ErroDaAba, Estrelas, Nada, Ranking, Trilho, nota1 } from '@/components/relatorios/pecas';
import type { CategoriaResolvida } from '@shared/categorias';
import { GRUPOS_CARTEIRA, ROTULO_FILTRO } from '@shared/clientes-segmentos';
import { textoConfirmarPagamento, type ComissoesDaProfissional } from '@shared/comissoes';
import { formatarQuantidadeBR, margemVenda, resumoProdutos } from '@shared/estoque';
import { definicaoRelatorio } from '@shared/exportacao/relatorios';
import { mediaDaSerie, notaAvulsasNoFechamento, variacaoPercentual } from '@shared/kpis-financeiros';
import { formatarMoeda } from '@shared/moeda';
import {
  DIAS_SEMANA_ABREV, PERIODOS_RELATORIO, ROTULO_COMPARACAO, chaveDiaBRT, datasDoPeriodo, diaDaSemana, hojeBRT, rotuloDataBR,
  rotuloDoPeriodo, rotuloMesAno, somarDias, type PeriodoRelatorio,
} from '@shared/periodos';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import {
  ABAS_RELATORIO, cartoesKpiRelatorio, linhasResumoFinanceiro, type AbaRelatorio, type CartaoKpiRelatorio,
} from '@shared/relatorios';
import { diaDeDataBR, mascararDataBR } from '@shared/comanda-alteracoes';

// ── Constantes ───────────────────────────────────────────────

/** "Mês anterior" e "Próximo mês" são as setas do Mês, que também vão mais para trás. */
const PERIODOS_DA_TELA = PERIODOS_RELATORIO.filter(p => p.key !== 'mes_anterior' && p.key !== 'proximo_mes');
const ICONE_ABA: Record<AbaRelatorio, LucideIcon> = {
  financeiro: PieChart, servicos: Sparkles, equipe: UserCheck, clientes: Users, estoque: Package, comissoes: Percent, avaliacoes: Star,
};
const ABAS_DA_TELA = ABAS_RELATORIO.map(a => ({ key: a.key, label: a.key === 'financeiro' ? 'Visão geral' : a.label, icone: ICONE_ABA[a.key] }));
/** Os 4 números do topo; os demais cartões ficam em "Outros indicadores". */
const KPIS_FAIXA: CartaoKpiRelatorio['id'][] = ['bruto', 'lucro', 'ticket', 'comparecimento'];
const ROTULO_PASSO = { dia: 'Por dia', semana: 'Por semana', mes: 'Por mês' } as const;
const POR_PASSO = { dia: 'por dia com movimento', semana: 'por semana', mes: 'por mês' } as const;
/** Linhas das listas longas antes de "Ver mais". */
const A_VISTA = 10;
const PASSO_AVALIACOES = 20;

/** 'Sex, 12/12', 'Semana de 06/12 a 12/12' ou 'Dezembro 2026'. */
function nomeDaBarra(passo: SerieDoPeriodo['passo'], chave: string, fimPeriodo: string): string {
  if (passo === 'mes') return rotuloMesAno(chave);
  const curta = (d: string) => rotuloDataBR(d).slice(0, 5);
  if (passo === 'dia') return `${DIAS_SEMANA_ABREV[diaDaSemana(chave)]}, ${curta(chave)}`;
  const sabado = somarDias(chave, 6 - diaDaSemana(chave));
  return `Semana de ${curta(chave)} a ${curta(sabado < fimPeriodo ? sabado : fimPeriodo)}`;
}

// ── Blocos ───────────────────────────────────────────────────

/** Rótulo e valor numa linha, para contas e fichas. */
function LinhaConta({ rotulo, valor, apoio, forte = false, cor, primeira = false }: {
  rotulo: string; valor: string; apoio?: ReactNode; forte?: boolean; cor?: string; primeira?: boolean;
}) {
  const { C } = useTema();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: primeira ? 0 : 1, borderTopColor: C.linha, backgroundColor: forte && !cor ? C.surface2 : undefined }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ flex: 1, fontFamily: forte ? F.forte : F.normal, fontSize: 14.5, color: forte ? C.text : C.text2 }}>{rotulo}</Text>
        <SecretText style={{ fontFamily: forte ? F.forte : F.semi, fontSize: 14.5, color: cor ?? C.text }}>{valor}</SecretText>
      </View>
      {typeof apoio === 'string' ? <Text style={{ fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3, marginTop: 1 }}>{apoio}</Text> : apoio}
    </View>
  );
}

/** Rodapé de uma lista com o total. */
function Total({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: ReactNode }) {
  const { C } = useTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: 1, borderTopColor: C.linha, backgroundColor: C.surface2 }}>
      <View style={{ flex: 1 }}><Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{rotulo}</Text>{apoio}</View>
      <SecretText style={{ fontFamily: F.forte, fontSize: 15.5, color: C.text }}>{valor}</SecretText>
    </View>
  );
}

/** Uma profissional com comissão no período: a conta, o pagamento e o detalhe uma a uma. */
function CartaoComissoes({ p, rotuloPeriodo, onPagar, pagando, podePagar }: {
  p: ComissoesDaProfissional; rotuloPeriodo: string; onPagar: (p: ComissoesDaProfissional) => Promise<unknown>; pagando: boolean; podePagar: boolean;
}) {
  const { C } = useTema();
  const [aberto, setAberto] = useState(false);
  function confirmar() {
    Alert.alert('Confirmar pagamento', textoConfirmarPagamento(p.nome, formatarMoeda(p.pendente), rotuloPeriodo), [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pagar', onPress: async () => {
        try {
          await onPagar(p);
          Alert.alert('Pronto', 'Comissões marcadas como pagas.');
        } catch (e) { Alert.alert('Não foi possível registrar o pagamento', (e as Error).message); }
      } },
    ]);
  }
  const par = (rotulo: string, valor: string, cor?: string) => (
    <View key={rotulo} style={{ width: '50%' }}>
      <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{rotulo}</Text>
      <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: cor ?? C.text }}>{valor}</SecretText>
    </View>
  );
  return (
    <Painel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 12 }}>
        <Retrato nome={p.nome} />
        <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 15.5, color: C.text }}>{p.nome}</Text>
        <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>{p.servicos} {p.servicos === 1 ? 'serviço' : 'serviços'}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, paddingHorizontal: 16 }}>
        {par('Bruto', formatarMoeda(p.bruto))}{par('Comissão', formatarMoeda(p.total))}
        {par('Já pago', formatarMoeda(p.pago))}{par('A pagar', formatarMoeda(p.pendente), p.pendente > 0 ? C.rose : undefined)}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, padding: 16, paddingTop: 14 }}>
        <Botao flex={1} texto={aberto ? 'Ocultar' : 'Detalhar'} rotulo={`${aberto ? 'Ocultar' : 'Detalhar'} comissões de ${p.nome}`} onPress={() => setAberto(a => !a)} />
        {podePagar && p.pendente > 0 && <Botao cheio flex={1} texto={pagando ? 'Registrando…' : 'Pagar'} rotulo={`Pagar ${p.nome}`} onPress={confirmar} disabled={pagando} />}
      </View>
      {aberto && p.itens.map((c) => (
        <Linha key={c.id} titulo={c.servicoNome} apoio={`${c.clienteNome ? `${c.clienteNome}, ` : ''}${rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm))}, ${c.percentual}%`}
          depois={
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(c.valorComissao)}</SecretText>
              <View><Selo texto={c.status === 'pago' ? 'Pago' : 'Pendente'} tom={c.status === 'pago' ? 'verde' : 'ambar'} /></View>
            </View>
          } />
      ))}
    </Painel>
  );
}

// ── Tela principal ───────────────────────────────────────────

function Relatorios() {
  const { C, escuro } = useTema();
  const [periodo, setPeriodo] = useState<PeriodoRelatorio>('mes');
  /** Semanas, meses ou anos a partir de hoje, conforme o período. */
  const [deslocamento, setDeslocamento] = useState(0);
  const hoje = hojeBRT();
  const isoParaBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const [customIniStr, setCustomIniStr] = useState(() => `01/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`);
  const [customFimStr, setCustomFimStr] = useState(() => isoParaBR(hoje));
  // Visão Geral (pedido do dono, 2026-12): do primeiro registro até hoje, com as datas ajustáveis.
  const inicioQ = useInicioDosRegistros(periodo === 'geral');
  const inicioRegistros = inicioQ.data ?? (inicioQ.isError ? `${hoje.slice(0, 4)}-01-01` : null);
  const [geralIniStr, setGeralIniStr] = useState('');
  const [geralFimStr, setGeralFimStr] = useState(() => isoParaBR(hoje));
  useEffect(() => { if (inicioRegistros && !geralIniStr) setGeralIniStr(isoParaBR(inicioRegistros)); }, [inicioRegistros, geralIniStr]);
  const opcoes = useMemo(() => ({
    semanaOffset: deslocamento, mesOffset: deslocamento, anoOffset: deslocamento,
    custom: { ini: diaDeDataBR(customIniStr) ?? `${hoje.slice(0, 7)}-01`, fim: diaDeDataBR(customFimStr) ?? hoje },
    geral: { ini: diaDeDataBR(geralIniStr) ?? inicioRegistros ?? '', fim: diaDeDataBR(geralFimStr) ?? hoje },
  }), [deslocamento, customIniStr, customFimStr, geralIniStr, geralFimStr, inicioRegistros, hoje]);

  // Data completa (10 caracteres) mas inexistente: avisa e mantém o último intervalo válido.
  const invalida = (a: string, b: string) => (a.length === 10 && !diaDeDataBR(a)) || (b.length === 10 && !diaDeDataBR(b));
  const ehGeral = periodo === 'geral';
  const dataInvalida = ehGeral ? invalida(geralIniStr, geralFimStr) : periodo === 'custom' && invalida(customIniStr, customFimStr);
  const temSetas = periodo === 'semana' || periodo === 'mes' || periodo === 'ano';
  // Do mês dá para ver o próximo (já agendado); semana e ano param no atual.
  const podeAvancar = temSetas && deslocamento < (periodo === 'mes' ? 1 : 0);

  const [aba, setAba] = useState<AbaRelatorio>('financeiro');
  const [passo, setPasso] = useState<SerieDoPeriodo['passo'] | null>(null);
  const [ordemServicos, setOrdemServicos] = useState<'valor' | 'qtd'>('valor');
  const [limiteAvaliacoes, setLimiteAvaliacoes] = useState(PASSO_AVALIACOES);
  const r = useRelatorios(periodo, opcoes, aba);
  const { resumo, clientes, servicos, profissionais, mesesComFechamento, atual, isLoading, isError, refetch } = r;
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const podePagar = pode('comissoes.pagar');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = permissoes.permissoesCarregadas ? avisoExtrasSoProprias(permissoes) : null;
  const rotuloAtual = rotuloDoPeriodo(periodo, atual);
  const nota = { fontFamily: F.normal, fontSize: 13, lineHeight: 18, color: C.text3 } as const;

  const notaFechamento = mesesComFechamento.length > 0 ? (
    <Text style={{ ...nota, paddingHorizontal: 16, paddingBottom: 14 }}>
      Período inclui mês com fechamento importado — detalhamentos mostram só os lançamentos ao vivo.
    </Text>
  ) : null;

  // Exportação: linha padrão da aba exibida (mesmos arrays que alimentam a tela; mesmas colunas do web).
  // Avaliações não exporta (web também não); some enquanto a aba carrega ou falha.
  const abaPronta = !isError && (aba === 'comissoes' ? r.comissoes.pronto : aba === 'estoque' ? r.insumosPronto && !!r.kpis : !!r.kpis);
  const definicaoExp = aba !== 'avaliacoes' && abaPronta
    ? definicaoRelatorio(aba, ABAS_RELATORIO.find(a => a.key === aba)?.label ?? '', rotuloAtual)
    : null;
  const linhasExportacao = (): unknown[] =>
    aba === 'servicos' ? servicos.map(s => ({ nome: s.nome, quantidade: s.quantidade, valor: s.receita })) :
    aba === 'equipe' ? profissionais.map(p => ({ nome: p.nome, quantidade: p.atendimentos, valor: p.faturamento, comissao: p.comissao })) :
    aba === 'clientes' ? r.topClientes.map(c => ({ nome: c.nome, quantidade: c.visitas, valor: c.total })) :
    aba === 'estoque' ? r.insumos.ranking.map(e => ({ nome: e.nome, quantidade: e.qtd, custo: e.custo })) :
    aba === 'comissoes' ? r.comissoes.porProfissional.flatMap(p => p.itens).map(c => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), cliente: c.clienteNome, servico: c.servicoNome, valorAtendimento: c.valorAtendimento, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' })) :
    r.concluidos;

  // Período que ainda não começou: comparar daria sempre −100%.
  const cartoes = !isError && r.kpis && r.kpisAnt
    ? cartoesKpiRelatorio(r.kpis, r.kpisAnt, { periodo, isOwner: r.isOwner, retiradasPeriodo: r.retiradasPeriodo, fmt: formatarMoeda })
      .map(c => (atual.startDate > hoje ? { ...c, delta: null } : c))
    : [];
  const apoioCartao = (c: Pick<CartaoKpiRelatorio, 'delta' | 'rotuloDelta' | 'sub'>) => c.delta !== null
    ? <Text style={nota}><Delta valor={c.delta} /> {c.rotuloDelta}</Text>
    : c.sub ? <SecretText style={nota}>{c.sub}</SecretText> : undefined;
  const numeroDoCartao = (id: CartaoKpiRelatorio['id']): Numero | null => {
    const c = cartoes.find(x => x.id === id);
    return c ? { rotulo: c.rotulo, valor: c.id === 'bruto' ? (resumo && !isError ? formatarMoeda(resumo.faturamento) : '—') : c.valor, sigiloso: true, tom: c.id === 'lucro' && c.negativo ? 'rosa' : undefined, apoio: apoioCartao(c) } : null;
  };

  const serie = r.series.find(s => s.passo === passo) ?? r.series[0];
  const barras: Barra[] = (serie?.pontos ?? []).map(p => ({ ...p, valor: Math.max(0, p.valor), nome: nomeDaBarra(serie.passo, p.chave, atual.endDate) }));
  const media = serie ? mediaDaSerie(serie.pontos) : 0;
  // Barra do período em curso mais clara (ainda não fechou; não é queda).
  const emCurso = atual.endDate >= hoje ? barras.reduce((ult, b, i) => (b.chave <= hoje ? i : ult), -1) : -1;

  const daPrincipal = aba === 'financeiro' || aba === 'servicos' || aba === 'equipe' || aba === 'clientes';
  const espera = <><SkNumeros n={4} style={{ marginHorizontal: 0 }} /><SkLista linhas={5} avatar={false} style={{ marginHorizontal: 0 }} /></>;
  const vazio = (icone: LucideIcon, titulo: string, texto?: string) => <Painel><Vazio icone={icone} titulo={titulo} texto={texto} /></Painel>;

  // ── Serviços: por valor ou por quantidade, e a parte de cada categoria
  const porQtd = ordemServicos === 'qtd';
  const listaServicos = porQtd ? [...servicos].sort((a, b) => b.quantidade - a.quantidade || b.receita - a.receita) : servicos;
  const maiorServico = Math.max(...listaServicos.map(s => (porQtd ? s.quantidade : s.receita)), 1);
  const totalServicos = servicos.reduce((t, s) => t + Math.round(s.receita * 100), 0) / 100;
  const quantosServicos = servicos.reduce((t, s) => t + s.quantidade, 0);
  const categoriaDe = (id: string): CategoriaResolvida | undefined => r.categorias.dados && (r.categorias.dados.porServico[id] ?? r.categorias.dados.outros);
  const categorias = (() => {
    const soma = new Map<string, { c: CategoriaResolvida; valor: number; qtd: number }>();
    for (const s of servicos) {
      const c = categoriaDe(s.servico_id);
      if (!c) return [];
      const x = soma.get(c.chave) ?? { c, valor: 0, qtd: 0 };
      x.valor += s.receita; x.qtd += s.quantidade;
      soma.set(c.chave, x);
    }
    return [...soma.values()].sort((a, b) => b.valor - a.valor || b.qtd - a.qtd);
  })();

  // ── Estoque
  const produtos = r.vendidos.dados?.produtos ?? [];
  const estoqueHoje = resumoProdutos(produtos);
  const porProduto = new Map(produtos.map(p => [p.id, p]));
  const desenho = (id: string, nome: string) => <IconeProduto produto={porProduto.get(id) ?? { nome }} largura={38} altura={38} />;
  const parados = produtos.map(p => ({ p, valor: Math.max(p.estoque_atual, 0) * p.preco_custo })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
  const rankVendidos = r.vendidos.dados?.vendidos.ranking ?? [];

  const producao = profissionais.reduce((t, p) => t + p.faturamento, 0);
  const av = r.avaliacoes;
  const quantasNotas = (n: number) => r.avaliacoesLista.filter(a => a.nota === n).length;

  const datas = ehGeral
    ? [{ valor: geralIniStr, mudar: setGeralIniStr, rotulo: 'Data inicial da visão geral' }, { valor: geralFimStr, mudar: setGeralFimStr, rotulo: 'Data final da visão geral' }]
    : [{ valor: customIniStr, mudar: setCustomIniStr, rotulo: 'Data inicial' }, { valor: customFimStr, mudar: setCustomFimStr, rotulo: 'Data final' }];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => refetch()} tintColor={C.accent} />}
      >
        <FaixaTopo>
          <CabecalhoTela rotulo="Caixa" titulo="Relatórios" voltar={() => router.back()}
            apoio={ehGeral && !inicioRegistros ? 'Desde o primeiro registro' : datasDoPeriodo(atual)}
            acoesTopo={definicaoExp ? <BotaoExportar redondo definicao={definicaoExp} getLinhas={linhasExportacao} /> : undefined}>
            <SmoothTabs style={{ width: '100%' }} tabs={PERIODOS_DA_TELA} active={periodo} onChange={key => { setPeriodo(key as PeriodoRelatorio); setDeslocamento(0); setPasso(null); }} />
            {temSetas && (
              <SeletorMes rotulo={rotuloAtual} onAnterior={() => setDeslocamento(d => d - 1)} onSeguinte={podeAvancar ? () => setDeslocamento(d => d + 1) : null} />
            )}
            {(ehGeral || periodo === 'custom') && (
              <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <CampoTexto flex={1} value={datas[0].valor} onChangeText={v => datas[0].mudar(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" maxLength={10} accessibilityLabel={datas[0].rotulo} />
                <Text style={{ fontFamily: F.normal, fontSize: 14, color: C.faixaTexto2 }}>até</Text>
                <CampoTexto flex={1} value={datas[1].valor} onChangeText={v => datas[1].mudar(mascararDataBR(v))} placeholder="DD/MM/AAAA" keyboardType="numeric" maxLength={10} accessibilityLabel={datas[1].rotulo} />
              </View>
            )}
            {ehGeral && !!inicioRegistros && (geralIniStr !== isoParaBR(inicioRegistros) || geralFimStr !== isoParaBR(hoje)) && (
              <Toque onPress={() => { setGeralIniStr(isoParaBR(inicioRegistros)); setGeralFimStr(isoParaBR(hoje)); }} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ fontFamily: F.semi, fontSize: 14, color: '#FFFFFF' }}>Desde o início</Text>
              </Toque>
            )}
            {dataInvalida && (
              <Text accessibilityRole="alert" style={{ width: '100%', fontFamily: F.semi, fontSize: 13.5, color: '#FFC9D6' }}>Data inválida. Use uma data que exista (DD/MM/AAAA).</Text>
            )}
          </CabecalhoTela>
          <AbasFaixa tabs={ABAS_DA_TELA} active={aba} onChange={k => setAba(k as AbaRelatorio)} />
        </FaixaTopo>

        <View style={{ gap: 14, paddingHorizontal: 16 }}>
          {/* Erro geral: nada é desenhado com erro ou sem dados (sem repetir a mensagem dentro da aba). */}
          {isError && (
            <Painel style={{ padding: 16, backgroundColor: C.redSoft, borderColor: C.redSoft }}>
              <Erro texto="Não foi possível carregar os relatórios." aoTentar={() => refetch()} />
            </Painel>
          )}
          {daPrincipal && !r.kpis && !isError && espera}

          {/* ── Visão geral ── */}
          {aba === 'financeiro' && r.kpis && !isError && (
            <>
              <Numeros itens={KPIS_FAIXA.map(numeroDoCartao).filter((n): n is Numero => !!n)} />
              {avisoExtras && <Text style={{ ...nota, marginTop: -4 }}>{avisoExtras}</Text>}

              <Painel>
                <TituloPainel titulo="Faturamento" apoio={media > 0 && barras.length > 1 ? <Text style={nota}>Média de <SecretText style={nota}>{formatarMoeda(media)}</SecretText> {POR_PASSO[serie.passo]}</Text> : undefined} />
                {r.series.length > 1 && (
                  <SmoothTabs variant="segmented" style={{ marginHorizontal: 16, marginBottom: 14 }} tabs={r.series.map(s => ({ key: s.passo, label: ROTULO_PASSO[s.passo] }))} active={serie.passo} onChange={k => setPasso(k as SerieDoPeriodo['passo'])} />
                )}
                {barras.every(b => b.valor === 0)
                  ? <Nada>Sem faturamento no período</Nada>
                  : <GraficoBarras key={`${serie.passo}-${barras[0].chave}-${barras.length}`} barras={barras} media={media} emCurso={emCurso}
                      onAbrir={serie.passo === 'dia' ? dia => router.push(`/(empresa)/agenda?dia=${dia}` as any) : undefined} />}
                {notaFechamento}
              </Painel>

              <Painel>
                <TituloPainel titulo="Quando o estúdio enche" />
                {r.horarios.isError ? <View style={{ padding: 16, paddingTop: 0 }}><Erro texto="Não foi possível carregar os horários." aoTentar={r.horarios.repetir} /></View>
                  : !r.horarios.dados ? <View style={{ padding: 16, paddingTop: 0 }}><Sk style={{ height: 190, borderRadius: 12 }} /></View>
                  : r.horarios.dados.maior === 0 ? <Nada>Nenhum horário marcado no período</Nada>
                  : <MapaHorarios key={atual.startDate} mapa={r.horarios.dados} />}
              </Painel>

              <Painel>
                <TituloPainel titulo="Formas de pagamento" />
                <FormasPagamento formas={r.formas} />
              </Painel>

              <Painel>
                <TituloPainel titulo="Resumo financeiro" />
                {linhasResumoFinanceiro(r.kpis, { isOwner: r.isOwner, retiradasPeriodo: r.retiradasPeriodo }).map((l, i) => (
                  <LinhaConta key={l.id} primeira={i === 0} rotulo={l.rotulo} valor={`${l.tipo === 'saida' && l.valor > 0 ? '− ' : ''}${formatarMoeda(l.valor)}`}
                    forte={l.tipo === 'resultado' || l.tipo === 'total'} cor={l.tipo === 'resultado' ? (l.valor >= 0 ? C.greenTexto : C.redTexto) : undefined}
                    apoio={l.id === 'bruto' && mesesComFechamento.length > 0 ? notaAvulsasNoFechamento({ mesesComFechamento }) ?? undefined : undefined} />
                ))}
              </Painel>

              <Painel>
                <TituloPainel titulo="Serviços que mais faturam" acao={servicos.length > 0 ? <Atalho texto="Ver todos" icone={ArrowRight} onPress={() => setAba('servicos')} /> : undefined} />
                {servicos.length === 0 ? <Nada>Sem atendimentos concluídos no período</Nada> : (
                  <Ranking itens={servicos.slice(0, 6).map(s => ({ chave: s.servico_id, nome: s.nome, apoio: s.quantidade > 0 ? `${s.quantidade} atend.` : 'serviço extra', valor: formatarMoeda(s.receita), parte: s.percentual }))} />
                )}
              </Painel>

              <Painel>
                <TituloPainel titulo="Despesas por categoria" apoio="só as pagas" />
                {r.despesasPorCategoria.length === 0
                  ? <Vazio icone={Receipt} titulo="Nenhuma despesa paga no período" texto="As pendentes ficam no Financeiro." />
                  : <Ranking itens={r.despesasPorCategoria.map(d => ({ chave: d.nome, nome: d.nome, valor: formatarMoeda(d.valor), parte: d.pct, cor: C.text4 }))} />}
              </Painel>

              <Painel>
                <TituloPainel titulo="Outros indicadores" />
                {cartoes.filter(c => !KPIS_FAIXA.includes(c.id)).map((c, i) => (
                  <LinhaConta key={c.id} primeira={i === 0} rotulo={c.rotulo} valor={c.valor} cor={c.id === 'aposRetiradas' && c.negativo ? C.redTexto : undefined} apoio={apoioCartao(c)} />
                ))}
                {/* Pessoas diferentes com horário no período (sem cancelados) — mesmo cartão do web. */}
                <LinhaConta rotulo="Clientes agendadas" valor={r.agendadas ? String(r.agendadas.atual.clientes) : '—'}
                  apoio={r.agendadas ? (() => {
                    const delta = ehGeral ? null : variacaoPercentual(r.agendadas.atual.clientes, r.agendadas.anterior.clientes);
                    return <Text style={nota}>{r.agendadas.atual.horarios} {r.agendadas.atual.horarios === 1 ? 'horário' : 'horários'}{delta !== null && <>, <Delta valor={delta} /> {ROTULO_COMPARACAO[periodo]}</>}</Text>;
                  })() : undefined} />
              </Painel>
            </>
          )}

          {/* ── Serviços ── */}
          {aba === 'servicos' && r.kpis && !isError && (servicos.length === 0 ? vazio(Sparkles, 'Sem atendimentos concluídos no período') : (
            <>
              <Painel>
                <TituloPainel titulo={`${servicos.length} ${servicos.length === 1 ? 'serviço' : 'serviços'}`} />
                <SmoothTabs variant="segmented" style={{ marginHorizontal: 16, marginBottom: 14 }} active={ordemServicos} onChange={k => setOrdemServicos(k as typeof ordemServicos)}
                  tabs={[{ key: 'valor', label: 'Por valor' }, { key: 'qtd', label: 'Por quantidade' }]} />
                <Ranking key={ordemServicos} numerado itens={listaServicos.map(s => {
                  const c = categoriaDe(s.servico_id);
                  return {
                    chave: s.servico_id, nome: s.nome, cor: c && pontoNoTema(c.cor, escuro),
                    parte: ((porQtd ? s.quantidade : s.receita) / maiorServico) * 100,
                    valor: porQtd ? `${s.quantidade} atend.` : formatarMoeda(s.receita),
                    // Sem atendimento = entrou só como serviço extra da comanda.
                    apoio: porQtd ? formatarMoeda(s.receita) : s.quantidade > 0 ? `${s.quantidade} atend., ticket ${formatarMoeda(s.receita / s.quantidade)}` : 'só como serviço extra',
                  };
                })} />
                <Total rotulo="Total dos serviços" valor={formatarMoeda(totalServicos)} apoio={<SecretText style={nota}>de {formatarMoeda(r.kpis.bruto)} faturados no período</SecretText>} />
                {notaFechamento && <View style={{ paddingTop: 12 }}>{notaFechamento}</View>}
              </Painel>

              <Painel>
                <TituloPainel titulo="Por categoria" />
                {r.categorias.isError ? <View style={{ padding: 16, paddingTop: 0 }}><Erro texto="Não foi possível carregar as categorias." aoTentar={r.categorias.repetir} /></View>
                  : !r.categorias.dados ? <View style={{ padding: 16, paddingTop: 0 }}><Sk style={{ height: 120, borderRadius: 12 }} /></View> : (
                  <>
                    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 2, height: 12, borderRadius: 6, overflow: 'hidden', marginHorizontal: 16, marginBottom: 8 }}>
                      {categorias.filter(x => x.valor > 0).map(x => <View key={x.c.chave} style={{ flexGrow: x.valor, backgroundColor: pontoNoTema(x.c.cor, escuro) }} />)}
                    </View>
                    {categorias.map((x, i) => (
                      <Linha key={x.c.chave} primeira={i === 0} antes={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: pontoNoTema(x.c.cor, escuro) }} />}
                        titulo={x.c.label} apoio={x.qtd > 0 ? `${x.qtd} de ${quantosServicos} atend.` : 'só como serviço extra'}
                        depois={
                          <Text>
                            <SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(x.valor)}</SecretText>
                            <Text style={{ fontFamily: F.normal, fontSize: 13, color: C.text3 }}>  {totalServicos > 0 ? Math.round((x.valor / totalServicos) * 100) : 0}%</Text>
                          </Text>
                        } />
                    ))}
                  </>
                )}
              </Painel>
            </>
          ))}

          {/* ── Equipe ── */}
          {aba === 'equipe' && r.kpis && !isError && (profissionais.length === 0 ? vazio(Users, 'Sem dados de equipe no período', 'Cada atendimento concluído entra no cartão de quem atendeu.') : (
            <>
              {r.equipe.isError && <ErroDaAba oQue="as horas e as notas da equipe" repetir={r.equipe.repetir} />}
              {profissionais.map(p => {
                const parte = producao > 0 ? (p.faturamento / producao) * 100 : 0;
                const e = r.equipe.dados;
                const notaDela = e?.notas[p.profissional_id];
                return (
                  <Painel key={p.profissional_id}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 12 }}>
                      <Retrato nome={p.nome} tamanho={46} />
                      <Text style={{ flex: 1, fontFamily: F.forte, fontSize: 16, color: C.text }}>{p.nome}</Text>
                    </View>
                    <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 6 }}>
                      <SecretText style={{ fontFamily: F.forte, fontSize: 22, letterSpacing: -0.5, color: C.text }}>{formatarMoeda(p.faturamento)}</SecretText>
                      <Text style={nota}>{Math.round(parte)}% do que a equipe produziu</Text>
                      <Trilho parte={parte} />
                    </View>
                    <LinhaConta rotulo="Atendimentos" valor={String(p.atendimentos)} />
                    <LinhaConta rotulo="Ticket médio" valor={p.atendimentos > 0 ? formatarMoeda(p.faturamento / p.atendimentos) : '—'} />
                    <LinhaConta rotulo="Comissão" valor={formatarMoeda(p.comissao)} />
                    <LinhaConta rotulo="Faltas e cancelamentos" valor={String(p.perdidos)} />
                    {!r.equipe.isError && (
                      <>
                        <LinhaConta rotulo="Horas por dia trabalhado" valor={!e ? '…' : e.horas[p.profissional_id] ? `${nota1(e.horas[p.profissional_id])} h` : '—'} />
                        <LinhaConta rotulo="Nota das clientes" valor={!e ? '…' : notaDela ? `${nota1(notaDela.media)} (${notaDela.qtd})` : 'Sem nota'} />
                      </>
                    )}
                  </Painel>
                );
              })}
              {r.kpis.comissoes > 0 && <Painel><Total rotulo="Total de comissões no período" valor={formatarMoeda(r.kpis.comissoes)} /></Painel>}
              {notaFechamento}
            </>
          ))}

          {/* ── Clientes ── */}
          {aba === 'clientes' && r.kpis && !isError && (
            <>
              <Numeros itens={[
                { rotulo: 'Clientes atendidas', valor: String(clientes?.totalAtendidas ?? 0) },
                { rotulo: 'Retornaram', valor: String(clientes?.retornaram ?? 0), apoio: 'já tinham vindo antes' },
                { rotulo: 'Novas', valor: String(clientes?.novos ?? 0), apoio: 'primeira visita' },
                { rotulo: 'Taxa de retorno', valor: clientes && clientes.totalAtendidas > 0 ? `${clientes.pctRetorno}%` : '—' },
                { rotulo: 'Sumidas +60d', valor: clientes?.sumidos == null ? '—' : String(clientes.sumidos), apoio: 'no fim do período', tom: clientes?.sumidos ? 'ambar' : undefined },
                { rotulo: 'Gasto por cliente', valor: clientes && clientes.totalAtendidas > 0 ? formatarMoeda(r.gastoEmServicos / clientes.totalAtendidas) : '—', apoio: 'em serviços', sigiloso: true },
              ]} />
              <Painel>
                <TituloPainel titulo="Clientes que mais gastaram" apoio={r.topClientes.length > 0 ? 'em serviços' : undefined} />
                {r.topClientes.length === 0 ? <Vazio icone={Users} titulo="Ninguém atendida ainda" texto="Sem atendimentos concluídos no período." /> : (
                  <Ranking itens={r.topClientes.map(c => ({
                    chave: c.cliente_id, nome: c.nome, valor: formatarMoeda(c.total), parte: c.percentual, desenho: <Retrato nome={c.nome} tamanho={38} />,
                    apoio: `${c.visitas} ${c.visitas === 1 ? 'visita' : 'visitas'}, ticket ${formatarMoeda(c.visitas > 0 ? c.total / c.visitas : 0)}`,
                  }))} />
                )}
              </Painel>
              {r.carteira.isError ? <ErroDaAba oQue="a carteira" repetir={r.carteira.repetir} /> : !r.carteira.dados ? <SkLista linhas={5} avatar={false} style={{ marginHorizontal: 0 }} /> : (
                <Painel>
                  <TituloPainel titulo="Situação da carteira hoje" apoio={`${r.carteira.dados.ativas} ${r.carteira.dados.ativas === 1 ? 'cliente ativa' : 'clientes ativas'}`} />
                  {GRUPOS_CARTEIRA.map((g, i) => {
                    const { ativas, grupos } = r.carteira.dados!;
                    const cor = g.tom === 'rosa' ? C.rose : g.tom === 'ambar' ? C.amberTexto : undefined;
                    return (
                      <Linha key={g.key} primeira={i === 0} titulo={ROTULO_FILTRO[g.key]} apoio={g.explica}
                        onPress={() => router.push(`/(empresa)/clientes?filtro=${g.key === 'nova' ? 'novas' : g.key}` as any)}
                        depois={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ fontFamily: F.forte, fontSize: 16, color: cor ?? C.text }}>{grupos[g.key]}</Text><ChevronRight size={17} color={C.text3} /></View>}>
                        <View style={{ marginTop: 6 }}><Trilho parte={ativas > 0 ? (grupos[g.key] / ativas) * 100 : 0} cor={cor} /></View>
                      </Linha>
                    );
                  })}
                  <Text style={{ ...nota, padding: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.linha }}>A mesma cliente pode estar em mais de um grupo.</Text>
                </Painel>
              )}
            </>
          )}

          {/* ── Estoque ── */}
          {aba === 'estoque' && !isError && (r.insumosErro ? <ErroDaAba oQue="o estoque" repetir={() => refetch()} />
            : r.vendidos.isError ? <ErroDaAba oQue="o estoque" repetir={r.vendidos.repetir} />
            : !r.insumosPronto || !r.vendidos.dados || !r.kpis ? espera : (
            <>
              <Numeros destaquePrimeiro itens={[
                { rotulo: 'Custo total de insumos', valor: formatarMoeda(r.insumos.custoTotal), sigiloso: true, apoio: 'usados no período' },
                { rotulo: 'Custo por atendimento', valor: r.insumos.custoMedioPorAtendimento != null ? formatarMoeda(r.insumos.custoMedioPorAtendimento) : '—', sigiloso: true, apoio: 'só materiais' },
                { rotulo: 'Produtos vendidos', valor: formatarMoeda(r.vendidos.dados.vendidos.total), sigiloso: true, apoio: 'com desconto' },
                { rotulo: 'Parado em estoque', valor: formatarMoeda(estoqueHoje.valorTotal), sigiloso: true, apoio: 'hoje, a preço de custo' },
                { rotulo: 'Para repor', valor: String(estoqueHoje.alertas), apoio: estoqueHoje.alertas > 0 ? 'no mínimo ou abaixo' : 'nada em falta', tom: estoqueHoje.alertas > 0 ? 'ambar' : undefined },
              ]} />
              <Painel>
                <TituloPainel titulo="Insumos consumidos" apoio="materiais, sem os produtos de venda" />
                {r.insumos.ranking.length === 0 ? <Vazio icone={Package} titulo="Nenhum material consumido no período" texto="Os materiais baixados nos atendimentos aparecem aqui." /> : (
                  <Ranking itens={r.insumos.ranking.map(e => ({
                    chave: e.produtoId, nome: e.nome, apoio: `${formatarQuantidadeBR(e.qtd)} ${porProduto.get(e.produtoId)?.unidade ?? 'un.'}`, valor: formatarMoeda(e.custo), parte: e.pct, desenho: desenho(e.produtoId, e.nome),
                  }))} />
                )}
              </Painel>
              <Painel>
                <TituloPainel titulo="Produtos mais vendidos" />
                {rankVendidos.length === 0 ? <Vazio icone={ShoppingBag} titulo="Nenhum produto vendido no período" texto="As vendas avulsas e as da comanda aparecem aqui." /> : (
                  <Ranking itens={rankVendidos.slice(0, A_VISTA).map(v => ({
                    chave: v.produtoId, nome: v.nome, apoio: `${formatarQuantidadeBR(v.qtd)} un.`, valor: formatarMoeda(v.valor),
                    parte: rankVendidos[0].valor > 0 ? (v.valor / rankVendidos[0].valor) * 100 : 0, desenho: desenho(v.produtoId, v.nome),
                  }))} />
                )}
              </Painel>
              {parados.length > 0 && (
                <Painel>
                  <TituloPainel titulo="Custo médio e margem" acao={pode('estoque.acessar') ? <Atalho texto="Abrir Estoque" onPress={() => router.push('/(empresa)/estoque' as any)} /> : undefined} />
                  {parados.slice(0, A_VISTA).map(({ p, valor }, i) => {
                    const margem = p.tipo === 'venda' ? margemVenda(p.preco_custo, p.preco_venda) : null;
                    return (
                      <Linha key={p.id} primeira={i === 0} titulo={p.nome}
                        apoio={<SecretText style={nota}>{`${formatarQuantidadeBR(p.estoque_atual)} ${p.unidade}, custo ${formatarMoeda(p.preco_custo)}${p.tipo === 'venda' ? `, venda ${formatarMoeda(p.preco_venda)}` : ''}${margem === null ? '' : `, margem ${margem}%`}`}</SecretText>}
                        depois={<View style={{ alignItems: 'flex-end' }}><SecretText style={{ fontFamily: F.semi, fontSize: 14.5, color: C.text }}>{formatarMoeda(valor)}</SecretText><Text style={nota}>parado</Text></View>} />
                    );
                  })}
                  {parados.length > A_VISTA && <Text style={{ ...nota, padding: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.linha }}>E mais {parados.length - A_VISTA} em Estoque.</Text>}
                </Painel>
              )}
            </>
          ))}

          {/* ── Comissões ── */}
          {aba === 'comissoes' && !isError && (!r.comissoes.pronto ? espera
            : r.comissoes.porProfissional.length === 0 ? vazio(Percent, 'Nenhuma comissão gerada no período', 'Elas são criadas quando um atendimento é concluído.') : (
            <>
              <Numeros itens={[
                { rotulo: 'A pagar', valor: formatarMoeda(r.comissoes.resumo.pendente), sigiloso: true, tom: r.comissoes.resumo.pendente > 0 ? 'rosa' : undefined },
                { rotulo: 'Já pago', valor: formatarMoeda(r.comissoes.resumo.pago), sigiloso: true },
                { rotulo: 'Comissões no período', valor: String(r.comissoes.resumo.quantidade) },
              ]} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -6 }}>
                <Text accessibilityRole="header" style={{ fontFamily: F.forte, fontSize: 16, color: C.text }}>Por profissional</Text>
                {pode('comissoes.ver_todas') && <Atalho texto="Abrir Comissões" onPress={() => router.push('/(empresa)/comissoes' as any)} />}
              </View>
              {r.comissoes.porProfissional.map(p => (
                <CartaoComissoes key={p.profissionalId} p={p} rotuloPeriodo={rotuloAtual} podePagar={podePagar}
                  onPagar={x => r.pagarComissoes(x.idsPendentes)} pagando={r.pagando} />
              ))}
            </>
          ))}

          {/* ── Avaliações ── */}
          {aba === 'avaliacoes' && !isError && (!r.avaliacoesPronto ? espera
            : av.notaMedia === null ? vazio(Star, 'Nenhuma avaliação registrada neste período.', 'As avaliações são coletadas ao marcar um atendimento como concluído na Agenda.') : (
            <>
              <Painel>
                <TituloPainel titulo="Nota média" />
                <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <Text style={{ fontFamily: F.forte, fontSize: 40, letterSpacing: -1.2, color: C.text }}>{nota1(av.notaMedia)}</Text>
                    <View style={{ gap: 4 }}>
                      <Estrelas nota={Math.round(av.notaMedia)} tamanho={20} />
                      <Text style={nota}>{av.total} {av.total === 1 ? 'avaliação' : 'avaliações'}</Text>
                    </View>
                  </View>
                  {[5, 4, 3, 2, 1].map(n => (
                    <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: -6 }}>
                      <View style={{ width: 30, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Text style={{ fontFamily: F.medio, fontSize: 13.5, color: C.text2 }}>{n}</Text><Star size={12} color={C.text3} strokeWidth={2} />
                      </View>
                      <View style={{ flex: 1 }}><Trilho parte={(quantasNotas(n) / av.total) * 100} cor={C.amber} /></View>
                      <Text style={{ minWidth: 22, textAlign: 'right', fontFamily: F.normal, fontSize: 13.5, color: C.text3 }}>{quantasNotas(n)}</Text>
                    </View>
                  ))}
                </View>
                <Total rotulo="Com nota 5" valor={`${av.comNota5}${av.pctNota5 != null ? ` (${av.pctNota5}%)` : ''}`} />
              </Painel>
              <Painel>
                <TituloPainel titulo="Nota média por profissional" apoio={`${av.ranking.length} ${av.ranking.length === 1 ? 'avaliada' : 'avaliadas'}`} />
                {av.ranking.map((p, i) => (
                  <Linha key={`${p.nome}-${i}`} primeira={i === 0} antes={<Retrato nome={p.nome} tamanho={38} />} titulo={p.nome} apoio={`${p.qtd} ${p.qtd === 1 ? 'nota' : 'notas'}`}
                    depois={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Estrelas nota={Math.round(p.media)} /><Text style={{ fontFamily: F.forte, fontSize: 15, color: C.text }}>{nota1(p.media)}</Text></View>} />
                ))}
              </Painel>
              <Painel>
                <TituloPainel titulo="Avaliações recentes" />
                {r.avaliacoesLista.slice(0, limiteAvaliacoes).map((a, i) => (
                  <View key={`${a.created_at}-${i}`} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.linha }}>
                    <Retrato nome={a.cliente?.nome ?? '—'} />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 }}>
                        <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.text }}>{a.cliente?.nome ?? 'Cliente'}</Text>
                        <Estrelas nota={a.nota} />
                      </View>
                      {!!a.comentario && <Text style={{ fontFamily: F.normal, fontSize: 14.5, lineHeight: 21, color: C.text2 }}>{a.comentario}</Text>}
                      <Text style={nota}>{a.profissional?.user?.nome ? `Com ${a.profissional.user.nome}, em ` : 'Em '}{rotuloDataBR(chaveDiaBRT(a.created_at))}</Text>
                    </View>
                  </View>
                ))}
                {r.avaliacoesLista.length > limiteAvaliacoes && (
                  <View style={{ padding: 16, paddingTop: 8 }}><Botao icone={ChevronDown} texto={`Ver mais (${r.avaliacoesLista.length - limiteAvaliacoes})`} onPress={() => setLimiteAvaliacoes(l => l + PASSO_AVALIACOES)} /></View>
                )}
              </Painel>
            </>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export default comTemaDoUsuario(Relatorios);
