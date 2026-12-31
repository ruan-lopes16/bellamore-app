'use client';

/**
 * @file relatorios/page.tsx
 * Módulo de Relatórios — análise de desempenho por período selecionável.
 *
 * ## Métricas principais (calculadas client-side via useMemo)
 * Todos os números financeiros (bruto, taxas, comissões, despesas, lucro, ticket,
 * comparecimento, deltas, séries, rankings, retorno de clientes) vêm das funções
 * ÚNICAS de `shared/` — as mesmas do Financeiro, Dashboard e app mobile. Períodos e
 * datas em Brasília via `shared/periodos`.
 *
 * ## Queries (sem N+1)
 * 1. carregarDadosFinanceiros — período + anterior numa busca só (paginada, com erro explícito)
 * 2. comissoes (lista detalhada da aba Comissões, created_at) — paginado
 * 3. sob demanda, só com a aba aberta (`useSobDemanda`): horários (Visão geral e Equipe),
 *    categorias (Serviços), fotos (Equipe), carteira (Clientes), estoque e avaliações
 *
 * Cada aba é um arquivo desta pasta; aqui ficam a carga, as contas, o pagamento e a exportação.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ChartPie, Package, Percent, Sparkles, Star, UserRoundCheck, Users, MessagesSquare } from 'lucide-react';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ExportButton } from '@/components/ExportButton';
import { useAssistente } from '@/components/assistente/AssistenteProvider';
import { SmoothTabs } from '@/components/SmoothTabs';
import { usePermissoes } from '@/components/PermissoesProvider';
import { usePrivacy } from '@/components/privacy';
import { continuarEm, percorrerItens } from '@/lib/atalhosTeclado';
import { useAtalhos } from '@/lib/useAtalhos';
import { createClient } from '@/lib/supabase/client';
import { formasDoPeriodo } from '@/app/(app)/financeiro/tipos';
import { datasDoPeriodo } from '@/app/(app)/comissoes/PeriodoComissoes';
import type { CategoriaCustom } from '@shared/categorias';
import { carregarContagemAgendadas, type ContagemAgendadas } from '@shared/clientes-agendadas';
import { carregarBaseClientes } from '@shared/clientes-consultas';
import { agregarClientes, contarSegmentos } from '@shared/clientes-segmentos';
import {
  normalizarComissoes, comissoesPorProfissional, resumoComissoes, textoConfirmarPagamento, MENSAGEM_PAGAMENTO_PARCIAL,
  type ComissaoItem,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { datasDasUltimasVisitas } from '@shared/dashboard';
import { carregarUltimasVisitas } from '@shared/dashboard-consultas';
import { carregarProdutosEstoque } from '@shared/estoque-consultas';
import { definicaoRelatorio } from '@shared/exportacao/relatorios';
import {
  calcularKpisFinanceiros, recortarDados, serieFaturamento, serieFaturamentoPorDia, rankingAtendimentos, metricasRetorno,
  clientesAtendidosNoPeriodo, retiradasDoPeriodo, clientesSumidas, variacaoPercentual, DADOS_VAZIOS,
  notaAvulsasNoFechamento, type DadosFinanceiros,
} from '@shared/kpis-financeiros';
import {
  carregarDadosFinanceiros, carregarClientesComHistoricoAntes, carregarInicioDosRegistros, carregarRetiradas,
} from '@shared/kpis-financeiros-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import {
  ROTULO_COMPARACAO, limitesDoPeriodo, rotuloDoPeriodo, uniaoLimites, hojeBRT, chaveDiaBRT, diasEntre,
  type PeriodoRelatorio as Periodo, type OpcoesPeriodo,
} from '@shared/periodos';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import {
  ABAS_RELATORIO, cartoesKpiRelatorio, linhasResumoFinanceiro, linhasAtendimentosRelatorio, rankingDespesasPorCategoria, comissaoPorProfissional,
  horasPorDiaTrabalhado, mapaDeHorarios, produtosMaisVendidos, resumoInsumos, resumoAvaliacoes, type AbaRelatorio, type CartaoKpiRelatorio,
} from '@shared/relatorios';
import { carregarAvaliacoes, carregarHorariosPeriodo, carregarProdutosVendidos, carregarSaidasEstoque } from '@shared/relatorios-consultas';
import type { RetiradaSociaRow, RetiradaSociaDevolucaoRow } from '@shared/retiradas-socia';
import { AbaAvaliacoes } from './AbaAvaliacoes';
import { AbaClientes, type Carteira } from './AbaClientes';
import { AbaComissoes } from './AbaComissoes';
import { AbaEquipe, type ExtraEquipe, type PessoaDoPeriodo } from './AbaEquipe';
import { AbaEstoque } from './AbaEstoque';
import { AbaGeral, type SerieDoPeriodo } from './AbaGeral';
import { AbaServicos, type CadastroServicos } from './AbaServicos';
import { PeriodoRelatorio } from './PeriodoRelatorio';
import { useSobDemanda } from './useSobDemanda';

const supabase = createClient();

// ── Constantes ────────────────────────────────────────────────

const ABA_OPTS = ABAS_RELATORIO;
type Aba = AbaRelatorio;
/** Rótulo exibido na aba (a exportação continua com o rótulo de shared). */
const ROTULO_ABA: Partial<Record<Aba, string>> = { financeiro: 'Visão geral' };
const ICONE_ABA = {
  financeiro: ChartPie, servicos: Sparkles, equipe: UserRoundCheck, clientes: Users, estoque: Package, comissoes: Percent, avaliacoes: Star,
} as const;
const ABAS_DA_TELA = ABA_OPTS.map(a => ({ key: a.key, label: ROTULO_ABA[a.key] ?? a.label, icon: ICONE_ABA[a.key] }));
/** Os 4 números da faixa do topo; os demais cartões ficam em "Outros indicadores". */
const KPIS_FAIXA: CartaoKpiRelatorio['id'][] = ['bruto', 'lucro', 'ticket', 'comparecimento'];
/** Acima disso o gráfico fica por mês: barras por dia não caberiam. */
const MAX_DIAS_NO_GRAFICO = 45;

