import Link from 'next/link';
import { CalendarDays, CalendarPlus, Wallet, BadgeDollarSign, AlertTriangle, UserX, Users, CheckCircle2, Receipt, ArrowUp, ArrowDown } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Secret, PrivacyToggle } from '@/components/privacy';
import type { AppContext } from '@/lib/auth/server-context';
import { obterPerfil } from '@/lib/auth/perfil';
import { atendimentosDoPainel, CAMPOS_ATENDIMENTO, carregarExtrasDoDia, type LinhaAtendimento } from './atendimentos';
import { DiaNoEstudio } from './DiaNoEstudio';
import MetaPessoalCard from './MetaPessoalCard';
import { TrocaMesProvider, NavegacaoMes, ConteudoMes } from './TrocaMes';
import { LinhaDesempenho } from '@/components/LinhaDesempenho';
import { LogoEmpresa } from '@/components/LogoEmpresa';
import { hojeBRT, horaBRT, limitesDias, rotuloMesAno } from '@shared/periodos';
import { faturamentoPrevistoDia } from '@shared/kpis-financeiros';
import { classificarClientesReconquista, type VisitaClienteProfissional } from '@shared/dashboard-profissional';
import { carregarInicioProfissional } from '@shared/inicio-profissional';
import { formatarMoeda as fmt } from '@shared/moeda';
import { saudacao, primeiroNome } from '@shared/saudacao';

/**
 * Dashboard pessoal da profissional — números dela, não da empresa.
 * "Fat. bruto do mês" soma valor_servico (preço do serviço, não a
 * comissão) das próprias comissões do mês — mesma tabela que a tela de
 * Comissões já usa, sem query nova pesada. Resumos em @shared/kpis-financeiros
 * (as mesmas funções do app mobile) e datas em Brasília via @shared/periodos.
 */
