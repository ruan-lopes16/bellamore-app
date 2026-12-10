import { getAppContext } from '@/lib/auth/server-context';
import { pode } from '@/lib/permissions';
import DashboardProfissionalView from './DashboardProfissionalView';
import { TrocaMesProvider, NavegacaoMes, ConteudoMes } from './TrocaMes';
import Link from 'next/link';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import {
  CalendarPlus, ArrowUp, ArrowDown, ChevronRight, Cake, MessageCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { somaDevolucoesPorRetirada, saldoDevedorTotal } from '@shared/retiradas-socia';
import type { RetiradaSociaRow, RetiradaSociaDevolucaoRow } from '@shared/retiradas-socia';
import { hojeBRT, limitesMes, limitesDias, uniaoLimites, horaBRT, rotuloDataHoraBRT } from '@shared/periodos';
import {
  navegacaoMesDashboard, clientesParaReconquistar, aniversariantesProximos, resumoComandasNaoFechadas,
  progressoMetaEmpresa, rotuloProgressoMeta, cartoesKpiDashboard,
} from '@shared/dashboard';
import {
  carregarUltimasVisitas, carregarAniversariantes, carregarDespesasVencendo, carregarComandasNaoFechadas,
} from '@shared/dashboard-consultas';
import {
  calcularKpisFinanceiros, variacaoPercentual, receitaAcumuladaPorDia, resumoComissoesPendentes,
  retiradasDoPeriodo, clientesAtendidosNoPeriodo, recortarDados,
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

const STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  agendado:   { label: 'Agendado',   color: 'var(--color-ink2)',    bg: 'var(--color-bg2)'          },
  confirmado: { label: 'Confirmado', color: 'var(--color-green)',   bg: 'var(--color-green-soft)'   },
  concluido:  { label: 'Concluído',  color: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
  cancelado:  { label: 'Cancelado',  color: 'var(--color-rose)',    bg: 'var(--color-rose-soft)'    },
  faltou:     { label: 'Faltou',     color: 'var(--color-amber)',   bg: 'var(--color-amber-soft)'   },
};

function StatusChip({ status }: { status: string }) {
  const s = STATUS_MAP[status] ?? { label: status, color: 'var(--color-ink3)', bg: 'var(--color-bg2)' };
  return (
    <span className="inline-flex items-center whitespace-nowrap"
      style={{ fontSize: 11.5, fontWeight: 600, padding: '3px 8px', borderRadius: 5, color: s.color, background: s.bg, lineHeight: 1.2 }}>
      {s.label}
    </span>
  );
}

/** Colunas da faixa de números do mês (classes literais para o Tailwind gerar). */
const COLUNAS_FAIXA: Record<number, string> = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' };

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
      {children}<ChevronRight size={14} strokeWidth={2.2} />
    </Link>
  );
}