type MembroRow = { id: string; user_id: string; user: { foto_url: string | null } | null };

// ── Página principal ──────────────────────────────────────────

export default function RelatoriosPage() {
  const { empresaId } = useEmpresaAtiva();
  const router = useRouter();
  const { hidden: valoresOcultos } = usePrivacy();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar` (igual ao app e às outras telas de pagar).
  const permissoes = usePermissoes();
  const podePagarComissoes = permissoes.pode('comissoes.pagar');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = avisoExtrasSoProprias(permissoes);

  // ── Estado
  /** Período que os números na tela mostram. */
  const [chaveCarregada, setChaveCarregada] = useState('');
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  const avisar = (texto: string, erro = false) => setAviso({ chave: Date.now(), texto, erro });
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [aba, setAba] = useState<Aba>('financeiro');
  /** Semanas, meses ou anos a partir de hoje, conforme o período. */
  const [deslocamento, setDeslocamento] = useState(0);
  // Intervalo personalizado (yyyy-MM-dd) — só usado quando periodo === 'custom'
  const [custom, setCustom] = useState(() => ({ ini: hojeBRT().replace(/\d{2}$/, '01'), fim: hojeBRT() }));

  // Visão Geral: do primeiro registro (carregado ao abrir) até hoje, com as datas ajustáveis.
  const [geral, setGeral] = useState(() => ({ ini: '', fim: hojeBRT() }));
  const [inicioRegistros, setInicioRegistros] = useState('');
  useEffect(() => {
    if (periodo !== 'geral' || !empresaId || inicioRegistros) return;
    const comecar = (d: string) => { setInicioRegistros(d); setGeral(g => ({ ...g, ini: d })); };
    carregarInicioDosRegistros(supabase, empresaId, hojeBRT())
      .then(comecar)
      .catch(() => comecar(`${hojeBRT().slice(0, 4)}-01-01`));
  }, [periodo, empresaId, inicioRegistros]);

  // ── Dados brutos carregados do Supabase
  const [dados, setDados] = useState<DadosFinanceiros>(DADOS_VAZIOS);
  const [historicoClientes, setHistoricoClientes] = useState<Set<string>>(() => new Set());
  // Falha na carga principal: mostra aviso e nenhum número (nunca valores zerados como se fossem reais).
  const [erroPeriodo, setErroPeriodo] = useState('');
  // Contadores de requisição: descartam respostas de cargas antigas (troca rápida de período).
  const reqRef = useRef(0);
  const reqRetiradasRef = useRef(0);
  const [comissoes, setComissoes] = useState<ComissaoItem[]>([]);
  // Clientes sumidas (+60d) até o fim do período; null = ainda não carregou / falhou.
  const [sumidas, setSumidas] = useState<number | null>(null);
  // Clientes agendadas no período e no anterior (delta); null = ainda não carregou / falhou.
  const [agendadas, setAgendadas] = useState<{ atual: ContagemAgendadas; anterior: ContagemAgendadas } | null>(null);
  // Retiradas/empréstimos da dona — só o owner enxerga (RLS + guarda de UI).
  const [empresaDaDona, setEmpresaDaDona] = useState<string | null>(null);
  const isOwner = !!empresaId && empresaDaDona === empresaId;
  const [retiradas, setRetiradas] = useState<{
    empresaId: string; rows: RetiradaSociaRow[]; devs: RetiradaSociaDevolucaoRow[];
  } | null>(null);

  useEffect(() => {
    if (!empresaId) return;
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo || !user) return;
      const { data: emp } = await supabase.from('empresas').select('owner_id').eq('id', empresaId).single();
      if (ativo) setEmpresaDaDona(emp?.owner_id === user.id ? empresaId : null);
    })();
    return () => { ativo = false; };
  }, [empresaId]);

  // Opções que parametrizam o período selecionado — memoizado para não recriar o objeto
  // a cada render (evitaria re-disparar os efeitos abaixo, que o têm como dependência).
  const periodoOpts = useMemo<OpcoesPeriodo>(
    () => ({ semanaOffset: deslocamento, mesOffset: deslocamento, anoOffset: deslocamento, custom, geral }),
    [deslocamento, custom, geral],
  );

  // ── Período (Brasília) e comparação
  const hoje = hojeBRT();
  const { atual, anterior } = useMemo(() => limitesDoPeriodo(periodo, hoje, periodoOpts), [periodo, hoje, periodoOpts]);
  const labelPeriodo = rotuloDoPeriodo(periodo, atual);
  // Geral só carrega depois de saber a data do primeiro registro.
  const periodoPronto = !!empresaId && !(periodo === 'geral' && !geral.ini);

  // Trocar de período esconde na hora os números e o erro da consulta anterior.
  const chavePeriodo = `${empresaId}|${periodo}|${atual.startDate}|${atual.endDate}|${anterior.startDate}|${anterior.endDate}`;
  const loading = chaveCarregada !== chavePeriodo;
  const erroCarga = loading ? '' : erroPeriodo;
  const [tentativa, setTentativa] = useState(0);
  function tentarDeNovo() {
    setChaveCarregada('');
    setTentativa(n => n + 1);
  }

  /**
   * Carrega o período e o anterior (deltas) numa busca só, pelas consultas
   * únicas de shared. A lista detalhada de comissões (aba Comissões) continua
   * aqui; os TOTAIS vêm de calcularKpisFinanceiros. Qualquer falha zera o estado
   * e mostra aviso — nunca deixa números velhos ou zerados parecendo reais.
   */
  useEffect(() => {
    if (!periodoPronto) return;
    const req = ++reqRef.current;
    async function carregar() {
      try {
        const [d, rCom, ultimas, agAtual, agAnterior] = await Promise.all([
          carregarDadosFinanceiros(supabase, empresaId, uniaoLimites(anterior, atual)),
          carregarComissoesDoPeriodo(supabase, empresaId, atual),
          carregarUltimasVisitas(supabase, empresaId, atual.endIso),
          carregarContagemAgendadas(supabase, empresaId, atual),
          carregarContagemAgendadas(supabase, empresaId, anterior),
        ]);
        if (req !== reqRef.current) return;   // resposta velha
        const ids = clientesAtendidosNoPeriodo(recortarDados(d, atual).agendamentos);
        const hist = await carregarClientesComHistoricoAntes(supabase, empresaId, ids, atual.startIso);
        if (req !== reqRef.current) return;
        setErroPeriodo('');
        setDados(d);
        setComissoes(normalizarComissoes(rCom));
        setSumidas(clientesSumidas(datasDasUltimasVisitas(ultimas), atual.endIso));
        setHistoricoClientes(hist);
        setAgendadas({ atual: agAtual, anterior: agAnterior });
      } catch (e) {
        if (req !== reqRef.current) return;
        setDados(DADOS_VAZIOS);
        setComissoes([]);
        setSumidas(null);
        setAgendadas(null);
        setHistoricoClientes(new Set());
        setErroPeriodo((e as Error).message || 'erro desconhecido'); // o aviso no topo já mostra o erro geral
      }
      if (req === reqRef.current) setChaveCarregada(chavePeriodo);
    }
    void carregar();
    return () => { reqRef.current = req + 1; };
  }, [periodoPronto, empresaId, atual, anterior, chavePeriodo, tentativa]);

  // Retiradas/empréstimos da dona (owner-only). O total do período sai de retiradasDoPeriodo.
  useEffect(() => {
    if (!empresaId || !isOwner) return;
    const reqR = ++reqRetiradasRef.current;
    carregarRetiradas(supabase, empresaId)
      .then(r => {
        if (reqR === reqRetiradasRef.current) setRetiradas({ empresaId, rows: r.rows, devs: r.devs });
      })
      .catch(e => {
        if (reqR !== reqRetiradasRef.current) return;
        setRetiradas(null);
        setAviso({ chave: Date.now(), texto: `Erro ao carregar retiradas: ${(e as Error).message}`, erro: true });
      });
    return () => { reqRetiradasRef.current = reqR + 1; };
  }, [empresaId, isOwner]);

  // ── Sob demanda: cada parte só busca com a aba dela aberta, uma vez por período
  const chave = periodoPronto ? `${empresaId}-${atual.startDate}-${atual.endDate}` : '';
  const horarios = useSobDemanda(aba === 'financeiro' || aba === 'equipe', chave, () => carregarHorariosPeriodo(supabase, empresaId, atual));
  const avaliacoes = useSobDemanda(aba === 'avaliacoes' || aba === 'equipe', chave, () => carregarAvaliacoes(supabase, empresaId, atual));
  const estoque = useSobDemanda(aba === 'estoque', chave, async () => {
    const [saidas, vendas, produtos] = await Promise.all([
      carregarSaidasEstoque(supabase, empresaId, atual), carregarProdutosVendidos(supabase, empresaId, atual), carregarProdutosEstoque(supabase, empresaId),
    ]);
    return { saidas, vendidos: produtosMaisVendidos(vendas), produtos };
  });
  const cadastro = useSobDemanda<CadastroServicos>(aba === 'servicos', empresaId, async () => {
    const [rServ, rCat] = await Promise.all([
      supabase.from('servicos').select('id, categoria, categoria_id').eq('empresa_id', empresaId),
      supabase.from('categorias_servico').select('*').eq('empresa_id', empresaId),
    ]);
    const erro = rServ.error ?? rCat.error;
    if (erro) throw new Error(erro.message);
    return { servicos: (rServ.data ?? []) as CadastroServicos['servicos'], customs: (rCat.data ?? []) as CategoriaCustom[] };
  });
  const membros = useSobDemanda(aba === 'equipe', empresaId, async () => {
    const { data, error } = await supabase.from('empresa_membros').select('id, user_id, user:users(foto_url)').eq('empresa_id', empresaId);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as MembroRow[];
  });
  const carteira = useSobDemanda<Carteira>(aba === 'clientes', empresaId ? `${empresaId}-${hoje}` : '', async () => {
    const base = await carregarBaseClientes(supabase, empresaId);
    const grupos = contarSegmentos(base.clientes, agregarClientes(base.atendimentos, base.extras, base.vendas), hoje);
    return { ativas: grupos.total, grupos };
  });

  // ── Números únicos (mesmas funções do Financeiro, Dashboard e app mobile)
  const dadosPeriodo = useMemo(() => recortarDados(dados, atual), [dados, atual]);
  const kpis    = useMemo(() => calcularKpisFinanceiros(dados, atual),    [dados, atual]);
  const kpisAnt = useMemo(() => calcularKpisFinanceiros(dados, anterior), [dados, anterior]);
  // Concluídos + serviços extras da comanda (linha padrão da exportação da aba Financeiro, igual ao app).
  const linhasAtendimentos = useMemo(() => linhasAtendimentosRelatorio(dadosPeriodo, kpis.mesesComFechamento), [dadosPeriodo, kpis.mesesComFechamento]);

  // Retiradas da dona no período — linha ADITIVA, não muda o "Lucro real".
  const retiradasPeriodo = useMemo(
    () => isOwner && retiradas?.empresaId === empresaId ? retiradasDoPeriodo(retiradas.rows, retiradas.devs, atual) : 0,
    [isOwner, empresaId, retiradas, atual],
  );
  const cartoes = cartoesKpiRelatorio(kpis, kpisAnt, { periodo, isOwner, retiradasPeriodo, fmt: fmtBRL });
  const linhasResumo = linhasResumoFinanceiro(kpis, { isOwner, retiradasPeriodo });

  // ── Rankings (quantidade = concluídos; receita = só sem pacote)
  const rankServicos = useMemo(
    () => rankingAtendimentos(dadosPeriodo.agendamentos, 'servico', dadosPeriodo.servicosExtras)
      .map(r => ({ id: r.chave, nome: r.nome, valor: r.receita, qtd: r.quantidade, pct: r.percentual })),
    [dadosPeriodo],
  );
  // Comissão por profissional: mesma fonte do KPI (linhas de comissoes do período).
  const comPorProf = useMemo(() => comissaoPorProfissional(dadosPeriodo.comissoes), [dadosPeriodo]);
  const rankEquipe = useMemo<PessoaDoPeriodo[]>(() => {
    const perdidos: Record<string, number> = {};
    for (const a of dadosPeriodo.agendamentos) {
      if (a.profissional_id && (a.status === 'cancelado' || a.status === 'faltou')) perdidos[a.profissional_id] = (perdidos[a.profissional_id] ?? 0) + 1;
    }
    return rankingAtendimentos(dadosPeriodo.agendamentos, 'profissional', dadosPeriodo.servicosExtras).map(r => ({
      id: r.chave, nome: r.nome, valor: r.receita, qtd: r.quantidade, comissao: comPorProf[r.chave] ?? 0, perdidos: perdidos[r.chave] ?? 0,
    }));
  }, [dadosPeriodo, comPorProf]);
  const todasClientes = useMemo(
    () => rankingAtendimentos(dadosPeriodo.agendamentos, 'cliente', dadosPeriodo.servicosExtras)
      .map(r => ({ id: r.chave, nome: r.nome, valor: r.receita, qtd: r.quantidade, pct: r.percentual })),
    [dadosPeriodo],
  );
  const rankClientes = todasClientes.slice(0, 10);

  // Fechamento importado só tem totais: detalhamentos mostram apenas os lançamentos ao vivo.
  const notaFechamento = kpis.mesesComFechamento.length > 0 ? (
    <p className="fin-apoio rel-nota-importado">
      Período inclui mês com fechamento importado — detalhamentos mostram só os lançamentos ao vivo.
    </p>
  ) : null;

  const rankDespCat = useMemo(() => rankingDespesasPorCategoria(dadosPeriodo.despesas), [dadosPeriodo]);
  const insumos = useMemo(() => resumoInsumos(estoque.dados?.saidas ?? [], kpis.atendimentos, 10, 'custo'), [estoque.dados, kpis.atendimentos]);
  const aval = useMemo(() => resumoAvaliacoes(avaliacoes.dados ?? []), [avaliacoes.dados]);
  const comissoesPorProf = useMemo(() => comissoesPorProfissional(comissoes), [comissoes]);
  const resumoCom = useMemo(() => resumoComissoes(comissoes), [comissoes]);
  const mapa = useMemo(() => (horarios.dados ? mapaDeHorarios(horarios.dados) : undefined), [horarios.dados]);

  // Notas usam o id do vínculo (empresa_membros); a tela, o da pessoa.
  const extraEquipe = useMemo<ExtraEquipe | undefined>(() => {
    if (!membros.dados || !horarios.dados || !avaliacoes.dados) return undefined;
    const notas: ExtraEquipe['notas'] = {};
    for (const m of membros.dados) {
      const dela = avaliacoes.dados.filter(a => a.profissional_id === m.id);
      if (dela.length > 0) notas[m.user_id] = { media: dela.reduce((s, a) => s + a.nota, 0) / dela.length, qtd: dela.length };
    }
    return { fotos: Object.fromEntries(membros.dados.map(m => [m.user_id, m.user?.foto_url ?? null])), horas: horasPorDiaTrabalhado(horarios.dados), notas };
  }, [membros.dados, horarios.dados, avaliacoes.dados]);

  // ── Marcar comissões como pagas — só as pendentes do período exibido, depois de confirmar
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const aConfirmar = confirmando ? comissoesPorProf.find(p => p.profissionalId === confirmando) : undefined;
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  async function marcarComoPago(profissionalId: string) {
    if (pagandoId || !podePagarComissoes) return;
    const prof = comissoesPorProf.find(p => p.profissionalId === profissionalId);
    if (!empresaId || !prof) return;
    const ids = prof.idsPendentes;
    if (ids.length === 0) return;

    // Sem flip otimista: só marca como paga o que o banco confirmou (mesmo comportamento das outras telas de pagar).
    const marcar = (idsAlvo: string[], status: 'pago') => {
      setComissoes(prev => prev.map(c => idsAlvo.includes(c.id) ? { ...c, status } : c));
      setDados(prev => ({
        ...prev,
        comissoes: prev.comissoes.map(c => idsAlvo.includes(c.id) ? { ...c, status } : c),
      }));
    };
    const req = reqRef.current;
    // pagarComissoes confere as linhas afetadas.
    setPagandoId(profissionalId);
    let r: Awaited<ReturnType<typeof pagarComissoes>>;
    try { r = await pagarComissoes(supabase, empresaId, ids); } finally { setPagandoId(null); setConfirmando(null); continuarEm(`detalhar-${profissionalId}`); }
    // Se o período mudou durante a chamada, a tela já recarregou com o estado do banco.
    if (req === reqRef.current) marcar(r.confirmados, 'pago');
    const confirmados = new Set(r.confirmados);
    const naoConfirmados = ids.filter(id => !confirmados.has(id));
    if (naoConfirmados.length > 0 || r.erro) avisar(r.erro ? `Erro ao atualizar comissões: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL, true);
    else avisar(`Pagamento registrado para ${prof.nome}.`);
  }

  // ── Séries do gráfico (bruto completo, com vendas e taxas; semana no domingo)
  const series = useMemo<SerieDoPeriodo[]>(() => {
    const dias = diasEntre(atual.startDate, atual.endDate) + 1;
    const resumida = serieFaturamento(dados, atual);   // até 10 dias já vem por dia; até 45, por semana
    if (dias <= 10) return [{ passo: 'dia', pontos: resumida }];
    if (dias > MAX_DIAS_NO_GRAFICO) return [{ passo: 'mes', pontos: resumida }];
    return [{ passo: 'dia', pontos: serieFaturamentoPorDia(dados, atual) }, { passo: 'semana', pontos: resumida }];
  }, [dados, atual]);

  // ── Retenção: "retornou" = atendida no período E antes dele (regra única web + mobile)
  const { atendidas: clientesUnicos, retornaram, novas, pctRetorno } = useMemo(
    () => metricasRetorno(dadosPeriodo.agendamentos, historicoClientes),
    [dadosPeriodo, historicoClientes],
  );
  const gastoEmServicos = todasClientes.reduce((s, c) => s + c.valor, 0);

  // ── Período e teclado
  function trocarPeriodo(p: Periodo) { setPeriodo(p); setDeslocamento(0); }
  const temSetas = periodo === 'semana' || periodo === 'mes' || periodo === 'ano';
  // Do mês dá para ver o próximo (já agendado); semana e ano param no atual.
  const podeAvancar = temSetas && deslocamento < (periodo === 'mes' ? 1 : 0);
  const passarAba = (passo: 1 | -1) => setAba(a => {
    const i = ABA_OPTS.findIndex(o => o.key === a);
    return ABA_OPTS[(i + passo + ABA_OPTS.length) % ABA_OPTS.length].key;
  });
  useAtalhos({
    '[': temSetas && (() => setDeslocamento(d => d - 1)),
    ']': podeAvancar && (() => setDeslocamento(d => d + 1)),
    ArrowLeft: () => passarAba(-1),
    ArrowRight: () => passarAba(1),
  });

  // ── Render ────────────────────────────────────────────────────

  /** Linha padrão da aba exibida (mesmos arrays que alimentam a tela). */
  const linhasExportacao: unknown[] =
    aba === 'servicos' ? rankServicos.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor })) :
    aba === 'equipe' ? rankEquipe.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor, comissao: r.comissao })) :
    aba === 'clientes' ? rankClientes.map(r => ({ nome: r.nome, quantidade: r.qtd, valor: r.valor })) :
    aba === 'estoque' ? insumos.ranking.map(r => ({ nome: r.nome, quantidade: r.qtd, custo: r.custo })) :
    aba === 'comissoes' ? comissoes.map(c => ({ profissional: c.profissionalNome, dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm), cliente: c.clienteNome, servico: c.servicoNome, valorAtendimento: c.valorAtendimento, percentual: c.percentual, comissao: c.valorComissao, pago: c.status === 'pago' })) :
    linhasAtendimentos;
  const exportavel = !loading && !erroCarga && aba !== 'avaliacoes';

  // Período que ainda não começou: comparar daria sempre −100%.
  const aindaNaoComecou = atual.startDate > hoje;
  const cartoesDaTela = aindaNaoComecou ? cartoes.map(c => ({ ...c, delta: null })) : cartoes;
  const cartoesFaixa = KPIS_FAIXA.map(id => cartoesDaTela.find(c => c.id === id)).filter((c): c is CartaoKpiRelatorio => !!c);
  const outrosCartoes = cartoesDaTela.filter(c => !KPIS_FAIXA.includes(c.id));
  // Estoque e Avaliações não dependem da carga principal: seguem de pé se ela falhar.
  const semCargaPrincipal = !!erroCarga && aba !== 'estoque' && aba !== 'avaliacoes';

  const assistente = useAssistente();

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      <CabecalhoTela titulo="Relatórios" apoio={periodo === 'geral' && !geral.ini ? 'Desde o primeiro registro' : datasDoPeriodo(atual)}
        acoesTopo={exportavel || assistente.liberado ? <>
          {assistente.liberado && (
            <button type="button" className="as-montar" onClick={() => assistente.abrir()} aria-label="Montar relatório com o Assistente" title="Montar relatório">
              <MessagesSquare size={17} aria-hidden /><span>Montar relatório</span>
            </button>
          )}
          {exportavel && <ExportButton
            disabled={aba === 'estoque' && !estoque.dados}
            variant="icone"
            definicao={definicaoRelatorio(aba, ABA_OPTS.find(a => a.key === aba)?.label ?? '', labelPeriodo)}
            getLinhas={() => linhasExportacao}
          />}
        </> : undefined}
        abas={<SmoothTabs variant="underline" aria-label="Relatórios" tabs={ABAS_DA_TELA} active={aba} onChange={k => setAba(k as Aba)}/>}>
        <PeriodoRelatorio periodo={periodo} limites={atual} onPeriodo={trocarPeriodo}
          onAnterior={() => setDeslocamento(d => d - 1)} onSeguinte={podeAvancar ? () => setDeslocamento(d => d + 1) : null}
          custom={custom} onCustom={setCustom} geral={geral} onGeral={setGeral} inicioRegistros={inicioRegistros}/>
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/>
          <span>Erro ao carregar o relatório: {erroCarga}</span>
          <button type="button" className="cmd-botao pequeno" onClick={tentarDeNovo}>Tentar de novo</button>
        </div>
      )}

      {!semCargaPrincipal && (
        <div key={aba} className="rel-aba">
          {aba === 'financeiro' && (
            <AbaGeral carregando={loading} numeros={cartoesFaixa} outros={outrosCartoes} series={series} hoje={hoje} fimPeriodo={atual.endDate}
              avisoExtras={avisoExtras} notaFechamento={notaFechamento} notaBruto={kpis.mesesComFechamento.length > 0 ? notaAvulsasNoFechamento(kpis) : null}
              resumo={linhasResumo} despesas={rankDespCat} formas={formasDoPeriodo(dadosPeriodo.pagamentos)}
              servicos={rankServicos.map(s => ({ chave: s.id, nome: s.nome, apoio: s.qtd > 0 ? `${s.qtd} atend.` : 'serviço extra', valor: fmtBRL(s.valor), parte: s.pct }))}
              horarios={{ dados: mapa, erro: horarios.erro, repetir: horarios.repetir }}
              agendadas={agendadas && {
                ...agendadas.atual, rotuloDelta: ROTULO_COMPARACAO[periodo],
                delta: periodo === 'geral' ? null : variacaoPercentual(agendadas.atual.clientes, agendadas.anterior.clientes),
              }}
              onDia={dia => router.push(`/agenda?dia=${dia}`)} onServicos={() => setAba('servicos')}/>
          )}
          {aba === 'servicos' && <AbaServicos carregando={loading} servicos={rankServicos} bruto={kpis.bruto} cadastro={cadastro} notaFechamento={notaFechamento}/>}
          {aba === 'equipe' && (
            <AbaEquipe carregando={loading} pessoas={rankEquipe} totalComissoes={kpis.comissoes} notaFechamento={notaFechamento}
              extra={{
                dados: extraEquipe, erro: membros.erro ?? horarios.erro ?? avaliacoes.erro,
                repetir: () => { for (const x of [membros, horarios, avaliacoes]) if (x.erro) x.repetir(); },
              }}/>
          )}
          {aba === 'clientes' && (
            <AbaClientes carregando={loading} clientes={rankClientes} carteira={carteira}
              numeros={[
                { l: 'Clientes atendidas', v: String(clientesUnicos) },
                { l: 'Retornaram', v: String(retornaram), a: 'já tinham vindo antes' },
                { l: 'Novas', v: String(novas), a: 'primeira visita' },
                { l: 'Taxa de retorno', v: clientesUnicos > 0 ? `${pctRetorno}%` : '—' },
                { l: 'Sumidas +60d', v: sumidas == null ? '—' : String(sumidas), a: 'no fim do período', tom: sumidas ? 'ambar' as const : undefined },
                { l: 'Gasto por cliente', v: clientesUnicos > 0 ? fmtBRL(gastoEmServicos / clientesUnicos) : '—', a: 'em serviços' },
              ].map(x => ({ rotulo: x.l, valor: x.v, apoio: x.a, tom: x.tom }))}/>
          )}
          {aba === 'estoque' && (
            <AbaEstoque dados={estoque.dados && !loading ? { insumos, vendidos: estoque.dados.vendidos, produtos: estoque.dados.produtos } : undefined}
              erro={estoque.erro} repetir={estoque.repetir} podeAbrirEstoque={permissoes.pode('estoque.acessar')}/>
          )}
          {aba === 'comissoes' && (
            <AbaComissoes carregando={loading} profissionais={comissoesPorProf} resumo={resumoCom} podePagar={podePagarComissoes}
              pagandoId={pagandoId} onPagar={setConfirmando}/>
          )}
          {aba === 'avaliacoes' && <AbaAvaliacoes key={chave} avaliacoes={avaliacoes.dados} resumo={aval} erro={avaliacoes.erro} repetir={avaliacoes.repetir}/>}
        </div>
      )}

      <ConfirmDialog open={!!aConfirmar} variant="warning" title="Confirmar pagamento" confirmLabel="Confirmar pagamento" loading={pagandoId !== null}
        message={aConfirmar ? textoConfirmarPagamento(aConfirmar.nome, valoresOcultos ? 'o valor pendente' : fmtBRL(aConfirmar.pendente), labelPeriodo) : ''}
        onConfirm={() => aConfirmar && marcarComoPago(aConfirmar.profissionalId)} onCancel={() => setConfirmando(null)}/>
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