export default async function DashboardProfissionalView({
  supabase, empresaId, userId, empresa, mes, permissoes,
}: {
  supabase: AppContext['supabase'];
  empresaId: string;
  userId: string;
  permissoes: AppContext['permissoes'];
  empresa: { nome: string; logo_url?: string | null };
  /** `?mes=yyyy-MM` da URL (padrão: mês atual). */
  mes?: string;
}) {
  // Datas em Brasília (o servidor roda em UTC) — @shared/periodos.
  const hojeStr  = hojeBRT();
  const diaLabel = format(new Date(`${hojeStr}T12:00:00`), "EEEE, d 'de' MMMM", { locale: ptBR });
  const limHoje  = limitesDias(hojeStr, hojeStr);
  const perfil = obterPerfil(supabase, userId);

  // Promise.resolve: o resultado é lido duas vezes e a consulta do Supabase só pode disparar uma.
  const agendaP = Promise.resolve(supabase.from('agendamentos')
    .select(`${CAMPOS_ATENDIMENTO},desconto_rateado`)
    .eq('empresa_id', empresaId).eq('profissional_id', userId)
    .gte('data_hora_inicio', limHoje.startIso).lte('data_hora_inicio', limHoje.endIso)
    .neq('status', 'cancelado')
    .order('data_hora_inicio'));

  const [
    { data: agendaHoje, error: erroAgenda }, inicio, { data: membro, error: erroMembro }, { data: historico, error: erroHistorico }, extras,
  ] = await Promise.all([
    agendaP,
    // Mês exibido (padrão do dono, 2026-12): mesma regra e navegação do app (@shared/inicio-profissional).
    // Falha lança e vai para o error boundary.
    carregarInicioProfissional(supabase, empresaId, userId, mes, hojeStr),
    supabase.from('empresa_membros').select('meta_mensal_pessoal')
      .eq('empresa_id', empresaId).eq('user_id', userId).maybeSingle(),
    supabase.from('agendamentos')
      .select('cliente_id, data_hora_inicio, cliente:clientes!agendamentos_cliente_id_fkey(id, nome)')
      .eq('empresa_id', empresaId).eq('profissional_id', userId).eq('status', 'concluido')
      .order('data_hora_inicio', { ascending: false })
      .limit(2000),
    carregarExtrasDoDia(supabase, empresaId, hojeStr, agendaP, permissoes),
  ]);

  // Nunca mostrar zeros no lugar dos números: o erro vai para o error boundary.
  if (erroAgenda) throw erroAgenda;
  if (erroMembro) throw erroMembro;
  if (erroHistorico) throw erroHistorico;

  const metaMensalPessoal = membro?.meta_mensal_pessoal != null ? Number(membro.meta_mensal_pessoal) : null;

  // Histórico vem ordenado do mais recente pro mais antigo — a primeira
  // ocorrência de cada cliente_id já é a última visita.
  const visitasPorCliente = new Map<string, VisitaClienteProfissional>();
  for (const ag of (historico ?? []) as any[]) {
    if (!ag.cliente_id) continue;
    const existente = visitasPorCliente.get(ag.cliente_id);
    if (existente) {
      existente.totalVisitas++;
    } else {
      visitasPorCliente.set(ag.cliente_id, {
        clienteId: ag.cliente_id,
        nome: ag.cliente?.nome ?? 'Cliente',
        ultimaVisita: ag.data_hora_inicio,
        totalVisitas: 1,
      });
    }
  }
  const { emRisco, naoRetornou } = classificarClientesReconquista(Array.from(visitasPorCliente.values()));

  const textoSaudacao = saudacao(primeiroNome((await perfil).nome), new Date());
  const ags = (agendaHoje ?? []) as unknown as LinhaAtendimento[];
  const itens = atendimentosDoPainel(ags, userId, permissoes, extras.categorias);
  const concluidos = ags.filter(a => a.status === 'concluido').length;
  // Previsto do dia: sem cancelados, faltas nem sessões de pacote (mesma regra do app).
  const fatHoje   = faturamentoPrevistoDia(ags);
  const mesKey   = inicio.mes;
  const nomeMes  = (chave: string) => format(new Date(`${chave}-01T12:00:00`), 'MMMM', { locale: ptBR });
  const mesCurto = format(new Date(`${inicio.anterior}-01T12:00:00`), 'MMM', { locale: ptBR });
  const { ticket, ticketAnterior } = inicio;

  const cartoes = [
    { label: 'Agenda hoje',       value: String(ags.length), sub: `${concluidos} ${concluidos === 1 ? 'concluído' : 'concluídos'}`, icon: CalendarDays, color: 'var(--color-accent)' },
    { label: 'Previsto hoje',         value: fmt(fatHoje),               sub: 'Meus atendimentos',                                          icon: Wallet,       color: 'var(--color-primary)' },
    { label: 'Comissão do mês',   value: fmt(inicio.comissao), sub: inicio.comissaoPendente > 0 ? `A receber ${fmt(inicio.comissaoPendente)}` : 'Em dia', icon: BadgeDollarSign, color: 'var(--color-amber)' },
    { label: 'Clientes agendadas', value: String(inicio.agendadasMes.clientes), sub: inicio.agendadasSemana ? `no mês · ${inicio.agendadasSemana.clientes} nesta semana` : 'no mês', icon: Users, color: 'var(--color-accent)' },
    { label: 'Atendimentos',      value: String(inicio.atendimentos), sub: 'concluídos no mês',                                         icon: CheckCircle2, color: 'var(--color-green)' },
    { label: 'Ticket médio',      value: ticket !== null ? fmt(ticket) : '—',
      sub: ticket !== null && ticketAnterior !== null ? `${ticket >= ticketAnterior ? '+' : '−'}${fmt(Math.abs(ticket - ticketAnterior))} vs ${mesCurto}` : 'por atendimento',
      icon: Receipt, color: 'var(--color-primary)' },
  ];

  return (
    <div className="painel-pessoal bm-page max-w-5xl mx-auto w-full">
      <TrocaMesProvider mes={mesKey} hoje={hojeStr}>
      {/* Mesmo cabeçalho do Início da gestão: dia, saudação, mês, olho e "Agendar". */}
      <div className="bm-faixa mb-5 flex flex-col gap-4">
        <div className="bm-faixa-acoes flex items-center justify-between gap-3 lg:hidden">
          <LogoEmpresa nome={empresa.nome} logoUrl={empresa.logo_url ?? null} tamanho={36} />
          <div className="flex items-center gap-2">
            <Link href="/agenda?novo=1" className="bm-criar press inline-flex items-center gap-1.5 h-10 pl-3 pr-4 rounded-lg text-sm font-semibold">
              <CalendarPlus size={16} strokeWidth={2} />
              Agendar
            </Link>
            <PrivacyToggle />
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="bm-faixa-migalha text-[12.5px] font-medium mb-1">{diaLabel.charAt(0).toUpperCase() + diaLabel.slice(1)}</p>
            <h1 className="bm-faixa-titulo text-[22px] lg:text-[26px] font-bold" style={{ letterSpacing: '-0.015em', lineHeight: 1.15 }}>
              {textoSaudacao}
            </h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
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

      <DiaNoEstudio key={hojeStr} pessoal itens={itens} hoje={hojeStr} horaInicial={horaBRT(new Date().toISOString())}
        bloqueios={extras.bloqueios.filter(b => !b.profissionalId || b.profissionalId === userId)}
        previsto={fatHoje} restricoes={extras.restricoes} />

      <ConteudoMes>
      {/* Card roxo: meu faturamento bruto do mês + comissão + linha de desempenho. */}
      <div className="relative overflow-hidden mb-4"
        style={{ background: 'linear-gradient(135deg, #2C1750 0%, #4A2A86 100%)', borderRadius: 24, padding: '22px 24px 24px', boxShadow: '0 12px 36px rgba(44,23,80,0.20), 0 4px 10px rgba(44,23,80,0.12)' }}>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.13em', marginBottom: 8 }}>
          {inicio.previsto !== null ? 'Meu faturamento previsto' : 'Meu faturamento bruto'} · {nomeMes(mesKey)}
        </p>
        <p className="tabular-nums" style={{ fontFamily: 'var(--font-sans)', fontSize: 'clamp(28px, 8vw, 38px)', fontWeight: 800, color: '#fff', letterSpacing: '-0.04em', lineHeight: 1 }}>
          <Secret>{fmt(inicio.previsto ?? inicio.bruto)}</Secret>
        </p>
        {inicio.previsto !== null ? (
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 10 }}>
            Soma do que já está agendado em {rotuloMesAno(mesKey)}.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3 mt-3">
              {inicio.deltaBruto !== null && Math.abs(inicio.deltaBruto) >= 0.5 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: inicio.deltaBruto >= 0 ? 'rgba(52,201,146,0.20)' : 'rgba(232,114,154,0.20)', borderRadius: 999, padding: '4px 10px', fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 700, color: inicio.deltaBruto >= 0 ? '#A8F0D4' : '#F4B8CE' }}>
                  {inicio.deltaBruto >= 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                  <Secret>{inicio.deltaBruto >= 0 ? '+' : '-'}{Math.abs(inicio.deltaBruto).toFixed(0)}%</Secret>
                </span>
              )}
              <span style={{ fontFamily: 'var(--font-sans)', fontSize: 12, color: 'rgba(255,255,255,0.8)', whiteSpace: 'nowrap' }}>
                Comissão <Secret>{fmt(inicio.comissao)}</Secret>
              </span>
            </div>
            <LinhaDesempenho key={mesKey} atual={inicio.linhaAtual} anterior={inicio.linhaAnterior} totalDias={inicio.diasDoMes}
              rotuloAtual={nomeMes(mesKey)} rotuloAnterior={nomeMes(inicio.anterior)} />
          </>
        )}
      </div>

      {/* KPIs (padrão 2026-12): mesma altura, rótulo em até 2 linhas. */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 mb-7">
        {cartoes.map(({ label, value, sub, icon: Icon, color }, i) => (
          <div key={label} className="rounded-2xl p-3 md:p-5 bm-stagger min-w-0 min-h-[96px] flex flex-col"
            style={{ '--bm-i': i, '--bm-step': '55ms', background: 'var(--color-surface)', border: '1px solid var(--color-border-soft)', boxShadow: '0 2px 6px rgba(44,23,80,0.06)' } as React.CSSProperties}>
            <div className="flex items-start justify-between mb-2 gap-1">
              <p className="line-clamp-2" style={{ fontFamily: 'var(--font-sans)', fontSize: 9, fontWeight: 700, color: 'var(--color-ink3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</p>
              <Icon size={12} style={{ color, opacity: 0.7, flexShrink: 0 }} strokeWidth={2} />
            </div>
            <p className="whitespace-nowrap tabular-nums mt-auto" style={{ fontFamily: 'var(--font-sans)', fontSize: 16, fontWeight: 700, color, letterSpacing: '-0.03em', lineHeight: 1 }}><Secret>{value}</Secret></p>
            <p className="truncate" style={{ fontFamily: 'var(--font-sans)', fontSize: 10, color: 'var(--color-ink4)', marginTop: 4 }}><Secret>{sub}</Secret></p>
          </div>
        ))}
      </div>

      <MetaPessoalCard metaInicial={metaMensalPessoal} faturamentoBrutoMes={inicio.bruto} empresaId={empresaId} />

      {(emRisco.length > 0 || naoRetornou.length > 0) && (
        <div className="mb-2">
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5, fontWeight: 700, color: 'var(--color-ink3)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 10 }}>
            Clientes para reconquistar
          </p>
          <div className="grid gap-2 lg:grid-cols-2">
            {naoRetornou.slice(0, 6).map((c) => (
              <Link key={c.clienteId} href={`/clientes/${c.clienteId}`}
                className="press flex items-center gap-3 p-3.5 rounded-2xl"
                style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-bg)' }}>
                  <UserX size={15} style={{ color: 'var(--color-ink3)' }} strokeWidth={2}/>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate" style={{ fontFamily: 'var(--font-sans)', fontSize: 13.5, fontWeight: 600, color: 'var(--color-ink)' }}>{c.nome}</p>
                  <p style={{ fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-ink4)', marginTop: 1 }}>
                    Veio 1x há {c.diasSemVisita} dias e não voltou
                  </p>
                </div>
              </Link>
            ))}
            {emRisco.slice(0, 6).map((c) => (
              <Link key={c.clienteId} href={`/clientes/${c.clienteId}`}
                className="press flex items-center gap-3 p-3.5 rounded-2xl"
                style={{ background: 'var(--color-rose-soft)', border: '1px solid rgba(220,38,38,0.15)' }}>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-surface)' }}>
                  <AlertTriangle size={15} style={{ color: 'var(--color-rose)' }} strokeWidth={2}/>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate" style={{ fontFamily: 'var(--font-sans)', fontSize: 13.5, fontWeight: 600, color: 'var(--color-ink)' }}>{c.nome}</p>
                  <p style={{ fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-rose)', marginTop: 1 }}>
                    {c.totalVisitas} atendimentos · sem vir há {c.diasSemVisita} dias
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
      </ConteudoMes>
      </TrocaMesProvider>
    </div>
  );
}
