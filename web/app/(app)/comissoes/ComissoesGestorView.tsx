'use client';

/**
 * @file comissoes/ComissoesGestorView.tsx
 * Comissões da equipe. Fonte, períodos e regras ÚNICOS, os mesmos do app
 * (mobile/app/(empresa)/comissoes.tsx): carregarComissoesDoPeriodo (created_at
 * em Brasília), PERIODOS_COMISSAO, @shared/comissoes. "Pagar" = só as
 * pendentes do período exibido.
 */
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useCallback, useRef, Fragment } from 'react';
import { ChevronLeft, ChevronRight, Banknote, CircleCheck, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useScrollLock } from '@/lib/useScrollLock';
import { Sk } from '@/components/Skeleton';
import { Secret } from '@/components/privacy';
import { CabecalhoTela } from '@/components/CabecalhoTela';
import { SeletorMes } from '@/components/SeletorMes';
import { usePermissoes } from '@/components/PermissoesProvider';
import { ExportButton } from '@/components/ExportButton';
import { BarraBusca } from '@/components/BarraBusca';
import { filtrarPorBusca } from '@shared/busca';
import { definicaoComissoes, type LinhaComissao } from '@shared/exportacao/comissoes';
import {
  PERIODOS_COMISSAO, limitesPeriodoComissao, rotuloPeriodoComissao, hojeBRT, somarDias, diaDaSemana,
  diasEntre, DIAS_SEMANA_ABREV, horaBRT, chaveDiaBRT, rotuloDataBR, type PeriodoComissao,
} from '@shared/periodos';
import {
  normalizarComissoes, resumoComissoes, comissoesPorProfissional, agruparComissoesPorData, filtrarComissoes, pendentesPorProfissional,
  rotuloPercentualComissao, FILTROS_COMISSAO, MENSAGEM_PAGAMENTO_PARCIAL, type ComissaoItem, type FiltroComissao,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { carregarComissoesPendentes } from '@shared/kpis-financeiros-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

const supabase = createClient();

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
}


/** Bruto (valor do serviço) das comissões listadas — soma em centavos. */
function brutoDe(itens: { valorServico: number }[]): number {
  return Math.round(itens.reduce((t, c) => t + Math.round(c.valorServico * 100), 0)) / 100;
}

