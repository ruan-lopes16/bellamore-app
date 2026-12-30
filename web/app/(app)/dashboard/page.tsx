import { getAppContext } from '@/lib/auth/server-context';
import { obterPerfil } from '@/lib/auth/perfil';
import { atendimentosDoPainel, CAMPOS_ATENDIMENTO, carregarExtrasDoDia, type LinhaAtendimento } from './atendimentos';
import { DiaNoEstudio } from './DiaNoEstudio';
import { ParaResolver } from './ParaResolver';
import { pode } from '@/lib/permissions';
import DashboardProfissionalView from './DashboardProfissionalView';
import { TrocaMesProvider, NavegacaoMes, ConteudoMes } from './TrocaMes';
import { IconeWhats } from '@/components/IconeWhats';
import { carregarMetaDoMes } from '@shared/metas-mensais';
import Link from 'next/link';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import {
  CalendarPlus, ArrowUp, ArrowDown, ChevronRight, Cake,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { somaDevolucoesPorRetirada, saldoDevedorTotal } from '@shared/retiradas-socia';
import type { RetiradaSociaRow, RetiradaSociaDevolucaoRow } from '@shared/retiradas-socia';
import {
  chaveDiaBRT, hojeBRT, limitesMes, limitesDias, uniaoLimites, horaBRT, rotuloDataHoraBRT, somarDias,
} from '@shared/periodos';
import {
  navegacaoMesDashboard, clientesParaReconquistar, aniversariantesProximos, resumoComandasNaoFechadas,
  progressoMetaEmpresa, rotuloProgressoMeta, cartoesKpiDashboard, projecaoDoMes, variacaoMesmoTrecho,
} from '@shared/dashboard';
import {
  aplicarFiltroComandasNaoFechadas, carregarUltimasVisitas, carregarAniversariantes, carregarDespesasVencendo,
  carregarComandasNaoFechadas,
} from '@shared/dashboard-consultas';
import {
  calcularKpisFinanceiros, variacaoPercentual, receitaAcumuladaPorDia, resumoComissoesPendentes,
  retiradasDoPeriodo, clientesAtendidosNoPeriodo, recortarDados, faturamentoPrevistoDia,
} from '@shared/kpis-financeiros';
import {
  carregarDadosFinanceiros, carregarComissoesPendentes, carregarRetiradas,
} from '@shared/kpis-financeiros-consultas';
import { Secret, PrivacyToggle } from '@/components/privacy';
import { formatarMoeda as fmt } from '@shared/moeda';
import { saudacao, primeiroNome } from '@shared/saudacao';
import { carregarResumoAgendadas } from '@shared/clientes-agendadas';
import { buscarTodasOuLancar } from '@shared/kpis-financeiros-consultas';
import { resumoDoDia } from '@shared/agenda';

/** Colunas da faixa de números do mês (classes literais para o Tailwind gerar). */
const COLUNAS_FAIXA: Record<number, string> = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-3' };

/** Quantas comandas e pedidos aparecem um a um em "Para resolver"; o resto vai numa linha só. */
const MAX_COMANDAS = 2;
const MAX_BLOQUEIOS = 4;

/** Painel padrão do fichário: off-white, borda fina, raio 10. */
const PAINEL = 'rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)]';

/** Título de seção dentro de um painel (sem caixa alta). */
function TituloPainel({ children, acao }: { children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-4 lg:px-5 h-12" style={{ borderBottom: '1px solid var(--color-border-soft)' }}>
      <h2 className="text-[14.5px] font-semibold" style={{ color: 'var(--color-ink)' }}>{children}</h2>
      {acao && <div className="ml-auto flex items-center">{acao}</div>}
    </div>
  );
}

function LinkVer({ href, children = 'Ver tudo' }: { href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-0.5 text-[13px] font-semibold hover:underline"
      style={{ color: 'var(--color-primary)' }}>
      {children}<ChevronRight size={14} strokeWidth={2} />
    </Link>
  );
}

/** Link do WhatsApp com só os dígitos do telefone (com DDI 55 quando faltar). */
function linkWhatsApp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.startsWith('55') ? d : `55${d}`}`;
}

/** 'em 28/12, das 14:00 às 16:00', ou as duas datas quando o bloqueio passa de um dia. */
function periodoDoBloqueio(inicio: string, fim: string): string {
  return chaveDiaBRT(inicio) === chaveDiaBRT(fim)
    ? `em ${rotuloDataHoraBRT(inicio).slice(0, 5)}, das ${horaBRT(inicio)} às ${horaBRT(fim)}`
    : `de ${rotuloDataHoraBRT(inicio)} até ${rotuloDataHoraBRT(fim)}`;
}

/** Botão de conversa no WhatsApp; sem telefone válido, leva à ficha para completar o cadastro. */
function Chamar({ id, nome, telefone }: { id: string; nome: string; telefone?: string | null }) {
  const wa = linkWhatsApp(telefone);
  return wa ? (
    <a href={wa} target="_blank" rel="noopener noreferrer" className="resolver-acao press" aria-label={`Chamar ${nome} no WhatsApp`}>
      <span className="inline-flex" style={{ color: 'var(--color-green)' }}><IconeWhats /></span>Chamar
    </a>
  ) : (
    <Link href={`/clientes/${id}`} className="resolver-acao press" aria-label={`Abrir a ficha de ${nome}`}>Ver ficha</Link>
  );
}

/** Nome por inteiro, com o motivo do contato embaixo: lado a lado, o nome era cortado no celular. */
function ContatoDaCliente({ id, nome, destaque = false, children }: { id: string; nome: string; destaque?: boolean; children: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <Link href={`/clientes/${id}`} className="block text-[14px] font-medium leading-snug wrap-anywhere hover:underline" style={{ color: 'var(--color-ink)' }}>{nome}</Link>
      <span className="block mt-0.5 text-[13px]" style={{ color: destaque ? 'var(--color-rose)' : 'var(--color-ink3)', fontWeight: destaque ? 600 : 400 }}>{children}</span>
    </span>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { supabase, empresaId, empresa, user, permissoes } = await getAppContext();

  if (!pode(permissoes, 'financeiro.ver')) {
    const { mes } = await searchParams;
    return <DashboardProfissionalView supabase={supabase} empresaId={empresaId} userId={user.id} empresa={empresa} mes={mes} permissoes={permissoes} />;
  }

  // Mesma leitura do cabeçalho. Inicia junto das consultas do painel.
  const perfil = obterPerfil(supabase, user.id);

  // Datas sempre em Brasília — o servidor roda em UTC (ver @shared/periodos).
  const hojeStr  = hojeBRT();
  const hoje     = new Date(`${hojeStr}T12:00:00`);   // só para rótulos e aniversários
  const diaLabel = format(hoje, "EEEE, d 'de' MMMM", { locale: ptBR });

  // Mês em exibição: navegável via ?mes=yyyy-MM, padrão = mês atual, até 12 meses à frente.
  const { mes: mesParam } = await searchParams;
  const nav           = navegacaoMesDashboard(mesParam, hojeStr);
  const mesRefKey     = nav.chave;
  const mesRef        = new Date(`${mesRefKey}-01T12:00:00`);
  const isMesAtual    = nav.isMesAtual;
  const paramAnterior = nav.anterior;

  const limMes  = limitesMes(mesRefKey);
  const limAnt  = limitesMes(paramAnterior);
  const limHoje = limitesDias(hojeStr, hojeStr);

  // Qualquer falha de consulta vira tela de erro — nunca números zerados apresentados como reais.
  let carga;
  try {
    // Retiradas/empréstimos da dona só aparecem para a própria dona (owner).
    // Em paralelo com o resto (antes era uma ida ao banco em série antes de tudo).
    const isOwnerP = Promise.resolve(supabase.from('empresas').select('owner_id').eq('id', empresaId).single())
      .then(r => { if (r.error) throw r.error; return r.data.owner_id === user.id; });

    // Promise.resolve: o resultado é lido duas vezes e a consulta do Supabase só pode disparar uma.
    const agendaP = Promise.resolve(supabase.from('agendamentos')
      .select(`${CAMPOS_ATENDIMENTO},desconto_rateado`)
      .eq('empresa_id', empresaId).gte('data_hora_inicio', limHoje.startIso).lte('data_hora_inicio', limHoje.endIso)
      // "Agenda hoje" não conta cancelados (decisão do dono, 2026-10-01) — igual ao app.
      .neq('status', 'cancelado')
      .order('data_hora_inicio'));
    const agoraIso = new Date().toISOString();
    // Mês atual: o que já está marcado de amanhã em diante. Mês futuro: o mês inteiro.
    const marcadosDesde = nav.isFuturo ? limMes.startIso : limitesDias(somarDias(hojeStr, 1), limMes.endDate).startIso;

    const resultado = await Promise.all([
      agendaP,
      pode(permissoes, 'estoque.acessar')
        ? supabase.from('v_produtos_estoque_baixo').select('id,nome,estoque_atual,estoque_minimo')
            .eq('empresa_id', empresaId).eq('ativo', true)
        : { data: [], error: null },
      carregarDespesasVencendo(supabase, empresaId, hojeStr),
      carregarUltimasVisitas(supabase, empresaId),
      carregarAniversariantes(supabase, empresaId),
      // Mês exibido + anterior (comparativo) numa busca só — mesmas linhas do Financeiro.
      carregarDadosFinanceiros(supabase, empresaId, uniaoLimites(limAnt, limMes)),
      // "Fat. hoje" quando o mês exibido não é o atual.
      isMesAtual ? Promise.resolve(null) : carregarDadosFinanceiros(supabase, empresaId, limHoje),
      // Alerta: TODAS as comissões pendentes, de qualquer mês (regra única web + mobile).
      carregarComissoesPendentes(supabase, empresaId),
      isOwnerP.then(dona => dona
        ? carregarRetiradas(supabase, empresaId)
        : { rows: [] as RetiradaSociaRow[], devs: [] as RetiradaSociaDevolucaoRow[] }),
      carregarComandasNaoFechadas(supabase, empresaId, agoraIso),
      isOwnerP,
      // Clientes agendadas: dia/semana de hoje no mês atual; nos outros meses vale só o mês.
      carregarResumoAgendadas(supabase, empresaId, isMesAtual ? hojeStr : `${mesRefKey}-01`),
      // Mês futuro: receita prevista = o que já está agendado (mesma regra do "Receita prevista" da Agenda).
      nav.isFuturo || (isMesAtual && hojeStr < limMes.endDate)
        ? buscarTodasOuLancar<{ status: string; profissional_id: string; valor: number | null; pacote_cliente_id: string | null }>((de, ate) =>
            supabase.from('agendamentos').select('status,profissional_id,valor,pacote_cliente_id')
              .eq('empresa_id', empresaId).neq('status', 'cancelado')
              .gte('data_hora_inicio', marcadosDesde).lte('data_hora_inicio', limMes.endIso)
              .order('data_hora_inicio').order('id').range(de, ate))
        : Promise.resolve(null),
      carregarExtrasDoDia(supabase, empresaId, hojeStr, agendaP, permissoes),
      // As mais antigas, com o nome da cliente: cada uma tem o próprio botão em "Para resolver".
      aplicarFiltroComandasNaoFechadas(
        supabase.from('agendamentos').select('id,data_hora_inicio,cliente:clientes!agendamentos_cliente_id_fkey(nome)'), empresaId, agoraIso,
      ).order('data_hora_inicio').order('id').limit(MAX_COMANDAS),
      pode(permissoes, 'agenda.aprovar_bloqueios')
        ? supabase.from('agenda_bloqueios')
            .select('id,titulo,data_inicio,data_fim,autor:users!agenda_bloqueios_criado_por_fkey(nome)')
            .eq('empresa_id', empresaId).eq('situacao', 'pendente').order('data_inicio')
        : { data: [], error: null },
      // Meta do mês exibido: a própria dele (116) ou a geral.
      carregarMetaDoMes(supabase, empresaId, mesRefKey, empresa.meta_mensal),
    ] as const);
    const isOwnerCarga = resultado[10];

    // Erro em qualquer consulta direta aborta a carga (sem isso viraria "sem dados").
    for (const r of [resultado[0], resultado[1], resultado[14], resultado[15]]) {
      if (r.error) throw r.error;
    }
    carga = { resultado, isOwnerCarga, nome: (await perfil).nome };
  } catch (e) {
    return (
      <div className="bm-page max-w-5xl mx-auto w-full">
        <h1 className="text-[22px] lg:text-[26px] font-bold mb-4" style={{ color: 'var(--color-ink)' }}>
          Início
        </h1>
        <div className="rounded-[10px] p-5" role="alert"
          style={{ background: 'var(--color-rose-soft)', border: '1px solid var(--color-border-soft)' }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-rose)' }}>
            Não foi possível carregar o Início.
          </p>
          <p style={{ fontSize: 13, color: 'var(--color-ink3)', marginTop: 4 }}>
            {(e as { message?: string })?.message || 'Erro desconhecido.'} Atualize a página para tentar de novo.
          </p>
        </div>
      </div>
    );
  }

  const isOwner = carga.isOwnerCarga;
  const textoSaudacao = saudacao(primeiroNome(carga.nome), new Date());
  const [
    agendamentosHoje, estoqueBaixo, despVencendo,
    ultimasVisitas, clientesComAniversario,
    dados, dadosDeHoje, comissoesPendentesRows, retiradasDados, comandasRows,
    , resumoAgendadas, agsMarcados, extrasDoDia, comandasAntigas, pedidosBloqueio, metaDoMes,
  ] = carga.resultado;
  const totalMarcado    = agsMarcados ? resumoDoDia(agsMarcados).receitaPrevista : 0;
  const receitaPrevista = nav.isFuturo ? totalMarcado : null;

  // KPIs — mesmas funções do Financeiro, Relatórios e app mobile.
  const kpis     = calcularKpisFinanceiros(dados, limMes);
  const kpisAnt  = calcularKpisFinanceiros(dados, limAnt);
  const kpisHoje = calcularKpisFinanceiros(dadosDeHoje ?? dados, limHoje);
  const { bruto, lucro } = kpis;

  // Retiradas/empréstimos da dona (owner-only) — linhas ADITIVAS, não mudam o lucro.
  const retiradasMes       = retiradasDoPeriodo(retiradasDados.rows, retiradasDados.devs, limMes);
  const emprestimosAbertos = saldoDevedorTotal(retiradasDados.rows, somaDevolucoesPorRetirada(retiradasDados.devs));

  const linhasHoje = (agendamentosHoje.data ?? []) as unknown as LinhaAtendimento[];
  const agsHoje    = atendimentosDoPainel(linhasHoje, user.id, permissoes, extrasDoDia.categorias);
  // Clientes distintas com atendimento concluído no mês exibido (com ou sem pacote).
  const clientesAtendidosMes = clientesAtendidosNoPeriodo(recortarDados(dados, limMes).agendamentos).length;

  const estoqueBaixoItems  = estoqueBaixo.data ?? [];
  const totalComPendente   = resumoComissoesPendentes(comissoesPendentesRows).total;
  // Só quem fecha comanda recebe o alerta (hoje: owner/gestor, que já veem o Dashboard financeiro).
  const comandas           = pode(permissoes, 'comanda.fechar')
    ? resumoComandasNaoFechadas(comandasRows)
    : { quantidade: 0, maisAntiga: null };
  const comandasListadas = comandas.quantidade > 0
    ? (comandasAntigas.data ?? []) as unknown as { id: string; data_hora_inicio: string; cliente: { nome: string } | null }[] : [];
  const pedidos = (pedidosBloqueio.data ?? []) as unknown as {
    id: string; titulo: string; data_inicio: string; data_fim: string; autor: { nome: string } | null;
  }[];

  // Reconquista (inativos > 45 dias) e aniversariantes (7 dias): regras únicas de shared, em Brasília.
  const clientesInativos = clientesParaReconquistar(ultimasVisitas, hojeStr);
  const aniversariantes  = aniversariantesProximos(clientesComAniversario, hojeStr);
  const meta             = progressoMetaEmpresa(bruto, metaDoMes);
  const cartoesMes = cartoesKpiDashboard(kpis, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt }).map(cartao => {
    if (cartao.id === 'cancelamento') return {
      ...cartao, rotulo: 'Faltas e cancelamentos', valor: cartao.valor.replace('.', ','),
      sub: kpis.perdidos ? `${kpis.perdidos} ${kpis.perdidos === 1 ? 'horário perdido' : 'horários perdidos'}` : null,
    };
    if (cartao.id === 'comissoes' && cartao.subDestaque) return {
      ...cartao, sub: `A pagar ${fmt(kpis.comissoesPendentes)}`,
    };
    return cartao;
  });
  // Contagem de clientes do mês: quem já veio e quem está na agenda.
  const cartaoClientes = {
    id: 'clientes', rotulo: 'Clientes atendidas', valor: String(clientesAtendidosMes), subDestaque: false, delta: null, tom: 'primario' as const,
    sub: `${resumoAgendadas.mes.clientes} ${resumoAgendadas.mes.clientes === 1 ? 'agendada' : 'agendadas'} no mês`
      + (isMesAtual ? `, ${resumoAgendadas.semana.clientes} nesta semana` : ''),
  };
  const numerosMes = [...cartoesMes, cartaoClientes];

  // Linha de desempenho: receita acumulada dia a dia do mês exibido (mês atual: até hoje) contra o
  // mês anterior completo, em Brasília. Mês futuro não tem linha (nada faturado ainda).
  const linhaAtual    = receitaAcumuladaPorDia(dados, limMes, isMesAtual ? hojeStr : limMes.endDate);
  const linhaAnterior = receitaAcumuladaPorDia(dados, limAnt, limAnt.endDate);
  const diasDoMes     = Number(limMes.endDate.slice(8, 10));
  const nomeMes       = (chave: string) => format(new Date(`${chave}-01T12:00:00`), 'MMMM', { locale: ptBR });

  // Mês em curso contra o MESMO trecho do anterior: 17 dias contra o mês cheio parecia sempre queda.
  // Com fechamento importado as curvas não têm o mês inteiro, e vale a comparação dos totais.
  const mesmoTrecho = isMesAtual && kpis.mesesComFechamento.length === 0 && kpisAnt.mesesComFechamento.length === 0;
  const pctBruto    = mesmoTrecho ? variacaoMesmoTrecho(linhaAtual, linhaAnterior) : variacaoPercentual(bruto, kpisAnt.bruto);
  const projecao    = mesmoTrecho ? projecaoDoMes(bruto, hojeStr) : null;

  const diaCapitalizado = diaLabel.charAt(0).toUpperCase() + diaLabel.slice(1);
  const valorReceita    = receitaPrevista ?? bruto;
  const temContatos     = clientesInativos.length > 0 || aniversariantes.length > 0;

  // O dia é sempre o de hoje: abre a tela no mês atual e fica no fim ao olhar outro mês.
  const oDia = (
    <DiaNoEstudio key={hojeStr} itens={agsHoje} bloqueios={extrasDoDia.bloqueios} hoje={hojeStr}
      horaInicial={horaBRT(new Date().toISOString())} previsto={faturamentoPrevistoDia(linhasHoje)} faturado={kpisHoje.bruto}
      restricoes={extrasDoDia.restricoes} />
  );

  return (
    <div className="bm-page max-w-6xl mx-auto w-full">
      <TrocaMesProvider mes={mesRefKey} hoje={hojeStr}>

      {/* ── Cabeçalho: saudação + dia; à direita o mês, o olho e "Agendar". Logo do estúdio só no
           celular (no computador ela já está na capa do menu). ── */}
      <div className="bm-faixa mb-5 flex flex-col gap-4">
        <div className="bm-faixa-acoes flex items-center justify-between gap-3 lg:hidden">
          <LogoEmpresa nome={empresa.nome} logoUrl={empresa.logo_url} tamanho={36} />
          {/* No celular "Agendar" fica nesta linha: ao trocar de mês o "Hoje" aparece e, na linha do
              mês, o botão descia para baixo em telas estreitas. */}
          <div className="flex items-center gap-2">
            <Link href="/agenda?novo=1"
              className="bm-criar press inline-flex items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-sm font-semibold">
              <CalendarPlus size={16} strokeWidth={2} />
              Agendar
            </Link>
            <PrivacyToggle />
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="bm-faixa-migalha text-[12.5px] font-medium mb-1">{diaCapitalizado}</p>
            <h1 className="bm-faixa-titulo text-[22px] lg:text-[26px] font-bold" style={{ letterSpacing: '-0.015em', lineHeight: 1.15 }}>
              {textoSaudacao}
            </h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Navegação de mês no cliente: rótulo troca no clique e mostra "Atualizando…". */}
            <NavegacaoMes />
            <span className="hidden lg:inline-flex"><PrivacyToggle /></span>
            <Link href="/agenda?novo=1"
              className="hidden lg:inline-flex bm-criar press items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-on-solid text-sm font-semibold"
              style={{ background: 'var(--color-primary)' }}>
              <CalendarPlus size={16} strokeWidth={2} />
              Agendar
            </Link>
          </div>
        </div>
      </div>

      {isMesAtual && oDia}

      <ConteudoMes>
      {/* ── Receita do mês (com a evolução dia a dia) + Para resolver ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <section className={`${PAINEL} lg:col-span-2 p-4 lg:p-5`} aria-label="Receita do mês">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium" style={{ color: 'var(--color-ink3)' }}>
                {receitaPrevista !== null ? 'Receita prevista' : 'Receita'} de <span className="capitalize">{format(mesRef, 'MMMM', { locale: ptBR })}</span>
              </p>
              <p className="whitespace-nowrap mt-1" style={{ fontSize: 'clamp(28px, 6vw, 34px)', fontWeight: 700, color: 'var(--color-ink)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                <Secret>{fmt(valorReceita)}</Secret>
              </p>
              {receitaPrevista !== null ? (
                <p className="text-[12.5px] mt-1.5" style={{ color: 'var(--color-ink3)' }}>Soma do que já está agendado até agora.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[13px]">
                  {pctBruto !== null && Math.abs(pctBruto) >= 0.5 && (
                    <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums"
                      style={{ color: pctBruto >= 0 ? 'var(--color-green)' : 'var(--color-rose)' }}>
                      {pctBruto >= 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                      <Secret>{Math.abs(pctBruto).toFixed(0)}%</Secret>
                      <span className="font-normal ml-1" style={{ color: 'var(--color-ink3)' }}>
                        {mesmoTrecho ? 'sobre o mesmo período de' : 'sobre'} {nomeMes(paramAnterior)}
                      </span>
                    </span>
                  )}
                  <span style={{ color: 'var(--color-ink3)' }}>
                    Lucro <span className="font-semibold tabular-nums" style={{ color: 'var(--color-ink2)' }}><Secret>{fmt(lucro)}</Secret></span>
                  </span>
                </div>
              )}
            </div>

            {/* ── Meta do mês, com o ritmo e o que já está marcado ── */}
            {(meta.temMeta || projecao !== null || (isMesAtual && totalMarcado > 0)) && (
              <div className="w-full sm:w-64">
                {meta.temMeta && <>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[13px] font-medium" style={{ color: 'var(--color-ink3)' }}>Meta do mês</p>
                  <p className="text-[13px] font-semibold tabular-nums" style={{ color: meta.atingida ? 'var(--color-green)' : 'var(--color-ink2)' }}>
                    <Secret>{meta.percentual.toFixed(0)}%</Secret>
                  </p>
                </div>
                <div className="relative h-1.5 rounded-full overflow-hidden mt-2" style={{ background: 'var(--color-bg2)' }}>
                  <div className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${meta.percentual}%`, background: meta.atingida ? 'var(--color-green)' : 'var(--color-primary)' }}/>
                </div>
                <p className="text-[12px] mt-1.5 tabular-nums" style={{ color: meta.atingida ? 'var(--color-green)' : 'var(--color-ink3)', fontWeight: meta.atingida ? 600 : 400 }}>
                  <Secret>{rotuloProgressoMeta(meta, fmt)}</Secret>
                </p>
                </>}
                {(projecao !== null || (isMesAtual && totalMarcado > 0)) && (
                  <p className="receita-ritmo">
                    {projecao !== null && <>Neste ritmo, o mês fecha perto de <b><Secret>{fmt(projecao)}</Secret></b>. </>}
                    {isMesAtual && totalMarcado > 0 && <>De amanhã até o dia {diasDoMes} já há <b><Secret>{fmt(totalMarcado)}</Secret></b> marcados.</>}
                  </p>
                )}
              </div>
            )}
          </div>

          {receitaPrevista === null && (
            <LinhaDesempenho key={mesRefKey} tema="claro" atual={linhaAtual} anterior={linhaAnterior} totalDias={diasDoMes}
              rotuloAtual={nomeMes(mesRefKey)} rotuloAnterior={nomeMes(paramAnterior)}
              meta={meta.temMeta ? metaDoMes : undefined} />
          )}
          {kpis.mesesComFechamento.length > 0 && (
            <p className="text-[12px] mt-2" style={{ color: 'var(--color-ink3)' }}>
              Mês com fechamento importado — o gráfico mostra só os lançamentos ao vivo.
            </p>
          )}
        </section>

        <ParaResolver key={hojeStr} hoje={hojeStr} meuId={user.id} podePagar={pode(permissoes, 'despesas.gerenciar')} itens={{
          comandas: comandasListadas.map(c => ({
            id: c.id, titulo: `Comanda de ${c.cliente?.nome || 'Cliente'}`, detalhe: `Atendimento de ${rotuloDataHoraBRT(c.data_hora_inicio)}`,
          })),
          outrasComandas: comandas.quantidade - comandasListadas.length,
          bloqueios: pedidos.slice(0, MAX_BLOQUEIOS).map(b => ({
            id: b.id, titulo: `${primeiroNome(b.autor?.nome) ?? 'Alguém'} pediu um bloqueio`,
            detalhe: `${b.titulo}, ${periodoDoBloqueio(b.data_inicio, b.data_fim)}`,
          })),
          outrosBloqueios: Math.max(0, pedidos.length - MAX_BLOQUEIOS),
          despesas: despVencendo.map(d => ({ id: d.id, descricao: d.descricao, valor: Number(d.valor), vencimento: d.data_vencimento })),
          comissoes: totalComPendente,
          // Só os 2 primeiros nomes: a lista inteira fica no Estoque.
          estoque: {
            quantidade: estoqueBaixoItems.length,
            nomes: estoqueBaixoItems.slice(0, 2).map(p => p.nome).join(', ') + (estoqueBaixoItems.length > 2 ? ` e mais ${estoqueBaixoItems.length - 2}` : ''),
          },
        }} />
      </div>

      {/* ── Números do mês: uma faixa só, divisórias finas ── */}
      {/* "Fat. Bruto" saiu daqui: repete o valor da Receita logo acima. */}
      <section className={`rounded-[10px] border border-[var(--color-border)] grid gap-px grid-cols-2 ${COLUNAS_FAIXA[numerosMes.length] ?? 'lg:grid-cols-4'} mb-4 overflow-hidden`}
        style={{ background: 'var(--color-border-soft)' }} aria-label="Números do mês">
        {numerosMes.map(({ id, rotulo, valor, sub, subDestaque, delta, tom }, i, arr) => {
          const color = tom === 'negativo' ? 'var(--color-rose)' : tom === 'alerta' ? 'var(--color-amber)' : 'var(--color-ink)';
          return (
          <div key={id} style={{ background: 'var(--color-surface)' }} className={`p-4 min-w-0 ${
            i === arr.length - 1 && arr.length % 2 === 1 ? 'col-span-2 lg:col-span-1' : ''
          }`}>
            <p className="text-[12.5px] font-medium leading-tight" style={{ color: 'var(--color-ink3)' }}>{rotulo}</p>
            <div className="flex items-baseline gap-2 mt-1.5">
              <p className="text-[18px] font-semibold whitespace-nowrap tabular-nums" style={{ color, letterSpacing: '-0.01em', lineHeight: 1.15 }}><Secret>{valor}</Secret></p>
              {delta !== null && Math.abs(delta) >= 0.5 && (
                <span className="inline-flex items-center text-[12px] font-semibold tabular-nums" style={{ color: delta >= 0 ? 'var(--color-green)' : 'var(--color-rose)' }}>
                  {delta >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                  <Secret>{Math.abs(delta).toFixed(0)}%</Secret>
                </span>
              )}
            </div>
            {sub !== null && (
              <p className="mt-1 text-[12px] leading-tight" style={{ color: subDestaque ? 'var(--color-amber)' : 'var(--color-ink3)', fontWeight: subDestaque ? 600 : 400 }}><Secret>{sub}</Secret></p>
            )}
          </div>
          );
        })}
      </section>

      {!isMesAtual && oDia}

      {/* ── Contatar esta semana: aniversariantes e quem sumiu ── */}
      {temContatos && (
        <section className={`${PAINEL} overflow-hidden`} aria-label="Contatar esta semana">
          <TituloPainel acao={<LinkVer href="/clientes" />}>Contatar esta semana</TituloPainel>
          <div className="grid grid-cols-1 lg:grid-cols-2">
            {aniversariantes.length > 0 && (
              <div className={clientesInativos.length > 0 ? 'lg:border-r border-[var(--color-border-soft)]' : 'lg:col-span-2'}>
                <p className="px-4 lg:px-5 pt-3 pb-1 text-[12.5px] font-medium" style={{ color: 'var(--color-ink3)' }}>
                  Aniversariantes · {aniversariantes.length}
                </p>
                <ul>
                  {aniversariantes.map(c => {
                    const dataStr = `${c.dataAniversario.slice(8, 10)}/${c.dataAniversario.slice(5, 7)}`;
                    return (
                      <li key={c.id} className="flex items-center gap-3 px-4 lg:px-5 py-2.5">
                        <Cake size={16} className="flex-shrink-0" style={{ color: c.diasAte === 0 ? 'var(--color-rose)' : 'var(--color-ink4)' }} />
                        <ContatoDaCliente id={c.id} nome={c.nome} destaque={c.diasAte === 0}>{dataStr} · {c.rotulo}</ContatoDaCliente>
                        <Chamar id={c.id} nome={c.nome} telefone={c.telefone} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {clientesInativos.length > 0 && (
              <div className={aniversariantes.length > 0 ? 'border-t lg:border-t-0 border-[var(--color-border-soft)]' : 'lg:col-span-2'}>
                <p className="px-4 lg:px-5 pt-3 pb-1 text-[12.5px] font-medium" style={{ color: 'var(--color-ink3)' }}>
                  Para reconquistar · {clientesInativos.length}
                </p>
                <ul>
                  {clientesInativos.map(c => (
                    <li key={c.clienteId} className="flex items-center gap-3 px-4 lg:px-5 py-2.5">
                      <ContatoDaCliente id={c.clienteId} nome={c.nome}>{c.diasSemVisita} dias sem vir</ContatoDaCliente>
                      <Chamar id={c.clienteId} nome={c.nome} telefone={c.telefone} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}
      </ConteudoMes>
      </TrocaMesProvider>
    </div>
  );
}
