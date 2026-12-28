'use client';

/**
 * @file financeiro/page.tsx
 * O dinheiro do mês (e, em Geral, de qualquer período). Carga, ações e abas; cada aba é um arquivo.
 *
 * ## Abas
 * - Resumo      — números do mês, "De onde veio e para onde foi", vencimentos, seis meses e formas
 * - Calendário  — o que entrou, saiu e vence em cada dia
 * - Despesas    — as que costumam se repetir, busca, filtros e "Pagar" com Desfazer
 * - Retiradas   — só a dona: retiradas, empréstimos e devoluções
 * - Taxas       — reserva e cancelamento: "Recebi" e "Dispensar"
 * - Geral       — total de um intervalo e mês a mês (components/financeiro/VisaoGeralFinanceiro)
 *
 * Todos os números vêm de @shared/kpis-financeiros (as mesmas funções do app
 * mobile, do Dashboard e dos Relatórios), sobre as linhas trazidas por
 * @shared/kpis-financeiros-consultas. Regras: ver o cabeçalho de
 * shared/kpis-financeiros.ts. Datas do mês em Brasília (@shared/periodos).
 *
 * ## Teclado
 * D lançar, / buscar despesa, [ e ] trocam o mês; setas andam pelas listas (README, Teclado).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, CalendarDays, Landmark, PieChart, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { AvisoTela, type AvisoDeTela } from '@/components/AvisoTela';
import { BotaoCriar, CabecalhoTela } from '@/components/CabecalhoTela';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { ExportButton } from '@/components/ExportButton';
import { VisaoGeralFinanceiro } from '@/components/financeiro/VisaoGeralFinanceiro';
import { linhasDemonstrativo } from '@/components/financeiro/demonstrativo';
import { usePermissoes } from '@/components/PermissoesProvider';
import { SeletorMes } from '@/components/SeletorMes';
import { SmoothTabs } from '@/components/SmoothTabs';
import { percorrerItens } from '@/lib/atalhosTeclado';
import { createClient } from '@/lib/supabase/client';
import { useAtalhos } from '@/lib/useAtalhos';
import {
  buildDespesaPagamentoUpdate, chaveDespesa, fimDoMesAnterior, formatValorMonetarioInput, montarLancamentosRecorrentes,
  recorrentesParaLancarNoMes, textoLancamentoRecorrentes, type DespesaRecorrenteTemplate,
} from '@shared/despesas';
import {
  carregarChavesPuladas, carregarHistoricoRecorrentesMensais, encerrarSerieRecorrente, lancarRecorrentesMensais, pularMesRecorrente,
} from '@shared/despesas-consultas';
import { mensagemErroBanco } from '@shared/erros';
import { definicaoDespesas } from '@shared/exportacao/financeiro';
import { getFechamentoForMonth } from '@shared/fechamentos-mensais';
import {
  DADOS_VAZIOS, KPIS_ZERADOS, calcularKpisFinanceiros, evolucaoMensal, listarRetiradasDoPeriodo, notaAvulsasNoFechamento,
  recortarDados, retiradasDoPeriodo, type DadosFinanceiros, type KpisFinanceiros, type PontoEvolucao,
} from '@shared/kpis-financeiros';
import { carregarDadosFinanceiros, carregarRetiradas, filtroDespesasDoMes } from '@shared/kpis-financeiros-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';
import { chaveMesBRT, hojeBRT, limitesMes, rotuloMesAno, somarMeses, uniaoLimites } from '@shared/periodos';
import { avisoExtrasSoProprias } from '@shared/permissoes';
import {
  saldoDevedorTotal, somaDevolucoesPorRetirada, type RetiradaSociaDevolucaoRow, type RetiradaSociaRow,
} from '@shared/retiradas-socia';
import { carregarSaldoEmAberto } from '@shared/saldo-cliente-consultas';
import { colunaCobrarTaxaExiste } from '@shared/taxas-atendimento';
import type { RetiradaSocia, RetiradaSociaDevolucao, TaxaCancelamento, TaxaReserva } from '@/types';
import { CalendarioFinanceiro } from './CalendarioFinanceiro';
import { EditarDespesaGaveta, LancarGaveta } from './DespesaGaveta';
import { DespesasFinanceiro } from './DespesasFinanceiro';
import { GraficosDespesasSkeleton, KpisFinanceiroSkeleton } from './FinanceiroSkeleton';
import type { AcoesDespesa } from './LinhaDespesa';
import { ResumoFinanceiro } from './ResumoFinanceiro';
import { RetiradaGaveta } from './RetiradaGaveta';
import { RetiradasFinanceiro } from './RetiradasFinanceiro';
import { TaxasFinanceiro } from './TaxasFinanceiro';
import { formasDoPeriodo, type Despesa, type FormaDoMes } from './tipos';

const supabase = createClient();

type Aba = 'resumo' | 'calendario' | 'despesas' | 'retiradas' | 'taxas' | 'geral';
type Taxa = TaxaReserva | TaxaCancelamento;
type Recorrente = DespesaRecorrenteTemplate & { id?: string };
type GavetaAberta =
  | { tipo: 'lancar'; inicial: 'despesa' | 'retirada' }
  | { tipo: 'despesa'; despesa: Despesa; jaPaga?: boolean }
  | { tipo: 'retirada'; id: string };
type Confirmacao = { titulo: string; mensagem: string; botao: string; agir: () => Promise<void> };

const MESES_GRAFICO = 6;

/** Seis meses até o atual; ao abrir um mês fora dessa janela, os seis até ele. Assim as barras não andam a cada toque. */
function mesesDoGrafico(chave: string): string[] {
  const atual = chaveMesBRT(new Date());
  const fim = chave <= atual && chave > somarMeses(atual, -MESES_GRAFICO) ? atual : chave;
  return Array.from({ length: MESES_GRAFICO }, (_, i) => somarMeses(fim, i - MESES_GRAFICO + 1));
}

