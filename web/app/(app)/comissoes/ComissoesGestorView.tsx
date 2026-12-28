'use client';

import { ModalTeclado } from '@/components/ModalTeclado';
import { Retrato } from '@/components/Retrato';

/**
 * @file comissoes/ComissoesGestorView.tsx
 * Comissões da equipe. Fonte, períodos e regras ÚNICOS, os mesmos do app
 * (mobile/app/(empresa)/comissoes.tsx): carregarComissoesDoPeriodo (created_at
 * em Brasília), PERIODOS_COMISSAO, @shared/comissoes. "Pagar" = só as
 * pendentes do período exibido.
 * A tela abre com os 3 números e a lista. Tocar numa profissional abre o resumo dela na própria
 * linha (bruto, comissão, serviços); "Ver histórico" leva às comissões uma a uma, em
 * `?historico=<id>`, para o voltar do navegador e do celular funcionar.
 */
import { useEmpresaAtiva } from '@/components/EmpresaAtivaProvider';
import { useState, useEffect, useMemo, useCallback, useRef, Fragment } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, ChevronDown, Banknote, CircleCheck, List, X } from 'lucide-react';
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
  rotuloPercentualComissao, proporcaoPaga, FILTROS_COMISSAO, MENSAGEM_PAGAMENTO_PARCIAL,
  type ComissaoItem, type ComissoesDaProfissional, type FiltroComissao,
} from '@shared/comissoes';
import { carregarComissoesDoPeriodo, pagarComissoes } from '@shared/comissoes-consultas';
import { carregarComissoesPendentes } from '@shared/kpis-financeiros-consultas';
import { formatarMoeda as fmtBRL } from '@shared/moeda';

const supabase = createClient();