export default function ComissoesGestorView() {
  const empresaAtiva = useEmpresaAtiva();
  const { pode } = usePermissoes();
  // O UPDATE de `comissoes` no banco exige `comissoes.pagar` (ver_todas só lista).
  const podePagar = pode('comissoes.pagar');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [periodo, setPeriodo] = useState<PeriodoComissao>('mes');
  const [deslocamento, setDeslocamento] = useState(0);
  const [itens, setItens] = useState<ComissaoItem[]>([]);
  const [erroCarga, setErroCarga] = useState('');
  /** Pendentes de antes do período exibido (só aviso; "Pagar" marca as do período). */
  const [pendenteAnterior, setPendenteAnterior] = useState(0);
  const [filtro, setFiltro] = useState<FiltroComissao>('todas');
  const [buscaCom, setBuscaCom] = useState('');
  /** Profissional cujo detalhe aparece abaixo do resumo (null = a primeira da lista). */
  const [selId, setSelId] = useState<string | null>(null);
  const [pagando, setPagando] = useState<string | null>(null);
  useScrollLock(!!pagando);
  const [salvando, setSalvando] = useState(false);
  const [toast, setToast] = useState('');
  const [toastErro, setToastErro] = useState('');
  const reqRef = useRef(0);

  const hoje = hojeBRT();
  const limites = useMemo(() => limitesPeriodoComissao(periodo, hoje, deslocamento), [periodo, hoje, deslocamento]);
  const periodoLabel = rotuloPeriodoComissao(periodo, limites);
  // Nunca navega para o futuro: com deslocamento 0 a seta "próximo" fica desabilitada.
  const podeAvancar = deslocamento < 0;
  // Faixa domingo–sábado do modo Dia
  const semana = useMemo(() => {
    const domingo = somarDias(limites.startDate, -diaDaSemana(limites.startDate));
    return Array.from({ length: 7 }, (_, i) => somarDias(domingo, i));
  }, [limites.startDate]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Empresa ativa resolvida no servidor (cookie validado), nunca uma empresa qualquer de empresa_membros.
      const data = { empresa_id: empresaAtiva.empresaId };
      if (data) setEmpresaId(data.empresa_id);
    })();
  }, []);

  const fetchData = useCallback(async () => {
    if (!empresaId) return;
    const req = ++reqRef.current;
    setLoading(true);
    setErroCarga('');
    try {
      const [rows, pendentes] = await Promise.all([
        carregarComissoesDoPeriodo(supabase, empresaId, limites),
        carregarComissoesPendentes(supabase, empresaId),
      ]);
      if (req !== reqRef.current) return;   // resposta velha
      setItens(normalizarComissoes(rows));
      const anteriores = Object.values(pendentesPorProfissional(pendentes, limites)).reduce((t, x) => t + Math.round(x.valorAnterior * 100), 0);
      setPendenteAnterior(anteriores / 100);
    } catch (e) {
      if (req !== reqRef.current) return;
      setItens([]);
      setErroCarga((e as Error).message || 'erro desconhecido');
    }
    if (req === reqRef.current) setLoading(false);
  }, [empresaId, limites]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const profissionais = useMemo(() => comissoesPorProfissional(itens), [itens]);
  const selecionada = profissionais.find(p => p.profissionalId === selId) ?? profissionais[0] ?? null;
  // Detalhe da selecionada: filtro (todas/pendentes/pagas) + busca por cliente ou serviço.
  const detalhe = useMemo(() => selecionada
    ? filtrarPorBusca(filtrarComissoes(selecionada.itens, filtro), buscaCom, c => [c.clienteNome, c.servicoNome])
    : [], [selecionada, filtro, buscaCom]);
  const grupos = useMemo(() => agruparComissoesPorData(detalhe, periodo), [detalhe, periodo]);
  const agruparMeses = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';
  const resumo = useMemo(() => resumoComissoes(itens), [itens]);

  /** Paga só as pendentes do período exibido; nunca marca linhas que o banco não confirmou. */
  async function marcarPago(profId: string) {
    const prof = profissionais.find(p => p.profissionalId === profId);
    if (!empresaId || !prof || prof.idsPendentes.length === 0) return;
    setSalvando(true);
    const r = await pagarComissoes(supabase, empresaId, prof.idsPendentes);
    setSalvando(false);
    setPagando(null);
    if (r.naoConfirmados.length > 0) {
      setToastErro(r.erro ? `Erro ao registrar o pagamento: ${r.erro}` : MENSAGEM_PAGAMENTO_PARCIAL);
      setTimeout(() => setToastErro(''), 4000);
    } else {
      setToast('Pagamento registrado!');
      setTimeout(() => setToast(''), 2500);
    }
    fetchData();
  }

  const exportRows: LinhaComissao[] = itens.map(c => ({
    profissional: c.profissionalNome,
    dia: chaveDiaBRT(c.dataAtendimento ?? c.criadaEm),
    servico: c.servicoNome,
    valorServico: c.valorServico,
    percentual: c.percentual,
    comissao: c.valorComissao,
    pago: c.status === 'pago',
  }));


  const exportar = (
    <ExportButton
      disabled={loading || !!erroCarga}
      variant="icone"
      definicao={definicaoComissoes(periodoLabel)}
      getLinhas={() => exportRows}
    />
  );
  const panel = 'rounded-[10px] border border-border bg-surface';
  const semNumero = loading || !!erroCarga;
  const th = 'px-4 py-2.5 text-[12px] font-medium text-text-3 text-left whitespace-nowrap';
  const thR = `${th} !text-right`;

  return (
    <div className="bm-page">
      {/* Toast */}
      {toast && (
        <div className="bm-entra-aviso-topo fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-green text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 pointer-events-none">
          <CircleCheck size={15} strokeWidth={3}/>{toast}
        </div>
      )}

      {toastErro && (
        <div className="bm-entra-aviso-topo fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg max-w-[90vw] text-center pointer-events-none">
          {toastErro}
        </div>
      )}

      <CabecalhoTela titulo="Comissões" acoesTopo={exportar}>
        {/* Período: seletor compacto + navegação (mês, semana… ou os 7 dias no modo Dia) */}
        <div className="inline-flex h-10 p-1 rounded-lg border border-border bg-surface overflow-x-auto no-scrollbar max-w-full">
          {PERIODOS_COMISSAO.map(p => (
            <button key={p.key} type="button" aria-pressed={periodo === p.key}
              onClick={() => { setPeriodo(p.key); setDeslocamento(0); }}
              className={`px-3 rounded-md text-[13px] font-medium whitespace-nowrap transition ${periodo === p.key ? 'text-white' : 'text-text-3 hover:text-text'}`}
              style={periodo === p.key ? { background: 'var(--color-primary)' } : undefined}>
              {p.label}
            </button>
          ))}
        </div>
        {periodo === 'dia' ? (
          <div className="flex items-center h-10 rounded-lg border border-border bg-surface px-1 overflow-x-auto no-scrollbar max-w-full">
            <button onClick={() => setDeslocamento(x => x - 1)} aria-label="Semana anterior"
              className="w-8 h-8 rounded-md flex items-center justify-center text-text-3 hover:text-text transition flex-shrink-0">
              <ChevronLeft size={16}/>
            </button>
            {semana.map(d => {
              const sel = d === limites.startDate;
              const fut = d > hoje;
              return (
                <button key={d} onClick={() => !fut && setDeslocamento(diasEntre(hoje, d))} disabled={fut}
                  aria-pressed={sel} aria-label={rotuloDataBR(d)}
                  className={`h-8 px-2 w-[64px] text-center tabular-nums rounded-md text-[12.5px] font-medium whitespace-nowrap transition disabled:opacity-30 flex-shrink-0 ${sel ? 'text-white' : d === hoje ? 'text-primary' : 'text-text-2 hover:text-text'}`}
                  style={sel ? { background: 'var(--color-primary)' } : undefined}>
                  {DIAS_SEMANA_ABREV[diaDaSemana(d)]} {Number(d.slice(8, 10))}
                </button>
              );
            })}
            <button onClick={() => podeAvancar && setDeslocamento(x => x + 1)} disabled={!podeAvancar} aria-label="Próxima semana"
              className="w-8 h-8 rounded-md flex items-center justify-center text-text-3 hover:text-text transition flex-shrink-0 disabled:opacity-30">
              <ChevronRight size={16}/>
            </button>
          </div>
        ) : (
          <SeletorMes rotulo={periodoLabel}
            onAnterior={() => setDeslocamento(x => x - 1)}
            onSeguinte={podeAvancar ? () => setDeslocamento(x => x + 1) : null}/>
        )}
      </CabecalhoTela>

      {erroCarga && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-lg px-4 py-3 text-[13px] text-red" style={{ background: 'var(--color-red-soft)' }}>
          <span className="flex-1">Não foi possível carregar as comissões: {erroCarga}</span>
          <button onClick={fetchData} className="text-[12.5px] font-semibold text-primary underline">Tentar de novo</button>
        </div>
      )}

      {/* Os 3 números do período numa faixa. No celular, o total ocupa a linha de cima: em três colunas
          o valor em reais passava da borda. */}
      <div className={`${panel} grid grid-cols-2 sm:grid-cols-3 mb-4 overflow-hidden`}>
        {[
          { label: 'Comissões do período', val: resumo.total, cor: 'var(--color-ink)' },
          { label: 'Já pago',              val: resumo.pago,  cor: 'var(--color-ink)' },
          { label: 'A pagar',              val: resumo.pendente, cor: resumo.pendente > 0 ? 'var(--color-rose)' : 'var(--color-ink)' },
        ].map((s, i) => (
          <div key={s.label} className={`px-3 sm:px-4 py-3.5 min-w-0 border-border ${[
            'col-span-2 sm:col-span-1 border-b sm:border-b-0', 'sm:border-l', 'border-l',
          ][i]}`}>
            <p className="text-[12px] text-text-3 break-words">{s.label}</p>
            <p className="mt-1 text-[16px] sm:text-[20px] font-semibold whitespace-nowrap" style={{ color: s.cor, letterSpacing: '-0.01em' }}>
              {semNumero ? '—' : <Secret>{fmtBRL(s.val)}</Secret>}
            </p>
            {i === 2 && !semNumero && pendenteAnterior > 0 && (
              <p className="text-[11.5px] text-text-3 mt-0.5 break-words">+ <Secret>{fmtBRL(pendenteAnterior)}</Secret> de períodos anteriores</p>
            )}
          </div>
        ))}
      </div>

      {/* Resumo por profissional */}
      {loading ? (
        <div className={`${panel} p-4 flex flex-col gap-3`}>
          {[1, 2, 3].map(i => <Sk key={i} className="h-10 w-full"/>)}
        </div>
      ) : erroCarga ? null : profissionais.length === 0 ? (
        <div className={`${panel} flex flex-col items-center justify-center py-14 text-center`}>
          <Banknote size={24} className="mb-2" style={{ color: 'var(--color-ink4)' }}/>
          <p className="text-[14.5px] font-semibold text-text">Sem comissões</p>
          <p className="text-[13px] text-text-3 mt-0.5">Nenhum atendimento concluído no período.</p>
        </div>
      ) : (
        <>
          <section className={`${panel} overflow-hidden mb-4`}>
            {/* Computador: tabela */}
            <table className="hidden lg:table w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className={th}>Profissional</th>
                  <th className={`hidden xl:table-cell ${thR}`}>Atendimentos</th>
                  <th className={`hidden xl:table-cell ${thR}`}>Faturado</th>
                  <th className={thR}>Comissão</th>
                  <th className={thR}>Pago</th>
                  <th className={thR}>A pagar</th>
                  <th className="w-px"/>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-soft)]">
                {profissionais.map(prof => {
                  const sel = prof.profissionalId === selecionada?.profissionalId;
                  return (
                    <tr key={prof.profissionalId} onClick={() => setSelId(prof.profissionalId)} aria-selected={sel}
                      className={`cursor-pointer transition ${sel ? 'bg-[var(--color-primary-soft)]' : 'hover:bg-bg'}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-full flex items-center justify-center text-[11.5px] font-semibold flex-shrink-0"
                            style={{ background: sel ? 'var(--color-surface)' : 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                            {iniciais(prof.nome)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-text break-words">{prof.nome}</p>
                            {prof.percentual !== null && <p className="text-[12px] text-text-3">{rotuloPercentualComissao(prof.percentual)} por atendimento</p>}
                          </div>
                        </div>
                      </td>
                      <td className="hidden xl:table-cell px-4 py-3 text-right text-[13.5px] text-text-2 tabular-nums">{prof.atendimentos}</td>
                      <td className="hidden xl:table-cell px-4 py-3 text-right text-[13.5px] text-text-2 whitespace-nowrap"><Secret>{fmtBRL(brutoDe(prof.itens))}</Secret></td>
                      <td className="px-4 py-3 text-right text-[13.5px] text-text whitespace-nowrap"><Secret>{fmtBRL(prof.total)}</Secret></td>
                      <td className="px-4 py-3 text-right text-[13.5px] text-text-2 whitespace-nowrap"><Secret>{fmtBRL(prof.pago)}</Secret></td>
                      <td className="px-4 py-3 text-right text-[13.5px] font-semibold whitespace-nowrap" style={{ color: prof.pendente > 0 ? 'var(--color-ink)' : 'var(--color-ink3)' }}>
                        <Secret>{fmtBRL(prof.pendente)}</Secret>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {prof.pendente > 0 && podePagar ? (
                          <button type="button" onClick={e => { e.stopPropagation(); setPagando(prof.profissionalId); }}
                            className="press h-8 px-3.5 rounded-md text-white text-[12.5px] font-semibold"
                            style={{ background: 'var(--color-primary)' }}>
                            Pagar
                          </button>
                        ) : prof.pendente === 0 ? (
                          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-[5px]" style={{ background: 'var(--color-green-soft)', color: 'var(--color-green)' }}>Tudo pago</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Celular: uma linha por profissional, "Pagar" ao lado */}
            <div className="lg:hidden divide-y divide-[var(--color-border-soft)]">
              {profissionais.map(prof => {
                const sel = prof.profissionalId === selecionada?.profissionalId;
                return (
                  <div key={prof.profissionalId} className={`flex items-center gap-3 px-4 py-3 ${sel ? 'bg-[var(--color-primary-soft)]' : ''}`}>
                    <button type="button" onClick={() => setSelId(prof.profissionalId)} aria-pressed={sel}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left">
                      <span className="w-8 h-8 rounded-full flex items-center justify-center text-[11.5px] font-semibold flex-shrink-0"
                        style={{ background: sel ? 'var(--color-surface)' : 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                        {iniciais(prof.nome)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-text break-words">{prof.nome}</p>
                        <p className="text-[12px] text-text-3 whitespace-nowrap">
                          {prof.pendente > 0 ? <>a pagar <Secret>{fmtBRL(prof.pendente)}</Secret></> : <>tudo pago · <Secret>{fmtBRL(prof.total)}</Secret></>}
                        </p>
                      </div>
                    </button>
                    {prof.pendente > 0 && podePagar && (
                      <button type="button" onClick={() => setPagando(prof.profissionalId)}
                        className="press h-9 px-4 rounded-md text-white text-[13px] font-semibold flex-shrink-0"
                        style={{ background: 'var(--color-primary)' }}>
                        Pagar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Detalhe da profissional selecionada: atendimento por atendimento */}
          {selecionada && (
            <section className={`${panel} overflow-hidden`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3.5 pb-3 border-b border-border">
                <div className="min-w-0 mr-auto">
                  <h2 className="text-[14.5px] font-semibold text-text break-words">{selecionada.nome}</h2>
                  <p className="text-[12px] text-text-3">Detalhe de {periodoLabel}</p>
                </div>
                <div className="flex gap-1.5">
                  {FILTROS_COMISSAO.map(f => (
                    <button key={f.key} type="button" onClick={() => setFiltro(f.key)} aria-pressed={filtro === f.key}
                      className={`h-8 px-3 rounded-full text-[12.5px] font-medium border transition ${filtro === f.key ? 'text-white border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'}`}
                      style={filtro === f.key ? { background: 'var(--color-primary)' } : undefined}>
                      {f.label}
                    </button>
                  ))}
                </div>
                <BarraBusca valor={buscaCom} onChange={setBuscaCom} placeholder="Buscar cliente ou serviço" className="w-full sm:w-64"/>
              </div>

              {detalhe.length === 0 ? (
                <p className="text-center py-10 text-[13px] text-text-3">
                  {buscaCom.trim() ? <>Nada encontrado para “{buscaCom.trim()}”.</> : 'Nenhuma comissão neste filtro.'}
                </p>
              ) : (
                <>
                  {/* Computador: tabela */}
                  <table className="hidden lg:table w-full">
                    <thead>
                      <tr className="border-b border-border">
                        <th className={th}>Data</th>
                        <th className={th}>Atendimento</th>
                        <th className={`hidden xl:table-cell ${th}`}>Cliente</th>
                        <th className={thR}>Valor</th>
                        <th className={thR}>Comissão</th>
                        <th className={th}>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grupos.map(group => (
                        <Fragment key={group.chave}>
                          {agruparMeses && (
                            <tr><td colSpan={6} className="px-4 pt-3 pb-1 text-[12px] font-medium text-text-3">{group.rotulo}</td></tr>
                          )}
                          {group.itens.map(c => (
                            <tr key={c.id} className="border-b border-[var(--color-border-soft)] last:border-b-0">
                              <td className="px-4 py-2.5 text-[13px] text-text-2 whitespace-nowrap">
                                {c.dataAtendimento ? <>{rotuloDataBR(chaveDiaBRT(c.dataAtendimento)).slice(0, 5)} <span className="text-text-4">{horaBRT(c.dataAtendimento)}</span></> : rotuloDataBR(chaveDiaBRT(c.criadaEm)).slice(0, 5)}
                              </td>
                              <td className="px-4 py-2.5 text-[13.5px] text-text">
                                {c.servicoNome}
                                {c.clienteNome && <span className="xl:hidden block text-[12px] text-text-3">{c.clienteNome}</span>}
                              </td>
                              <td className="hidden xl:table-cell px-4 py-2.5 text-[13px] text-text-2">{c.clienteNome || '—'}</td>
                              <td className="px-4 py-2.5 text-right text-[13px] text-text-2 whitespace-nowrap">
                                <Secret>{fmtBRL(c.valorServico)}</Secret> <span className="text-text-4">× {String(c.percentual).replace('.', ',')}%</span>
                              </td>
                              <td className="px-4 py-2.5 text-right text-[13.5px] font-medium text-text whitespace-nowrap"><Secret>{fmtBRL(c.valorComissao)}</Secret></td>
                              <td className="px-4 py-2.5"><ChipSituacao pago={c.status === 'pago'}/></td>
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>

                  {/* Celular e telas médias: lista */}
                  <div className="lg:hidden">
                    {grupos.map(group => (
                      <div key={group.chave}>
                        {agruparMeses && <p className="px-4 pt-3 pb-1 text-[12px] font-medium text-text-3">{group.rotulo}</p>}
                        {group.itens.map(c => (
                          <div key={c.id} className="flex items-start gap-3 px-4 py-2.5 border-b border-[var(--color-border-soft)] last:border-b-0">
                            <div className="flex-1 min-w-0">
                              <p className="text-[13.5px] text-text break-words">{c.servicoNome}</p>
                              <p className="text-[12px] text-text-3 break-words">
                                {rotuloDataBR(chaveDiaBRT(c.dataAtendimento ?? c.criadaEm)).slice(0, 5)}{c.clienteNome && <> · {c.clienteNome}</>}
                              </p>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-[13.5px] font-medium text-text whitespace-nowrap"><Secret>{fmtBRL(c.valorComissao)}</Secret></p>
                              <ChipSituacao pago={c.status === 'pago'}/>
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      {/* Modal de confirmação de pagamento */}
      {pagando && (() => {
        const prof = profissionais.find(p => p.profissionalId === pagando);
        if (!prof) return null;
        return (
          <div className="bm-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40"
            onClick={() => !salvando && setPagando(null)}>
            <div className="bm-entra-modal bg-surface rounded-[12px] p-5 w-full max-w-sm shadow-xl mx-4"
              onClick={e => e.stopPropagation()}>
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-[12.5px] text-text-3">Confirmar pagamento</p>
                  <h3 className="text-[17px] font-semibold text-text">{prof.nome}</h3>
                </div>
                <button onClick={() => setPagando(null)} aria-label="Fechar"
                  className="w-8 h-8 rounded-lg flex items-center justify-center transition hover:bg-bg text-text-3">
                  <X size={16}/>
                </button>
              </div>
              <div className="rounded-lg border border-border px-4 py-3 mb-5">
                <p className="text-[12px] text-text-3">A repassar · pendentes de {periodoLabel}</p>
                <p className="text-[24px] font-semibold text-text whitespace-nowrap" style={{ letterSpacing: '-0.01em' }}>
                  <Secret>{fmtBRL(prof.pendente)}</Secret>
                </p>
              </div>
              <button onClick={() => marcarPago(prof.profissionalId)}
                disabled={salvando}
                className="press h-11 w-full rounded-lg text-white text-[14px] font-semibold disabled:opacity-50"
                style={{ background: 'var(--color-primary)' }}>
                {salvando ? 'Salvando...' : 'Confirmar pagamento'}
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

/** Chip de situação da comissão (Pago verde, Pendente âmbar). */
function ChipSituacao({ pago }: { pago: boolean }) {
  return (
    <span className="inline-block text-[11px] font-medium px-1.5 py-0.5 rounded-[5px]"
      style={pago ? { background: 'var(--color-green-soft)', color: 'var(--color-green)' } : { background: 'var(--color-amber-soft)', color: 'var(--color-amber)' }}>
      {pago ? 'Pago' : 'Pendente'}
    </span>
  );
}