export default function FinanceiroPage() {
  const { empresaId } = useEmpresaAtiva();
  // As permissões já vêm resolvidas do servidor (contexto), então a 1ª carga não precisa esperar.
  const permissoes = usePermissoes();
  const { pode } = permissoes;
  const isOwner = pode('dona');
  const podeDespesas = pode('despesas.gerenciar');
  const podeMarcarTaxas = pode('taxas.marcar_pagas');
  // Quem só vê as próprias comandas vê só os próprios serviços extras (RLS de comanda_itens).
  const avisoExtras = avisoExtrasSoProprias(permissoes);

  const [aba, setAba] = useState<Aba>('resumo');
  /** Mês exibido, 'yyyy-MM' em Brasília. */
  const [mes, setMes] = useState(() => chaveMesBRT(new Date()));

  // Contador de requisições: respostas de cargas antigas (mês trocado rápido) são descartadas.
  const reqRef = useRef(0);
  // O que os números na tela mostram. Mês (ou empresa) diferente do escolhido = ainda carregando.
  const chaveCarga = `${empresaId}|${mes}|${isOwner}`;
  const [carregada, setCarregada] = useState<string | null>(null);
  const loading = carregada !== chaveCarga;
  const [erro, setErro] = useState<string | null>(null);
  const erroCarga = loading ? null : erro;

  // Dados
  const [dados, setDados] = useState<DadosFinanceiros>(DADOS_VAZIOS);
  const [kpis, setKpis] = useState<KpisFinanceiros>(KPIS_ZERADOS);
  const [kpisAnt, setKpisAnt] = useState<KpisFinanceiros>(KPIS_ZERADOS);
  const [formas, setFormas] = useState<FormaDoMes[]>([]);
  const [evolucao, setEvolucao] = useState<PontoEvolucao[]>([]);
  const [despesas, setDespesas] = useState<Despesa[]>([]);
  const [taxasCancelamento, setTaxasCancelamento] = useState<TaxaCancelamento[]>([]);
  const [taxasReserva, setTaxasReserva] = useState<TaxaReserva[]>([]);
  const [retiradasTodas, setRetiradasTodas] = useState<RetiradaSocia[]>([]);
  const [retiradasDevs, setRetiradasDevs] = useState<RetiradaSociaDevolucao[]>([]);
  const [recorrentesParaLancar, setRecorrentesParaLancar] = useState<Recorrente[]>([]);
  const [historicoMensal, setHistoricoMensal] = useState<Recorrente[]>([]);
  // Saldo de clientes em aberto (hoje, não depende do mês): já recebido, ainda falta atender. null = sem dado.
  const [saldoEmAberto, setSaldoEmAberto] = useState<number | null>(null);
  // "Dispensar" só existe com a migration 091 (coluna agendamentos.cobrar_taxa_cancelamento), igual ao app.
  const [temColunaCobrar, setTemColunaCobrar] = useState(false);

  // Ações
  const [gaveta, setGaveta] = useState<GavetaAberta | null>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [pagandoId, setPagandoId] = useState<string | null>(null);
  const [taxaOcupada, setTaxaOcupada] = useState<string | null>(null);
  const [lancandoRec, setLancandoRec] = useState(false);
  const [aviso, setAviso] = useState<AvisoDeTela | null>(null);
  const campoBusca = useRef<HTMLInputElement>(null);

  const avisar = (texto: string, extra?: Pick<AvisoDeTela, 'erro' | 'desfazer'>) => setAviso({ chave: Date.now(), texto, ...extra });
  const falhar = (texto: string) => avisar(texto, { erro: true });

  useEffect(() => { colunaCobrarTaxaExiste(supabase).then(setTemColunaCobrar).catch(() => setTemColunaCobrar(false)); }, []);

  useEffect(() => {
    if (!empresaId) return;
    let vivo = true;
    carregarSaldoEmAberto(supabase, empresaId).then(v => { if (vivo) setSaldoEmAberto(v); }).catch(() => { if (vivo) setSaldoEmAberto(null); });
    return () => { vivo = false; };
  }, [empresaId]);

  // Uma gravação relê o mês que está na tela, inclusive se a pessoa já mudou de mês (ex.: "Desfazer").
  const [revisao, setRevisao] = useState(0);
  /** Quem espera a releitura terminar. */
  const esperando = useRef<(() => void)[]>([]);
  /** Relê sem trocar a tela pelo esqueleto; termina quando os números novos chegam. */
  function recarregar() {
    return new Promise<void>(pronto => {
      esperando.current.push(pronto);
      setRevisao(n => n + 1);
    });
  }
  function tentarDeNovo() {
    setCarregada(null);
    void recarregar();
  }

  useEffect(() => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    async function carregar() {
      const periodo = limitesMes(mes);
      const mesAnterior = limitesMes(somarMeses(mes, -1));
      const meses = mesesDoGrafico(mes);

      try {
        const [novos, despLista, historico, taxasLista, reservaLista, retiradasDados, chavesPuladas] = await Promise.all([
          // Números do mês, do mês anterior e dos 6 meses do gráfico: uma busca só.
          carregarDadosFinanceiros(supabase, empresaId,
            uniaoLimites(uniaoLimites(limitesMes(meses[0]), limitesMes(meses[meses.length - 1])), uniaoLimites(mesAnterior, periodo))),
          // Lista de despesas do mês (pendentes + pagas)
          supabase.from('despesas').select('*')
            .eq('empresa_id', empresaId)
            .or(filtroDespesasDoMes(periodo))
            .order('status').order('data_vencimento'),
          // Histórico das recorrentes mensais (paginado, regra única de shared)
          carregarHistoricoRecorrentesMensais(supabase, empresaId, periodo.startDate),
          // Lista de taxas de cancelamento do mês (pendentes + pagas)
          supabase.from('taxas_cancelamento')
            .select('*, cliente:clientes(nome)')
            .eq('empresa_id', empresaId)
            .neq('status', 'cancelada')
            .gte('created_at', periodo.startIso).lte('created_at', periodo.endIso)
            .order('status').order('created_at'),
          // Lista de taxas de reserva do mês. 'cancelada' fica de fora: é o estado
          // terminal das taxas encerradas pelo trigger quando o atendimento acontece
          // (migration 061) — não é cobrança nem dívida.
          supabase.from('taxas_reserva')
            .select('*, cliente:clientes(nome)')
            .eq('empresa_id', empresaId)
            .neq('status', 'cancelada')
            .gte('created_at', periodo.startIso).lte('created_at', periodo.endIso)
            .order('status').order('created_at'),
          // Retiradas/empréstimos da dona — só o owner enxerga (RLS + guarda de UI).
          isOwner
            ? carregarRetiradas(supabase, empresaId)
            : Promise.resolve({ rows: [] as RetiradaSociaRow[], devs: [] as RetiradaSociaDevolucaoRow[] }),
          // Séries marcadas "pular" neste mês (erro de carga aborta: sem isso a lista sugeriria de novo).
          carregarChavesPuladas(supabase, empresaId, periodo.startDate),
        ]);

        if (req !== reqRef.current) return;   // resposta velha: outra carga já começou

        // Erro em qualquer consulta direta aborta a carga: sem isso, despesas do mês
        // viram [] e "Costuma se repetir" proporia duplicar todas as recorrentes.
        for (const r of [despLista, taxasLista, reservaLista]) {
          if (r.error) throw r.error;
        }

        const doMes = recortarDados(novos, periodo);
        // O que cai na conta por forma: o líquido já gravado no pagamento (sem taxa, é o próprio valor).
        const lista = (despLista.data ?? []) as Despesa[];

        setDados(novos);
        setKpis(calcularKpisFinanceiros(novos, periodo));
        setKpisAnt(calcularKpisFinanceiros(novos, mesAnterior));
        setFormas(formasDoPeriodo(doMes.pagamentos));
        setEvolucao(evolucaoMensal(novos, meses));
        setTaxasCancelamento((taxasLista.data ?? []) as TaxaCancelamento[]);
        setTaxasReserva((reservaLista.data ?? []) as TaxaReserva[]);
        setDespesas(lista);
        // Sugestão de recorrentes: regra única (shared/despesas). Só chega aqui se a lista
        // de despesas do mês veio sem erro — com erro, nada é proposto.
        setRecorrentesParaLancar(recorrentesParaLancarNoMes(historico, lista, periodo.startDate, chavesPuladas));
        setHistoricoMensal(historico);
        setRetiradasTodas(retiradasDados.rows as RetiradaSocia[]);
        setRetiradasDevs(retiradasDados.devs as RetiradaSociaDevolucao[]);
        setErro(null);
      } catch (e) {
        if (req !== reqRef.current) return;
        // Não deixa números do mês anterior na tela: zera tudo que depende do mês.
        setKpis(KPIS_ZERADOS); setKpisAnt(KPIS_ZERADOS); setDados(DADOS_VAZIOS);
        setFormas([]); setEvolucao([]);
        setDespesas([]); setTaxasCancelamento([]); setTaxasReserva([]);
        setRecorrentesParaLancar([]); setHistoricoMensal([]);
        setRetiradasTodas([]); setRetiradasDevs([]);
        setErro((e as Error).message || 'erro desconhecido');
      }

      if (req !== reqRef.current) return;
      setCarregada(chaveCarga);
      esperando.current.splice(0).forEach(pronto => pronto());
    }

    void carregar();
    return () => { reqRef.current += 1; };
  }, [empresaId, mes, isOwner, chaveCarga, revisao]);

  /** Gravou numa gaveta: fecha, avisa e relê. */
  function salvo(mensagem: string) {
    setGaveta(null);
    avisar(mensagem);
    recarregar();
  }

  /**
   * "Pagar" direto (padrão do dono, 2026-12): marca a despesa como paga hoje (Brasília) com o valor
   * cadastrado, sem janela, e mostra "Desfazer" por alguns segundos. Valor ou data diferentes: abrir a despesa.
   */
  async function pagarDireto(d: Despesa) {
    if (pagandoId) return;
    const payload = buildDespesaPagamentoUpdate(hojeBRT(), formatValorMonetarioInput(Number(d.valor)));
    if (!payload) { setGaveta({ tipo: 'despesa', despesa: d, jaPaga: true }); return; }
    setPagandoId(d.id);
    // .select('id'): RLS recusando o UPDATE devolve 0 linhas sem erro (sucesso falso).
    const { data: pagas, error } = await supabase.from('despesas').update(payload)
      .eq('id', d.id).eq('status', 'pendente').select('id');
    setPagandoId(null);
    if (error) { falhar(error.message); return; }
    if (!pagas || pagas.length === 0) { falhar('Não foi possível pagar: a despesa mudou ou você não tem permissão.'); recarregar(); return; }
    setDespesas(lista => lista.map(x => (x.id === d.id ? { ...x, status: 'pago', data_pagamento: hojeBRT() } : x)));
    avisar(`${d.descricao} paga: ${fmtBRL(Number(d.valor))}.`, { desfazer: () => desfazerPagamento(d) });
    recarregar();
  }

  async function desfazerPagamento(d: Despesa) {
    const { data: voltou, error } = await supabase.from('despesas')
      .update({ status: 'pendente', data_pagamento: null, valor: d.valor })
      .eq('id', d.id).eq('status', 'pago').select('id');
    if (error || !voltou || voltou.length === 0) falhar(error?.message ?? 'Não foi possível desfazer o pagamento.');
    recarregar();
  }

  async function lancarRecorrentes() {
    if (!empresaId || erroCarga || loading || lancandoRec || recorrentesParaLancar.length === 0) return;
    setLancandoRec(true);
    const linhas = montarLancamentosRecorrentes(recorrentesParaLancar, empresaId, mes);
    try {
      // Reconsulta o mês antes de inserir e descarta as que já existem (toque duplo / app em paralelo).
      const { inseridas, jaExistiam } = await lancarRecorrentesMensais(supabase, empresaId, mes, linhas);
      avisar(textoLancamentoRecorrentes({ inseridas, jaExistiam }));
    } catch (e) {
      falhar(`Erro ao lançar as despesas recorrentes: ${(e as Error).message}`);
    }
    // Só libera o botão depois da releitura: a lista antiga na tela permitiria lançar de novo.
    await recarregar();
    setLancandoRec(false);
  }

  /** "Pular este mês" ou "Encerrar série" de uma das que costumam se repetir. */
  async function descartarRecorrente(t: Recorrente, acao: 'pular' | 'encerrar') {
    if (!empresaId || erroCarga || loading || lancandoRec) return;
    setLancandoRec(true);
    const inicioMes = limitesMes(mes).startDate;
    try {
      if (acao === 'pular') await pularMesRecorrente(supabase, empresaId, chaveDespesa(t), inicioMes);
      else if (t.id) await encerrarSerieRecorrente(supabase, empresaId, t.id, fimDoMesAnterior(inicioMes));
      avisar(acao === 'pular' ? `${t.descricao} não será sugerida em ${nomeDoMes}.` : `Série "${t.descricao}" encerrada.`);
    } catch (e) {
      falhar(`Erro: ${(e as Error).message}`);
    }
    await recarregar();
    setLancandoRec(false);
  }

  function pedirDescarte(t: Recorrente, acao: 'pular' | 'encerrar') {
    if (acao === 'pular') { descartarRecorrente(t, 'pular'); return; }
    setConfirmacao({
      titulo: `Encerrar "${t.descricao}"?`,
      mensagem: 'Ela não será mais sugerida nos meses seguintes (lançamentos já feitos continuam).',
      botao: 'Encerrar série',
      agir: () => descartarRecorrente(t, 'encerrar'),
    });
  }

  async function receberTaxa(tipo: 'reserva' | 'cancelamento', taxa: Taxa, metodo: string | null) {
    if (taxaOcupada) return;
    const tabela = tipo === 'reserva' ? 'taxas_reserva' : 'taxas_cancelamento';
    setTaxaOcupada(taxa.id);
    // `.select()` não é decoração: o RLS de UPDATE das duas tabelas só libera quem tem
    // 'taxas.marcar_pagas'. Sem ele, um toque sem permissão não atualiza nada e o Postgres
    // devolve sucesso com zero linhas: a taxa continuava pendente e nenhuma mensagem aparecia.
    const { data, error } = await supabase.from(tabela)
      .update({ status: 'pago', paga_em: new Date().toISOString(), metodo })
      .eq('id', taxa.id)
      .select('id');
    setTaxaOcupada(null);
    if (error) { falhar(`Erro ao marcar ${tipo === 'reserva' ? 'taxa de reserva' : 'taxa'} como paga: ${error.message}`); return; }
    if (!data || data.length === 0) {
      falhar(`Você não tem permissão para marcar taxas${tipo === 'reserva' ? ' de reserva' : ''} como pagas. Peça a um gestor.`);
      return;
    }
    avisar(`Taxa de ${taxa.cliente?.nome ?? 'cliente'} recebida: ${fmtBRL(Number(taxa.valor))}.`, {
      desfazer: async () => {
        const { data: voltou, error: erro } = await supabase.from(tabela)
          .update({ status: 'pendente', paga_em: null, metodo: null })
          .eq('id', taxa.id).eq('status', 'pago').select('id');
        if (erro || !voltou || voltou.length === 0) falhar(erro?.message ?? 'Não foi possível desfazer o recebimento.');
        recarregar();
      },
    });
    await recarregar();
  }

  /**
   * "Dispensar" uma taxa de cancelamento pendente: desliga `cobrar_taxa_cancelamento` no atendimento e o
   * trigger (migration 091) encerra a taxa. `.select('id')` + conferência de linhas: o RLS de UPDATE em
   * `agendamentos` recusa sem erro (0 linhas), e sem a 091 a coluna não existe (erro do banco).
   */
  async function dispensarTaxaCancelamento(taxa: TaxaCancelamento) {
    if (!empresaId) return;
    const { data, error } = await supabase.from('agendamentos')
      .update({ cobrar_taxa_cancelamento: false })
      .eq('id', taxa.agendamento_id)
      .eq('empresa_id', empresaId)
      .select('id');
    if (error) { falhar(mensagemErroBanco(error, 'dispensar a taxa')); return; }
    if (!data || data.length === 0) {
      falhar('Você não tem permissão para dispensar esta taxa. Peça a um gestor.');
      return;
    }
    avisar('Taxa dispensada.');
    await recarregar();
  }

  function pedirDispensa(taxa: TaxaCancelamento) {
    setConfirmacao({
      titulo: `Dispensar a taxa de cancelamento de ${fmtBRL(Number(taxa.valor))}?`,
      mensagem: `${taxa.cliente?.nome ?? 'A cliente'} não será cobrada, e a taxa sai desta lista.`,
      botao: 'Dispensar',
      agir: () => dispensarTaxaCancelamento(taxa),
    });
  }

  async function confirmar() {
    if (!confirmacao) return;
    setConfirmando(true);
    await confirmacao.agir();
    setConfirmando(false);
    setConfirmacao(null);
  }

  // ── Números e recortes do mês ─────────────────────────────────
  const nomeDoMes = rotuloMesAno(mes).split(' ')[0].toLowerCase();
  const pendentes = despesas.filter(d => d.status === 'pendente');
  const taxasPendentes = [...taxasReserva, ...taxasCancelamento].filter(t => t.status === 'pendente').length;
  const importado = kpis.mesesComFechamento.length > 0;

  // Retiradas/empréstimos da dona. "A dona deve" é saldo HISTÓRICO (todas as
  // retiradas); a lista e o total do mês são recortes do mês exibido.
  const periodo = useMemo(() => limitesMes(mes), [mes]);
  const devolvido = useMemo(() => somaDevolucoesPorRetirada(retiradasDevs), [retiradasDevs]);
  const retiradasMes = retiradasDoPeriodo(retiradasTodas, retiradasDevs, periodo);

  // Demonstrativo do mês (mesmos números do app/Dashboard/Relatórios); com retiradas, termina em "Após retiradas".
  const linhas = linhasDemonstrativo(kpis, {
    importado: importado ? getFechamentoForMonth(dados.fechamentos, mes)?.receitaBruta ?? 0 : 0,
    retiradas: isOwner ? retiradasMes : 0,
    resultado: 'Lucro do mês',
  });
  const notas = [notaAvulsasNoFechamento(kpis), avisoExtras].filter((n): n is string => !!n);

  const acoesDespesa: AcoesDespesa = {
    podeEditar: podeDespesas,
    pagandoId,
    historico: historicoMensal,
    onAbrir: d => setGaveta({ tipo: 'despesa', despesa: d }),
    onPagar: pagarDireto,
  };
  const abrirRetirada = (r: RetiradaSocia) => setGaveta({ tipo: 'retirada', id: r.id });
  const retiradaAberta = gaveta?.tipo === 'retirada' ? retiradasTodas.find(r => r.id === gaveta.id) : undefined;

  const podeLancar = !!empresaId && (podeDespesas || isOwner);
  const lancar = () => setGaveta({ tipo: 'lancar', inicial: !podeDespesas || (isOwner && aba === 'retiradas') ? 'retirada' : 'despesa' });
  const trocarMes = (passo: number) => setMes(m => somarMeses(m, passo));
  const mostrarRecorrentes = !loading && !erroCarga && recorrentesParaLancar.length > 0;

  useAtalhos({
    d: aba !== 'geral' && podeLancar && lancar,
    '/': aba !== 'geral' && !loading && !erroCarga && (() => {
      if (aba !== 'despesas') flushSync(() => setAba('despesas'));
      campoBusca.current?.focus();
    }),
    '[': aba !== 'geral' && (() => trocarMes(-1)),
    ']': aba !== 'geral' && (() => trocarMes(1)),
  });

  const conta = (n: number) => !loading && n > 0 && <span className="es-conta">{n}</span>;
  const abas = [
    { key: 'resumo', label: 'Resumo', icon: PieChart },
    { key: 'calendario', label: 'Calendário', icon: CalendarDays },
    { key: 'despesas', label: <>Despesas {conta(pendentes.length)}</>, icon: Receipt },
    ...(isOwner ? [{ key: 'retiradas', label: 'Retiradas', icon: Wallet }] : []),
    { key: 'taxas', label: <>Taxas {conta(taxasPendentes)}</>, icon: ShieldCheck },
    { key: 'geral', label: 'Geral', icon: Landmark },
  ];

  return (
    <div className="bm-page" onKeyDown={e => percorrerItens(e)}>
      {/* Exportar e o olho no canto; na linha 2, o mês e "Lançar" por último. */}
      <CabecalhoTela titulo="Financeiro"
        apoio={aba === 'geral' ? 'O dinheiro do estúdio no período que você escolher'
          : `O dinheiro de ${nomeDoMes}${mes === chaveMesBRT(new Date()) ? ', até hoje' : ''}`}
        acoesTopo={aba !== 'geral' && (
          <ExportButton
            disabled={loading || !!erroCarga}
            variant="icone"
            definicao={definicaoDespesas(mes)}
            getLinhas={() => despesas.map(d => ({ descricao: d.descricao, categoria: d.categoria ?? null, valor: d.valor, vencimento: d.data_vencimento ?? null, pagamento: d.data_pagamento ?? null, pago: d.status === 'pago', recorrente: !!d.recorrente }))}
          />
        )}
        abas={<SmoothTabs variant="underline" aria-label="Partes do Financeiro" tabs={abas} active={aba} onChange={k => setAba(k as Aba)}/>}>
        {aba !== 'geral' && <>
          <SeletorMes rotulo={rotuloMesAno(mes)} onAnterior={() => trocarMes(-1)} onSeguinte={() => trocarMes(1)}/>
          <span className="flex-1"/>
          {podeLancar && <BotaoCriar rotulo="Lançar" onClick={lancar}/>}
        </>}
      </CabecalhoTela>

      {aba === 'geral' ? (
        empresaId && <VisaoGeralFinanceiro empresaId={empresaId} onAbrirMes={m => { setMes(m); setAba('resumo'); }}/>
      ) : erroCarga ? (
        <div role="alert" className="cmd-aviso erro">
          <AlertCircle size={18}/>
          <span>Não foi possível carregar o financeiro deste mês: {erroCarga}</span>
          <button type="button" className="cmd-botao pequeno" onClick={tentarDeNovo}>Tentar de novo</button>
        </div>
      ) : loading ? (
        <>
          <KpisFinanceiroSkeleton />
          <GraficosDespesasSkeleton />
        </>
      ) : (
        <div key={`${aba}-${mes}`} className="bm-stagger">
          {aba === 'resumo' && (
            <ResumoFinanceiro chave={mes} kpis={kpis} kpisAnt={kpisAnt} linhas={linhas} evolucao={evolucao} formas={formas}
              pendentes={pendentes} saldoEmAberto={saldoEmAberto} notas={notas} acoes={acoesDespesa}
              onMes={setMes} onDespesas={() => setAba('despesas')}
              destinos={{
                despesas: () => setAba('despesas'), taxas: () => setAba('taxas'), comissoes: '/comissoes',
                ...(isOwner ? { retiradas: () => setAba('retiradas') } : {}),
                ...(pode('vendas.acessar') ? { vendas: '/vendas' } : {}),
              }}/>
          )}
          {aba === 'calendario' && (
            <CalendarioFinanceiro chave={mes} dados={dados} importado={importado} despesas={despesas} acoes={acoesDespesa}
              retiradas={retiradasTodas} devolucoes={retiradasDevs} onRetirada={abrirRetirada}/>
          )}
          {aba === 'despesas' && (
            <DespesasFinanceiro despesas={despesas} recorrentes={mostrarRecorrentes ? recorrentesParaLancar : []} lancando={lancandoRec}
              acoes={acoesDespesa} campoBusca={campoBusca} onLancarTodas={lancarRecorrentes} onDescartar={pedirDescarte}
              onNova={() => setGaveta({ tipo: 'lancar', inicial: 'despesa' })}/>
          )}
          {aba === 'retiradas' && isOwner && (
            <RetiradasFinanceiro retiradas={listarRetiradasDoPeriodo(retiradasTodas, periodo)} todas={retiradasTodas} devolvido={devolvido}
              aDonaDeve={saldoDevedorTotal(retiradasTodas, devolvido)} retiradasMes={retiradasMes} nomeDoMes={nomeDoMes}
              onAbrir={abrirRetirada} onNova={() => setGaveta({ tipo: 'lancar', inicial: 'retirada' })}/>
          )}
          {aba === 'taxas' && (
            <TaxasFinanceiro reserva={taxasReserva} cancelamento={taxasCancelamento} podeMarcarTaxas={podeMarcarTaxas}
              temColunaCobrar={temColunaCobrar} ocupada={taxaOcupada} onReceber={receberTaxa} onDispensar={pedirDispensa}/>
          )}
        </div>
      )}

      {gaveta?.tipo === 'lancar' && empresaId && (
        <LancarGaveta empresaId={empresaId} inicial={gaveta.inicial} podeDespesa={podeDespesas} podeRetirada={isOwner}
          onClose={() => setGaveta(null)} onSalvo={salvo}/>
      )}
      {gaveta?.tipo === 'despesa' && (
        <EditarDespesaGaveta key={gaveta.despesa.id} despesa={gaveta.despesa} jaPaga={gaveta.jaPaga} onClose={() => setGaveta(null)} onSalvo={salvo}/>
      )}
      {retiradaAberta && empresaId && (
        <RetiradaGaveta key={retiradaAberta.id} empresaId={empresaId} retirada={retiradaAberta}
          devolucoes={retiradasDevs.filter(d => d.retirada_id === retiradaAberta.id)}
          onClose={() => setGaveta(null)} onSalvo={salvo} onMudou={m => { avisar(m); recarregar(); }}/>
      )}
      {confirmacao && (
        <ConfirmDialog open title={confirmacao.titulo} message={confirmacao.mensagem} confirmLabel={confirmacao.botao}
          variant="warning" loading={confirmando} onConfirm={confirmar} onCancel={() => setConfirmacao(null)}/>
      )}
      <AvisoTela aviso={aviso} sair={() => setAviso(null)}/>
    </div>
  );
}