function iniciais(nome: string) {
  return nome.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();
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
  /** Profissional com o resumo aberto na lista (null = todas fechadas). */
  const [abertaId, setAbertaId] = useState<string | null>(null);
  /** Profissional do histórico na tela (null = lista). */
  const histId = useSearchParams().get('historico');
  /** Nomes já vistos: o título do histórico continua certo num período sem comissão dela. */
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const abriuHistorico = useRef(false);
  const voltarRef = useRef<HTMLButtonElement>(null);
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
      const novos = normalizarComissoes(rows);
      setItens(novos);
      setNomes(n => ({ ...n, ...Object.fromEntries(novos.map(c => [c.profissionalId, c.profissionalNome])) }));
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
  const doHistorico = histId ? profissionais.find(p => p.profissionalId === histId) ?? null : null;
  // Histórico: filtro (todas/pendentes/pagas) + busca por cliente ou serviço.
  const detalhe = useMemo(() => doHistorico
    ? filtrarPorBusca(filtrarComissoes(doHistorico.itens, filtro), buscaCom, c => [c.clienteNome, c.servicoNome])
    : [], [doHistorico, filtro, buscaCom]);
  const grupos = useMemo(() => agruparComissoesPorData(detalhe, periodo), [detalhe, periodo]);
  const agruparMeses = periodo === 'trimestre' || periodo === 'semestre' || periodo === 'ano';
  const resumo = useMemo(() => resumoComissoes(itens), [itens]);

  function abrirHistorico(id: string) {
    setFiltro('todas');
    setBuscaCom('');
    abriuHistorico.current = true;
    window.history.pushState(null, '', `?historico=${encodeURIComponent(id)}`);
  }
  /** Aberto por aqui, volta no navegador; vindo de um link direto, só tira o parâmetro. */
  function fecharHistorico() {
    if (abriuHistorico.current) window.history.back();
    else window.history.replaceState(null, '', window.location.pathname);
  }
  // Troca de vista: o histórico começa no topo; na volta, o foco retorna à profissional.
  const histAnterior = useRef(histId);
  useEffect(() => {
    const antes = histAnterior.current;
    if (antes === histId) return;
    histAnterior.current = histId;
    if (histId) {
      window.scrollTo(0, 0);
      voltarRef.current?.focus({ preventScroll: true });
    } else if (antes) {
      abriuHistorico.current = false;
      setAbertaId(antes);
      document.getElementById(`prof-${antes}`)?.focus();
    }
  }, [histId]);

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

  // No histórico, exporta só as comissões dela.
  const exportRows: LinhaComissao[] = (histId ? doHistorico?.itens ?? [] : itens).map(c => ({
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
        <div className="bm-entra-aviso-topo fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-green text-on-solid text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 pointer-events-none">
          <CircleCheck size={15} strokeWidth={3}/>{toast}
        </div>
      )}

      {toastErro && (
        <div className="bm-entra-aviso-topo fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red text-on-solid text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg max-w-[90vw] text-center pointer-events-none">
          {toastErro}
        </div>
      )}

      <CabecalhoTela titulo={!histId ? 'Comissões' : nomes[histId] ? `Histórico de ${nomes[histId]}` : 'Histórico'} acoesTopo={exportar}>
        {/* Período: seletor compacto + navegação (mês, semana… ou os 7 dias no modo Dia) */}
        <div className="inline-flex h-10 p-1 rounded-lg border border-border bg-surface overflow-x-auto no-scrollbar max-w-full">
          {PERIODOS_COMISSAO.map(p => (
            <button key={p.key} type="button" aria-pressed={periodo === p.key}
              onClick={() => { setPeriodo(p.key); setDeslocamento(0); }}
              className={`px-3 rounded-md text-[13px] font-medium whitespace-nowrap transition ${periodo === p.key ? 'text-on-solid' : 'text-text-3 hover:text-text'}`}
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
                  className={`h-8 px-2 w-[64px] text-center tabular-nums rounded-md text-[12.5px] font-medium whitespace-nowrap transition disabled:opacity-30 flex-shrink-0 ${sel ? 'text-on-solid' : d === hoje ? 'text-primary' : 'text-text-2 hover:text-text'}`}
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

      {histId && (
        <button ref={voltarRef} type="button" onClick={fecharHistorico}
          className="inline-flex items-center gap-1 -ml-1 mb-3 min-h-9 pr-2 text-[13.5px] font-medium" style={{ color: 'var(--color-primary)' }}>
          <ChevronLeft size={16}/> Comissões
        </button>
      )}

      {erroCarga && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-lg px-4 py-3 text-[13px] text-red" style={{ background: 'var(--color-red-soft)' }}>
          <span className="flex-1">Não foi possível carregar as comissões: {erroCarga}</span>
          <button onClick={fetchData} className="text-[12.5px] font-semibold text-primary underline">Tentar de novo</button>
        </div>
      )}

      {/* Os 3 números do período numa faixa. No celular, o total ocupa a linha de cima: em três colunas
          o valor em reais passava da borda. */}
      {!histId && <div className={`${panel} grid grid-cols-2 sm:grid-cols-3 mb-4 overflow-hidden`}>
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
      </div>}

      {/* Lista de profissionais ou histórico de uma delas */}
      {loading ? (
        <div className={`${panel} p-4 flex flex-col gap-3`}>
          {[1, 2, 3].map(i => <Sk key={i} className="h-10 w-full"/>)}
        </div>
      ) : erroCarga ? null : histId ? (
        <section className={`${panel} overflow-hidden`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 border-b border-border">
            <div className="flex gap-1.5 mr-auto">
              {FILTROS_COMISSAO.map(f => (
                <button key={f.key} type="button" onClick={() => setFiltro(f.key)} aria-pressed={filtro === f.key}
                  className={`h-8 px-3 rounded-full text-[12.5px] font-medium border transition ${filtro === f.key ? 'text-on-solid border-transparent' : 'bg-surface border-border text-text-2 hover:border-[var(--color-ink4)]'}`}
                  style={filtro === f.key ? { background: 'var(--color-primary)' } : undefined}>
                  {f.label}
                </button>
              ))}
            </div>
            <BarraBusca valor={buscaCom} onChange={setBuscaCom} placeholder="Buscar cliente ou serviço" className="w-full sm:w-64"/>
          </div>

          {detalhe.length === 0 ? (
            <p className="text-center py-10 text-[13px] text-text-3">
              {buscaCom.trim() ? <>Nada encontrado para “{buscaCom.trim()}”.</> : doHistorico ? 'Nenhuma comissão neste filtro.' : 'Nenhuma comissão neste período.'}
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
                    <th className={thR}>Bruto</th>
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
                          <p className="text-[12px] text-text-3 whitespace-nowrap mb-0.5">de <Secret>{fmtBRL(c.valorServico)}</Secret></p>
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
      ) : profissionais.length === 0 ? (
        <div className={`${panel} flex flex-col items-center justify-center py-14 text-center`}>
          <Banknote size={24} className="mb-2" style={{ color: 'var(--color-ink4)' }}/>
          <p className="text-[14.5px] font-semibold text-text">Sem comissões</p>
          <p className="text-[13px] text-text-3 mt-0.5">Nenhum atendimento concluído no período.</p>
        </div>
      ) : (
        <section aria-labelledby="titulo-profissionais">
          <h2 id="titulo-profissionais" className="text-[14.5px] font-semibold text-text mb-2">Profissionais</h2>
          <div className={`${panel} overflow-hidden divide-y divide-[var(--color-border-soft)]`}>
            {profissionais.map(prof => {
              const aberta = prof.profissionalId === abertaId;
              return (
                <div key={prof.profissionalId}>
                  <button id={`prof-${prof.profissionalId}`} type="button" aria-expanded={aberta} aria-controls={`resumo-${prof.profissionalId}`}
                    onClick={() => setAbertaId(aberta ? null : prof.profissionalId)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left transition hover:bg-bg focus-visible:!outline-offset-[-2px]">
                    <span className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-semibold flex-shrink-0"
                      style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                      <Retrato nome={prof.nome}>{iniciais(prof.nome)}</Retrato>
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-text break-words">{prof.nome}</span>
                      <span className="block text-[12.5px] text-text-3">
                        {prof.pendente !== 0 ? <>A pagar <Secret>{fmtBRL(prof.pendente)}</Secret></> : 'Tudo pago'}
                      </span>
                    </span>
                    <ChevronDown size={18} className={`flex-shrink-0 text-text-3 transition-transform ${aberta ? 'rotate-180' : ''}`}/>
                  </button>
                  <div id={`resumo-${prof.profissionalId}`} className="bm-dobra" data-aberta={aberta || undefined} inert={!aberta}>
                    <div>
                      <ResumoProfissional prof={prof} podePagar={podePagar}
                        onPagar={() => setPagando(prof.profissionalId)} onHistorico={() => abrirHistorico(prof.profissionalId)}/>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal de confirmação de pagamento */}
      {pagando && (() => {
        const prof = profissionais.find(p => p.profissionalId === pagando);
        if (!prof) return null;
        return (
          <ModalTeclado aria-label="Pagamento de comissão" aoFechar={() => !salvando && setPagando(null)} className="bm-modal fixed inset-0 z-50 flex items-center justify-center bg-black/40"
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
                className="press h-11 w-full rounded-lg text-on-solid text-[14px] font-semibold disabled:opacity-50"
                style={{ background: 'var(--color-primary)' }}>
                {salvando ? 'Salvando...' : 'Confirmar pagamento'}
              </button>
            </div>
          </ModalTeclado>
        );
      })()}
    </div>
  );
}

/** Resumo de uma profissional no período: bruto, comissão, serviços feitos, pago e a pagar. */
function ResumoProfissional({ prof, podePagar, onPagar, onHistorico }: {
  prof: ComissoesDaProfissional;
  podePagar: boolean;
  onPagar: () => void;
  onHistorico: () => void;
}) {
  const numeros = [
    { rotulo: 'Bruto dos serviços', valor: <Secret>{fmtBRL(prof.bruto)}</Secret> },
    { rotulo: `Comissão (${rotuloPercentualComissao(prof.percentual)})`, valor: <Secret>{fmtBRL(prof.total)}</Secret> },
    { rotulo: 'Serviços feitos', valor: prof.servicos },
  ];
  return (
    <div className="px-4 pt-1 pb-4">
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
        {numeros.map(n => (
          <div key={n.rotulo} className="min-w-0">
            <dt className="text-[12px] text-text-3">{n.rotulo}</dt>
            <dd className="mt-0.5 text-[17px] sm:text-[19px] font-semibold text-text whitespace-nowrap">{n.valor}</dd>
          </div>
        ))}
      </dl>
      <div aria-hidden className="mt-3.5 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--color-border)' }}>
        <div className="h-full rounded-full" style={{ width: `${proporcaoPaga(prof) * 100}%`, background: 'var(--color-green)' }}/>
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-[12.5px] text-text-2">
        <span>Já pago <Secret>{fmtBRL(prof.pago)}</Secret></span>
        <span>{prof.pendente !== 0 ? <>A pagar <Secret>{fmtBRL(prof.pendente)}</Secret></> : 'Nada a pagar'}</span>
      </div>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {prof.pendente > 0 && podePagar && (
          <button type="button" onClick={onPagar}
            className="press h-10 px-4 rounded-lg text-on-solid text-[13.5px] font-semibold" style={{ background: 'var(--color-primary)' }}>
            Pagar <Secret>{fmtBRL(prof.pendente)}</Secret>
          </button>
        )}
        <button type="button" onClick={onHistorico}
          className="press inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-border bg-surface text-[13.5px] font-semibold text-text">
          <List size={16}/> Ver histórico
        </button>
      </div>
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