/** Link do WhatsApp com só os dígitos do telefone (com DDI 55 quando faltar). */
function linkWhatsApp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return `https://wa.me/${d.startsWith('55') ? d : `55${d}`}`;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { supabase, empresaId, empresa, user, permissoes } = await getAppContext();

  if (!pode(permissoes, 'financeiro.ver')) {
    const { mes } = await searchParams;
    return <DashboardProfissionalView supabase={supabase} empresaId={empresaId} userId={user.id} empresa={empresa} mes={mes} />;
  }

  // Saudação do cabeçalho (hora de Brasília); sem nome, só "Bom dia". A consulta do nome corre em
  // paralelo com o resto (não atrasa a troca de mês); se falhar, a saudação sai sem o nome.
  const nomeP = Promise.resolve(supabase.from('users').select('nome').eq('id', user.id).maybeSingle())
    .then(r => (r.data?.nome as string | null | undefined) ?? null, () => null);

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

    const resultado = await Promise.all([
      supabase.from('agendamentos')
        .select('id,status,valor,data_hora_inicio,pacote_cliente_id,cliente:clientes!agendamentos_cliente_id_fkey(nome),servico:servicos(nome)')
        .eq('empresa_id', empresaId).gte('data_hora_inicio', limHoje.startIso).lte('data_hora_inicio', limHoje.endIso)
        // "Agenda hoje" não conta cancelados (decisão do dono, 2026-10-01) — igual ao app.
        .neq('status', 'cancelado')
        .order('data_hora_inicio'),
      supabase.from('v_produtos_estoque_baixo').select('id,nome,estoque_atual,estoque_minimo')
        .eq('empresa_id', empresaId).eq('ativo', true),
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
      carregarComandasNaoFechadas(supabase, empresaId, new Date().toISOString()),
      isOwnerP,
      // Clientes agendadas: dia/semana de hoje no mês atual; nos outros meses vale só o mês.
      carregarResumoAgendadas(supabase, empresaId, isMesAtual ? hojeStr : `${mesRefKey}-01`),
      // Mês futuro: receita prevista = o que já está agendado (mesma regra do "Receita prevista" da Agenda).
      nav.isFuturo
        ? buscarTodasOuLancar<{ status: string; profissional_id: string; valor: number | null; pacote_cliente_id: string | null }>((de, ate) =>
            supabase.from('agendamentos').select('status,profissional_id,valor,pacote_cliente_id')
              .eq('empresa_id', empresaId).neq('status', 'cancelado')
              .gte('data_hora_inicio', limMes.startIso).lte('data_hora_inicio', limMes.endIso)
              .order('data_hora_inicio').order('id').range(de, ate))
        : Promise.resolve(null),
    ] as const);
    const isOwnerCarga = resultado[10];

    // Erro em qualquer consulta direta aborta a carga (sem isso viraria "sem dados").
    for (const r of [resultado[0], resultado[1]]) {
      if (r.error) throw r.error;
    }
    carga = { resultado, isOwnerCarga, nome: await nomeP };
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
    , resumoAgendadas, agsMesFuturo,
  ] = carga.resultado;
  const receitaPrevista = agsMesFuturo ? resumoDoDia(agsMesFuturo).receitaPrevista : null;

  // KPIs — mesmas funções do Financeiro, Relatórios e app mobile.
  const kpis     = calcularKpisFinanceiros(dados, limMes);
  const kpisAnt  = calcularKpisFinanceiros(dados, limAnt);
  const kpisHoje = calcularKpisFinanceiros(dadosDeHoje ?? dados, limHoje);
  const { bruto, lucro } = kpis;
  const pctBruto = variacaoPercentual(bruto, kpisAnt.bruto);

  // Retiradas/empréstimos da dona (owner-only) — linhas ADITIVAS, não mudam o lucro.
  const retiradasMes       = retiradasDoPeriodo(retiradasDados.rows, retiradasDados.devs, limMes);
  const emprestimosAbertos = saldoDevedorTotal(retiradasDados.rows, somaDevolucoesPorRetirada(retiradasDados.devs));

  const agsHoje       = agendamentosHoje.data ?? [];
  const agsConcluidos = agsHoje.filter(a => a.status === 'concluido');
  const fatHoje       = kpisHoje.bruto;
  // Clientes distintas com atendimento concluído no mês exibido (com ou sem pacote).
  const clientesAtendidosMes = clientesAtendidosNoPeriodo(recortarDados(dados, limMes).agendamentos).length;

  const estoqueBaixoItems  = estoqueBaixo.data ?? [];
  const despPendentesItems = despVencendo;
  const totalComPendente   = resumoComissoesPendentes(comissoesPendentesRows).total;
  // Só quem fecha comanda recebe o alerta (hoje: owner/gestor, que já veem o Dashboard financeiro).
  const comandas           = pode(permissoes, 'comanda.fechar')
    ? resumoComandasNaoFechadas(comandasRows)
    : { quantidade: 0, maisAntiga: null };
  const totalAlertas       = (estoqueBaixoItems.length > 0 ? 1 : 0) + despPendentesItems.length + (totalComPendente > 0 ? 1 : 0)
    + (comandas.quantidade > 0 ? 1 : 0);

  // Reconquista (inativos > 45 dias) e aniversariantes (7 dias): regras únicas de shared, em Brasília.
  const clientesInativos = clientesParaReconquistar(ultimasVisitas, hojeStr);
  const aniversariantes  = aniversariantesProximos(clientesComAniversario, hojeStr);
  const meta             = progressoMetaEmpresa(bruto, empresa.meta_mensal);
  const cartoesMes       = cartoesKpiDashboard(kpis, kpisAnt, { isOwner, retiradasMes, emprestimosAbertos, fmt });

  // Linha de desempenho: receita acumulada dia a dia do mês exibido (mês atual: até hoje) contra o
  // mês anterior completo, em Brasília. Mês futuro não tem linha (nada faturado ainda).
  const linhaAtual    = receitaAcumuladaPorDia(dados, limMes, isMesAtual ? hojeStr : limMes.endDate);
  const linhaAnterior = receitaAcumuladaPorDia(dados, limAnt, limAnt.endDate);
  const diasDoMes     = Number(limMes.endDate.slice(8, 10));
  const nomeMes       = (chave: string) => format(new Date(`${chave}-01T12:00:00`), 'MMMM', { locale: ptBR });


  const diaCapitalizado = diaLabel.charAt(0).toUpperCase() + diaLabel.slice(1);
  const valorReceita    = receitaPrevista ?? bruto;
  const temPendencias   = totalAlertas > 0;
  const temContatos     = clientesInativos.length > 0 || aniversariantes.length > 0;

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
            <Link href="/agenda"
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
            <Link href="/agenda"
              className="hidden lg:inline-flex bm-criar press items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-white text-sm font-semibold"
              style={{ background: 'var(--color-primary)' }}>
              <CalendarPlus size={16} strokeWidth={2} />
              Agendar
            </Link>
          </div>
        </div>
      </div>

      <ConteudoMes>
      {/* ── Receita do mês (com a evolução dia a dia) + Hoje ── */}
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
                  {pctBruto !== null && (
                    <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums"
                      style={{ color: pctBruto >= 0 ? 'var(--color-green)' : 'var(--color-rose)' }}>
                      {pctBruto >= 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                      <Secret>{Math.abs(pctBruto).toFixed(0)}%</Secret>
                      <span className="font-normal ml-1" style={{ color: 'var(--color-ink3)' }}>vs <span className="capitalize">{nomeMes(paramAnterior)}</span></span>
                    </span>
                  )}
                  <span style={{ color: 'var(--color-ink3)' }}>
                    Lucro <span className="font-semibold tabular-nums" style={{ color: 'var(--color-ink2)' }}><Secret>{fmt(lucro)}</Secret></span>
                  </span>
                </div>
              )}
            </div>

            {/* ── Meta do mês ── */}
            {meta.temMeta && (
              <div className="w-full sm:w-64">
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
              </div>
            )}
          </div>

          {receitaPrevista === null && (
            <LinhaDesempenho tema="claro" altura={150} atual={linhaAtual} anterior={linhaAnterior} totalDias={diasDoMes}
              rotuloAtual={nomeMes(mesRefKey)} rotuloAnterior={nomeMes(paramAnterior)} />
          )}
          {kpis.mesesComFechamento.length > 0 && (
            <p className="text-[12px] mt-2" style={{ color: 'var(--color-ink3)' }}>
              Mês com fechamento importado — o gráfico mostra só os lançamentos ao vivo.
            </p>
          )}
        </section>

        <section className={PAINEL} aria-label="Hoje">
          <TituloPainel>Hoje</TituloPainel>
          <dl className="px-4 lg:px-5">
            {[
              { rotulo: 'Na agenda',          valor: String(agsHoje.length),  sub: `${agsConcluidos.length} concluído(s)` },
              { rotulo: 'Faturado hoje',      valor: fmt(fatHoje),            sub: 'Serviços, vendas e taxas' },
              { rotulo: 'Clientes atendidas', valor: String(clientesAtendidosMes), sub: 'No mês' },
              // Pessoas diferentes com horário no mês exibido (sem cancelados) — regra de @shared/clientes-agendadas.
              { rotulo: 'Clientes agendadas', valor: String(resumoAgendadas.mes.clientes),
                sub: isMesAtual ? `${resumoAgendadas.semana.clientes} nesta semana` : nav.isFuturo ? 'Agendadas até agora' : 'No mês' },
            ].map(({ rotulo, valor, sub }, i) => (
              <div key={rotulo} className="flex items-center justify-between gap-3 py-3"
                style={{ borderTop: i === 0 ? undefined : '1px solid var(--color-border-soft)' }}>
                <div className="min-w-0">
                  <dt className="text-[13.5px] font-medium" style={{ color: 'var(--color-ink)' }}>{rotulo}</dt>
                  <p className="text-[12px]" style={{ color: 'var(--color-ink3)' }}><Secret>{sub}</Secret></p>
                </div>
                <dd className="text-[17px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--color-ink)' }}>
                  <Secret>{valor}</Secret>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* ── Números do mês: uma faixa só, divisórias finas ── */}
      {/* "Fat. Bruto" saiu daqui: repete o valor da Receita logo acima. */}
      <section className={`rounded-[10px] border border-[var(--color-border)] grid gap-px grid-cols-2 ${COLUNAS_FAIXA[Math.min(cartoesMes.length, 5)] ?? 'lg:grid-cols-4'} mb-4 overflow-hidden`}
        style={{ background: 'var(--color-border-soft)' }} aria-label="Números do mês">
        {cartoesMes.map(({ id, rotulo, valor, sub, subDestaque, delta, tom }, i, arr) => {
          const color = tom === 'negativo' ? 'var(--color-rose)' : tom === 'alerta' ? 'var(--color-amber)' : 'var(--color-ink)';
          return (
          <div key={id} style={{ background: 'var(--color-surface)' }} className={`p-4 min-w-0 ${
            i === arr.length - 1 && arr.length % 2 === 1 ? 'col-span-2 lg:col-span-1' : ''
          }`}>
            <p className="text-[12.5px] font-medium leading-tight" style={{ color: 'var(--color-ink3)' }}>{rotulo}</p>
            <div className="flex items-baseline gap-2 mt-1.5">
              <p className="text-[18px] font-semibold whitespace-nowrap tabular-nums" style={{ color, letterSpacing: '-0.01em', lineHeight: 1.15 }}><Secret>{valor}</Secret></p>
              {delta !== null && (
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

      {/* ── Agenda de hoje + Pendências ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <section className={`${PAINEL} lg:col-span-2 overflow-hidden`} aria-label="Agenda de hoje">
          <TituloPainel acao={<LinkVer href="/agenda">Abrir agenda</LinkVer>}>Agenda de hoje</TituloPainel>
          {agsHoje.length > 0 ? (
            <ul>
              {agsHoje.map((a: any, i: number) => (
                <li key={a.id} className="flex items-center gap-3 lg:gap-4 px-4 lg:px-5 py-3"
                  style={{ borderTop: i === 0 ? undefined : '1px solid var(--color-border-soft)' }}>
                  <span className="text-[14px] font-semibold tabular-nums w-11 flex-shrink-0" style={{ color: 'var(--color-ink)' }}>
                    {horaBRT(a.data_hora_inicio)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-medium truncate" style={{ color: 'var(--color-ink)' }}>{(a.cliente as any)?.nome ?? '—'}</p>
                    <p className="text-[12.5px] truncate" style={{ color: 'var(--color-ink3)' }}>{(a.servico as any)?.nome ?? '—'}</p>
                  </div>
                  <span className="hidden sm:inline text-[13.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--color-ink2)' }}>
                    <Secret>{fmt(Number(a.valor))}</Secret>
                  </span>
                  <StatusChip status={a.status} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-[14px]" style={{ color: 'var(--color-ink3)' }}>Nenhum atendimento marcado para hoje.</p>
              <Link href="/agenda" className="inline-block mt-2 text-[13.5px] font-semibold hover:underline" style={{ color: 'var(--color-primary)' }}>
                Agendar um horário
              </Link>
            </div>
          )}
        </section>

        <section className={`${PAINEL} overflow-hidden`} aria-label="Pendências">
          <TituloPainel acao={temPendencias ? (
            <span className="text-[12px] font-bold text-white px-1.5 py-[3px] rounded-[5px] tabular-nums leading-none" style={{ background: 'var(--color-rose)' }}>{totalAlertas}</span>
          ) : undefined}>Pendências</TituloPainel>
          {temPendencias ? (
            <ul>
              {comandas.quantidade > 0 && comandas.maisAntiga && (
                <li>
                  <Link href="/comanda" className="bm-linha-pendencia flex items-start gap-3 px-4 lg:px-5 py-3">
                    <span className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ background: 'var(--color-rose)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {comandas.quantidade} {comandas.quantidade === 1 ? 'comanda não fechada' : 'comandas não fechadas'}
                      </p>
                      <p className="text-[12.5px]" style={{ color: 'var(--color-ink3)' }}>Mais antiga: {rotuloDataHoraBRT(comandas.maisAntiga.data_hora_inicio)}</p>
                    </div>
                    <ChevronRight size={15} className="mt-1 flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />
                  </Link>
                </li>
              )}
              {totalComPendente > 0 && (
                <li style={{ borderTop: comandas.quantidade > 0 ? '1px solid var(--color-border-soft)' : undefined }}>
                  <Link href="/comissoes" className="bm-linha-pendencia flex items-start gap-3 px-4 lg:px-5 py-3">
                    <span className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ background: 'var(--color-amber)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold" style={{ color: 'var(--color-ink)' }}>Comissões a pagar</p>
                      <p className="text-[12.5px]" style={{ color: 'var(--color-ink3)' }}><Secret>{fmt(totalComPendente)}</Secret> pendentes</p>
                    </div>
                    <ChevronRight size={15} className="mt-1 flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />
                  </Link>
                </li>
              )}
              {despPendentesItems.map((d: any, i: number) => (
                <li key={d.id} style={{ borderTop: i === 0 && comandas.quantidade === 0 && totalComPendente === 0 ? undefined : '1px solid var(--color-border-soft)' }}>
                  <Link href="/financeiro" className="bm-linha-pendencia flex items-start gap-3 px-4 lg:px-5 py-3">
                    <span className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ background: 'var(--color-rose)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--color-ink)' }}>{d.descricao}</p>
                      <p className="text-[12.5px] tabular-nums" style={{ color: 'var(--color-ink3)' }}>
                        Vence {d.data_vencimento.slice(8, 10)}/{d.data_vencimento.slice(5, 7)} · <Secret>{fmt(Number(d.valor))}</Secret>
                      </p>
                    </div>
                    <ChevronRight size={15} className="mt-1 flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />
                  </Link>
                </li>
              ))}
              {/* Estoque baixo numa linha só (com os 2 primeiros nomes): a lista inteira fica no Estoque. */}
              {estoqueBaixoItems.length > 0 && (
                <li style={{ borderTop: comandas.quantidade === 0 && totalComPendente === 0 && despPendentesItems.length === 0 ? undefined : '1px solid var(--color-border-soft)' }}>
                  <Link href="/estoque" className="bm-linha-pendencia flex items-start gap-3 px-4 lg:px-5 py-3">
                    <span className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ background: 'var(--color-amber)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {estoqueBaixoItems.length} {estoqueBaixoItems.length === 1 ? 'produto com estoque baixo' : 'produtos com estoque baixo'}
                      </p>
                      <p className="text-[12.5px] truncate" style={{ color: 'var(--color-ink3)' }}>
                        {estoqueBaixoItems.slice(0, 2).map((p: any) => p.nome).join(', ')}{estoqueBaixoItems.length > 2 ? ` e mais ${estoqueBaixoItems.length - 2}` : ''}
                      </p>
                    </div>
                    <ChevronRight size={15} className="mt-1 flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />
                  </Link>
                </li>
              )}
            </ul>
          ) : (
            <p className="px-5 py-10 text-center text-[14px]" style={{ color: 'var(--color-ink3)' }}>Nada pendente por aqui.</p>
          )}
        </section>
      </div>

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
                    const wa = linkWhatsApp(c.telefone);
                    const dataStr = `${c.dataAniversario.slice(8, 10)}/${c.dataAniversario.slice(5, 7)}`;
                    return (
                      <li key={c.id} className="flex items-center gap-3 px-4 lg:px-5 py-2.5">
                        <Cake size={15} className="flex-shrink-0" style={{ color: c.diasAte === 0 ? 'var(--color-rose)' : 'var(--color-ink4)' }} />
                        <Link href={`/clientes/${c.id}`} className="min-w-0 flex-1 hover:underline">
                          <span className="text-[13.5px] font-medium truncate block" style={{ color: 'var(--color-ink)' }}>{c.nome}</span>
                        </Link>
                        <span className="text-[12.5px] tabular-nums whitespace-nowrap" style={{ color: c.diasAte === 0 ? 'var(--color-rose)' : 'var(--color-ink3)', fontWeight: c.diasAte === 0 ? 600 : 400 }}>
                          {dataStr} · {c.rotulo}
                        </span>
                        {wa && (
                          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.nome}`}
                            className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 hover:bg-[var(--color-green-soft)]">
                            <MessageCircle size={15} style={{ color: 'var(--color-green)' }} />
                          </a>
                        )}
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
                    <li key={c.clienteId}>
                      <Link href={`/clientes/${c.clienteId}`} className="bm-linha-pendencia flex items-center gap-3 px-4 lg:px-5 py-2.5">
                        <span className="text-[13.5px] font-medium truncate flex-1 min-w-0" style={{ color: 'var(--color-ink)' }}>{c.nome}</span>
                        <span className="text-[12.5px] tabular-nums whitespace-nowrap" style={{ color: 'var(--color-ink3)' }}>
                          {c.diasSemVisita} dias sem vir
                        </span>
                        <ChevronRight size={15} className="flex-shrink-0" style={{ color: 'var(--color-ink4)' }} />
                      </Link>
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
